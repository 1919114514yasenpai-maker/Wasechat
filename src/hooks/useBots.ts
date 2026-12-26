import { useCallback, useEffect, useRef, useState } from 'react';
import { fb } from '../firebase/firebase';
import { getColRef, getDocRef } from '../lib/firebase/refs';
import {
  DEFAULT_ENABLED_STANDARD_BOTS,
  evaluateCustomBot,
  formatBotReplyText,
  getBotRoomType,
  isBotActiveForRoom,
  isBotEligibleRoom,
  loadEnabledStandardBots,
  MAX_BOT_CODE_LENGTH,
  MAX_BOT_DESC_LENGTH,
  MAX_BOT_ICON_LENGTH,
  MAX_BOT_NAME_LENGTH,
  MAX_BOT_RULES,
  MAX_BOT_STATE_LENGTH,
  runStandardBotCommand,
  saveEnabledStandardBots,
  type BotRecord,
  type BotReply,
  type BotTriggerType,
  type StandardBotId,
} from '../lib/bots/botEngine';
import { executeSelfBotInSandbox } from '../lib/bots/selfBotSandbox';
import { compileWaseScript, MAX_COMPILED_CODE_LENGTH } from '../lib/bots/lang';
import { translateWithBotApi } from '../lib/bots/translateApi';

export type SaveBotInput = Omit<BotRecord, 'id' | 'ownerId' | 'ownerUid' | 'createdAt' | 'updatedAt'> & {
  id?: string;
};

interface UseBotsParams {
  isDbReady: boolean;
  currentUserUid: string | null | undefined;
  loginUserId: string | null | undefined;
}

export function useBots({ isDbReady, currentUserUid, loginUserId }: UseBotsParams) {
  const [customBots, setCustomBots] = useState<BotRecord[]>([]);
  const [enabledStandardBots, setEnabledStandardBots] = useState<StandardBotId[]>(
    () => (loginUserId ? loadEnabledStandardBots(loginUserId) : [...DEFAULT_ENABLED_STANDARD_BOTS])
  );
  const [isLoadingBots, setIsLoadingBots] = useState(false);

  const customBotsRef = useRef<BotRecord[]>(customBots);
  customBotsRef.current = customBots;
  const enabledStdRef = useRef<StandardBotId[]>(enabledStandardBots);
  enabledStdRef.current = enabledStandardBots;

  useEffect(() => {
    if (!loginUserId) return;
    setEnabledStandardBots(loadEnabledStandardBots(loginUserId));
  }, [loginUserId]);

  useEffect(() => {
    if (!isDbReady || !currentUserUid || !loginUserId) {
      setCustomBots([]);
      return;
    }
    setIsLoadingBots(true);
    let unsub: (() => void) | null = null;
    try {
      const q = fb.query(
        getColRef('custom_bots'),
        fb.where('ownerUid', '==', currentUserUid)
      );
      unsub = fb.onSnap(
        q,
        (snap: any) => {
          const list: BotRecord[] = [];
          snap.forEach((docSnap: any) => {
            const d = docSnap.data();
            if (d && typeof d.id === 'string') {
              list.push({
                id: d.id,
                ownerId: String(d.ownerId || loginUserId),
                ownerUid: String(d.ownerUid || currentUserUid),
                kind: d.kind === 'self' ? 'self' : 'custom',
                name: String(d.name || 'Bot'),
                icon: String(d.icon || '🤖'),
                description: String(d.description || ''),
                enabled: d.enabled !== false,
                roomScope:
                  d.roomScope === 'dm' || d.roomScope === 'pri' || d.roomScope === 'selected'
                    ? d.roomScope
                    : 'all_private',
                roomIds: Array.isArray(d.roomIds) ? d.roomIds.filter((x: unknown) => typeof x === 'string') : [],
                shareReply: d.shareReply === true,
                prefix: typeof d.prefix === 'string' ? d.prefix : '!',
                rules: Array.isArray(d.rules) ? d.rules : [],
                code: typeof d.code === 'string' ? d.code : '',
                language: d.language === 'wasescript' ? 'wasescript' : 'js',
                stateJson: typeof d.stateJson === 'string' ? d.stateJson : '{}',
                createdAt: Number(d.createdAt || 0),
                updatedAt: Number(d.updatedAt || 0),
              });
            }
          });
          list.sort((a, b) => b.updatedAt - a.updatedAt);
          setCustomBots(list);
          setIsLoadingBots(false);
        },
        () => {
          setIsLoadingBots(false);
        }
      );
    } catch {
      setIsLoadingBots(false);
    }
    return () => {
      if (unsub) unsub();
    };
  }, [isDbReady, currentUserUid, loginUserId]);

  const toggleStandardBot = useCallback(
    (botId: StandardBotId) => {
      setEnabledStandardBots((prev) => {
        const next = prev.includes(botId)
          ? prev.filter((id) => id !== botId)
          : [...prev, botId];
        if (loginUserId) saveEnabledStandardBots(loginUserId, next);
        return next;
      });
    },
    [loginUserId]
  );

  const saveBot = useCallback(
    async (input: SaveBotInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> => {
      if (!isDbReady || !currentUserUid || !loginUserId) {
        return { ok: false, error: 'ログインが必要です' };
      }
      const name = input.name.trim().slice(0, MAX_BOT_NAME_LENGTH);
      if (!name) return { ok: false, error: 'Bot名を入力してください' };
      const icon = (input.icon.trim() || '🤖').slice(0, MAX_BOT_ICON_LENGTH);
      const description = input.description.trim().slice(0, MAX_BOT_DESC_LENGTH);
      const prefix = input.prefix.trim().slice(0, 4);
      const rules = (Array.isArray(input.rules) ? input.rules : [])
        .slice(0, MAX_BOT_RULES)
        .map((r) => {
          const triggerType: BotTriggerType =
            r.triggerType === 'contains' || r.triggerType === 'startsWith' || r.triggerType === 'regex'
              ? r.triggerType
              : 'command';
          return {
            id: String(r.id || `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
            triggerType,
            pattern: String(r.pattern || '').trim().slice(0, 80),
            response: String(r.response || '').trim().slice(0, 400),
          };
        })
        .filter((r) => r.pattern && r.response);
      const code = String(input.code || '').slice(0, MAX_BOT_CODE_LENGTH);
      const stateJson = String(input.stateJson || '{}').slice(0, MAX_BOT_STATE_LENGTH) || '{}';
      const roomIds = (Array.isArray(input.roomIds) ? input.roomIds : [])
        .filter((id) => typeof id === 'string' && isBotEligibleRoom(id))
        .slice(0, 30);

      const now = Date.now();
      const existing = input.id ? customBotsRef.current.find((b) => b.id === input.id) : undefined;
      const botId =
        existing?.id ||
        `bot_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

      const docData: BotRecord = {
        id: botId,
        ownerId: loginUserId,
        ownerUid: currentUserUid,
        kind: input.kind === 'self' ? 'self' : 'custom',
        name,
        icon,
        description,
        enabled: input.enabled !== false,
        roomScope: input.roomScope,
        roomIds,
        shareReply: input.shareReply === true,
        prefix,
        rules,
        code,
        language: input.language === 'wasescript' ? 'wasescript' : 'js',
        stateJson,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      try {
        await fb.setDoc(getDocRef('custom_bots', botId), docData);
        return { ok: true, id: botId };
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Botの保存に失敗しました' };
      }
    },
    [isDbReady, currentUserUid, loginUserId]
  );

  const toggleBotEnabled = useCallback(
    async (botId: string) => {
      const target = customBotsRef.current.find((b) => b.id === botId);
      if (!target || !isDbReady) return;
      try {
        await fb.upd(getDocRef('custom_bots', botId), {
          enabled: !target.enabled,
          updatedAt: Date.now(),
        });
      } catch {
        // ignore transient errors; listener stays authoritative
      }
    },
    [isDbReady]
  );

  const deleteBot = useCallback(
    async (botId: string): Promise<boolean> => {
      if (!isDbReady || !botId) return false;
      try {
        await fb.del(getDocRef('custom_bots', botId));
        return true;
      } catch {
        return false;
      }
    },
    [isDbReady]
  );

  const runBotsForOutgoingMessage = useCallback(
    async (params: {
      roomId: string;
      text: string;
      userId: string;
      isViewOnce?: boolean;
      sendRoomMessage: (formattedText: string) => Promise<void>;
      addLocalBotMessage: (reply: BotReply, formattedText: string) => void;
    }) => {
      const { roomId, text, userId, isViewOnce, sendRoomMessage, addLocalBotMessage } = params;
      if (isViewOnce) return;
      const roomType = getBotRoomType(roomId);
      if (!roomType) return;
      const trimmed = String(text || '').trim();
      if (!trimmed) return;

      const ctx = {
        roomId,
        roomType,
        text: trimmed,
        userId,
        now: new Date(),
      };

      const dispatchReply = async (reply: BotReply) => {
        const formatted = formatBotReplyText(reply.botIcon, reply.botName, reply.text);
        if (reply.shareReply) {
          try {
            await sendRoomMessage(formatted);
          } catch {
            addLocalBotMessage({ ...reply, shareReply: false }, formatted);
          }
        } else {
          addLocalBotMessage(reply, formatted);
        }
      };

      // 1. Standard bots
      const stdReply = await runStandardBotCommand(
        enabledStdRef.current,
        ctx,
        translateWithBotApi
      );
      if (stdReply) {
        await dispatchReply(stdReply);
      }

      // 2. Custom bots & Self-bots owned by current user
      const activeBots = customBotsRef.current.filter((b) => isBotActiveForRoom(b, roomId));
      for (const bot of activeBots) {
        if (bot.kind === 'custom') {
          const replies = evaluateCustomBot(bot, ctx);
          for (const r of replies) {
            await dispatchReply(r);
          }
        } else if (bot.kind === 'self' && bot.code.trim()) {
          let codeToRun = bot.code;
          let maxCodeLength: number | undefined;
          if (bot.language === 'wasescript') {
            const compiled = compileWaseScript(bot.code);
            if (!compiled.ok) {
              const d = compiled.diagnostics[0];
              const text = `コンパイルエラー: ${d.line}行${d.column}列 ${d.message}`;
              addLocalBotMessage(
                { botName: bot.name, botIcon: bot.icon || '⚡', text, shareReply: false, source: 'self' },
                formatBotReplyText(bot.icon || '⚡', bot.name, text)
              );
              continue;
            }
            codeToRun = String(compiled.output);
            maxCodeLength = MAX_COMPILED_CODE_LENGTH;
          }
          const result = await executeSelfBotInSandbox({
            code: codeToRun,
            ctx,
            stateJson: bot.stateJson || '{}',
            timeoutMs: 800,
            maxCodeLength,
          });
          if (result.stateJson !== (bot.stateJson || '{}') && isDbReady) {
            fb.upd(getDocRef('custom_bots', bot.id), {
              stateJson: result.stateJson.slice(0, MAX_BOT_STATE_LENGTH),
              updatedAt: Date.now(),
            }).catch(() => {});
          }
          if (!result.ok && result.error) {
            addLocalBotMessage(
              {
                botName: bot.name,
                botIcon: bot.icon || '⚡',
                text: `実行エラー: ${result.error}`,
                shareReply: false,
                source: 'self',
              },
              formatBotReplyText(bot.icon || '⚡', bot.name, `実行エラー: ${result.error}`)
            );
            continue;
          }
          for (const body of result.replies) {
            await dispatchReply({
              botName: bot.name,
              botIcon: bot.icon || '⚡',
              text: body,
              shareReply: bot.shareReply,
              source: 'self',
            });
          }
        }
      }
    },
    [isDbReady]
  );

  return {
    customBots,
    enabledStandardBots,
    isLoadingBots,
    toggleStandardBot,
    saveBot,
    toggleBotEnabled,
    deleteBot,
    runBotsForOutgoingMessage,
  };
}
