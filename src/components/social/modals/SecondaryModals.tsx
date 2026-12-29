import React, { useRef, useState } from 'react';
import Icon from '../../common/Icon';
import {
  DISAPPEARING_TIMER_OPTIONS,
  isDisappearingEligibleRoom,
} from '../../../lib/chat/disappearingMessages';
import { isBetaFeatureEnabled } from '../../../lib/constants/appVersion';
import OfficialBadge, { isOfficialUserVerified } from '../../common/OfficialBadge';
import { formatTimeoutRemaining, isUserTimedOut, type TimeoutRecord } from '../../../lib/admin/timeoutHelpers';
import { sanitizeImageSrc } from '../../../lib/security/quantumCrypto';
import {
  TimelineLockBadge,
  canViewUserTimeline,
  getFollowerIds,
  getFollowingIds,
  getMutualFollowIds,
  getTimelineVisibilityMeta,
  getUserTimelineVisibility,
  isLockedAccount,
  type TimelineVisibility,
} from '../../../lib/social/timelinePrivacyHelpers';
import { isUserBlocked, type BlockedUsersMap } from '../../../lib/social/blockHelpers';
import { isViewOnceMessage } from '../../../lib/chat/viewOnceMessage';
import {
  canManageBlogCollaborators,
  MAX_BLOG_COLLABORATORS,
  normalizeCollaboratorIds,
} from '../../../lib/social/collaborativeBlog';
import { useI18n } from '../../../lib/i18n/useI18n';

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

interface ProfileModalProps {
  profileTarget: string;
  setProfileTarget: (u: string | null) => void;
  dbUsers: Record<string, any>;
  loginUser: any;
  tweets: any[];
  blogs: any[];
  allFriends: any[];
  isAdmin: boolean;
  adminUsers: string[];
  banList: string[];
  isPending: boolean;
  lowDataMode: boolean;
  styles: any;
  renderAvatarBox: (userId: string, isAnon?: boolean, sizeClass?: string) => React.ReactNode;
  renderUserLabel: (userId: string, textClassName?: string) => React.ReactNode;
  renderTweetCard: (tweet: any, isPinned?: boolean) => React.ReactNode;
  compressImage: (base64Str: string, isLowData?: boolean) => Promise<string>;
  isEditingProfile: boolean;
  setIsEditingProfile: (val: boolean) => void;
  profileAvatarUrlInput: string;
  setProfileAvatarUrlInput: (val: string) => void;
  profileStatusMsgInput: string;
  setProfileStatusMsgInput: (val: string) => void;
  profilePasswordInput: string;
  setProfilePasswordInput: (val: string) => void;
  profileFollowTab: 'none' | 'following' | 'followers' | 'mutual';
  setProfileFollowTab: React.Dispatch<React.SetStateAction<'none' | 'following' | 'followers' | 'mutual'>>;
  onSaveProfile: (pUser: any) => Promise<void>;
  onOpenPrivacyModal: () => void;
  onAdminSetOfficialVerified: (pUser: any, nextVerified: boolean) => void;
  onOpenFriendQrModal: (tab: 'my_qr' | 'scan') => void;
  onToggleFollow: (targetId: string) => void;
  onOpenDm: (targetId: string) => void;
  onAddFriendById: (targetId: string, notify?: boolean) => void;
  onOpenAvatarReset: (targetId: string) => void;
  onAddBan: (targetId: string, shouldBan: boolean) => void;
  blockedUsers?: BlockedUsersMap;
  onToggleBlockUser?: (targetId: string, shouldBlock?: boolean) => void;
  onToggleTweetPin: (tweetId: string | null) => void;
  onOpenBlog: (blog: any) => void;
  onOpenProfileCard?: (pUser: any) => void;
  activeTimeouts?: Record<string, TimeoutRecord>;
  onSetUserTimeout?: (targetId: string, durationMs: number, reason?: string) => Promise<boolean>;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profileTarget,
  setProfileTarget,
  dbUsers,
  loginUser,
  tweets,
  blogs,
  allFriends,
  isAdmin,
  adminUsers,
  banList,
  isPending,
  lowDataMode,
  styles,
  renderAvatarBox,
  renderUserLabel,
  renderTweetCard,
  compressImage,
  isEditingProfile,
  setIsEditingProfile,
  profileAvatarUrlInput,
  setProfileAvatarUrlInput,
  profileStatusMsgInput,
  setProfileStatusMsgInput,
  profilePasswordInput,
  setProfilePasswordInput,
  profileFollowTab,
  setProfileFollowTab,
  onSaveProfile,
  onOpenPrivacyModal,
  onAdminSetOfficialVerified,
  onOpenFriendQrModal,
  onToggleFollow,
  onOpenDm,
  onAddFriendById,
  onOpenAvatarReset,
  onAddBan,
  blockedUsers,
  onToggleBlockUser,
  onToggleTweetPin,
  onOpenBlog,
  onOpenProfileCard,
  activeTimeouts = {},
  onSetUserTimeout,
}) => {
  const pUserList = dbUsers[profileTarget];
  const pUser = pUserList || (profileTarget === loginUser?.id ? loginUser : { id: profileTarget });
  const isMe = loginUser?.id === profileTarget;
  const myTweets = tweets.filter((t) => t.u === profileTarget && !t.isAnonymous);

  const targetFollowing = getFollowingIds(pUser.id, dbUsers);
  const targetFollowers = getFollowerIds(pUser.id, dbUsers);
  const targetMutuals = getMutualFollowIds(pUser.id, dbUsers);
  const targetVis = getUserTimelineVisibility(pUser);
  const targetVisMeta = getTimelineVisibilityMeta(targetVis);
  const viewerFollowsTarget = Boolean(loginUser?.id && dbUsers?.[loginUser.id]?.following?.[pUser.id]);
  const targetFollowsViewer = Boolean(loginUser?.id && pUser?.following?.[loginUser.id]);
  const isMutualWithViewer = viewerFollowsTarget && targetFollowsViewer;
  const isBlockedByViewer = !isMe && isUserBlocked(blockedUsers, pUser.id, loginUser?.id);
  const activeFollowList =
    profileFollowTab === 'following'
      ? targetFollowing
      : profileFollowTab === 'followers'
      ? targetFollowers
      : profileFollowTab === 'mutual'
      ? targetMutuals
      : [];

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
      <div
        className={`relative w-full max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-3xl shadow-xl flex flex-col max-h-[85dvh]`}
      >
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-[#0b0f19] rounded-t-3xl">
          <h3 className="font-extrabold flex items-center gap-2">
            <Icon name="User" /> プロフィール
          </h3>
          <button
            onClick={() => {
              setProfileTarget(null);
              setIsEditingProfile(false);
            }}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-full transition bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto w-full p-6 space-y-6">
          <div className="flex flex-col items-center">
            {renderAvatarBox(pUser.id, false, 'w-24 h-24 text-4xl')}
            <h2 className="mt-3 font-black text-xl flex items-center justify-center gap-1.5 flex-wrap">
              <span>@{pUser.id}</span>
              {pUser.isOfficial && <OfficialBadge verified={isOfficialUserVerified(pUser)} size={18} />}
              {isLockedAccount(pUser) && <TimelineLockBadge visibility={getUserTimelineVisibility(pUser)} size={16} />}
            </h2>

            <div className="mt-2 w-full flex flex-col items-center gap-2">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <TimelineLockBadge
                  visibility={targetVis}
                  size={12}
                  showLabel
                  onClick={isMe ? onOpenPrivacyModal : undefined}
                />
                {!isMe && isMutualWithViewer && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                    相互フォロー
                  </span>
                )}
                {!isMe && !isMutualWithViewer && targetFollowsViewer && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-slate-500/10 border border-slate-400/30 text-slate-500 dark:text-slate-300">
                    フォローされています
                  </span>
                )}
                {isBlockedByViewer && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400">
                    🚫 ブロック中
                  </span>
                )}
              </div>

              <div className="flex items-center justify-center gap-3 text-[11px] font-black">
                <button
                  type="button"
                  onClick={() => setProfileFollowTab((cur) => (cur === 'following' ? 'none' : 'following'))}
                  className={`px-2 py-1 rounded-lg bg-transparent border-0 cursor-pointer transition ${
                    profileFollowTab === 'following'
                      ? 'text-purple-500 bg-purple-500/10'
                      : 'text-slate-600 dark:text-slate-300 hover:text-purple-500'
                  }`}
                >
                  {targetFollowing.length} <span className="font-bold opacity-70">フォロー中</span>
                </button>
                <button
                  type="button"
                  onClick={() => setProfileFollowTab((cur) => (cur === 'followers' ? 'none' : 'followers'))}
                  className={`px-2 py-1 rounded-lg bg-transparent border-0 cursor-pointer transition ${
                    profileFollowTab === 'followers'
                      ? 'text-purple-500 bg-purple-500/10'
                      : 'text-slate-600 dark:text-slate-300 hover:text-purple-500'
                  }`}
                >
                  {targetFollowers.length} <span className="font-bold opacity-70">フォロワー</span>
                </button>
                <button
                  type="button"
                  onClick={() => setProfileFollowTab((cur) => (cur === 'mutual' ? 'none' : 'mutual'))}
                  className={`px-2 py-1 rounded-lg bg-transparent border-0 cursor-pointer transition ${
                    profileFollowTab === 'mutual'
                      ? 'text-purple-500 bg-purple-500/10'
                      : 'text-slate-600 dark:text-slate-300 hover:text-purple-500'
                  }`}
                >
                  {targetMutuals.length} <span className="font-bold opacity-70">相互</span>
                </button>
              </div>

              {profileFollowTab !== 'none' && (
                <div
                  className={`w-full p-3 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} max-h-40 overflow-y-auto space-y-1.5`}
                >
                  <div className="flex items-center justify-between text-[10px] font-black text-slate-400 px-1">
                    <span>
                      {profileFollowTab === 'following'
                        ? 'フォロー中一覧'
                        : profileFollowTab === 'followers'
                        ? 'フォロワー一覧'
                        : '相互フォロー一覧'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setProfileFollowTab('none')}
                      className="text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer p-0.5"
                    >
                      <Icon name="X" size={12} />
                    </button>
                  </div>
                  {activeFollowList.length === 0 ? (
                    <div className="text-center py-2 text-[10px] text-slate-400 font-bold">
                      該当するユーザーはいません
                    </div>
                  ) : (
                    activeFollowList.map((uid) => (
                      <button
                        key={uid}
                        type="button"
                        onClick={() => setProfileTarget(uid)}
                        className="w-full flex items-center gap-2 p-1.5 rounded-xl hover:bg-purple-500/10 bg-transparent border-0 cursor-pointer text-left"
                      >
                        {renderAvatarBox(uid, false, 'w-6 h-6 text-[8px]')}
                        {renderUserLabel(uid, 'text-xs font-bold')}
                      </button>
                    ))
                  )}
                </div>
              )}

              {isMe && targetVisMeta.isLocked && (
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 text-center">
                  {targetVisMeta.description}
                </span>
              )}
            </div>

            {pUser.isOfficial && (
              <div className="mt-1.5 flex flex-col items-center gap-1.5">
                <OfficialBadge verified={isOfficialUserVerified(pUser)} size={13} showText />
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => onAdminSetOfficialVerified(pUser, !isOfficialUserVerified(pUser))}
                    disabled={isPending}
                    className={`px-3 py-1 rounded-full text-[10px] font-black border cursor-pointer transition ${
                      isOfficialUserVerified(pUser)
                        ? 'bg-slate-500/10 border-slate-400/30 text-slate-500 hover:bg-slate-500 hover:text-white'
                        : 'bg-sky-500 border-sky-500 text-white hover:bg-sky-600'
                    }`}
                  >
                    {isOfficialUserVerified(pUser)
                      ? '公式認証を解除（灰色にする）'
                      : '管理者として公式認証する（青色にする）'}
                  </button>
                )}
              </div>
            )}

            {isMe ? (
              isEditingProfile ? (
                <div className="w-full mt-4 space-y-2">
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => document.getElementById('avatar-upload')?.click()}
                      className={`w-full p-3 text-xs font-bold rounded-xl ${styles.bgInput} border border-dashed hover:border-purple-500 flex items-center justify-center gap-2 cursor-pointer transition text-slate-500`}
                    >
                      <Icon name="Image" size={14} />{' '}
                      {profileAvatarUrlInput ? '画像を変更' : 'アバター画像をアップロード'}
                    </button>
                    {profileAvatarUrlInput && (
                      <button
                        type="button"
                        onClick={() => setProfileAvatarUrlInput('')}
                        className="text-[10px] text-red-500 font-bold self-end bg-transparent border-0 cursor-pointer"
                      >
                        画像をクリア
                      </button>
                    )}
                    <input
                      id="avatar-upload"
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e: any) => {
                        const file = e.target.files[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = async (ev: any) => {
                            const comp = await compressImage(ev.target.result, lowDataMode);
                            setProfileAvatarUrlInput(comp);
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                  </div>
                  <input
                    value={profileStatusMsgInput}
                    onChange={(e) => setProfileStatusMsgInput(e.target.value)}
                    placeholder="ステータスメッセージ"
                    className={`w-full p-3 text-xs font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-purple-500`}
                  />
                  <input
                    type="password"
                    value={profilePasswordInput}
                    onChange={(e) => setProfilePasswordInput(e.target.value)}
                    placeholder="新しいパスワードにする場合入力"
                    className={`w-full p-3 text-xs font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-purple-500`}
                  />
                  <button
                    onClick={() => onSaveProfile(pUser)}
                    disabled={isPending}
                    className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs flex justify-center items-center gap-1 cursor-pointer border-0 shadow-sm"
                  >
                    <Icon name="Save" size={12} /> 保存
                  </button>
                </div>
              ) : (
                <>
                  {pUser.avatarResetAt && (
                    <div className="mt-3 w-full p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-bold text-amber-700 dark:text-amber-300 space-y-1">
                      <div className="flex items-center gap-1 font-black">
                        <Icon name="AlertTriangle" size={13} /> 管理者（@{pUser.avatarResetBy || '運営'}
                        ）により画像が初期状態に戻されました
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-300">
                        理由: {pUser.avatarResetReason || '記載なし（管理者判断による初期化）'}
                      </div>
                    </div>
                  )}
                  <p className="mt-2 text-xs text-slate-500 font-bold whitespace-pre-wrap text-center">
                    {pUser.statusMsg || 'ステータスメッセージがありません'}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <button
                      onClick={() => {
                        setIsEditingProfile(true);
                        setProfileStatusMsgInput(pUser.statusMsg || '');
                        setProfileAvatarUrlInput(pUser.avatarUrl || '');
                        setProfilePasswordInput('');
                      }}
                      className="px-4 py-1.5 rounded-full text-[10px] font-black border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 bg-transparent cursor-pointer"
                    >
                      <Icon name="Edit3" size={12} className="inline mr-1" /> 編集する
                    </button>
                    <button
                      onClick={onOpenPrivacyModal}
                      className="px-4 py-1.5 rounded-full text-[10px] font-black bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 cursor-pointer flex items-center gap-1"
                    >
                      <Icon name="Lock" size={12} /> 鍵垢・公開範囲
                    </button>
                    <button
                      onClick={() => onOpenFriendQrModal('my_qr')}
                      className="px-4 py-1.5 rounded-full text-[10px] font-black bg-purple-600/10 hover:bg-purple-600/20 text-purple-600 dark:text-purple-300 border border-purple-500/30 cursor-pointer flex items-center gap-1"
                    >
                      <Icon name="QrCode" size={12} /> マイQR
                    </button>
                    <button
                      onClick={() => onOpenFriendQrModal('scan')}
                      className="px-4 py-1.5 rounded-full text-[10px] font-black bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 cursor-pointer flex items-center gap-1"
                    >
                      <Icon name="ScanLine" size={12} /> QR読取
                    </button>
                    {onOpenProfileCard && (
                      <button
                        type="button"
                        onClick={() => onOpenProfileCard(pUser)}
                        className="px-4 py-1.5 rounded-full text-[10px] font-black bg-fuchsia-500/10 hover:bg-fuchsia-500/20 text-fuchsia-600 dark:text-fuchsia-300 border border-fuchsia-500/30 cursor-pointer flex items-center gap-1"
                      >
                        <Icon name="Share2" size={12} /> カード共有
                      </button>
                    )}
                  </div>
                </>
              )
            ) : (
              <>
                <p className="mt-2 text-xs text-slate-500 font-bold whitespace-pre-wrap text-center">
                  {pUser.statusMsg || ''}
                </p>
                {loginUser && (
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    {(() => {
                      const isFollowingTarget = Boolean(dbUsers?.[loginUser.id]?.following?.[pUser.id]);
                      return (
                        <button
                          type="button"
                          onClick={() => onToggleFollow(pUser.id)}
                          disabled={isPending}
                          className={`px-4 py-1.5 rounded-full text-[10px] font-black border cursor-pointer flex items-center gap-1 transition shadow-sm ${
                            isFollowingTarget
                              ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-rose-400 hover:text-rose-500'
                              : 'bg-sky-500 hover:bg-sky-600 border-sky-500 text-white'
                          }`}
                        >
                          <Icon name={isFollowingTarget ? 'UserCheck' : 'UserPlus'} size={12} />
                          {isFollowingTarget ? 'フォロー中' : 'フォローする'}
                        </button>
                      );
                    })()}
                    {(() => {
                      const isFriendWithTarget = allFriends.some(
                        (f) =>
                          (f.user === loginUser.id && f.friend === pUser.id) ||
                          (f.friend === loginUser.id && f.user === pUser.id)
                      );
                      return isFriendWithTarget ? (
                        <button
                          onClick={() => onOpenDm(pUser.id)}
                          className="px-4 py-1.5 rounded-full text-[10px] font-black bg-purple-600 hover:bg-purple-700 text-white border-0 cursor-pointer flex items-center gap-1 shadow-sm"
                        >
                          <Icon name="MessageSquare" size={12} /> トークを開く
                        </button>
                      ) : (
                        <button
                          onClick={() => onAddFriendById(pUser.id, false)}
                          className="px-4 py-1.5 rounded-full text-[10px] font-black bg-purple-600 hover:bg-purple-700 text-white border-0 cursor-pointer flex items-center gap-1 shadow-sm"
                        >
                          <Icon name="UserPlus" size={12} /> 友達に追加
                        </button>
                      );
                    })()}
                    <button
                      onClick={() => onOpenFriendQrModal('scan')}
                      className="px-4 py-1.5 rounded-full text-[10px] font-black border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 bg-transparent cursor-pointer flex items-center gap-1"
                    >
                      <Icon name="ScanLine" size={12} /> QRで追加
                    </button>
                    {onToggleBlockUser && (
                      <button
                        type="button"
                        onClick={() => onToggleBlockUser(pUser.id, !isBlockedByViewer)}
                        className={`px-4 py-1.5 rounded-full text-[10px] font-black border cursor-pointer flex items-center gap-1 transition ${
                          isBlockedByViewer
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500 hover:text-white'
                            : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white'
                        }`}
                      >
                        <Icon name="Ban" size={12} /> {isBlockedByViewer ? 'ブロック解除' : 'ブロック'}
                      </button>
                    )}
                    {onOpenProfileCard && (
                      <button
                        type="button"
                        onClick={() => onOpenProfileCard(pUser)}
                        className="px-4 py-1.5 rounded-full text-[10px] font-black bg-fuchsia-500/10 hover:bg-fuchsia-500/20 text-fuchsia-600 dark:text-fuchsia-300 border border-fuchsia-500/30 cursor-pointer flex items-center gap-1"
                      >
                        <Icon name="Share2" size={12} /> カード共有
                      </button>
                    )}
                  </div>
                )}
                {isAdmin && (
                  <div className="mt-3 pt-3 border-t border-dashed border-slate-200 dark:border-slate-800 w-full flex flex-wrap items-center justify-center gap-2">
                    <button
                      onClick={() => onOpenAvatarReset(pUser.id)}
                      className="px-3 py-1.5 rounded-full text-[10px] font-black bg-amber-500/15 hover:bg-amber-500 hover:text-white text-amber-600 dark:text-amber-400 border border-amber-500/30 cursor-pointer flex items-center gap-1 transition"
                    >
                      <Icon name="RefreshCw" size={12} /> 初期画像に戻す（理由付き）
                    </button>
                    {onSetUserTimeout &&
                      pUser.id !== loginUser?.id &&
                      !adminUsers.includes(pUser.id) &&
                      !(pUser.isAdmin || pUser.role === 'admin') && (() => {
                        const tRec = activeTimeouts[pUser.id];
                        const isMutedNow = isUserTimedOut(tRec, Date.now());
                        return isMutedNow && tRec ? (
                          <button
                            type="button"
                            onClick={() => onSetUserTimeout(pUser.id, 0)}
                            disabled={isPending}
                            className="px-3 py-1.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500 hover:text-white cursor-pointer flex items-center gap-1 transition"
                          >
                            <Icon name="Clock" size={12} /> ミュート解除（残{formatTimeoutRemaining(tRec.mutedUntil)}）
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSetUserTimeout(pUser.id, 10 * 60 * 1000)}
                            disabled={isPending}
                            className="px-3 py-1.5 rounded-full text-[10px] font-black bg-orange-500/15 text-orange-600 dark:text-orange-300 border border-orange-500/30 hover:bg-orange-500 hover:text-white cursor-pointer flex items-center gap-1 transition"
                          >
                            <Icon name="Clock" size={12} /> 10分ミュート
                          </button>
                        );
                      })()}
                    {pUser.id !== loginUser?.id && !adminUsers.includes(pUser.id) && !(pUser.isAdmin || pUser.role === 'admin') && (
                      <button
                        onClick={() => onAddBan(pUser.id, !banList.includes(pUser.id))}
                        disabled={isPending}
                        className={`px-3 py-1.5 rounded-full text-[10px] font-black border cursor-pointer flex items-center gap-1 transition ${
                          banList.includes(pUser.id)
                            ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500 hover:text-white'
                            : 'bg-rose-500/15 text-rose-600 border-rose-500/30 hover:bg-rose-600 hover:text-white'
                        }`}
                      >
                        <Icon name="UserX" size={12} /> {banList.includes(pUser.id) ? 'BAN解除' : 'BANする'}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="space-y-4">
            <h3 className="font-extrabold text-sm border-b pb-2 border-slate-200 dark:border-slate-800 border-dashed text-purple-600 dark:text-purple-400">
              最近の投稿
            </h3>
            {!canViewUserTimeline(pUser.id, loginUser?.id, dbUsers) ? (
              (() => {
                const vis = getUserTimelineVisibility(pUser);
                const isViewerFollowing = Boolean(loginUser?.id && dbUsers?.[loginUser.id]?.following?.[pUser.id]);
                const canUnlockByFollowing = (vis === 'followers' || vis === 'mutual') && !isViewerFollowing;
                return (
                  <div className="p-5 rounded-2xl border border-amber-500/30 bg-amber-500/5 text-center space-y-2.5">
                    <div className="w-10 h-10 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                      <Icon name="Lock" size={18} />
                    </div>
                    <div className="font-black text-xs">このアカウントのタイムライン投稿は非公開です</div>
                    {loginUser && canUnlockByFollowing && (
                      <button
                        type="button"
                        onClick={() => onToggleFollow(pUser.id)}
                        disabled={isPending}
                        className="px-4 py-1.5 rounded-full text-[11px] font-black bg-sky-500 hover:bg-sky-600 text-white border-0 cursor-pointer inline-flex items-center gap-1 shadow-sm"
                      >
                        <Icon name="UserPlus" size={12} /> フォローする
                      </button>
                    )}
                  </div>
                );
              })()
            ) : (
              <div className="space-y-4">
                {pUser.pinnedTweet && tweets.find((t) => t.id === pUser.pinnedTweet) && (
                  <div className="bg-amber-500/5 border border-amber-500/20 p-3 rounded-2xl relative shadow-sm">
                    <span className="text-[10px] font-black text-amber-500 flex items-center gap-1 mb-2 uppercase tracking-wider">
                      <Icon name="Pin" size={10} /> 固定された投稿
                    </span>
                    {renderTweetCard(tweets.find((t) => t.id === pUser.pinnedTweet), true)}
                    {isMe && (
                      <button
                        onClick={() => onToggleTweetPin(null)}
                        className="absolute top-3 right-3 text-amber-500/50 hover:text-amber-500 bg-transparent border-0 cursor-pointer p-1"
                        title="固定解除"
                      >
                        <Icon name="X" size={12} />
                      </button>
                    )}
                  </div>
                )}
                {myTweets
                  .filter((t) => t.id !== pUser.pinnedTweet)
                  .slice(0, 10)
                  .map((t) => (
                    <div key={t.id} className="relative group">
                      {renderTweetCard(t, false)}
                      {isMe && !pUser.pinnedTweet && (
                        <button
                          onClick={() => onToggleTweetPin(t.id)}
                          className="absolute top-2 right-2 text-slate-400 opacity-0 group-hover:opacity-100 hover:text-amber-500 hover:bg-amber-500/10 p-1.5 rounded-full transition bg-transparent border-0 cursor-pointer"
                          title="この投稿を固定"
                        >
                          <Icon name="Pin" size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                {myTweets.length === 0 && <p className="text-[10px] text-slate-400 text-center italic py-4">投稿はありません</p>}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <h3 className="font-extrabold text-sm border-b pb-2 border-slate-200 dark:border-slate-800 border-dashed text-purple-600 dark:text-purple-400">
              最近のブログ
            </h3>
            <div className="space-y-4">
              {blogs
                .filter((b) => b.u === pUser.id)
                .slice(0, 5)
                .map((blog) => (
                  <div
                    key={blog.id}
                    onClick={() => onOpenBlog(blog)}
                    className={`${styles.bgCard} p-4 rounded-2xl border ${styles.borderMain} hover:border-purple-400 cursor-pointer transition-all hover:shadow-md flex flex-col gap-2`}
                  >
                    {blog.listName && <div className="text-[9px] font-black text-purple-500">{blog.listName}</div>}
                    <h4 className="font-black text-xs line-clamp-1 group-hover:text-purple-600">{blog.title}</h4>
                    <div className="flex items-center justify-between text-[9px] text-slate-500 font-bold">
                      <div className="flex items-center gap-2">
                        {Object.keys(blog.likes || {}).length > 0 && (
                          <span className="text-pink-500 flex items-center gap-0.5">
                            <Icon name="Heart" size={8} className="fill-pink-500" />
                            {Object.keys(blog.likes).length}
                          </span>
                        )}
                        <span>💬 {blog.comments?.length || 0}</span>
                      </div>
                      <span>{new Date(blog.time).toLocaleDateString('ja-JP')}</span>
                    </div>
                  </div>
                ))}
              {blogs.filter((b) => b.u === pUser.id).length === 0 && (
                <p className="text-[10px] text-slate-400 text-center italic py-4">ブログはありません</p>
              )}
            </div>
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
        <img
          src={sanitizeImageSrc(selectedReelTweet.img) || selectedReelTweet.img}
          onClick={() => setZoomedImage(selectedReelTweet.img)}
          className="max-w-full max-h-full object-contain cursor-zoom-in hover:scale-[1.01] transition duration-300"
          referrerPolicy="no-referrer"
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

const ALL_REACTION_EMOJIS = [
  '👍', '❤️', '😂', '🥹', '😍', '🤣', '😊', '😭', '🙏', '🎉', '🔥', '✨',
  '💯', '👀', '🫡', '🤔', '🫠', '🥳', '🫶', '👏', '🙌', '🤝', '💪', '😮',
  '😱', '😡', '😴', '🤯', '😇', '😎', '🥺', '💀', '👻', '🤡', '🐱', '🐶',
  '🐻', '🐰', '🦊', '🐼', '🐸', '🐣', '🍕', '🍜', '🍣', '🍰', '🍦', '🧁',
  '☕', '🧋', '🍺', '🍓', '🌸', '🍀', '🌈', '⭐', '🌙', '⚡', '🎵', '🎤',
  '🎮', '⚽', '📚', '💡', '📌', '✅', '❌', '❓', '❗', '👑', '💎', '🎁',
];

interface LineContextMenuModalProps {
  message: any;
  loginUserId?: string;
  isAdmin: boolean;
  canPinMessage?: boolean;
  canDeleteMessage?: boolean;
  room: string;
  getDisplayMessageText: (m: any) => string;
  getDisplayMessageImage: (m: any) => string;
  renderTextWithLinksAndTags: (text: string, isMe?: boolean) => React.ReactNode;
  getCustomInlineStyle: (target: string) => React.CSSProperties;
  isBookmarked: boolean;
  extractSingleReactionEmoji: (raw: string) => string;
  parseQuotedReplyMessage: (rawText: string | undefined | null) => { bodyText: string } | null;
  onClose: () => void;
  onToggleReaction: (m: any, emoji: string) => void;
  onCopyText: (txt: string) => void;
  onTogglePinMessage: (m: any, nextPinned: boolean) => Promise<void>;
  onEditMessage: (m: any) => void;
  onRequestDelete: (m: any) => void;
  onRequestReport: (m: any, preview: any) => void;
  onReplyToMessage: (replyInfo: { u: string; preview: string; roomId: string }) => void;
  onSaveOrOpenBookmark: (m: any) => void;
  readCount?: number;
  onShowReadReceipts?: (m: any) => void;
  onUpdateMessageDisappearingTtl?: (m: any, ttlMs: number) => Promise<void> | void;
  onOpenSubThread?: (m: any) => void;
}

export const LineContextMenuModal: React.FC<LineContextMenuModalProps> = ({
  message: m,
  loginUserId,
  isAdmin,
  canPinMessage = true,
  canDeleteMessage,
  room,
  getDisplayMessageText,
  getDisplayMessageImage,
  renderTextWithLinksAndTags,
  getCustomInlineStyle,
  isBookmarked,
  extractSingleReactionEmoji,
  parseQuotedReplyMessage,
  onClose,
  onToggleReaction,
  onCopyText,
  onTogglePinMessage,
  onEditMessage,
  onRequestDelete,
  onRequestReport,
  onReplyToMessage,
  onSaveOrOpenBookmark,
  readCount = 0,
  onShowReadReceipts,
  onUpdateMessageDisappearingTtl,
  onOpenSubThread,
}) => {
  const [showAllReactionEmojis, setShowAllReactionEmojis] = useState(false);
  const [customReactionEmoji, setCustomReactionEmoji] = useState('');
  const [showTimerPicker, setShowTimerPicker] = useState(false);

  const isMe = m.u === loginUserId;
  const isViewOnce = isViewOnceMessage(m);
  const isCurrentlyPinned = !!m.isPinned;
  const previewText = isViewOnce ? '[一度きりメッセージ]' : getDisplayMessageText(m);
  const previewImg = isViewOnce ? '' : getDisplayMessageImage(m);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center p-4 select-none animate-fadeIn overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm flex flex-col items-center gap-3.5 animate-scaleUp my-auto"
      >
        <div className="bg-[#1c1c1e] border border-white/10 rounded-full px-3.5 py-2 flex items-center gap-3.5 shadow-2xl">
          {['🐱', '🍦', '🧁', '👎', '🎤', '🔥'].map((emoji) => {
            const hasReacted = (m.reactions?.[emoji] || []).includes(loginUserId);
            return (
              <button
                key={emoji}
                onClick={() => {
                  onToggleReaction(m, emoji);
                  onClose();
                }}
                className="text-2xl hover:scale-125 transition-transform duration-150 cursor-pointer bg-transparent border-0 p-0 flex items-center justify-center relative"
                title={`${emoji} でリアクション`}
              >
                {emoji}
                {hasReacted && (
                  <span className="absolute -bottom-1 -right-1 w-2 h-2 bg-purple-500 rounded-full ring-1 ring-white" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowAllReactionEmojis((v) => !v)}
            className={`w-8 h-8 rounded-full flex items-center justify-center border-0 cursor-pointer transition ${
              showAllReactionEmojis ? 'bg-purple-600 text-white' : 'bg-white/10 hover:bg-white/20 text-zinc-200'
            }`}
            title="すべての絵文字から選ぶ"
          >
            <Icon name={showAllReactionEmojis ? 'X' : 'Plus'} size={16} />
          </button>
        </div>

        {showAllReactionEmojis && (
          <div className="w-full bg-[#1c1c1e] border border-white/10 rounded-3xl p-3 shadow-2xl space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const picked = extractSingleReactionEmoji(customReactionEmoji);
                if (!picked) return;
                onToggleReaction(m, picked);
                onClose();
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={customReactionEmoji}
                onChange={(e) => setCustomReactionEmoji(e.target.value)}
                placeholder="キーボードから好きな絵文字を入力..."
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-white text-sm outline-none focus:border-purple-500"
              />
              <button
                type="submit"
                disabled={!customReactionEmoji.trim()}
                className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-xs font-black border-0 cursor-pointer shrink-0 transition"
              >
                追加
              </button>
            </form>
            <div className="grid grid-cols-8 gap-1 max-h-40 overflow-y-auto pr-0.5">
              {ALL_REACTION_EMOJIS.map((emoji) => {
                const hasReacted = (m.reactions?.[emoji] || []).includes(loginUserId);
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onToggleReaction(m, emoji);
                      onClose();
                    }}
                    className={`text-xl py-1.5 rounded-xl border-0 cursor-pointer transition hover:scale-115 flex items-center justify-center ${
                      hasReacted ? 'bg-purple-600/40 ring-1 ring-purple-400' : 'bg-transparent hover:bg-white/10'
                    }`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          className={`p-4 rounded-[22px] max-w-[85%] text-sm break-words [overflow-wrap:anywhere] shadow-xl select-all ${
            isMe
              ? 'bg-purple-600 text-white rounded-tr-[4px] self-end ml-12'
              : 'bg-zinc-800 text-zinc-100 rounded-tl-[4px] self-start mr-12'
          }`}
          style={isMe ? getCustomInlineStyle('primary') : {}}
        >
          {previewImg && (
            <img src={previewImg} className="max-w-full max-h-40 object-contain rounded-xl mb-2" referrerPolicy="no-referrer" />
          )}
          {m.isSticker ? (
            previewText.startsWith('data:') && sanitizeImageSrc(previewText) ? (
              <img src={sanitizeImageSrc(previewText)!} className="max-w-[120px] rounded-xl" referrerPolicy="no-referrer" />
            ) : (
              <span className="text-3xl inline-block">{previewText}</span>
            )
          ) : (
            previewText && <p className="whitespace-pre-wrap leading-relaxed">{renderTextWithLinksAndTags(previewText, isMe)}</p>
          )}
        </div>

        <div className="bg-[#1c1c1e] border border-white/10 rounded-3xl p-3 w-72 shadow-2xl flex flex-col divide-y divide-white/5 overflow-hidden">
          {!isViewOnce && (
            <button
              onClick={() => {
                onCopyText(previewText || previewImg || 'スタンプ');
                onClose();
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-zinc-200 hover:text-white flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Copy" size={14} className="text-zinc-400" />
              <span>コピー</span>
            </button>
          )}

          {canPinMessage && !isViewOnce && (
            <button
              onClick={async () => {
                await onTogglePinMessage(m, !isCurrentlyPinned);
                onClose();
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-zinc-200 hover:text-white flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Pin" size={14} className={isCurrentlyPinned ? 'text-purple-400 fill-current' : 'text-zinc-400'} />
              <span>{isCurrentlyPinned ? 'ピン留め解除' : 'ピン留め'}</span>
            </button>
          )}

          {isMe && !isViewOnce && !m.isSticker && !m.pollId && !m.giftId && (
            <button
              onClick={() => {
                onClose();
                onEditMessage(m);
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-purple-300 hover:text-purple-200 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Edit3" size={14} className="text-purple-400" />
              <span>メッセージを編集</span>
            </button>
          )}

          {isMe &&
            isBetaFeatureEnabled('disappearing_messages') &&
            isDisappearingEligibleRoom(m.roomId || room) &&
            onUpdateMessageDisappearingTtl && (
              <div className="px-4 py-3 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowTimerPicker((v) => !v)}
                  className="w-full text-left text-sky-300 hover:text-sky-200 flex items-center justify-between gap-2 bg-transparent border-0 p-0 cursor-pointer font-bold text-xs transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <Icon name="Timer" size={14} className="text-sky-400" />
                    <span>消滅タイマーを変更</span>
                  </span>
                  <span className="text-[10px] opacity-75">
                    {typeof m.expiresAt === 'number' && m.expiresAt > 0 ? '設定中' : 'オフ'}
                  </span>
                </button>
                {showTimerPicker && (
                  <div className="grid grid-cols-4 gap-1 pt-1">
                    {DISAPPEARING_TIMER_OPTIONS.map((opt) => (
                      <button
                        key={opt.ms}
                        type="button"
                        onClick={async () => {
                          await onUpdateMessageDisappearingTtl(m, opt.ms);
                          onClose();
                        }}
                        className="py-1.5 px-1 rounded-lg bg-white/10 hover:bg-sky-600 text-white text-[10px] font-black border-0 cursor-pointer transition"
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

          {(canDeleteMessage !== undefined ? canDeleteMessage : (isMe || isAdmin)) && (
            <button
              onClick={() => {
                onRequestDelete(m);
                onClose();
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-rose-900/20 text-rose-400 hover:text-rose-300 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Trash2" size={14} className="text-rose-400" />
              <span>メッセージを完全削除</span>
            </button>
          )}

          {!isMe && (
            <button
              onClick={() => {
                onRequestReport(m, previewText || previewImg || m.isSticker);
                onClose();
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-rose-900/10 text-rose-400 hover:text-rose-300 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Flag" size={14} className="text-rose-400" />
              <span>このメッセージを通報する</span>
            </button>
          )}

          <button
            onClick={() => {
              const sourceText = previewText;
              const parsedExisting = parseQuotedReplyMessage(sourceText);
              const cleanSourceText = parsedExisting ? parsedExisting.bodyText : sourceText || '';
              const preview = m.isSticker
                ? '[スタンプ]'
                : cleanSourceText
                ? cleanSourceText.length > 32
                  ? cleanSourceText.substring(0, 32) + '...'
                  : cleanSourceText
                : previewImg
                ? '[メディアファイル]'
                : 'メッセージ';
              onClose();
              onReplyToMessage({
                u: m.isAnonymous ? '匿名' : m.u,
                preview,
                roomId: m.roomId || room,
              });
            }}
            className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-zinc-200 hover:text-white flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
          >
            <Icon name="CornerUpLeft" size={14} className="text-zinc-400" />
            <span>リプライ</span>
          </button>

          {onOpenSubThread && !isViewOnce && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSubThread(m);
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-indigo-300 hover:text-indigo-200 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="MessageSquare" size={14} className="text-indigo-400" />
              <span>スレッドで返信</span>
            </button>
          )}

          {onShowReadReceipts && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onShowReadReceipts(m);
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-[#a0e75a] hover:text-[#bef264] flex items-center justify-between gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <span className="flex items-center gap-3">
                <Icon name="CheckCheck" size={14} className="text-[#85E249]" />
                <span>既読したユーザーを見る</span>
              </span>
              <span className="text-[11px] font-black tabular-nums opacity-85">
                {readCount}人
              </span>
            </button>
          )}

          {!isViewOnce && (
            <button
              onClick={() => {
                onClose();
                onSaveOrOpenBookmark(m);
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-amber-300 hover:text-amber-200 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Bookmark" size={14} className={isBookmarked ? 'text-amber-400 fill-current' : 'text-amber-400'} />
              <span>{isBookmarked ? 'ブックマーク整理・リスト追加' : 'ブックマーク / リストに保存'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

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
