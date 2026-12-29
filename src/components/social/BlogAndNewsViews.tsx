import React, { useMemo, useState } from 'react';
import Icon from '../common/Icon';
import PolicyWarningBanner from '../common/PolicyWarningBanner';
import {
  formatDateTimeLocalInput,
  getScheduleQuickPresets,
  parseDateTimeLocalInput,
  type BlogDraftItem,
} from '../../lib/social/draftsAndSchedule';
import {
  DEFAULT_CARD_FRAMES,
  getCardFrameInlineStyle,
  getCurrentWeeklyChallenge,
  getReactionEntries,
  isFrameUnlocked,
  isSpotlightActive,
  resolveCardFrame,
  resolveStickerReactionDisplay,
  type ShopFrameItem,
} from '../../lib/social/creatorEconomy';
import CardFrameDecor from './CardFrameDecor';
import { isUserBlocked, type BlockedUsersMap } from '../../lib/social/blockHelpers';
import {
  canEditBlog,
  getBlogAuthorsList,
  getBlogCollaborators,
  MAX_BLOG_COLLABORATORS,
} from '../../lib/social/collaborativeBlog';
import { useI18n } from '../../lib/i18n/useI18n';
import { isBetaFeatureEnabled } from '../../lib/constants/appVersion';

export interface BlogWriteViewProps {
  styles: any;
  theme?: string;
  blogTitleInput: string;
  setBlogTitleInput: (v: string) => void;
  blogListInput: string;
  setBlogListInput: (v: string) => void;
  blogContentInput: string;
  setBlogContentInput: (v: string) => void;
  handleBlogSubmit: () => void;
  blogDrafts: BlogDraftItem[];
  editingDraftId: string | null;
  onSaveDraft: () => void;
  onLoadDraft: (draft: BlogDraftItem) => void;
  onDeleteDraft: (draftId: string) => void;
  onClearComposer: () => void;
  hasAutosaveDraft?: boolean;
  onRestoreAutosave?: () => void;
  onDiscardAutosave?: () => void;
  onScheduleBlog: (scheduledAt: number) => void;
  pendingBlogScheduleCount?: number;
  onOpenScheduledModal?: () => void;
  shopFrames?: ShopFrameItem[];
  loginUser?: any;
  blogFrameId?: string | null;
  setBlogFrameId?: (id: string | null) => void;
  blogChallengeTag?: string | null;
  setBlogChallengeTag?: (tag: string | null) => void;
  blogIsCollaborative?: boolean;
  setBlogIsCollaborative?: (v: boolean) => void;
  blogCollaborators?: string[];
  setBlogCollaborators?: (ids: string[]) => void;
  dbUsers?: Record<string, any>;
  allFriends?: any[];
  blogNotifyRoomId?: string;
  setBlogNotifyRoomId?: (v: string) => void;
  notifyRoomOptions?: Array<{ id: string; label: string; group: string }>;
}

export const BlogWriteView: React.FC<BlogWriteViewProps> = ({
  styles,
  theme,
  blogTitleInput,
  setBlogTitleInput,
  blogListInput,
  setBlogListInput,
  blogContentInput,
  setBlogContentInput,
  handleBlogSubmit,
  blogDrafts,
  editingDraftId,
  onSaveDraft,
  onLoadDraft,
  onDeleteDraft,
  onClearComposer,
  hasAutosaveDraft,
  onRestoreAutosave,
  onDiscardAutosave,
  onScheduleBlog,
  pendingBlogScheduleCount = 0,
  onOpenScheduledModal,
  shopFrames = [],
  loginUser,
  blogFrameId = null,
  setBlogFrameId,
  blogChallengeTag = null,
  setBlogChallengeTag,
  blogIsCollaborative = false,
  setBlogIsCollaborative,
  blogCollaborators = [],
  setBlogCollaborators,
  dbUsers = {},
  allFriends = [],
  blogNotifyRoomId = '',
  setBlogNotifyRoomId,
  notifyRoomOptions = [],
}) => {
  const { t, locale } = useI18n();
  const [showDraftsPanel, setShowDraftsPanel] = useState(false);
  const [collabSearch, setCollabSearch] = useState('');
  const weeklyChallenge = useMemo(() => getCurrentWeeklyChallenge(), []);
  const unlockedFrames = useMemo(() => {
    const map = new Map<string, ShopFrameItem>();
    [...DEFAULT_CARD_FRAMES, ...shopFrames].forEach((f) => {
      if (f?.id && isFrameUnlocked(loginUser, f.id, f.price)) map.set(f.id, f);
    });
    return Array.from(map.values());
  }, [shopFrames, loginUser]);
  const composerFrameStyle = useMemo(
    () => getCardFrameInlineStyle(blogFrameId, shopFrames, theme || 'light'),
    [blogFrameId, shopFrames, theme]
  );
  const friendIds = useMemo(() => {
    const myId = loginUser?.id;
    if (!myId) return [];
    const set = new Set<string>(
      Array.isArray(dbUsers?.[myId]?.friends) ? dbUsers[myId].friends : []
    );
    (allFriends || []).forEach((f: any) => {
      if (f?.user === myId && f?.friend) set.add(f.friend);
      if (f?.friend === myId && f?.user) set.add(f.user);
    });
    return Array.from(set).filter((id) => id && id !== myId && Boolean(dbUsers?.[id]));
  }, [dbUsers, allFriends, loginUser?.id]);
  const collabCandidates = useMemo(() => {
    const q = collabSearch.trim().toLowerCase();
    const pool = Object.values(dbUsers || {})
      .filter((u: any) => u?.id && u.id !== loginUser?.id && !blogCollaborators.includes(u.id))
      .map((u: any) => ({ id: String(u.id), name: String(u.name || '') }));
    if (q) {
      return pool
        .filter((u) => u.id.toLowerCase().includes(q) || u.name.toLowerCase().includes(q))
        .slice(0, 8);
    }
    return friendIds
      .filter((id) => !blogCollaborators.includes(id))
      .slice(0, 8)
      .map((id) => ({ id, name: String(dbUsers?.[id]?.name || '') }));
  }, [dbUsers, loginUser?.id, collabSearch, blogCollaborators, friendIds]);
  const [isScheduleMode, setIsScheduleMode] = useState(false);
  const [scheduleInput, setScheduleInput] = useState(() =>
    formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000)
  );
  const presets = useMemo(() => getScheduleQuickPresets(), [isScheduleMode]);
  const parsedScheduleAt = parseDateTimeLocalInput(scheduleInput);
  const isScheduleValid = Boolean(parsedScheduleAt && parsedScheduleAt > Date.now() + 15000);
  const isOverLimit = blogContentInput.length > 30000;
  const hasContent = Boolean(blogTitleInput.trim() || blogContentInput.trim());

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-xl font-black flex items-center gap-2">
            <Icon name="Edit3" /> {t('blog.writeTitle')}
            {editingDraftId && (
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500">
                {t('blog.editingDraft')}
              </span>
            )}
          </h2>
          <div className="flex items-center gap-2">
            {pendingBlogScheduleCount > 0 && onOpenScheduledModal && (
              <button
                type="button"
                onClick={onOpenScheduledModal}
                className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-xs font-black flex items-center gap-1.5 border-0 cursor-pointer transition"
              >
                <Icon name="Clock" size={13} />
                {t('blog.scheduledList', { count: pendingBlogScheduleCount })}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDraftsPanel((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border cursor-pointer transition ${
                showDraftsPanel
                  ? 'bg-purple-600 text-white border-purple-600'
                  : `${styles.bgCard} ${styles.borderMain} hover:border-purple-400`
              }`}
            >
              <Icon name="FileText" size={13} />
              {t('blog.draftsCount', { count: blogDrafts.length })}
            </button>
          </div>
        </div>

        {hasAutosaveDraft && !hasContent && onRestoreAutosave && (
          <div className="p-3.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 flex items-center justify-between gap-3 flex-wrap">
            <div className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <Icon name="RefreshCw" size={14} />
              {t('blog.autosaveFound')}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRestoreAutosave}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black border-0 cursor-pointer transition"
              >
                {t('blog.restoreBtn')}
              </button>
              {onDiscardAutosave && (
                <button
                  type="button"
                  onClick={onDiscardAutosave}
                  className="px-2.5 py-1.5 rounded-xl bg-transparent hover:bg-black/10 dark:hover:bg-white/10 text-[11px] font-bold text-slate-500 border-0 cursor-pointer"
                >
                  {t('blog.discardBtn')}
                </button>
              )}
            </div>
          </div>
        )}

        {showDraftsPanel && (
          <div className={`${styles.bgCard} p-4 rounded-3xl border ${styles.borderMain} space-y-2.5 animate-fadeIn`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                <Icon name="FileText" size={14} /> {t('blog.savedDraftsTitle')}
              </span>
              <button
                type="button"
                onClick={() => setShowDraftsPanel(false)}
                className="p-1 text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
              >
                <Icon name="X" size={14} />
              </button>
            </div>
            {blogDrafts.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 font-bold">
                {t('blog.noSavedDrafts')}
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {blogDrafts.map((draft) => {
                  const isEditing = editingDraftId === draft.id;
                  return (
                    <div
                      key={draft.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                        isEditing
                          ? 'border-purple-500 bg-purple-500/10'
                          : `${styles.borderMain} ${styles.bgInput}`
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-xs truncate">
                            {draft.title.trim() || t('blog.untitledDraft')}
                          </span>
                          {draft.listName && (
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-500 shrink-0">
                              {draft.listName}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {draft.content.trim() || t('blog.noBody')}
                        </p>
                        <div className="text-[9px] text-slate-400 font-mono mt-1">
                          {t('blog.updatedLabel', { date: new Date(draft.updatedAt).toLocaleString(locale), chars: draft.content.length.toLocaleString(locale) })}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadDraft(draft);
                            setShowDraftsPanel(false);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black border-0 cursor-pointer transition"
                        >
                          {t('common.open')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDraft(draft.id)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 bg-transparent border-0 cursor-pointer transition"
                          title={t('blog.deleteDraftTitle')}
                        >
                          <Icon name="Trash2" size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div
          className={`${styles.bgCard} p-5 sm:p-6 rounded-3xl border ${styles.borderMain} space-y-4 transition-all`}
          style={composerFrameStyle}
        >
          <input
            value={blogTitleInput}
            onChange={(e) => setBlogTitleInput(e.target.value)}
            placeholder={t('blog.titlePlaceholder')}
            maxLength={120}
            className={`w-full p-4 text-lg font-bold rounded-2xl ${styles.bgInput} outline-none border focus:border-purple-500`}
          />
          <input
            value={blogListInput}
            onChange={(e) => setBlogListInput(e.target.value)}
            placeholder={t('blog.listPlaceholder')}
            maxLength={64}
            className={`w-full p-3 text-sm font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-purple-500`}
          />
          <div className="relative">
            <textarea
              value={blogContentInput}
              onChange={(e) => setBlogContentInput(e.target.value)}
              placeholder={t('blog.bodyPlaceholder')}
              className={`w-full p-4 min-h-[340px] text-sm leading-relaxed rounded-2xl ${styles.bgInput} outline-none border focus:border-purple-500 resize-none font-medium`}
            />
            <div className={`absolute bottom-3 right-4 text-[10px] font-mono ${isOverLimit ? 'text-red-500' : 'text-slate-400'}`}>
              {blogContentInput.length.toLocaleString()} / 30,000
            </div>
          </div>

          <PolicyWarningBanner
            text={`${blogTitleInput}\n${blogContentInput}`}
            options={{ context: 'blog' }}
          />

          {(setBlogFrameId || setBlogChallengeTag) && (
            <div className={`p-3.5 rounded-2xl border ${styles.borderMain} ${theme === 'dark' ? 'bg-slate-900/50' : 'bg-slate-50'} space-y-2.5`}>
              {setBlogChallengeTag && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className={`text-[11px] font-bold ${styles.textMuted}`}>{t('blog.weeklyTopicJoin')}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setBlogChallengeTag(
                        blogChallengeTag === weeklyChallenge.tag ? null : weeklyChallenge.tag
                      )
                    }
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-black border cursor-pointer transition ${
                      blogChallengeTag === weeklyChallenge.tag
                        ? 'bg-purple-600 border-purple-600 text-white'
                        : `${styles.bgCard} ${styles.borderMain} hover:border-purple-500`
                    }`}
                  >
                    #{weeklyChallenge.tag} · {weeklyChallenge.title}
                  </button>
                </div>
              )}
              {setBlogFrameId && (
                <div className="space-y-1.5">
                  <div className={`text-[11px] font-bold ${styles.textMuted}`}>{t('blog.cardFrameLabel')}</div>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => setBlogFrameId(null)}
                      className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer ${
                        !blogFrameId
                          ? 'bg-purple-600 border-purple-600 text-white'
                          : `${styles.bgCard} ${styles.borderMain}`
                      }`}
                    >
                      {t('blog.standardFrame')}
                    </button>
                    {unlockedFrames.map((f) => {
                      const active = blogFrameId === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setBlogFrameId(active ? null : f.id)}
                          className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer flex items-center gap-1 ${
                            active
                              ? 'bg-purple-600 border-purple-600 text-white'
                              : `${styles.bgCard} ${styles.borderMain}`
                          }`}
                        >
                          <span>{f.icon}</span>
                          <span>{f.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {setBlogIsCollaborative && setBlogCollaborators && (
            <div className={`p-3.5 rounded-2xl border ${styles.borderMain} ${theme === 'dark' ? 'bg-slate-900/50' : 'bg-slate-50'} space-y-3`}>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setBlogIsCollaborative(!blogIsCollaborative)}
                  className="flex items-center gap-2 text-xs font-black bg-transparent border-0 cursor-pointer p-0 text-left"
                >
                  <span className={`p-1.5 rounded-lg ${blogIsCollaborative ? 'bg-purple-600 text-white' : 'bg-slate-500/15 text-slate-400'}`}>
                    <Icon name="Users" size={14} />
                  </span>
                  <span>{t('blog.collabToggle')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBlogIsCollaborative(!blogIsCollaborative)}
                  className={`px-3 py-1 rounded-full text-[10px] font-black border-0 cursor-pointer transition ${
                    blogIsCollaborative ? 'bg-purple-600 text-white' : 'bg-slate-500/15 text-slate-400'
                  }`}
                >
                  {blogIsCollaborative ? 'ON' : 'OFF'}
                </button>
              </div>
              {blogIsCollaborative && (
                <div className="space-y-2.5 pt-1 animate-fadeIn">
                  <p className={`text-[11px] ${styles.textMuted}`}>
                    {t('blog.collabHint', { max: MAX_BLOG_COLLABORATORS })}
                  </p>
                  {blogCollaborators.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {blogCollaborators.map((cid) => (
                        <span
                          key={cid}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-purple-600/15 text-purple-600 dark:text-purple-300 text-[11px] font-black"
                        >
                          <span>@{cid}</span>
                          <button
                            type="button"
                            onClick={() => setBlogCollaborators(blogCollaborators.filter((id) => id !== cid))}
                            className="bg-transparent border-0 p-0 text-purple-500 hover:text-rose-500 cursor-pointer"
                            aria-label={t('blog.collabRemove')}
                          >
                            <Icon name="X" size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <input
                    type="search"
                    value={collabSearch}
                    onChange={(e) => setCollabSearch(e.target.value)}
                    placeholder={t('blog.collabSearchPlaceholder')}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-purple-500`}
                  />
                  {collabCandidates.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {collabCandidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          disabled={blogCollaborators.length >= MAX_BLOG_COLLABORATORS}
                          onClick={() => {
                            if (blogCollaborators.includes(cand.id) || blogCollaborators.length >= MAX_BLOG_COLLABORATORS) return;
                            setBlogCollaborators([...blogCollaborators, cand.id]);
                          }}
                          className={`px-2.5 py-1 rounded-xl border ${styles.borderMain} ${styles.bgCard} hover:border-purple-500 text-[11px] font-bold cursor-pointer disabled:opacity-40 flex items-center gap-1`}
                        >
                          <Icon name="Plus" size={11} />
                          <span>@{cand.id}</span>
                          {cand.name && cand.name !== cand.id && (
                            <span className={`text-[10px] ${styles.textMuted} max-w-[72px] truncate`}>({cand.name})</span>
                          )}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className={`text-[10px] ${styles.textMuted}`}>{t('blog.collabNoCandidates')}</p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className={`p-3.5 rounded-2xl border ${styles.borderMain} ${theme === 'dark' ? 'bg-slate-900/50' : 'bg-slate-50'} space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !isScheduleMode;
                  setIsScheduleMode(next);
                  if (next) setScheduleInput(formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000));
                }}
                className="flex items-center gap-2 text-xs font-black bg-transparent border-0 cursor-pointer p-0 text-left"
              >
                <span className={`p-1.5 rounded-lg ${isScheduleMode ? 'bg-sky-500 text-white' : 'bg-slate-500/15 text-slate-400'}`}>
                  <Icon name="Clock" size={14} />
                </span>
                <span>{t('blog.scheduleToggle')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !isScheduleMode;
                  setIsScheduleMode(next);
                  if (next) setScheduleInput(formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000));
                }}
                className={`px-3 py-1 rounded-full text-[10px] font-black border-0 cursor-pointer transition ${
                  isScheduleMode ? 'bg-sky-500 text-white' : 'bg-slate-500/15 text-slate-400'
                }`}
              >
                {isScheduleMode ? 'ON' : 'OFF'}
              </button>
            </div>

            {isScheduleMode && (
              <div className="space-y-2.5 pt-1 animate-fadeIn">
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setScheduleInput(formatDateTimeLocalInput(p.timestamp))}
                      className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-[10px] font-black border-0 cursor-pointer transition"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <input
                  type="datetime-local"
                  value={scheduleInput}
                  min={formatDateTimeLocalInput(Date.now() + 60000)}
                  onChange={(e) => setScheduleInput(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-sky-500`}
                />
                {!isScheduleValid && (
                  <p className="text-[10px] font-bold text-rose-500">
                    {t('blog.scheduleFutureError')}
                  </p>
                )}
              </div>
            )}
          </div>

          {setBlogNotifyRoomId && notifyRoomOptions.length > 0 && (
            <div className={`p-3.5 rounded-2xl border ${styles.borderMain} ${theme === 'dark' ? 'bg-slate-900/50' : 'bg-slate-50'} space-y-2.5`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label
                  htmlFor="blog-notify-room-select"
                  className="flex items-center gap-2 text-xs font-black"
                >
                  <span className={`p-1.5 rounded-lg ${blogNotifyRoomId ? 'bg-indigo-600 text-white' : 'bg-slate-500/15 text-slate-400'}`}>
                    <Icon name="Bell" size={14} />
                  </span>
                  <span>公開時にチャットルームへ自動通知</span>
                </label>
                {blogNotifyRoomId && (
                  <button
                    type="button"
                    onClick={() => setBlogNotifyRoomId('')}
                    className="text-[10px] font-bold text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
                  >
                    通知しない
                  </button>
                )}
              </div>
              <select
                id="blog-notify-room-select"
                value={blogNotifyRoomId}
                onChange={(e) => setBlogNotifyRoomId(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-indigo-500`}
              >
                <option value="">自動通知しない</option>
                {['公開ルーム', 'スレッド', 'プライベートルーム', 'DM'].map((groupName) => {
                  const groupItems = notifyRoomOptions.filter((opt) => opt.group === groupName);
                  if (groupItems.length === 0) return null;
                  return (
                    <optgroup key={groupName} label={groupName}>
                      {groupItems.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              {blogNotifyRoomId && (
                <div className={`rounded-xl border ${styles.borderMain} ${styles.bgCard} overflow-hidden text-xs`}>
                  <div className="h-1 bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500" />
                  <div className="p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-black text-indigo-500">
                      <span>新着ブログ公開カード（プレビュー）</span>
                      <span className={`${styles.textMuted} truncate`}>{blogListInput.trim() || 'ブログ'}</span>
                    </div>
                    <div className="font-black text-xs truncate">
                      {blogTitleInput.trim() || 'タイトルを入力するとここに表示されます'}
                    </div>
                    <div className={`text-[10px] ${styles.textMuted} truncate`}>
                      @{loginUser?.id || 'author'}
                      {blogIsCollaborative && blogCollaborators.length > 0
                        ? ` · 共著 ${blogCollaborators.map((c) => `@${c}`).join(', ')}`
                        : ''}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onSaveDraft}
              disabled={!hasContent || isOverLimit}
              className={`sm:w-44 py-3.5 px-4 rounded-2xl text-xs font-black border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-40`}
            >
              <Icon name="Save" size={15} />
              {editingDraftId ? t('blog.updateDraft') : t('blog.saveDraft')}
            </button>
            {hasContent && (
              <button
                type="button"
                onClick={onClearComposer}
                className="sm:w-auto py-3.5 px-4 rounded-2xl text-xs font-bold text-slate-400 hover:text-rose-500 bg-transparent border border-slate-500/20 cursor-pointer transition"
              >
                {t('blog.resetToNew')}
              </button>
            )}
            {isScheduleMode ? (
              <button
                type="button"
                onClick={() => {
                  if (parsedScheduleAt) onScheduleBlog(parsedScheduleAt);
                }}
                disabled={isOverLimit || !blogTitleInput.trim() || !blogContentInput.trim() || !isScheduleValid}
                className="flex-1 py-3.5 bg-sky-600 hover:bg-sky-700 text-white rounded-2xl font-black shadow-lg shadow-sky-500/20 transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 border-0 cursor-pointer flex items-center justify-center gap-2 text-sm"
              >
                <Icon name="Clock" size={16} />
                {t('blog.submitScheduled')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleBlogSubmit}
                disabled={isOverLimit}
                className="flex-1 py-3.5 bg-purple-600 hover:bg-purple-750 text-white rounded-2xl font-black shadow-lg shadow-purple-500/20 transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 border-0 cursor-pointer text-sm"
              >
                {t('blog.submitPublish')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export interface BlogViewProps {
  theme: string;
  styles: any;
  loginUser: any;
  authUid?: string | null;
  isAdmin: boolean;
  blogs: any[];
  selectedBlog: any;
  setSelectedBlog: (b: any) => void;
  blogTab: 'latest' | 'recommended' | 'lists' | 'collab';
  setBlogTab: (t: 'latest' | 'recommended' | 'lists' | 'collab') => void;
  selectedBlogList: string;
  setSelectedBlogList: (l: string) => void;
  blogSearchQuery: string;
  setBlogSearchQuery: (q: string) => void;
  blogCommentInput: string;
  setBlogCommentInput: (v: string) => void;
  onWriteBlog: () => void;
  openEditBlog: (blog: any) => void;
  handleDeleteBlog: (blogId: string) => void;
  handleLikeBlog: (blogId: string, likes: any) => void;
  handleAddBlogComment: (blogId: string, comments: any[]) => void;
  handleDeleteBlogComment: (blogId: string, comments: any[], commentId: string) => void;
  onShareBlogToTweet: (blog: any) => void;
  renderAvatar: (userId: string, sizeClass: string) => React.ReactNode;
  draftCount?: number;
  scheduledCount?: number;
  onOpenScheduledModal?: () => void;
  shopFrames?: ShopFrameItem[];
  shopStickerPacks?: any[];
  spotlightBoosts?: any[];
  lowDataMode?: boolean;
  onToggleBlogStickerReaction?: (blog: any, reactionKey: string) => void;
  onOpenStickerSheet?: (blog: any) => void;
  onOpenCheerSheet?: (blog: any) => void;
  onFilterByTag?: (tag: string) => void;
  onOpenUserProfile?: (uid: string) => void;
  blockedUsers?: BlockedUsersMap;
  onOpenShareOgp?: (blog: any) => void;
}

export const BlogView: React.FC<BlogViewProps> = ({
  theme,
  styles,
  loginUser,
  authUid = null,
  isAdmin,
  blogs,
  selectedBlog,
  setSelectedBlog,
  blogTab,
  setBlogTab,
  selectedBlogList,
  setSelectedBlogList,
  blogSearchQuery,
  setBlogSearchQuery,
  blogCommentInput,
  setBlogCommentInput,
  onWriteBlog,
  openEditBlog,
  handleDeleteBlog,
  handleLikeBlog,
  handleAddBlogComment,
  handleDeleteBlogComment,
  onShareBlogToTweet,
  renderAvatar,
  draftCount = 0,
  scheduledCount = 0,
  onOpenScheduledModal,
  shopFrames = [],
  shopStickerPacks = [],
  spotlightBoosts = [],
  lowDataMode = false,
  onToggleBlogStickerReaction,
  onOpenStickerSheet,
  onOpenCheerSheet,
  onFilterByTag,
  onOpenUserProfile,
  blockedUsers,
  onOpenShareOgp,
}) => {
  const { t, locale } = useI18n();
  const collaborativeBlogBetaEnabled = isBetaFeatureEnabled('collaborative_blog');
  const visibleBlogs = useMemo(
    () =>
      blogs.filter((b) => {
        if (!b) return false;
        if (!b.isAnonymous && isUserBlocked(blockedUsers, b.u, loginUser?.id)) return false;
        return true;
      }),
    [blogs, blockedUsers, loginUser?.id]
  );

  const uniqueLists = useMemo(
    () => Array.from(new Set(visibleBlogs.map((b) => b.listName).filter(Boolean))),
    [visibleBlogs]
  );

  const liveSelectedBlog = useMemo(() => {
    if (!selectedBlog) return null;
    const found = visibleBlogs.find((b) => b.id === selectedBlog.id);
    if (found) return found;
    if (!selectedBlog.isAnonymous && isUserBlocked(blockedUsers, selectedBlog.u, loginUser?.id)) return null;
    return selectedBlog;
  }, [visibleBlogs, selectedBlog, blockedUsers, loginUser?.id]);

  const activeBlogSpotlight = useMemo(() => {
    const active = spotlightBoosts
      .filter((b) => b?.targetType === 'blog' && isSpotlightActive(b))
      .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0));
    if (active.length === 0) return null;
    const spot = active[0];
    const matched = visibleBlogs.find((bl) => bl.id === spot.targetId);
    return matched ? { spot, blog: matched } : null;
  }, [spotlightBoosts, visibleBlogs]);

  const filteredBlogs = useMemo(() => {
    let list = [...visibleBlogs];
    const q = blogSearchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          b.content.toLowerCase().includes(q) ||
          (b.challengeTag && String(b.challengeTag).toLowerCase().includes(q)) ||
          getBlogAuthorsList(b).some((authorId) => authorId.toLowerCase().includes(q))
      );
    }
    if (selectedBlogList) {
      list = list.filter((b) => b.listName === selectedBlogList);
    }
    if (collaborativeBlogBetaEnabled && blogTab === 'collab') {
      list = list.filter((b) => Boolean(b.isCollaborative));
    }
    if (blogTab === 'recommended') {
      list.sort(
        (a, b) =>
          Object.keys(b.likes || {}).length * 2 +
          Number(b.cheerTotal || 0) -
          (Object.keys(a.likes || {}).length * 2 + Number(a.cheerTotal || 0))
      );
    }
    return list;
  }, [visibleBlogs, blogSearchQuery, selectedBlogList, blogTab, collaborativeBlogBetaEnabled]);

  const renderStickerStrip = (blog: any, compact: boolean) => {
    const entries = getReactionEntries(blog.stickerReactions);
    const maxCount = compact ? 4 : 12;
    const visible = entries.slice(0, maxCount);
    if (visible.length === 0 && !onOpenStickerSheet) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        {visible.map(({ key, users, count }) => {
          const disp = resolveStickerReactionDisplay(key, shopStickerPacks);
          const reacted = Boolean(loginUser?.id && users.includes(loginUser.id));
          return (
            <button
              key={key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleBlogStickerReaction?.(blog, key);
              }}
              className={`min-h-[30px] px-2 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer transition tabular-nums ${
                reacted
                  ? 'border-purple-500 bg-purple-500/15 text-purple-600 dark:text-purple-300'
                  : `${styles.bgCardInner} ${styles.borderMain} hover:border-purple-400`
              }`}
              title={disp.packName || t('blog.stickerReactionTitle')}
            >
              {disp.imageUrl && !lowDataMode ? (
                <img src={disp.imageUrl} alt="" className="w-4 h-4 object-contain rounded" loading="lazy" />
              ) : (
                <span>{disp.textLabel}</span>
              )}
              <span>{count}</span>
            </button>
          );
        })}
        {onOpenStickerSheet && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenStickerSheet(blog);
            }}
            className={`min-h-[30px] px-2.5 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-500 text-[11px] font-bold cursor-pointer flex items-center gap-1 ${styles.textMuted}`}
          >
            <Icon name="Smile" size={13} /> {t('blog.stickerBtn')}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {liveSelectedBlog ? (
          <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
            <button
              onClick={() => setSelectedBlog(null)}
              className="min-h-[40px] flex items-center gap-1.5 text-xs font-black text-purple-600 hover:opacity-70 bg-transparent border-0 cursor-pointer"
            >
              <Icon name="ArrowLeft" size={14} /> {t('blog.backToList')}
            </button>
            <div
              className={`${styles.bgCard} relative overflow-hidden p-6 sm:p-8 rounded-3xl border ${styles.borderMain} shadow-sm space-y-6`}
              style={getCardFrameInlineStyle(liveSelectedBlog.frameId, shopFrames, theme)}
            >
              <CardFrameDecor frame={resolveCardFrame(liveSelectedBlog.frameId, shopFrames)} theme={theme} />
              <div className="relative z-10 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {liveSelectedBlog.listName && (
                    <span className="text-[11px] font-black text-purple-600 dark:text-purple-300">
                      {t('blog.listLabel', { name: liveSelectedBlog.listName })}
                    </span>
                  )}
                  {liveSelectedBlog.isCollaborative && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[10px] font-black">
                      <Icon name="Users" size={11} />
                      {t('blog.collabBadge')}
                    </span>
                  )}
                  {liveSelectedBlog.challengeTag && (
                    <button
                      type="button"
                      onClick={() => onFilterByTag?.(liveSelectedBlog.challengeTag)}
                      className="text-[11px] font-black text-amber-600 dark:text-amber-300 bg-transparent border-0 p-0 cursor-pointer hover:underline"
                    >
                      #{liveSelectedBlog.challengeTag}
                    </button>
                  )}
                </div>
                <h1 className="text-2xl sm:text-3xl font-black leading-tight">{liveSelectedBlog.title}</h1>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 font-bold">
                    {getBlogAuthorsList(liveSelectedBlog).map((authorId, idx) => (
                      <button
                        key={authorId}
                        type="button"
                        onClick={() => onOpenUserProfile?.(authorId)}
                        className="flex items-center gap-1.5 text-xs text-slate-500 font-bold bg-transparent border-0 p-0 cursor-pointer hover:text-purple-500"
                      >
                        {renderAvatar(authorId, 'w-6 h-6 text-[8px]')}
                        <span>@{authorId}</span>
                        {idx === 0 && liveSelectedBlog.isCollaborative && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-500/10 text-slate-500">{t('blog.collabOwnerTag')}</span>
                        )}
                      </button>
                    ))}
                    <span>•</span>
                    <span>{new Date(liveSelectedBlog.time).toLocaleString(locale)}</span>
                    {liveSelectedBlog.editedAt && liveSelectedBlog.lastEditedBy && (
                      <span className="text-[10px] text-slate-400">
                        ({t('blog.collabLastEditedBy', { editor: liveSelectedBlog.lastEditedBy })})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {loginUser && (collaborativeBlogBetaEnabled ? canEditBlog(liveSelectedBlog, loginUser.id, authUid, isAdmin) : (loginUser.id === liveSelectedBlog.u || isAdmin)) && (
                      <button onClick={() => openEditBlog(liveSelectedBlog)} className="px-3 py-1.5 bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-600 hover:text-white rounded-xl text-[11px] font-black transition border-0 cursor-pointer" title={t('blog.editTitle')}>{t('blog.editBtn')}</button>
                    )}
                    {((loginUser && loginUser.id === liveSelectedBlog.u) || isAdmin) && (
                      <button onClick={() => handleDeleteBlog(liveSelectedBlog.id)} className="px-3 py-1.5 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white rounded-xl text-[11px] font-black transition border-0 cursor-pointer" title={t('blog.deleteTitle')}>{t('blog.deleteBtn')}</button>
                    )}
                  </div>
                </div>
              </div>
              <div className="relative z-10 h-[1px] bg-slate-200/70 dark:bg-slate-800" />
              <div className="relative z-10 text-sm leading-8 whitespace-pre-wrap font-medium">
                {liveSelectedBlog.content}
              </div>

              {renderStickerStrip(liveSelectedBlog, false)}

              <div className={`relative z-10 flex items-center justify-between gap-3 flex-wrap ${styles.textMuted} pt-5 border-t ${styles.borderMain} mt-1 text-xs font-semibold`}>
                <div className="flex items-center gap-5 flex-wrap">
                  <button
                    onClick={() => handleLikeBlog(liveSelectedBlog.id, liveSelectedBlog.likes)}
                    className={`min-h-[36px] flex items-center gap-1.5 transition-colors hover:text-pink-400 bg-transparent py-1 border-0 cursor-pointer ${liveSelectedBlog.likes && loginUser && liveSelectedBlog.likes[loginUser.id] ? 'text-pink-500' : ''}`}
                  >
                    <Icon name="Heart" size={15} className={liveSelectedBlog.likes && loginUser && liveSelectedBlog.likes[loginUser.id] ? 'fill-current' : ''} /> {t('blog.likeBtn')} <span className="tabular-nums">{Object.keys(liveSelectedBlog.likes || {}).length}</span>
                  </button>
                  <span className="flex items-center gap-1.5 py-1 tabular-nums">
                    <Icon name="MessageSquare" size={15} /> {t('blog.commentCountLabel', { count: liveSelectedBlog.comments?.length || 0 })}
                  </span>
                  <button onClick={() => onShareBlogToTweet(liveSelectedBlog)} className="min-h-[36px] flex items-center gap-1.5 transition-colors hover:text-emerald-500 bg-transparent py-1 border-0 cursor-pointer">
                    <Icon name="Repeat" size={15} /> {t('blog.shareBtn')}
                  </button>
                  {onOpenShareOgp && (
                    <button
                      type="button"
                      onClick={() => onOpenShareOgp(liveSelectedBlog)}
                      className="min-h-[36px] flex items-center gap-1.5 px-2.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 font-black transition-colors border-0 cursor-pointer"
                    >
                      <Icon name="Share2" size={14} /> OGP / MD
                    </button>
                  )}
                </div>
                {onOpenCheerSheet && (
                  <button
                    type="button"
                    onClick={() => onOpenCheerSheet(liveSelectedBlog)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-black border-0 cursor-pointer flex items-center gap-1.5 tabular-nums"
                  >
                    <Icon name="Coins" size={14} />
                    <span>{t('blog.cheerBtn')}{(liveSelectedBlog.cheerTotal || 0) > 0 ? ` (${liveSelectedBlog.cheerTotal})` : ''}</span>
                  </button>
                )}
              </div>

              <div className="relative z-10 space-y-4 pt-6 border-t border-slate-100 dark:border-slate-800">
                {(() => {
                  const visibleComments = (liveSelectedBlog.comments || []).filter(
                    (c: any) => !(!c?.isAnonymous && isUserBlocked(blockedUsers, c?.u, loginUser?.id))
                  );
                  return (
                    <>
                      <h3 className="font-black text-sm">{t('blog.commentsHeading', { count: visibleComments.length })}</h3>
                      <div className="space-y-3">
                        {visibleComments.map((c: any) => (
                          <div key={c.id} className="flex gap-3 text-sm group/blogcomment">
                            {renderAvatar(c.u, 'w-8 h-8')}
                            <div className="flex-1 flex gap-2 items-start">
                              <div className={`p-3 rounded-2xl ${styles.bgInput} inline-block`}>
                                <div className="font-bold text-[10px] text-slate-500 mb-1 flex items-center gap-2">
                                  <span>@{c.u}</span>
                                  {c.time && <span className="text-[9px] text-slate-400 font-normal">{new Date(c.time).toLocaleString(locale)}</span>}
                                </div>
                                <div className="font-medium whitespace-pre-wrap">{c.text}</div>
                              </div>
                              {(loginUser?.id === c.u || loginUser?.id === liveSelectedBlog.u || isAdmin) && (
                                <button onClick={() => handleDeleteBlogComment(liveSelectedBlog.id, liveSelectedBlog.comments, c.id)} className="p-1.5 text-slate-400 hover:text-rose-500 opacity-0 group-hover/blogcomment:opacity-100 transition-opacity bg-transparent border-0 cursor-pointer" title={t('blog.deleteCommentTitle')}>
                                  <Icon name="Trash2" size={14} />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  );
                })()}
                {loginUser && (
                  <div className="flex gap-2 mt-4">
                    <input value={blogCommentInput} onChange={(e) => setBlogCommentInput(e.target.value)} placeholder={t('blog.addCommentPlaceholder')} className={`flex-1 p-3 text-xs rounded-xl ${styles.bgInput} outline-none border focus:border-purple-500`} />
                    <button onClick={() => handleAddBlogComment(liveSelectedBlog.id, liveSelectedBlog.comments)} className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black">{t('blog.sendBtn')}</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-xl font-black flex items-center gap-2"><Icon name="BookOpen" /> {t('blog.hubTitle')}</h2>
              <div className="flex items-center gap-2">
                {scheduledCount > 0 && onOpenScheduledModal && (
                  <button
                    type="button"
                    onClick={onOpenScheduledModal}
                    className="px-3 py-2 bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 rounded-xl text-xs font-black flex items-center gap-1.5 border-0 cursor-pointer transition"
                  >
                    <Icon name="Clock" size={14} />
                    {t('blog.scheduledShort', { count: scheduledCount })}
                  </button>
                )}
                {draftCount > 0 && (
                  <button
                    type="button"
                    onClick={onWriteBlog}
                    className="px-3 py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 rounded-xl text-xs font-black flex items-center gap-1.5 border-0 cursor-pointer transition"
                  >
                    <Icon name="FileText" size={14} />
                    {t('blog.draftsCount', { count: draftCount })}
                  </button>
                )}
                <button onClick={onWriteBlog} className="p-2.5 bg-purple-600/10 text-purple-600 rounded-xl hover:bg-purple-600/20 transition-colors border-0 cursor-pointer flex items-center gap-1.5 text-xs font-black">
                  <Icon name="Edit3" size={18} />
                  <span className="hidden sm:inline">{t('blog.hubTitle')}</span>
                </button>
              </div>
            </div>

            {activeBlogSpotlight && (
              <div
                onClick={() => setSelectedBlog(activeBlogSpotlight.blog)}
                className={`${styles.bgCard} relative overflow-hidden border border-purple-500/40 rounded-2xl p-4 cursor-pointer transition hover:shadow-md flex items-center justify-between gap-3`}
                style={getCardFrameInlineStyle(activeBlogSpotlight.blog.frameId, shopFrames, theme)}
              >
                <CardFrameDecor frame={resolveCardFrame(activeBlogSpotlight.blog.frameId, shopFrames)} theme={theme} compact />
                <div className="relative z-10 min-w-0 flex-1">
                  <div className="text-[11px] font-black text-purple-600 dark:text-purple-300 flex items-center gap-1 mb-0.5">
                    <Icon name="Sparkles" size={13} /> {t('blog.spotlightArticle', { sponsor: activeBlogSpotlight.spot.sponsorId })}
                  </div>
                  <div className="font-black text-sm truncate">{activeBlogSpotlight.blog.title}</div>
                  <div className={`text-[11px] ${styles.textMuted} truncate`}>@{activeBlogSpotlight.blog.u}</div>
                </div>
                <Icon name="ChevronRight" size={16} className="text-purple-500 shrink-0" />
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-4">
              <div className="flex p-1 bg-slate-100 dark:bg-slate-800/50 rounded-xl overflow-x-auto no-scrollbar">
                {[
                  { id: 'latest', label: t('blog.tabLatest') },
                  { id: 'recommended', label: t('blog.tabRecommended') },
                  ...(collaborativeBlogBetaEnabled ? [{ id: 'collab', label: t('blog.tabCollab') }] : []),
                  { id: 'lists', label: t('blog.tabLists') }
                ].map((tabItem) => (
                  <button key={tabItem.id} onClick={() => { setBlogTab(tabItem.id as any); setSelectedBlogList(''); }} className={`px-3.5 py-2 text-xs font-black rounded-lg transition whitespace-nowrap ${blogTab === tabItem.id ? 'bg-white dark:bg-slate-700 shadow-sm text-purple-600 dark:text-purple-400' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
                    {tabItem.label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1">
                <Icon name="Search" size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={blogSearchQuery} onChange={(e) => setBlogSearchQuery(e.target.value)} placeholder={t('blog.searchPlaceholder')} className={`w-full pl-9 pr-4 py-2.5 text-xs font-bold rounded-xl ${styles.bgInput} border focus:border-purple-500 outline-none`} />
              </div>
            </div>

            {blogTab === 'lists' && !selectedBlogList ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {uniqueLists.map((listName: any) => (
                  <div key={listName} onClick={() => setSelectedBlogList(listName)} className={`${styles.bgCard} p-5 rounded-2xl border ${styles.borderMain} hover:border-purple-400 cursor-pointer transition-all flex items-center justify-between group`}>
                    <div className="font-black text-sm group-hover:text-purple-600 transition-colors flex items-center gap-2"><Icon name="List" size={16} /> {listName}</div>
                    <div className="text-[10px] text-slate-500 font-bold bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-full">{t('blog.itemCount', { count: visibleBlogs.filter((b) => b.listName === listName).length })}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {selectedBlogList && (
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <h3 className="font-black text-sm text-purple-600">{t('blog.listLabel', { name: selectedBlogList })}</h3>
                    <button onClick={() => setSelectedBlogList('')} className="text-[10px] text-slate-500 font-bold hover:text-slate-700 bg-transparent border-0 cursor-pointer">{t('blog.backToLists')}</button>
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  {filteredBlogs.length === 0 ? (
                    <div className="sm:col-span-2 py-20 text-center text-slate-400 font-black text-sm">{t('blog.noBlogs')}</div>
                  ) : (
                    filteredBlogs.map((blog) => (
                      <div
                        key={blog.id}
                        onClick={() => setSelectedBlog(blog)}
                        className={`${styles.bgCard} relative overflow-hidden p-5 rounded-2xl border ${styles.borderMain} hover:border-purple-400 cursor-pointer transition-all hover:shadow-lg group flex flex-col`}
                        style={getCardFrameInlineStyle(blog.frameId, shopFrames, theme)}
                      >
                        <CardFrameDecor frame={resolveCardFrame(blog.frameId, shopFrames)} theme={theme} compact />
                        <div className="relative z-10 flex items-center gap-2 flex-wrap mb-1">
                          {blog.listName && <span className="text-[10px] font-black text-purple-500">{blog.listName}</span>}
                          {blog.isCollaborative && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[9px] font-black">
                              <Icon name="Users" size={10} />
                              {t('blog.collabCardTag', { count: getBlogCollaborators(blog).length + 1 })}
                            </span>
                          )}
                          {blog.challengeTag && <span className="text-[10px] font-black text-amber-500">#{blog.challengeTag}</span>}
                        </div>
                        <h3 className="relative z-10 font-black text-sm mb-3 line-clamp-2 group-hover:text-purple-600 transition-colors">{blog.title}</h3>
                        <div className="relative z-10 flex items-center justify-between mt-auto pt-2 gap-2">
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-bold min-w-0">
                            <div className="flex -space-x-1.5 shrink-0">
                              {getBlogAuthorsList(blog).slice(0, 3).map((aid) => (
                                <span key={aid} className="ring-1 ring-white dark:ring-slate-900 rounded-full">
                                  {renderAvatar(aid, 'w-5 h-5 text-[7px]')}
                                </span>
                              ))}
                            </div>
                            <span className="truncate">
                              @{blog.u}
                              {getBlogCollaborators(blog).length > 0 && ` +${getBlogCollaborators(blog).length}`}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-[9px] text-slate-400 font-mono">{new Date(blog.time).toLocaleDateString(locale)}</span>
                          </div>
                        </div>
                        {renderStickerStrip(blog, true)}
                        <div className={`relative z-10 flex items-center justify-between gap-2 ${styles.textMuted} pt-3 border-t ${styles.borderMain} mt-3 text-xs font-semibold`}>
                          <div className="flex items-center gap-4">
                            <button onClick={(e) => { e.stopPropagation(); handleLikeBlog(blog.id, blog.likes); }} className={`flex items-center gap-1 transition-colors hover:text-pink-400 bg-transparent py-1 border-0 cursor-pointer ${blog.likes && loginUser && blog.likes[loginUser.id] ? 'text-pink-500' : ''}`}>
                              <Icon name="Heart" size={14} className={blog.likes && loginUser && blog.likes[loginUser.id] ? 'fill-current' : ''} /> {(Object.keys(blog.likes || {}).length || 0) > 0 && <span className="tabular-nums">{Object.keys(blog.likes).length}</span>}
                            </button>
                            <span className="flex items-center gap-1 py-1 tabular-nums">
                              <Icon name="MessageSquare" size={14} /> {(blog.comments?.length || 0) > 0 && <span>{blog.comments.length}</span>}
                            </span>
                            <button onClick={(e) => { e.stopPropagation(); onShareBlogToTweet(blog); }} className="flex items-center gap-1 transition-colors hover:text-emerald-500 bg-transparent py-1 border-0 cursor-pointer">
                              <Icon name="Repeat" size={14} />
                            </button>
                            {onOpenShareOgp && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenShareOgp(blog);
                                }}
                                className="flex items-center gap-1 transition-colors hover:text-indigo-500 bg-transparent py-1 border-0 cursor-pointer"
                                title="OGP画像・Markdown出力・共有"
                                aria-label="OGP画像・Markdown出力・共有"
                              >
                                <Icon name="Share2" size={14} />
                              </button>
                            )}
                          </div>
                          {onOpenCheerSheet && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenCheerSheet(blog);
                              }}
                              className="flex items-center gap-1 text-amber-500 hover:text-amber-600 bg-transparent py-1 border-0 cursor-pointer font-black tabular-nums"
                              title={t('blog.cheerTitle')}
                            >
                              <Icon name="Coins" size={14} />
                              {(blog.cheerTotal || 0) > 0 && <span>{blog.cheerTotal}</span>}
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export interface NewsViewProps {
  styles: any;
  isAdmin: boolean;
  newsList: any[];
  deletedDocIds: string[];
  onOpenAdminSettings: () => void;
  onConfirmDeleteNews: (news: any) => void;
  renderTextWithLinksAndTags: (text: string) => React.ReactNode;
}

export const NewsView: React.FC<NewsViewProps> = ({
  styles,
  isAdmin,
  newsList,
  deletedDocIds,
  onOpenAdminSettings,
  onConfirmDeleteNews,
  renderTextWithLinksAndTags,
}) => {
  const { t, locale } = useI18n();
  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn p-4 md:p-6 pb-0 md:pb-0 w-full relative min-h-0">
      <div className="max-w-3xl mx-auto w-full flex-1 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between mb-4 shrink-0">
          <h3 className="text-base font-black flex items-center gap-2 text-purple-600 dark:text-purple-400">
            <Icon name="Megaphone" size={20} /> {t('news.title')}
          </h3>
          {isAdmin && (
            <button onClick={onOpenAdminSettings} className="text-xs bg-purple-600 hover:bg-purple-750 text-white font-extrabold px-3 py-1.5 rounded-xl shadow flex items-center gap-1 select-none">
              <Icon name="Plus" size={12} /> {t('news.manageBtn')}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {newsList.filter((n: any) => !deletedDocIds.includes(n.id)).length === 0 ? (
            <div className="text-center py-20 text-slate-400 text-xs">{t('news.empty')}</div>
          ) : (
            newsList.filter((n: any) => !deletedDocIds.includes(n.id)).map((news: any) => (
              <div key={news.id} className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 shadow-sm transition hover:shadow-md animate-fadeIn relative`}>
                {isAdmin && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onConfirmDeleteNews(news);
                    }}
                    className="absolute top-4 right-4 text-slate-400 hover:text-red-500 bg-transparent p-1"
                  >
                    <Icon name="Trash2" size={14} />
                  </button>
                )}
                <div className="flex items-center gap-2 mb-2 select-none">
                  <span className="text-[9px] font-black text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full uppercase tracking-wider">{t('news.officialBadge')}</span>
                  <span className={`text-[10px] ${styles.textMuted}`}>{new Date(news.time).toLocaleString(locale)}</span>
                </div>
                <h4 className="font-extrabold text-sm md:text-base mb-2 select-text">{news.title}</h4>
                <p className="text-xs md:text-sm whitespace-pre-wrap leading-relaxed select-text text-slate-700 dark:text-slate-300">
                  {renderTextWithLinksAndTags(news.content)}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
