import React, { useRef, useState } from 'react';
import Icon from '../../common/Icon';
import { isBetaFeatureEnabled } from '../../../lib/constants/appVersion';
import OfficialBadge, { isOfficialUserVerified } from '../../common/OfficialBadge';
import { formatTimeoutRemaining, isUserTimedOut, type TimeoutRecord } from '../../../lib/admin/timeoutHelpers';
import {
  TimelineLockBadge,
  canViewUserTimeline,
  getFollowerIds,
  getFollowingIds,
  getMutualFollowIds,
  getTimelineVisibilityMeta,
  getUserTimelineVisibility,
  isLockedAccount,
} from '../../../lib/social/timelinePrivacyHelpers';
import { isUserBlocked, type BlockedUsersMap } from '../../../lib/social/blockHelpers';
import { useI18n } from '../../../lib/i18n/useI18n';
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
