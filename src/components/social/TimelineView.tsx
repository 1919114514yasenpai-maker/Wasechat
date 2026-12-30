import React, { Suspense } from 'react';
import Icon from '../common/Icon';
import OfficialBadge, { isOfficialUserVerified } from '../common/OfficialBadge';
import { UserLabel } from '../common/UserIdentity';
import { AppThemeStyles } from '../../lib/constants/themeStyles';
import { estimateDataUrlKb } from '../../lib/media/imageCompress';
import { sanitizeImageSrc } from '../../lib/security/quantumCrypto';
import { getCurrentWeeklyChallenge } from '../../lib/social/creatorEconomy';
import {
  TimelineLockBadge,
  canViewTweet,
  getUserTimelineVisibility,
} from '../../lib/social/timelinePrivacyHelpers';
import type { BookmarkItem, BookmarkListItem } from '../../lib/social/bookmarkHelpers';
import { isUserBlocked, type BlockedUsersMap } from '../../lib/social/blockHelpers';
import { lazyWithRetry } from '../../lib/network/lazyWithRetry';
import { useI18n } from '../../lib/i18n/useI18n';
import { SpoilerImage } from '../common/SpoilerContent';
import { parseSpoilerImageText } from '../../lib/chat/spoiler';

const ReelsView = lazyWithRetry(() => import('./ReelsView'));

export interface TimelineViewProps {
  theme: string;
  styles: AppThemeStyles;
  getCustomInlineStyle: (type: string) => React.CSSProperties;
  timelineTab: 'all' | 'recommended' | 'following' | 'media' | 'bookmarks';
  setTimelineTab: (tab: any) => void;
  myFollowingList: string[];
  tweets: any[];
  filteredTweets: any[];
  pinnedTweetId: string | null;
  deletedDocIds: string[];
  deletedDocIdSet: Set<string>;
  loginUser: any;
  dbUsers: Record<string, any>;
  activeUserAuthRecord: any;
  lowDataMode: boolean;
  revealedImageIds: Record<string, boolean>;
  setRevealedImageIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  timelineSearchQuery: string;
  setTimelineSearchQuery: (q: string) => void;
  selectedHashTag: string;
  setSelectedHashTag: (tag: string) => void;
  timelineLimitBoost: number;
  setTimelineLimitBoost: React.Dispatch<React.SetStateAction<number>>;
  firebaseError: string;
  recentSavedBookmark: BookmarkItem | null;
  setRecentSavedBookmark: (bm: BookmarkItem | null) => void;
  bookmarks: BookmarkItem[];
  bookmarkLists: BookmarkListItem[];
  activeBookmarkFilter: string;
  setActiveBookmarkFilter: (filter: string) => void;
  setBookmarkPickerTarget: (bm: BookmarkItem | null) => void;
  setEditingBookmarkList: (list: BookmarkListItem | null) => void;
  setIsBookmarkListEditOpen: (v: boolean) => void;
  setSharingBookmarkList: (list: BookmarkListItem | null) => void;
  handleRemoveBookmark: (bookmarkId: string) => void;
  onToggleBookmarkTweetLike: (liveTweet: any) => Promise<void>;
  pendingReceivedCheersCount: number;
  readyMissionCount: number;
  activeTweetSpotlight: { spot: any; tweet: any } | null;
  stories: any[];
  setActiveStoryUser: (uid: string | null) => void;
  setCurrentStoryIndex: (idx: number) => void;
  setIsStoryFormOpen: (v: boolean) => void;
  setSelectedReelTweet: (t: any) => void;
  setIsTweetFormOpen: (v: boolean) => void;
  setIsAnonymousPost: (v: boolean) => void;
  setIsPrivacyModalOpen: (v: boolean) => void;
  setIsMissionsModalOpen: (v: boolean) => void;
  setTweetChallengeTag: (tag: string | null) => void;
  setTweetHashtags: React.Dispatch<React.SetStateAction<string[]>>;
  setRoom: (r: string) => void;
  setZoomedImage: (src: string | null) => void;
  setProfileTarget: (uid: string) => void;
  showToast: (msg: string) => void;
  shopFrames: any[];
  shopStickerPacks: any[];
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  renderTextWithLinksAndTags: (text: string, inverse?: boolean) => React.ReactNode;
  renderTweetCard: (t: any, isPinned: boolean) => React.ReactNode;
  blockedUsers?: BlockedUsersMap;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  theme,
  styles,
  getCustomInlineStyle,
  timelineTab,
  setTimelineTab,
  myFollowingList,
  tweets,
  filteredTweets,
  pinnedTweetId,
  deletedDocIds,
  deletedDocIdSet,
  loginUser,
  dbUsers,
  activeUserAuthRecord,
  lowDataMode,
  revealedImageIds,
  setRevealedImageIds,
  timelineSearchQuery,
  setTimelineSearchQuery,
  selectedHashTag,
  setSelectedHashTag,
  timelineLimitBoost,
  setTimelineLimitBoost,
  firebaseError,
  recentSavedBookmark,
  setRecentSavedBookmark,
  bookmarks,
  bookmarkLists,
  activeBookmarkFilter,
  setActiveBookmarkFilter,
  setBookmarkPickerTarget,
  setEditingBookmarkList,
  setIsBookmarkListEditOpen,
  setSharingBookmarkList,
  handleRemoveBookmark,
  onToggleBookmarkTweetLike,
  pendingReceivedCheersCount,
  readyMissionCount,
  activeTweetSpotlight,
  stories,
  setActiveStoryUser,
  setCurrentStoryIndex,
  setIsStoryFormOpen,
  setSelectedReelTweet,
  setIsTweetFormOpen,
  setIsAnonymousPost,
  setIsPrivacyModalOpen,
  setIsMissionsModalOpen,
  setTweetChallengeTag,
  setTweetHashtags,
  setRoom,
  setZoomedImage,
  setProfileTarget,
  showToast,
  shopFrames,
  shopStickerPacks,
  renderAvatarBox,
  renderTextWithLinksAndTags,
  renderTweetCard,
  blockedUsers,
}) => {
  const { t, locale } = useI18n();
  return (
    <div className="flex-1 flex flex-col overflow-hidden relative min-h-0 w-full">
      {timelineTab !== 'bookmarks' && (
        <div
          className={`px-3 pt-3.5 pb-0 border-b shrink-0 z-20 shadow-sm ${styles.headerClass}`}
          style={getCustomInlineStyle('card')}
        >
          <div className="max-w-xl mx-auto flex text-[11px] sm:text-xs font-bold overflow-x-auto no-scrollbar">
            <button
              onClick={() => setTimelineTab('all')}
              className={`flex-1 min-w-[78px] pb-3 transition-all border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${
                timelineTab === 'all'
                  ? 'border-purple-600 text-purple-600 dark:text-purple-400 font-bold'
                  : 'border-transparent text-slate-400'
              }`}
              style={timelineTab === 'all' ? getCustomInlineStyle('primaryBorder') : {}}
            >
              <Icon name="Globe" size={12} />
              {t('timeline.all')}
            </button>
            <button
              onClick={() => setTimelineTab('recommended')}
              className={`flex-1 min-w-[74px] pb-3 transition-all border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${
                timelineTab === 'recommended'
                  ? 'border-purple-600 text-purple-600 dark:text-purple-400 font-bold'
                  : 'border-transparent text-slate-400'
              }`}
              style={timelineTab === 'recommended' ? getCustomInlineStyle('primaryBorder') : {}}
            >
              <Icon name="Sparkles" size={12} />
              {t('timeline.recommended')}
            </button>
            <button
              onClick={() => setTimelineTab('following')}
              className={`flex-1 min-w-[92px] pb-3 transition-all border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${
                timelineTab === 'following'
                  ? 'border-purple-600 text-purple-600 dark:text-purple-400 font-bold'
                  : 'border-transparent text-slate-400'
              }`}
              style={timelineTab === 'following' ? getCustomInlineStyle('primaryBorder') : {}}
            >
              <Icon name="Heart" size={12} />
              {t('timeline.followingCount', { count: myFollowingList.length })}
            </button>
            <button
              onClick={() => setTimelineTab('media')}
              className={`flex-1 min-w-[74px] pb-3 transition-all border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${
                timelineTab === 'media'
                  ? 'border-purple-600 text-purple-600 dark:text-purple-400 font-bold'
                  : 'border-transparent text-slate-400'
              }`}
              style={timelineTab === 'media' ? getCustomInlineStyle('primaryBorder') : {}}
            >
              <Icon name="Image" size={12} />
              {t('timeline.mediaReels')}
            </button>
          </div>
        </div>
      )}

      {timelineTab === 'media' ? (
        <Suspense
          fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('timeline.loadingReels')}</div>}
        >
          <ReelsView
            tweets={tweets}
            deletedDocIds={deletedDocIds}
            loginUser={loginUser}
            dbUsers={dbUsers}
            lowDataMode={lowDataMode}
            revealedImageIds={revealedImageIds}
            setRevealedImageIds={setRevealedImageIds}
            setSelectedReelTweet={setSelectedReelTweet}
            onOpenImagePost={() => {
              setIsTweetFormOpen(true);
              setIsAnonymousPost(false);
            }}
            renderAvatarBox={renderAvatarBox}
            estimateDataUrlKb={estimateDataUrlKb}
            getCustomInlineStyle={getCustomInlineStyle}
            shopFrames={shopFrames}
            shopStickerPacks={shopStickerPacks}
            theme={theme}
            blockedUsers={blockedUsers}
          />
        </Suspense>
      ) : (
        <>
          <div
            className={`p-3 border-b shrink-0 z-10 ${styles.headerClass} bg-slate-50/50 dark:bg-slate-905_opacity/10`}
            style={getCustomInlineStyle('card')}
          >
            <div className="max-w-xl mx-auto flex items-center gap-2">
              <div className="relative flex-1 flex items-center min-w-0">
                <span className="absolute left-3 text-slate-400">
                  <Icon name="Search" size={14} />
                </span>
                <input
                  value={timelineSearchQuery}
                  onChange={(e) => setTimelineSearchQuery(e.target.value)}
                  placeholder={
                    timelineTab === 'bookmarks'
                      ? t('timeline.searchBookmarks')
                      : t('timeline.searchPosts')
                  }
                  className={`w-full pl-9 pr-8 py-2 text-[16px] sm:text-xs font-bold rounded-xl outline-none border transition-all ${styles.bgInput} focus:border-purple-500`}
                />
                {timelineSearchQuery && (
                  <button
                    onClick={() => setTimelineSearchQuery('')}
                    className="absolute right-2.5 text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-1"
                    title={t('common.clear')}
                  >
                    <Icon name="X" size={12} />
                  </button>
                )}
              </div>
              <TimelineLockBadge
                visibility={getUserTimelineVisibility(activeUserAuthRecord)}
                size={12}
                showLabel
                labelPrefix={t('timeline.defaultPrefix')}
                onClick={() => setIsPrivacyModalOpen(true)}
              />
            </div>
          </div>

          <div id="timeline-container" className="flex-1 overflow-y-auto min-h-0 p-4 pb-0 md:pb-0 space-y-4 relative ">
            <div className="max-w-xl mx-auto space-y-4 pb-20">
              {firebaseError && (
                <div
                  className={`p-4 rounded-xl border text-xs font-bold leading-relaxed shadow-sm ${
                    theme === 'dark'
                      ? 'bg-amber-950/40 border-amber-900/50 text-amber-300'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
                  }`}
                >
                  <Icon name="AlertTriangle" size={14} className="inline mr-1" />
                  {t('timeline.dbError')}
                  <br />
                  <span className="opacity-80 text-[10px] mt-1 block font-medium">{firebaseError}</span>
                </div>
              )}

              {recentSavedBookmark && timelineTab !== 'bookmarks' && (
                <div
                  className={`${styles.bgCard} border border-amber-500/40 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 animate-fadeIn shadow-sm`}
                >
                  <div className="flex items-center gap-2 min-w-0 text-xs font-bold">
                    <Icon name="Bookmark" size={15} className="text-amber-500 fill-current shrink-0" />
                    <span className="truncate">{t('timeline.bookmarkSavedPrompt')}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const target = recentSavedBookmark;
                        setRecentSavedBookmark(null);
                        setBookmarkPickerTarget(target);
                      }}
                      className="min-h-[34px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black border-0 cursor-pointer"
                    >
                      {t('timeline.organize')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecentSavedBookmark(null)}
                      className="p-1.5 text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
                      aria-label={t('common.close')}
                    >
                      <Icon name="X" size={14} />
                    </button>
                  </div>
                </div>
              )}

              {timelineTab === 'bookmarks' ? (
                (() => {
                  const activeListObj = bookmarkLists.find((l) => l.id === activeBookmarkFilter) || null;
                  const filteredBookmarks = bookmarks.filter((b) => {
                    if (activeBookmarkFilter === 'tweets' && b.targetType !== 'tweet') return false;
                    if (activeBookmarkFilter === 'messages' && b.targetType !== 'message') return false;
                    if (activeBookmarkFilter === 'unassigned' && (b.listIds || []).length > 0) return false;
                    if (
                      activeBookmarkFilter !== 'all' &&
                      activeBookmarkFilter !== 'tweets' &&
                      activeBookmarkFilter !== 'messages' &&
                      activeBookmarkFilter !== 'unassigned' &&
                      !(b.listIds || []).includes(activeBookmarkFilter)
                    ) {
                      return false;
                    }
                    if (timelineSearchQuery.trim()) {
                      const q = timelineSearchQuery.toLowerCase();
                      const listNames = bookmarkLists
                        .filter((l) => (b.listIds || []).includes(l.id))
                        .map((l) => l.name)
                        .join(' ');
                      const hay = `${b.previewText || ''} ${b.authorId || ''} ${b.note || ''} ${b.roomName || ''} ${listNames}`.toLowerCase();
                      if (!hay.includes(q)) return false;
                    }
                    return true;
                  });

                  return (
                    <div className="space-y-3.5 animate-fadeIn">
                      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                        {[
                          { id: 'all', label: t('timeline.bookmarksAll', { count: bookmarks.length }) },
                          { id: 'tweets', label: t('timeline.bookmarksTweets', { count: bookmarks.filter((b) => b.targetType === 'tweet').length }) },
                          { id: 'messages', label: t('timeline.bookmarksMessages', { count: bookmarks.filter((b) => b.targetType === 'message').length }) },
                          { id: 'unassigned', label: t('timeline.bookmarksUnassigned') },
                        ].map((chip) => (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setActiveBookmarkFilter(chip.id)}
                            className={`min-h-[38px] px-3 rounded-xl text-xs font-bold shrink-0 border cursor-pointer transition-colors ${
                              activeBookmarkFilter === chip.id
                                ? 'bg-purple-600 border-purple-600 text-white'
                                : `${styles.bgCard} ${styles.borderMain} ${styles.textMuted} hover:border-purple-500`
                            }`}
                            style={activeBookmarkFilter === chip.id ? getCustomInlineStyle('primary') : undefined}
                          >
                            {chip.label}
                          </button>
                        ))}

                        {bookmarkLists.map((l) => {
                          const count = bookmarks.filter((b) => (b.listIds || []).includes(l.id)).length;
                          return (
                            <button
                              key={l.id}
                              type="button"
                              onClick={() => setActiveBookmarkFilter(l.id)}
                              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold shrink-0 border cursor-pointer flex items-center gap-1.5 transition-colors ${
                                activeBookmarkFilter === l.id
                                  ? 'bg-purple-600 border-purple-600 text-white'
                                  : `${styles.bgCard} ${styles.borderMain} hover:border-purple-500`
                              }`}
                              style={activeBookmarkFilter === l.id ? getCustomInlineStyle('primary') : undefined}
                            >
                              <span>{l.emoji || '📌'}</span>
                              <span>{l.name}</span>
                              <span className="opacity-75 text-[11px]">({count})</span>
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => {
                            setEditingBookmarkList(null);
                            setIsBookmarkListEditOpen(true);
                          }}
                          className="min-h-[38px] px-3 rounded-xl text-xs font-black shrink-0 border border-dashed border-purple-500/60 text-purple-600 dark:text-purple-300 bg-transparent hover:bg-purple-500/10 cursor-pointer flex items-center gap-1"
                        >
                          <Icon name="FolderPlus" size={14} /> {t('timeline.newList')}
                        </button>
                      </div>

                      {activeListObj && (
                        <div
                          className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3`}
                          style={getCustomInlineStyle('card')}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 font-black text-sm">
                              <span className="text-lg">{activeListObj.emoji || '📌'}</span>
                              <span className="truncate">{activeListObj.name}</span>
                            </div>
                            <div className={`text-[11px] ${styles.textMuted} mt-1`}>
                              {t('timeline.itemCount', { count: filteredBookmarks.length })}
                              {activeListObj.description ? ` · ${activeListObj.description}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBookmarkList(activeListObj);
                                setIsBookmarkListEditOpen(true);
                              }}
                              className={`min-h-[38px] px-3 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} text-xs font-bold cursor-pointer flex items-center gap-1`}
                            >
                              <Icon name="Edit3" size={13} /> {t('timeline.edit')}
                            </button>
                            <button
                              type="button"
                              disabled={filteredBookmarks.length === 0}
                              onClick={() => setSharingBookmarkList(activeListObj)}
                              className="min-h-[38px] px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer flex items-center gap-1 disabled:opacity-40"
                              style={getCustomInlineStyle('primary')}
                            >
                              <Icon name="Share2" size={13} /> {t('timeline.shareToChat')}
                            </button>
                          </div>
                        </div>
                      )}

                      {filteredBookmarks.length === 0 ? (
                        <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl py-12 px-6 text-center space-y-3`}>
                          <div className="text-3xl opacity-80">🔖</div>
                          <div className="font-black text-sm">
                            {bookmarks.length === 0 ? t('timeline.noBookmarks') : t('timeline.noMatchingBookmarks')}
                          </div>
                          <button
                            type="button"
                            onClick={() => setTimelineTab('all')}
                            className="min-h-[40px] px-4 rounded-xl bg-purple-600 text-white text-xs font-black border-0 cursor-pointer"
                            style={getCustomInlineStyle('primary')}
                          >
                            {t('timeline.browsePosts')}
                          </button>
                        </div>
                      ) : (
                        filteredBookmarks.map((bm) => {
                          const liveTweet = bm.targetType === 'tweet' ? tweets.find((t) => t.id === bm.targetId) : null;
                          const isAnonBm = Boolean(bm.isAnonymous) || bm.authorId === 'anon';
                          const listLabels = bookmarkLists
                            .filter((l) => (bm.listIds || []).includes(l.id))
                            .map((l) => `${l.emoji || '📌'} ${l.name}`);
                          const liveLikes = liveTweet?.likes ? Object.keys(liveTweet.likes) : [];
                          const isLiveLiked = Boolean(liveTweet && loginUser?.id && liveLikes.includes(loginUser.id));

                          return (
                            <div
                              key={bm.id}
                              className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 flex flex-col gap-3 animate-fadeIn`}
                              style={getCustomInlineStyle('card')}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div
                                  onClick={() => !isAnonBm && setProfileTarget(bm.authorId)}
                                  className={`flex items-center gap-3 min-w-0 ${!isAnonBm ? 'cursor-pointer' : ''}`}
                                >
                                  {renderAvatarBox(bm.authorId, isAnonBm, 'w-10 h-10 text-xs')}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <UserLabel
                                        userId={isAnonBm ? t('timeline.anonUser') : bm.authorId}
                                        textClassName="font-bold text-sm text-slate-800 dark:text-white"
                                      />
                                    </div>
                                    <div className={`text-[11px] ${styles.textMuted} mt-0.5 font-medium truncate`}>
                                      {bm.targetType === 'tweet' ? t('timeline.timelinePost') : bm.roomName || t('timeline.chatMessageFallback')}
                                      {' · '}
                                      {new Date(bm.sourceTime || bm.createdAt).toLocaleString(locale)}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setBookmarkPickerTarget(bm)}
                                  className="min-h-[36px] px-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[11px] font-black border-0 cursor-pointer shrink-0 flex items-center gap-1"
                                >
                                  <Icon name="Folder" size={13} /> {t('timeline.organize')}
                                </button>
                              </div>

                              {(() => {
                                const rawBmText = liveTweet?.t || bm.previewText || '';
                                const parsedBm = parseSpoilerImageText(rawBmText);
                                const safeBmImg = sanitizeImageSrc(liveTweet?.img || bm.previewImg);
                                return (
                                  <>
                                    {parsedBm.bodyText && (
                                      <p className="text-[13px] md:text-sm whitespace-pre-wrap leading-relaxed break-all tracking-wide text-slate-800 dark:text-slate-200">
                                        {renderTextWithLinksAndTags(parsedBm.bodyText)}
                                      </p>
                                    )}
                                    {safeBmImg && (
                                      <SpoilerImage
                                        src={safeBmImg}
                                        isSpoiler={parsedBm.isSpoilerImage}
                                        imgClassName="w-full h-auto max-h-[320px] object-contain"
                                        containerClassName={`w-full overflow-hidden rounded-xl border ${styles.borderMain} bg-black/5 max-h-[320px] flex items-center justify-center relative`}
                                        onZoomImage={(src) => setZoomedImage(src)}
                                      />
                                    )}
                                  </>
                                );
                              })()}

                              {bm.note && (
                                <div className={`text-xs ${styles.textMuted} pl-3 border-l-2 border-purple-500/60 leading-relaxed`}>
                                  {t('timeline.memoLabel', { note: bm.note })}
                                </div>
                              )}

                              {listLabels.length > 0 && (
                                <div className={`text-[11px] font-medium ${styles.textMuted}`}>
                                  {t('timeline.listSummaryLabel', { lists: listLabels.join(' · ') })}
                                </div>
                              )}

                              <div
                                className={`flex items-center justify-between gap-2 pt-3 border-t ${styles.borderMain} text-xs font-semibold ${styles.textMuted}`}
                              >
                                <div className="flex items-center gap-4">
                                  {liveTweet && (
                                    <button
                                      type="button"
                                      onClick={() => onToggleBookmarkTweetLike(liveTweet)}
                                      className={`flex items-center gap-1 bg-transparent border-0 cursor-pointer py-1 ${
                                        isLiveLiked ? 'text-pink-500' : 'hover:text-pink-400'
                                      }`}
                                    >
                                      <Icon name="Heart" size={14} className={isLiveLiked ? 'fill-current' : ''} /> {t('timeline.likeCount', { count: liveLikes.length })}
                                    </button>
                                  )}
                                  {bm.targetType === 'message' && bm.roomId && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRoom(bm.roomId!);
                                        showToast(t('timeline.openedChatToast', { room: bm.roomName || t('timeline.chatMessageFallback') }));
                                      }}
                                      className="flex items-center gap-1 bg-transparent border-0 cursor-pointer py-1 hover:text-purple-500"
                                    >
                                      <Icon name="MessageCircle" size={14} /> {t('timeline.goToChat')}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(liveTweet?.t || bm.previewText || '');
                                      showToast(t('timeline.copiedTextToast'));
                                    }}
                                    className="flex items-center gap-1 bg-transparent border-0 cursor-pointer py-1 hover:text-purple-500"
                                  >
                                    <Icon name="Copy" size={14} /> {t('common.copy')}
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveBookmark(bm.id)}
                                  className="flex items-center gap-1 bg-transparent border-0 cursor-pointer py-1 text-rose-500 hover:underline"
                                >
                                  <Icon name="Trash2" size={13} /> {t('timeline.removeBookmark')}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })()
              ) : (
                <>
                  {(() => {
                    const weeklyChallenge = getCurrentWeeklyChallenge();
                    const badgeCount = pendingReceivedCheersCount + readyMissionCount;
                    return (
                      <div
                        className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-3.5 mb-4 flex items-center justify-between gap-3 flex-wrap`}
                        style={getCustomInlineStyle('card')}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-black text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                            <span>{weeklyChallenge.icon}</span>
                            <span>{t('timeline.weeklyChallenge')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedHashTag('#' + weeklyChallenge.tag);
                                setTimelineTab('all');
                              }}
                              className="hover:underline bg-transparent border-0 p-0 text-purple-600 dark:text-purple-300 font-black cursor-pointer"
                            >
                              #{weeklyChallenge.tag}
                            </button>
                          </div>
                          <div className="text-xs font-black truncate mt-0.5">{weeklyChallenge.title}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setTweetChallengeTag(weeklyChallenge.tag);
                              setTweetHashtags((prev) =>
                                prev.includes(weeklyChallenge.tag) ? prev : [...prev, weeklyChallenge.tag]
                              );
                              setIsTweetFormOpen(true);
                            }}
                            className="min-h-[36px] px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black border-0 cursor-pointer transition"
                            style={getCustomInlineStyle('primary')}
                          >
                            {t('timeline.participate')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsMissionsModalOpen(true)}
                            className={`min-h-[36px] px-3 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-amber-500 text-[11px] font-black cursor-pointer flex items-center gap-1.5 tabular-nums transition`}
                          >
                            <Icon name="Trophy" size={13} className="text-amber-500" />
                            <span>{t('timeline.missions')}</span>
                            {badgeCount > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-black inline-flex items-center justify-center">
                                {badgeCount}
                              </span>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {activeTweetSpotlight && (
                    <div className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3 pb-0.5">
                      <div className="flex items-center justify-between gap-2 mb-2 px-1 text-[11px] font-black text-amber-600 dark:text-amber-400">
                        <span className="flex items-center gap-1.5">
                          <Icon name="Sparkles" size={13} />
                          {t('timeline.spotlightBadge', { sponsor: activeTweetSpotlight.spot.sponsorId })}
                        </span>
                        <span className="tabular-nums text-[10px] opacity-80">
                          〜
                          {new Date(activeTweetSpotlight.spot.expiresAt).toLocaleTimeString(locale, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      {renderTweetCard(activeTweetSpotlight.tweet, false)}
                    </div>
                  )}

                  {(() => {
                    const activeStories = stories.filter(
                      (s: any) =>
                        !deletedDocIdSet.has(s.id) &&
                        Date.now() - (s.time || 0) < 24 * 60 * 60 * 1000 &&
                        !(!s.isAnonymous && isUserBlocked(blockedUsers, s.u, loginUser?.id))
                    );
                    const myActiveStories = activeStories.filter((s: any) => s.u === loginUser.id);
                    const hasMyStory = myActiveStories.length > 0;
                    const otherUids = Array.from(new Set(activeStories.map((s: any) => s.u))).filter(
                      (uid: any) => uid !== loginUser.id
                    );
                    return (
                      <div className={`flex gap-3.5 overflow-x-auto no-scrollbar pb-3.5 border-b ${styles.borderMain} mb-4`}>
                        <div
                          className="flex flex-col items-center shrink-0 cursor-pointer"
                          onClick={() => {
                            if (hasMyStory) {
                              setActiveStoryUser(loginUser.id);
                              setCurrentStoryIndex(0);
                            } else {
                              setIsStoryFormOpen(true);
                            }
                          }}
                        >
                          <div
                            className={`relative w-14 h-14 rounded-full flex items-center justify-center shadow-md ${
                              hasMyStory
                                ? 'p-[3px] bg-gradient-to-tr from-purple-650 via-pink-500 to-amber-400'
                                : 'p-0.5 bg-gradient-to-tr from-pink-500 to-purple-650'
                            }`}
                          >
                            <div className="w-full h-full rounded-full bg-slate-900 border-2 border-white dark:border-slate-900 overflow-hidden flex items-center justify-center">
                              {renderAvatarBox(loginUser.id, false, 'w-full h-full text-xs')}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsStoryFormOpen(true);
                              }}
                              className="absolute bottom-0 right-0 bg-purple-600 hover:bg-purple-700 text-white rounded-full p-0.5 border border-white text-[9px] font-bold shadow-sm cursor-pointer"
                              title={t('timeline.addStory')}
                              aria-label={t('timeline.addStory')}
                            >
                              <Icon name="Plus" size={10} />
                            </button>
                          </div>
                          <span className="text-[10px] font-bold mt-1 text-slate-500 dark:text-slate-400">
                            {hasMyStory ? t('timeline.myStory') : t('timeline.story')}
                          </span>
                        </div>

                        {otherUids.map((sUid: any) => (
                          <div
                            key={sUid}
                            className="flex flex-col items-center shrink-0 cursor-pointer"
                            onClick={() => {
                              setActiveStoryUser(sUid);
                              setCurrentStoryIndex(0);
                            }}
                          >
                            <div className="w-14 h-14 rounded-full p-[3px] bg-gradient-to-tr from-purple-650 via-pink-500 to-amber-400 flex items-center justify-center">
                              <div className="w-full h-full rounded-full bg-slate-100 dark:bg-slate-900 border-2 border-white dark:border-slate-900 overflow-hidden">
                                {renderAvatarBox(sUid, false, 'w-full h-full text-xs')}
                              </div>
                            </div>
                            <span className="text-[10px] font-bold mt-1 max-w-[74px] flex items-center gap-0.5 text-slate-500 dark:text-slate-400">
                              <span className="truncate">@{sUid}</span>
                              {dbUsers?.[sUid]?.isOfficial && (
                                <OfficialBadge verified={isOfficialUserVerified(dbUsers[sUid])} size={11} />
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}

                  {pinnedTweetId &&
                    (() => {
                      const tItem = tweets.find((x) => x.id === pinnedTweetId);
                      if (
                        !tItem ||
                        (!tItem.isAnonymous && isUserBlocked(blockedUsers, tItem.u, loginUser?.id)) ||
                        !canViewTweet(tItem, loginUser?.id, dbUsers) ||
                        (timelineTab === 'following' && !(tItem.u === loginUser.id || myFollowingList.includes(tItem.u)))
                      ) {
                        return null;
                      }
                      if (
                        selectedHashTag &&
                        !(tItem.t && tItem.t.includes(selectedHashTag)) &&
                        !(tItem.challengeTag && `#${tItem.challengeTag}` === selectedHashTag)
                      ) {
                        return null;
                      }
                      return <div className="border-b pb-1 border-slate-200 dark:border-slate-800/60">{renderTweetCard(tItem, true)}</div>;
                    })()}

                  {filteredTweets.filter((tw) => tw.id !== pinnedTweetId).map((tw) => renderTweetCard(tw, false))}

                  {filteredTweets.length === 0 && <div className="text-center py-16 text-xs text-slate-400">{t('timeline.noPosts')}</div>}

                  {tweets.length >= (lowDataMode ? 10 : 20) + timelineLimitBoost && (
                    <div className="flex justify-center pt-2 pb-4">
                      <button
                        type="button"
                        onClick={() => setTimelineLimitBoost((prev) => prev + 20)}
                        className={`px-5 py-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCard} hover:border-purple-500 text-xs font-black text-purple-600 dark:text-purple-400 cursor-pointer transition shadow-sm`}
                      >
                        {t('timeline.loadMore')}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
            <button
              onClick={() => {
                const el = document.getElementById('timeline-container');
                if (el) el.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="fixed bottom-20 right-6 md:right-8 p-3 rounded-full bg-purple-600 hover:bg-purple-700 text-white shadow-lg cursor-pointer border-0 z-50 transition hover:-translate-y-1"
              title={t('timeline.backToTop')}
            >
              <Icon name="ArrowUp" size={20} />
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default React.memo(TimelineView);
