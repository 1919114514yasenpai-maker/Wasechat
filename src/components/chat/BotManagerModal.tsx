import React, { useMemo, useState } from 'react';
import Icon from '../common/Icon';
import {
  getBotRoomType,
  MAX_BOT_CODE_LENGTH,
  MAX_BOT_RULES,
  SELF_BOT_TEMPLATES,
  STANDARD_BOTS,
  type BotRecord,
  type BotRoomScope,
  type BotRule,
  type BotTriggerType,
  type StandardBotId,
} from '../../lib/bots/botEngine';
import {
  isSelfBotLangSource,
  prepareSelfBotSandboxCode,
  SELFBOT_LANG_TEMPLATES,
  stripSelfBotLangHeader,
  withSelfBotLangHeader,
} from '../../lib/bots/botScript';
import { executeSelfBotInSandbox } from '../../lib/bots/selfBotSandbox';
import type { SaveBotInput } from '../../hooks/useBots';
import { useI18n } from '../../lib/i18n/useI18n';
import type { TranslationKey } from '../../lib/i18n/locales/ja';
import { confirmDialog } from '../../lib/ui/appDialog';

interface BotManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  roomName: string;
  userId: string;
  customBots: BotRecord[];
  enabledStandardBots: StandardBotId[];
  onToggleStandardBot: (id: StandardBotId) => void;
  onSaveBot: (input: SaveBotInput) => Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  onToggleBotEnabled: (id: string) => void;
  onDeleteBot: (id: string) => Promise<boolean>;
}

type ModalTab = 'standard' | 'custom' | 'self';

function makeEmptyRule(): BotRule {
  return {
    id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    triggerType: 'command',
    pattern: '',
    response: '',
  };
}

export default function BotManagerModal({
  isOpen,
  onClose,
  roomId,
  roomName,
  userId,
  customBots,
  enabledStandardBots,
  onToggleStandardBot,
  onSaveBot,
  onToggleBotEnabled,
  onDeleteBot,
}: BotManagerModalProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<ModalTab>('standard');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  // Shared editor state
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🤖');
  const [description, setDescription] = useState('');
  const [roomScope, setRoomScope] = useState<BotRoomScope>('all_private');
  const [shareReply, setShareReply] = useState(true);
  const [prefix, setPrefix] = useState('!');
  const [rules, setRules] = useState<BotRule[]>([makeEmptyRule()]);
  const [selfLang, setSelfLang] = useState<'selfbot-lang' | 'js'>('selfbot-lang');
  const [code, setCode] = useState(SELFBOT_LANG_TEMPLATES[0].code);
  const [stateJson, setStateJson] = useState('{}');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Self-bot live test runner
  const [testInput, setTestInput] = useState('!hello');
  const [testOutput, setTestOutput] = useState<{
    ok: boolean;
    replies: string[];
    logs: string[];
    error?: string;
    stateJson: string;
  } | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  const customList = useMemo(() => customBots.filter((b) => b.kind === 'custom'), [customBots]);
  const selfList = useMemo(() => customBots.filter((b) => b.kind === 'self'), [customBots]);

  if (!isOpen) return null;

  const resetForm = (kind: 'custom' | 'self') => {
    setEditingId(null);
    setName('');
    setIcon(kind === 'self' ? '⚡' : '🤖');
    setDescription('');
    setRoomScope('all_private');
    setShareReply(kind === 'custom');
    setPrefix('!');
    setRules([makeEmptyRule()]);
    setSelfLang('selfbot-lang');
    setCode(SELFBOT_LANG_TEMPLATES[0].code);
    setStateJson('{}');
    setFormError('');
    setTestOutput(null);
    setIsFormOpen(true);
  };

  const openEditForm = (bot: BotRecord) => {
    const detectedLang: 'selfbot-lang' | 'js' =
      bot.kind === 'self' && isSelfBotLangSource(bot.code) ? 'selfbot-lang' : 'js';
    setEditingId(bot.id);
    setName(bot.name);
    setIcon(bot.icon || '🤖');
    setDescription(bot.description || '');
    setRoomScope(bot.roomScope);
    setShareReply(bot.shareReply);
    setPrefix(bot.prefix || '!');
    setRules(bot.rules.length > 0 ? bot.rules.map((r) => ({ ...r })) : [makeEmptyRule()]);
    setSelfLang(bot.kind === 'self' ? detectedLang : 'selfbot-lang');
    setCode(bot.code || (detectedLang === 'selfbot-lang' ? SELFBOT_LANG_TEMPLATES[0].code : SELF_BOT_TEMPLATES[0].code));
    setStateJson(bot.stateJson || '{}');
    setFormError('');
    setTestOutput(null);
    setTab(bot.kind === 'self' ? 'self' : 'custom');
    setIsFormOpen(true);
  };

  const handleSwitchSelfLang = (nextLang: 'selfbot-lang' | 'js') => {
    if (nextLang === selfLang) return;
    setSelfLang(nextLang);
    setFormError('');
    setTestOutput(null);
    const trimmed = code.trim();
    if (!trimmed) {
      setCode(nextLang === 'selfbot-lang' ? SELFBOT_LANG_TEMPLATES[0].code : SELF_BOT_TEMPLATES[0].code);
      return;
    }
    const isJsTemplate = SELF_BOT_TEMPLATES.some((tpl) => tpl.code.trim() === trimmed);
    const isLangTemplate = SELFBOT_LANG_TEMPLATES.some((tpl) => tpl.code.trim() === trimmed);
    if (nextLang === 'selfbot-lang') {
      setCode(isJsTemplate ? SELFBOT_LANG_TEMPLATES[0].code : withSelfBotLangHeader(code));
    } else {
      setCode(isLangTemplate ? SELF_BOT_TEMPLATES[0].code : stripSelfBotLangHeader(code));
    }
  };

  const handleSave = async (kind: 'custom' | 'self') => {
    setFormError('');
    if (!name.trim()) {
      setFormError(t('bot.error.nameRequired'));
      return;
    }
    if (kind === 'custom') {
      const validRules = rules.filter((r) => r.pattern.trim() && r.response.trim());
      if (validRules.length === 0) {
        setFormError(t('bot.error.ruleRequired'));
        return;
      }
    }
    const normalizedSelfCode =
      kind === 'self'
        ? selfLang === 'selfbot-lang'
          ? withSelfBotLangHeader(code)
          : stripSelfBotLangHeader(code)
        : '';
    if (kind === 'self' && normalizedSelfCode.length > MAX_BOT_CODE_LENGTH) {
      setFormError(t('bot.error.codeTooLong'));
      return;
    }
    if (kind === 'self' && selfLang === 'selfbot-lang') {
      const compiled = prepareSelfBotSandboxCode(normalizedSelfCode);
      if (compiled.ok === false) {
        setFormError(compiled.error);
        return;
      }
    }
    setIsSaving(true);
    const res = await onSaveBot({
      id: editingId ?? undefined,
      kind,
      name,
      icon,
      description,
      enabled: editingId ? customBots.find((b) => b.id === editingId)?.enabled ?? true : true,
      roomScope,
      roomIds: roomScope === 'selected' ? [roomId] : [],
      shareReply,
      prefix,
      rules: kind === 'custom' ? rules : [],
      code: kind === 'self' ? normalizedSelfCode : '',
      stateJson: kind === 'self' ? stateJson : '{}',
    });
    setIsSaving(false);
    if (res.ok === false) {
      setFormError(res.error);
      return;
    }
    setIsFormOpen(false);
    setEditingId(null);
  };

  const handleRunTest = async () => {
    setIsTesting(true);
    const sourceToRun =
      selfLang === 'selfbot-lang' ? withSelfBotLangHeader(code) : stripSelfBotLangHeader(code);
    const prepared = prepareSelfBotSandboxCode(sourceToRun);
    if (prepared.ok === false) {
      setTestOutput({
        ok: false,
        replies: [],
        logs: [],
        error: prepared.error,
        stateJson,
      });
      setIsTesting(false);
      return;
    }
    const roomType = getBotRoomType(roomId) ?? 'dm';
    const result = await executeSelfBotInSandbox({
      code: prepared.code,
      ctx: {
        roomId,
        roomType,
        text: testInput,
        userId: userId || 'tester',
        now: new Date(),
      },
      stateJson,
      timeoutMs: 800,
      maxCodeLength: prepared.maxCodeLength,
    });
    setTestOutput(result);
    if (result.ok) setStateJson(result.stateJson);
    setIsTesting(false);
  };

  const renderRoomScopeLabel = (scope: BotRoomScope) => {
    if (scope === 'dm') return t('bot.scope.dm');
    if (scope === 'pri') return t('bot.scope.pri');
    if (scope === 'selected') return t('bot.scope.selected');
    return t('bot.scope.all');
  };

  const renderBotList = (items: BotRecord[], kind: 'custom' | 'self') => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
          {kind === 'custom' ? t('bot.custom.hint') : t('bot.self.hint')}
        </p>
        <button
          type="button"
          onClick={() => resetForm(kind)}
          className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer flex items-center gap-1 shrink-0 transition"
        >
          <Icon name="Plus" size={14} />
          <span>{t('bot.createNew')}</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs font-bold text-slate-400">
          {kind === 'custom' ? t('bot.custom.empty') : t('bot.self.empty')}
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((bot) => (
            <div
              key={bot.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-lg leading-none">{bot.icon || '🤖'}</span>
                  <span className="text-sm font-black text-slate-800 dark:text-slate-100 truncate">
                    {bot.name}
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                    {renderRoomScopeLabel(bot.roomScope)}
                  </span>
                </div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1 truncate">
                  {kind === 'custom'
                    ? `${bot.rules.length} ルール / プレフィックス「${bot.prefix || 'なし'}」`
                    : `${isSelfBotLangSource(bot.code) ? 'selfbot-lang' : 'JavaScript'} / ${bot.code.length} 文字`}
                  {' · '}
                  {bot.shareReply ? t('bot.replyMode.share') : t('bot.replyMode.local')}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleBotEnabled(bot.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black border-0 cursor-pointer transition ${
                    bot.enabled
                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {bot.enabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => openEditForm(bot)}
                  className="p-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border-0 cursor-pointer transition"
                  aria-label="編集"
                >
                  <Icon name="Edit3" size={14} />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title: t('bot.deleteConfirmTitle'),
                        message: `「${bot.name}」を削除しますか？`,
                        confirmLabel: '削除',
                      })
                    ) {
                      await onDeleteBot(bot.id);
                    }
                  }}
                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-0 cursor-pointer transition"
                  aria-label="削除"
                >
                  <Icon name="Trash2" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderForm = (kind: 'custom' | 'self') => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">
          {editingId ? t('bot.editTitle') : kind === 'custom' ? t('bot.custom.createTitle') : t('bot.self.createTitle')}
        </h3>
        <button
          type="button"
          onClick={() => {
            setIsFormOpen(false);
            setEditingId(null);
          }}
          className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 bg-transparent border-0 cursor-pointer"
        >
          ← 一覧に戻る
        </button>
      </div>

      <div className="grid grid-cols-[64px_1fr] gap-2.5">
        <div>
          <label className="block text-[10px] font-black text-slate-500 mb-1">アイコン</label>
          <input
            type="text"
            value={icon}
            maxLength={8}
            onChange={(e) => setIcon(e.target.value)}
            className="w-full px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center text-lg"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black text-slate-500 mb-1">Bot名</label>
          <input
            type="text"
            value={name}
            maxLength={40}
            placeholder={kind === 'custom' ? '例: 部活リマインダーBot' : '例: マイ自動応答Bot'}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold text-slate-800 dark:text-slate-100"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[10px] font-black text-slate-500 mb-1">{t('bot.scopeLabel')}</label>
          <select
            value={roomScope}
            onChange={(e) => setRoomScope(e.target.value as BotRoomScope)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="all_private">{t('bot.scope.all')}</option>
            <option value="dm">{t('bot.scope.dm')}</option>
            <option value="pri">{t('bot.scope.pri')}</option>
            <option value="selected">{t('bot.scope.selected')} ({roomName})</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-black text-slate-500 mb-1">{t('bot.replyModeLabel')}</label>
          <select
            value={shareReply ? 'share' : 'local'}
            onChange={(e) => setShareReply(e.target.value === 'share')}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="share">{t('bot.replyMode.share')}</option>
            <option value="local">{t('bot.replyMode.local')}</option>
          </select>
        </div>
      </div>

      {kind === 'custom' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <label className="text-[10px] font-black text-slate-500 shrink-0">コマンド接頭辞</label>
            <input
              type="text"
              value={prefix}
              maxLength={4}
              onChange={(e) => setPrefix(e.target.value)}
              className="w-20 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-black text-center"
            />
            <span className="text-[10px] font-bold text-slate-400">
              変数: {'{{user}} {{text}} {{args}} {{time}} {{random:A|B}}'}
            </span>
          </div>

          <div className="space-y-2">
            {rules.map((rule, idx) => (
              <div
                key={rule.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-2.5 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <select
                    value={rule.triggerType}
                    onChange={(e) =>
                      setRules((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, triggerType: e.target.value as BotTriggerType } : r
                        )
                      )
                    }
                    className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold"
                  >
                    <option value="command">コマンド</option>
                    <option value="contains">含む</option>
                    <option value="startsWith">先頭一致</option>
                    <option value="regex">正規表現</option>
                  </select>
                  <input
                    type="text"
                    value={rule.pattern}
                    maxLength={80}
                    placeholder={rule.triggerType === 'command' ? 'hello' : 'トリガー文字'}
                    onChange={(e) =>
                      setRules((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, pattern: e.target.value } : r))
                      )
                    }
                    className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                  />
                  {rules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-rose-500 bg-transparent border-0 cursor-pointer"
                      aria-label="ルール削除"
                    >
                      <Icon name="X" size={14} />
                    </button>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={rule.response}
                  maxLength={400}
                  placeholder="応答テンプレート（例: やっほー {{user}}！ {{random:元気？|おつかれ！}}）"
                  onChange={(e) =>
                    setRules((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, response: e.target.value } : r))
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold resize-none"
                />
              </div>
            ))}
            {rules.length < MAX_BOT_RULES && (
              <button
                type="button"
                onClick={() => setRules((prev) => [...prev, makeEmptyRule()])}
                className="w-full py-2 rounded-xl border border-dashed border-purple-400 text-purple-600 dark:text-purple-400 text-xs font-black bg-purple-50/40 dark:bg-purple-950/20 cursor-pointer hover:bg-purple-50 dark:hover:bg-purple-950/40 transition"
              >
                + ルールを追加 ({rules.length}/{MAX_BOT_RULES})
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] font-bold text-amber-800 dark:text-amber-200 leading-relaxed">
            {t('bot.self.sandboxNote')}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] font-black text-slate-500">{t('bot.self.langLabel')}</span>
            <div className="inline-flex rounded-xl bg-slate-200/80 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => handleSwitchSelfLang('selfbot-lang')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border-0 cursor-pointer transition ${
                  selfLang === 'selfbot-lang'
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-transparent text-slate-600 dark:text-slate-300'
                }`}
              >
                {t('bot.self.langSelfBotLang')}
              </button>
              <button
                type="button"
                onClick={() => handleSwitchSelfLang('js')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border-0 cursor-pointer transition ${
                  selfLang === 'js'
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-transparent text-slate-600 dark:text-slate-300'
                }`}
              >
                {t('bot.self.langJs')}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-black text-slate-500 mr-1">テンプレート:</span>
            {selfLang === 'selfbot-lang'
              ? SELFBOT_LANG_TEMPLATES.map((tpl) => {
                  const labelKey =
                    tpl.id === 'greeting'
                      ? 'bot.template.greeting'
                      : tpl.id === 'counter'
                      ? 'bot.template.counter'
                      : tpl.id === 'rpg_dice'
                      ? 'bot.template.gacha'
                      : 'bot.template.formatter';
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setCode(tpl.code);
                        if (!name.trim()) setName(tpl.name);
                        setIcon(tpl.icon);
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-[10px] font-black text-slate-700 dark:text-slate-200 border-0 cursor-pointer transition"
                    >
                      {tpl.icon} {t(labelKey as TranslationKey)}
                    </button>
                  );
                })
              : SELF_BOT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setCode(tpl.code);
                      if (!name.trim()) setName(tpl.name);
                      setIcon(tpl.icon);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-[10px] font-black text-slate-700 dark:text-slate-200 border-0 cursor-pointer transition"
                  >
                    {tpl.icon} {t(tpl.labelKey as TranslationKey)}
                  </button>
                ))}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-black text-slate-500">
                {selfLang === 'selfbot-lang' ? t('bot.self.codeLabelSelfBotLang') : t('bot.self.codeLabelJs')}
              </label>
              <span className="text-[10px] font-bold text-slate-400">
                {code.length} / {MAX_BOT_CODE_LENGTH}
              </span>
            </div>
            <textarea
              rows={9}
              spellCheck={false}
              value={code}
              maxLength={MAX_BOT_CODE_LENGTH}
              onChange={(e) => setCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-950 text-emerald-300 font-mono text-xs leading-relaxed resize-y"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-2.5 space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                placeholder="テスト入力（例: !hello）"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold"
              />
              <button
                type="button"
                disabled={isTesting}
                onClick={handleRunTest}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer shrink-0 transition"
              >
                {isTesting ? '実行中...' : t('bot.self.runTest')}
              </button>
            </div>
            {testOutput && (
              <div
                className={`text-[11px] font-mono rounded-lg p-2 whitespace-pre-wrap break-words ${
                  testOutput.ok
                    ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                {testOutput.error
                  ? `ERROR: ${testOutput.error}`
                  : testOutput.replies.length > 0
                  ? testOutput.replies.map((r, i) => `[reply ${i + 1}] ${r}`).join('\n')
                  : '(応答なし)'}
                {testOutput.logs.length > 0 && (
                  <div className="mt-1 opacity-75">
                    {testOutput.logs.map((l, i) => `[log ${i + 1}] ${l}`).join('\n')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {formError && (
        <div className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 px-3 py-2 rounded-xl">
          {formError}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            setIsFormOpen(false);
            setEditingId(null);
          }}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black border-0 cursor-pointer"
        >
          キャンセル
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={() => handleSave(kind)}
          className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer transition"
        >
          {isSaving ? '保存中...' : t('bot.save')}
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Icon name="Bot" size={18} className="text-purple-500 shrink-0" />
              <span>{t('bot.title')}</span>
            </h2>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {t('bot.subtitle')} · {roomName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border-0 cursor-pointer shrink-0"
            aria-label="閉じる"
          >
            <Icon name="X" size={16} />
          </button>
        </div>

        <div className="px-4 sm:px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
          {(
            [
              { id: 'standard', label: t('bot.tab.standard'), icon: 'Sparkles' },
              { id: 'custom', label: t('bot.tab.custom'), icon: 'Sliders' },
              { id: 'self', label: t('bot.tab.self'), icon: 'Terminal' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setIsFormOpen(false);
                setEditingId(null);
              }}
              className={`px-3 py-2 text-xs font-black border-0 border-b-2 cursor-pointer transition flex items-center gap-1.5 bg-transparent ${
                tab === item.id
                  ? 'border-purple-600 text-purple-600 dark:text-purple-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon name={item.icon} size={13} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'standard' && (
            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {t('bot.standard.hint')}
              </p>
              {STANDARD_BOTS.map((std) => {
                const enabled = enabledStandardBots.includes(std.id);
                return (
                  <div
                    key={std.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-lg leading-none">{std.icon}</span>
                        <span className="text-sm font-black text-slate-800 dark:text-slate-100">
                          {t(std.nameKey as TranslationKey)}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">
                        {t(std.descKey as TranslationKey)}
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {std.commands.map((cmd) => (
                          <code
                            key={cmd}
                            className="px-2 py-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200"
                          >
                            {cmd}
                          </code>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleStandardBot(std.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border-0 cursor-pointer shrink-0 transition ${
                        enabled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'custom' && (isFormOpen ? renderForm('custom') : renderBotList(customList, 'custom'))}
          {tab === 'self' && (isFormOpen ? renderForm('self') : renderBotList(selfList, 'self'))}
        </div>
      </div>
    </div>
  );
}
