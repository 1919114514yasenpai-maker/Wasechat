import React, { useRef, useState } from 'react';
import Icon from '../../common/Icon';
import OfficialBadge, { isOfficialUserVerified } from '../../common/OfficialBadge';
import { sanitizeImageSrc } from '../../../lib/security/quantumCrypto';
import { type TimelineVisibility } from '../../../lib/social/timelinePrivacyHelpers';
import {
  canManageBlogCollaborators,
  MAX_BLOG_COLLABORATORS,
  normalizeCollaboratorIds,
} from '../../../lib/social/collaborativeBlog';
import { useI18n } from '../../../lib/i18n/useI18n';
import { SpoilerImage } from '../../common/SpoilerContent';
import { parseSpoilerImageText } from '../../../lib/chat/spoiler';
export { ProfileModal } from './ProfileModal';
export { LineContextMenuModal } from './LineContextMenuModal';
interface StoryViewModalProps {
  activeStoryUser: string;
  stories: any[];
  deletedDocIds: string[];
  currentStoryIndex: number;
  setCurrentStoryIndex: React.Dispatch<React.SetStateAction<number>>;
  setActiveStoryUser: (u: string | null) => void;
  setProfileTarget: (u: string | null) => void;
  setIsStoryFormOpen: (open: boolean) => void;
  loginUserId?: string;
  dbUsers: Record<string, any>;
  renderAvatarBox: (userId: string, isAnon?: boolean, sizeClass?: string) => React.ReactNode;
  onDeleteStory: (storyId: string, remainingCount: number, currentIdx: number) => Promise<void>;
}

export const StoryViewModal: React.FC<StoryViewModalProps> = ({
  activeStoryUser,
  stories,
  deletedDocIds,
  currentStoryIndex,
  setCurrentStoryIndex,
  setActiveStoryUser,
  setProfileTarget,
  setIsStoryFormOpen,
  loginUserId,
  dbUsers,
  renderAvatarBox,
  onDeleteStory,
}) => {
  const userStories = stories
    .filter(
      (s) =>
        s.u === activeStoryUser &&
        !deletedDocIds.includes(s.id) &&
        Date.now() - (s.time || 0) < 24 * 60 * 60 * 1000
    )
    .sort((a, b) => a.time - b.time);
  if (userStories.length === 0) return null;
  const safeIdx = Math.min(currentStoryIndex, userStories.length - 1);
  const currentStory = userStories[safeIdx];
  if (!currentStory) return null;
  const isMyStory = activeStoryUser === loginUserId;

  return (
    <div className="fixed inset-0 bg-slate-950/95 flex items-center justify-center z-[250] animate-fadeIn text-white">
      <button
        onClick={() => setActiveStoryUser(null)}
        className="absolute top-4 right-4 text-slate-300 hover:text-white bg-black/40 hover:bg-black/60 p-2.5 rounded-full z-50 transition border-0 cursor-pointer"
      >
        <Icon name="X" size={20} />
      </button>
      <div className="relative w-full max-w-md h-full md:h-[85dvh] md:rounded-3xl bg-black border border-slate-900 shadow-2xl overflow-hidden flex flex-col justify-between p-4">
        <div className="absolute top-3 inset-x-4 flex gap-1 z-30">
          {userStories.map((_, i) => (
            <div key={i} className="flex-1 h-1 bg-white/20 rounded-full overflow-hidden">
              <div
                className={`h-full bg-white rounded-full ${
                  i === safeIdx ? 'animate-storyProgress' : i < safeIdx ? 'w-full' : 'w-0'
                }`}
                style={
                  i === safeIdx
                    ? { animationDuration: '5s', animationTimingFunction: 'linear', animationFillMode: 'forwards' }
                    : {}
                }
              />
            </div>
          ))}
        </div>

        <div className="absolute top-7 inset-x-4 flex items-center justify-between gap-2 z-30">
          <div
            onClick={() => {
              setActiveStoryUser(null);
              setProfileTarget(activeStoryUser);
            }}
            className="flex items-center gap-2.5 cursor-pointer bg-black/20 p-1.5 rounded-full pr-4 text-xs font-extrabold shadow-sm hover:bg-black/40 transition min-w-0"
          >
            {renderAvatarBox(activeStoryUser, false, 'w-8 h-8')}
            <span className="inline-flex items-center gap-1 truncate">
              @{activeStoryUser}
              {activeStoryUser && dbUsers?.[activeStoryUser]?.isOfficial && (
                <OfficialBadge verified={isOfficialUserVerified(dbUsers[activeStoryUser])} size={13} />
              )}
            </span>
            <span className="text-[10px] opacity-60 font-normal shrink-0">
              {new Date(currentStory.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          {isMyStory && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveStoryUser(null);
                  setIsStoryFormOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-full bg-purple-600/80 hover:bg-purple-600 text-white text-[11px] font-black border-0 cursor-pointer flex items-center gap-1 transition"
                title="ストーリーを追加"
              >
                <Icon name="Plus" size={12} /> 追加
              </button>
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (!currentStory.id) return;
                  await onDeleteStory(currentStory.id, userStories.length, safeIdx);
                }}
                className="p-2 rounded-full bg-black/40 hover:bg-rose-600 text-white border-0 cursor-pointer transition"
                title="このストーリーを削除"
                aria-label="このストーリーを削除"
              >
                <Icon name="Trash2" size={14} />
              </button>
            </div>
          )}
        </div>

        <div className="absolute inset-y-16 inset-x-0 flex z-20">
          <div
            onClick={() => {
              if (currentStoryIndex > 0) setCurrentStoryIndex(currentStoryIndex - 1);
              else setActiveStoryUser(null);
            }}
            className="w-1/3 h-full cursor-pointer"
          />
          <div
            onClick={() => {
              if (currentStoryIndex < userStories.length - 1) setCurrentStoryIndex(currentStoryIndex + 1);
              else setActiveStoryUser(null);
            }}
            className="w-2/3 h-full cursor-pointer"
          />
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-6 relative">
          {currentStory.img && (
            <img
              src={currentStory.img}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none"
              referrerPolicy="no-referrer"
            />
          )}
          {currentStory.t && (
            <div
              className={`relative z-10 text-center p-6 max-w-xs rounded-2xl ${
                currentStory.img
                  ? 'bg-black/60 backdrop-blur-sm text-white border border-white/10 shadow-lg'
                  : 'text-slate-100 font-bold text-lg leading-relaxed'
              }`}
            >
              <p className="whitespace-pre-wrap select-text">{currentStory.t}</p>
            </div>
          )}
        </div>

        <div className="z-30 text-center pb-2 select-none">
          <span className="text-[10px] text-slate-500 font-extrabold flex justify-center items-center gap-1 tracking-wider uppercase">
            <Icon name="Zap" size={10} /> Wasechat Story loop
          </span>
        </div>
      </div>
    </div>
  );
};

interface StoryFormModalProps {
  theme: string;
  styles: any;
  getCustomInlineStyle: (target: string) => React.CSSProperties;
  storyInput: string;
  setStoryInput: (val: string) => void;
  storyImage: string | null;
  setStoryImage: (val: string | null) => void;
  isPending: boolean;
  lowDataMode: boolean;
  compressImage: (base64Str: string, isLowData?: boolean) => Promise<string>;
  onPostStory: () => Promise<void> | void;
  onClose: () => void;
}

export const StoryFormModal: React.FC<StoryFormModalProps> = ({
  theme,
  styles,
  getCustomInlineStyle,
  storyInput,
  setStoryInput,
  storyImage,
  setStoryImage,
  isPending,
  lowDataMode,
  compressImage,
  onPostStory,
  onClose,
}) => {
  const storyFileInputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[220] p-4 animate-fadeIn text-white">
      <div
        className={`relative w-full max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-3xl shadow-2xl p-6 transition-all`}
        style={getCustomInlineStyle('card')}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
        >
          <Icon name="X" size={18} />
        </button>
        <div className="mb-4 select-none">
          <h3 className="text-base font-black flex items-center gap-1.5 text-purple-400">
            <Icon name="Sparkles" /> 新しいストーリーを投稿
          </h3>
        </div>

        <div className="space-y-4">
          <textarea
            value={storyInput}
            onChange={(e) => setStoryInput(e.target.value)}
            placeholder="今どこで何してる？ (ストーリーメッセージを入力、最大60文字)"
            className={`w-full p-3.5 text-xs font-bold text-slate-800 dark:text-slate-100 ${styles.bgInput} rounded-2xl outline-none resize-none min-h-[90px] border focus:border-purple-500`}
            maxLength={60}
          />

          {storyImage && (
            <div className="relative inline-block">
              <img src={storyImage} className="max-h-24 rounded-xl" />
              <button
                onClick={() => setStoryImage(null)}
                className="absolute -top-2 -right-2 bg-red-500 text-white p-1 rounded-full border-0 cursor-pointer"
              >
                <Icon name="X" size={10} />
              </button>
            </div>
          )}

          <div className="flex justify-between items-center border-t pt-4 border-slate-200 dark:border-slate-800/80">
            <button
              onClick={() => storyFileInputRef.current?.click()}
              className={`p-2.5 ${
                theme === 'dark'
                  ? 'text-slate-350 hover:bg-white/5 bg-white/2'
                  : 'text-slate-605 hover:bg-slate-100 bg-slate-55'
              } rounded-xl transition cursor-pointer border-0`}
            >
              <Icon name="Image" size={18} />
              <input
                ref={storyFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e: any) => {
                  const file = e.target.files[0];
                  if (file) {
                    const reader = new FileReader();
                    reader.onload = async (ev: any) => {
                      const comp = await compressImage(ev.target.result, lowDataMode);
                      setStoryImage(comp);
                    };
                    reader.readAsDataURL(file);
                  }
                }}
              />
            </button>
            <button
              onClick={onPostStory}
              disabled={isPending || (!storyInput.trim() && !storyImage)}
              className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-full text-xs font-black shadow-lg cursor-pointer border-0"
              style={getCustomInlineStyle('primary')}
            >
              {isPending ? '投稿中...' : 'ストーリーをアップ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};


interface SelectedReelTweetModalProps {
  selectedReelTweet: any;
  onClose: () => void;
  styles: any;
  getCustomInlineStyle: (target: string) => React.CSSProperties;
  setZoomedImage: (img: string) => void;
  renderTweetCard: (tweet: any, isPinned?: boolean) => React.ReactNode;
  onOpenTimeline: () => void;
}

export const SelectedReelTweetModal: React.FC<SelectedReelTweetModalProps> = ({
  selectedReelTweet,
  onClose,
  styles,
  getCustomInlineStyle,
  setZoomedImage,
  renderTweetCard,
  onOpenTimeline,
}) => (
  <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[240] p-4 animate-fadeIn">
    <button
      onClick={onClose}
      className="absolute pwa-top-offset right-4 text-slate-300 hover:text-white bg-black/40 hover:bg-black/60 p-2.5 rounded-full z-[250] transition border-0 cursor-pointer"
    >
      <Icon name="X" size={20} />
    </button>
    <div
      className={`relative w-full max-w-4xl h-full md:h-[80dvh] ${styles.bgCard} border ${styles.borderMain} rounded-3xl shadow-2xl overflow-hidden flex flex-col md:flex-row`}
      style={getCustomInlineStyle('card')}
    >
      <div className="flex-1 bg-black/95 flex items-center justify-center max-h-[50dvh] md:max-h-full col-span-2">
        <SpoilerImage
          src={sanitizeImageSrc(selectedReelTweet.img) || selectedReelTweet.img}
          isSpoiler={parseSpoilerImageText(selectedReelTweet.t).isSpoilerImage}
          imgClassName="max-w-full max-h-full object-contain transition duration-300"
          containerClassName="relative flex items-center justify-center max-w-full max-h-full overflow-hidden rounded-xl"
          onZoomImage={(src) => setZoomedImage(src)}
        />
      </div>

      <div className="w-full md:w-96 flex flex-col h-full border-t md:border-t-0 md:border-l border-slate-205 dark:border-slate-800 p-5 overflow-y-auto no-scrollbar justify-between">
        <div className="space-y-4">
          <div className="flex justify-between items-center border-b pb-3 border-dashed border-slate-300 dark:border-slate-800">
            <span className="text-[10px] font-black text-[#7c3aed] flex items-center gap-1 uppercase select-none">
              <Icon name="Eye" size={12} /> 投稿詳細
            </span>
            <span className="text-[8.5px] text-slate-400 font-mono">
              {new Date(selectedReelTweet.time).toLocaleString('ja-JP')}
            </span>
          </div>
          {renderTweetCard(selectedReelTweet, false)}
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 select-none">
          <button
            onClick={onOpenTimeline}
            className="w-full py-2.5 bg-purple-600 hover:bg-purple-750 text-white rounded-xl text-xs font-black transition flex items-center justify-center gap-1 cursor-pointer border-0 shadow-sm"
            style={getCustomInlineStyle('primary')}
          >
            <Icon name="MessageCircle" size={13} /> タイムラインでコメントを見る
          </button>
        </div>
      </div>
    </div>
  </div>
);


interface EditPostModalProps {
  editingPostTarget: { kind: 'message' | 'tweet' | 'reply' | 'blog'; item: any };
  isPending: boolean;
  styles: any;
  getCustomInlineStyle: (target: string) => React.CSSProperties;
  editPostText: string;
  setEditPostText: (val: string) => void;
  editPostVisibility: TimelineVisibility;
  setEditPostVisibility: (val: TimelineVisibility) => void;
  editBlogTitle: string;
  setEditBlogTitle: (val: string) => void;
  editBlogList: string;
  setEditBlogList: (val: string) => void;
  editBlogContent: string;
  setEditBlogContent: (val: string) => void;
  dbUsers?: Record<string, any>;
  allFriends?: any[];
  loginUser?: any;
  isAdmin?: boolean;
  editBlogIsCollaborative?: boolean;
  setEditBlogIsCollaborative?: (val: boolean) => void;
  editBlogCollaborators?: string[];
  setEditBlogCollaborators?: (ids: string[]) => void;
  remoteBlogConflict?: boolean;
  onReloadRemoteBlog?: () => void;
  editBlogNotifyRoomId?: string;
  setEditBlogNotifyRoomId?: (v: string) => void;
  notifyRoomOptions?: Array<{ id: string; label: string; group: string }>;
  onClose: () => void;
  onSave: () => Promise<void>;
}

export const EditPostModal: React.FC<EditPostModalProps> = ({
  editingPostTarget,
  isPending,
  styles,
  getCustomInlineStyle,
  editPostText,
  setEditPostText,
  editPostVisibility,
  setEditPostVisibility,
  editBlogTitle,
  setEditBlogTitle,
  editBlogList,
  setEditBlogList,
  editBlogContent,
  setEditBlogContent,
  dbUsers = {},
  allFriends = [],
  loginUser,
  isAdmin = false,
  editBlogIsCollaborative = false,
  setEditBlogIsCollaborative,
  editBlogCollaborators = [],
  setEditBlogCollaborators,
  remoteBlogConflict = false,
  onReloadRemoteBlog,
  editBlogNotifyRoomId = '',
  setEditBlogNotifyRoomId,
  notifyRoomOptions = [],
  onClose,
  onSave,
}) => {
  const { t } = useI18n();
  const [collabSearch, setCollabSearch] = useState('');
  const canManageCollab =
    editingPostTarget.kind === 'blog' &&
    canManageBlogCollaborators(editingPostTarget.item, loginUser?.id, isAdmin);
  const blogOwnerId = editingPostTarget.kind === 'blog' ? String(editingPostTarget.item?.u || '') : '';
  const friendIds = (() => {
    const myId = loginUser?.id;
    if (!myId) return [];
    const set = new Set<string>(Array.isArray(dbUsers?.[myId]?.friends) ? dbUsers[myId].friends : []);
    (allFriends || []).forEach((f: any) => {
      if (f?.user === myId && f?.friend) set.add(f.friend);
      if (f?.friend === myId && f?.user) set.add(f.user);
    });
    return Array.from(set).filter((id) => id && id !== blogOwnerId && Boolean(dbUsers?.[id]));
  })();
  const collabCandidates = (() => {
    const q = collabSearch.trim().toLowerCase();
    const pool = Object.values(dbUsers || {})
      .filter((u: any) => u?.id && u.id !== blogOwnerId && !editBlogCollaborators.includes(u.id))
      .map((u: any) => ({ id: String(u.id), name: String(u.name || '') }));
    if (q) {
      return pool.filter((u) => u.id.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)).slice(0, 6);
    }
    return friendIds
      .filter((id) => !editBlogCollaborators.includes(id))
      .slice(0, 6)
      .map((id) => ({ id, name: String(dbUsers?.[id]?.name || '') }));
  })();

  return (
  <div
    onClick={() => !isPending && onClose()}
    className="fixed inset-0 z-[99990] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn overflow-y-auto"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className={`w-full max-w-md rounded-3xl border ${styles.bgCard} ${styles.borderMain} shadow-2xl p-5 space-y-4 my-auto`}
      style={getCustomInlineStyle('card')}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-black flex items-center gap-2">
          <Icon name="Edit3" size={16} className="text-purple-500" />
          <span>
            {editingPostTarget.kind === 'message'
              ? 'メッセージを編集'
              : editingPostTarget.kind === 'tweet'
              ? 'タイムライン投稿を編集'
              : editingPostTarget.kind === 'reply'
              ? '返信を編集'
              : 'ブログを編集'}
          </span>
        </h3>
        <button
          type="button"
          disabled={isPending}
          onClick={onClose}
          className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white bg-transparent border-0 cursor-pointer"
          aria-label="閉じる"
        >
          <Icon name="X" size={18} />
        </button>
      </div>

      {editingPostTarget.kind === 'blog' ? (
        <div className="space-y-3">
          {remoteBlogConflict && onReloadRemoteBlog && (
            <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 flex items-center justify-between gap-2 text-[11px] font-bold text-amber-700 dark:text-amber-300">
              <span>他の共同編集者がこの記事を更新しました</span>
              <button
                type="button"
                onClick={onReloadRemoteBlog}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black border-0 cursor-pointer shrink-0"
              >
                最新を読込
              </button>
            </div>
          )}
          <input
            type="text"
            value={editBlogTitle}
            onChange={(e) => setEditBlogTitle(e.target.value.slice(0, 120))}
            placeholder="タイトル"
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold outline-none focus:ring-2 focus:ring-purple-500/40 ${styles.bgInput}`}
          />
          <input
            type="text"
            value={editBlogList}
            onChange={(e) => setEditBlogList(e.target.value.slice(0, 64))}
            placeholder="リスト名・シリーズ名（任意）"
            className={`w-full px-3.5 py-2 rounded-xl border text-xs font-bold outline-none focus:ring-2 focus:ring-purple-500/40 ${styles.bgInput}`}
          />
          <textarea
            value={editBlogContent}
            onChange={(e) => setEditBlogContent(e.target.value.slice(0, 30000))}
            rows={8}
            placeholder="本文を入力..."
            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-medium outline-none focus:ring-2 focus:ring-purple-500/40 resize-y ${styles.bgInput}`}
          />
          <div className="text-right text-[10px] font-bold text-slate-400 tabular-nums">
            {editBlogContent.length.toLocaleString()} / 30,000
          </div>
          {canManageCollab && setEditBlogIsCollaborative && setEditBlogCollaborators ? (
            <div className={`p-3 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} space-y-2`}>
              <label className="flex items-center justify-between gap-2 text-xs font-black cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <Icon name="Users" size={14} className="text-purple-500" />
                  <span>{t('blog.collabToggle')}</span>
                </span>
                <input
                  type="checkbox"
                  checked={editBlogIsCollaborative}
                  onChange={(e) => setEditBlogIsCollaborative(e.target.checked)}
                  className="accent-purple-600 w-4 h-4 cursor-pointer"
                />
              </label>
              {editBlogIsCollaborative && (
                <div className="space-y-2 pt-1">
                  <p className={`text-[10px] ${styles.textMuted}`}>{t('blog.collabHint', { max: MAX_BLOG_COLLABORATORS })}</p>
                  {editBlogCollaborators.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {editBlogCollaborators.map((cid) => (
                        <span
                          key={cid}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[11px] font-bold"
                        >
                          @{cid}
                          <button
                            type="button"
                            onClick={() => setEditBlogCollaborators(editBlogCollaborators.filter((id) => id !== cid))}
                            className="bg-transparent border-0 p-0 cursor-pointer text-current hover:text-rose-500"
                            aria-label={t('blog.collabRemove')}
                          >
                            <Icon name="X" size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {editBlogCollaborators.length < MAX_BLOG_COLLABORATORS && (
                    <>
                      <input
                        type="text"
                        value={collabSearch}
                        onChange={(e) => setCollabSearch(e.target.value)}
                        placeholder={t('blog.collabSearchPlaceholder')}
                        className={`w-full px-3 py-1.5 rounded-xl border text-xs font-bold outline-none ${styles.bgInput} focus:border-purple-500`}
                      />
                      {collabCandidates.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {collabCandidates.map((cand) => (
                            <button
                              key={cand.id}
                              type="button"
                              onClick={() => {
                                setEditBlogCollaborators(
                                  normalizeCollaboratorIds([...editBlogCollaborators, cand.id], blogOwnerId)
                                );
                                setCollabSearch('');
                              }}
                              className={`px-2 py-0.5 rounded-lg border ${styles.borderMain} ${styles.bgCard} hover:border-purple-500 text-[11px] font-bold cursor-pointer`}
                            >
                              + @{cand.id}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className={`text-[10px] ${styles.textMuted}`}>{t('blog.collabNoCandidates')}</p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ) : editBlogIsCollaborative && editBlogCollaborators.length > 0 ? (
            <div className={`p-2.5 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} flex items-center flex-wrap gap-1.5 text-[10px]`}>
              <span className="font-black text-purple-500">{t('blog.collabBadge')}:</span>
              <span className="font-bold">@{blogOwnerId}</span>
              {editBlogCollaborators.map((cid) => (
                <span key={cid} className="font-bold">@{cid}</span>
              ))}
            </div>
          ) : null}
          {setEditBlogNotifyRoomId && notifyRoomOptions.length > 0 && (
            <div className={`p-3 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} space-y-1.5`}>
              <label htmlFor="edit-blog-notify-room" className="text-[11px] font-black flex items-center gap-1.5">
                <Icon name="Bell" size={13} className="text-indigo-500" />
                <span>更新時にチャットルームへ通知（任意）</span>
              </label>
              <select
                id="edit-blog-notify-room"
                value={editBlogNotifyRoomId}
                onChange={(e) => setEditBlogNotifyRoomId(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none ${styles.bgInput} focus:border-indigo-500`}
              >
                <option value="">通知しない</option>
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
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <textarea
            value={editPostText}
            onChange={(e) => {
              const limit =
                editingPostTarget.kind === 'tweet' ? 200 : editingPostTarget.kind === 'reply' ? 500 : 950;
              setEditPostText(e.target.value.slice(0, limit));
            }}
            rows={4}
            placeholder="内容を入力..."
            className={`w-full px-3.5 py-2.5 rounded-2xl border text-[16px] sm:text-sm font-medium outline-none focus:ring-2 focus:ring-purple-500/40 resize-none ${styles.bgInput}`}
          />
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-bold">
            <span>
              {editPostText.length} /{' '}
              {editingPostTarget.kind === 'tweet' ? 200 : editingPostTarget.kind === 'reply' ? 500 : 950}
            </span>
            {editingPostTarget.kind === 'tweet' && (
              <select
                value={editPostVisibility}
                onChange={(e) => setEditPostVisibility(e.target.value as any)}
                className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold outline-none ${styles.bgInput}`}
              >
                <option value="public">🌐 全体公開</option>
                <option value="followers">👥 フォロワーのみ</option>
                <option value="mutual">🤝 相互フォローのみ</option>
                <option value="following">➡️ フォロー中のみ</option>
              </select>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          disabled={isPending}
          onClick={onClose}
          className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-500/10 bg-transparent border-0 cursor-pointer"
        >
          キャンセル
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={onSave}
          className="px-5 py-2 rounded-xl text-xs font-black bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white border-0 cursor-pointer shadow-md transition"
          style={getCustomInlineStyle('primary')}
        >
          {isPending ? '保存中...' : '変更を保存'}
        </button>
      </div>
    </div>
  </div>
  );
};
