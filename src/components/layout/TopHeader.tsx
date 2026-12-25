import React from 'react';
import Icon from '../common/Icon';
import { safeStorage } from '../../lib/storage/storage';
import { AppThemeStyles } from '../../lib/constants/themeStyles';
import { isRoomMutedForUser, type MutedRoomsMap } from '../../lib/chat/roomHelpers';
import { useI18n } from '../../lib/i18n/useI18n';

export interface TopHeaderProps {
  styles: AppThemeStyles;
  getCustomInlineStyle: (type: string) => React.CSSProperties;
  isDesktopSidebarCollapsed: boolean;
  setIsDesktopSidebarCollapsed: (v: boolean) => void;
  isChatRoom: boolean;
  room: string;
  setRoom: (r: string) => void;
  setTalksHubTab: (t: 'dm' | 'private' | 'public' | 'thread') => void;
  threadRooms: Record<string, string>;
  publicRooms: Record<string, string>;
  timelineTab: string;
  resolveRoomDisplayName: (roomId: string) => string;
  setIsMobileSidebarOpen: (v: boolean) => void;
  currentRoomMembersInfo: {
    isPrivate: boolean;
    allMemberIds: string[];
    connectedUserIds: string[];
  };
  setIsRoomMembersOpen: (v: boolean) => void;
  isMobileChatSearchOpen: boolean;
  setIsMobileChatSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  chatSearchQuery: string;
  setIsRoomSettingsOpen: (v: boolean) => void;
  effectiveMutedRooms: MutedRoomsMap;
  muteClockTick: number;
  setIsRoomBookmarksOpen: (v: boolean) => void;
  roomBookmarkCount: number;
  scheduledPostsCount: number;
  setIsScheduledModalOpen: (v: boolean) => void;
  setNotificationsOpen: (v: boolean) => void;
  unreadInboxCount: number;
  setIsTweetFormOpen: (v: boolean) => void;
  loginUser: any;
  setProfileTarget: (uid: string) => void;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  canCallDm?: boolean;
  onStartAudioCall?: () => void;
  onStartVideoCall?: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  styles,
  getCustomInlineStyle,
  isDesktopSidebarCollapsed,
  setIsDesktopSidebarCollapsed,
  isChatRoom,
  room,
  setRoom,
  setTalksHubTab,
  threadRooms,
  publicRooms,
  timelineTab,
  resolveRoomDisplayName,
  setIsMobileSidebarOpen,
  currentRoomMembersInfo,
  setIsRoomMembersOpen,
  isMobileChatSearchOpen,
  setIsMobileChatSearchOpen,
  chatSearchQuery,
  setIsRoomSettingsOpen,
  effectiveMutedRooms,
  muteClockTick,
  setIsRoomBookmarksOpen,
  roomBookmarkCount,
  scheduledPostsCount,
  setIsScheduledModalOpen,
  setNotificationsOpen,
  unreadInboxCount,
  setIsTweetFormOpen,
  loginUser,
  setProfileTarget,
  renderAvatarBox,
  canCallDm = false,
  onStartAudioCall,
  onStartVideoCall,
}) => {
  const { t } = useI18n();
  const titleText =
    room === 'timeline'
      ? timelineTab === 'bookmarks'
        ? t('nav.bookmarks')
        : t('nav.discover')
      : room === 'messages' || room === 'public_rooms' || room === 'thread_rooms' || room === 'private_rooms'
      ? t('nav.connect')
      : room === 'reels'
      ? t('nav.discover')
      : room === 'blog_view'
      ? t('nav.publish')
      : room === 'settings_page' || room === 'notification_test'
      ? t('nav.settings')
      : room === 'shop'
      ? t('nav.shopTitle')
      : room === 'news'
      ? t('nav.news')
      : room === 'sticker_maker'
      ? t('nav.stickerStudio')
      : resolveRoomDisplayName(room) || publicRooms[room] || threadRooms[room] || t('nav.talkRoom');

  const isMuted = isRoomMutedForUser(effectiveMutedRooms, room, muteClockTick);

  return (
    <div
      className={`border-b ${styles.headerClass} px-2 sm:px-4 py-1 flex items-center justify-between shadow-sm shrink-0 z-30`}
      style={getCustomInlineStyle('card')}
    >
      <div className="min-h-[3rem] sm:min-h-[3.25rem] flex items-center justify-between gap-1.5 sm:gap-2 w-full min-w-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <button
            onClick={() => {
              const next = !isDesktopSidebarCollapsed;
              setIsDesktopSidebarCollapsed(next);
              safeStorage.setItem('wase_sidebar_collapsed', String(next));
            }}
            className="hidden md:flex p-2 rounded-xl border border-purple-500/30 hover:bg-purple-600/10 text-purple-600 dark:text-purple-300 transition items-center justify-center font-bold shrink-0 cursor-pointer"
            aria-label={isDesktopSidebarCollapsed ? t('nav.expandMenu') : t('nav.collapseMenu')}
            title={isDesktopSidebarCollapsed ? t('nav.expandMenu') : t('nav.collapseMenu')}
          >
            <Icon name={isDesktopSidebarCollapsed ? 'PanelLeftOpen' : 'PanelLeftClose'} size={18} />
          </button>

          {isChatRoom && (
            <button
              onClick={() => {
                if (room.startsWith('pri_')) setTalksHubTab('private');
                else if (room.startsWith('dm_')) setTalksHubTab('dm');
                else if (threadRooms[room]) setTalksHubTab('thread');
                else setTalksHubTab('public');
                setRoom('messages');
              }}
              className="p-1.5 sm:p-2 rounded-xl border border-purple-500/40 bg-purple-600/15 hover:bg-purple-600/25 text-purple-600 dark:text-purple-300 transition flex items-center justify-center font-bold shrink-0 cursor-pointer"
              aria-label={t('header.backToList')}
              title={t('header.backToList')}
            >
              <Icon name="ArrowLeft" size={17} />
            </button>
          )}

          <button
            onClick={() => setIsMobileSidebarOpen(true)}
            className={`${
              isChatRoom ? 'hidden' : 'md:hidden flex'
            } p-1.5 sm:p-2 rounded-xl border border-purple-500 bg-[#7c3aed] hover:bg-purple-700 text-white transition shadow-md items-center justify-center font-bold shrink-0`}
            style={getCustomInlineStyle('primary')}
            aria-label={t('nav.menu')}
          >
            <Icon name="Menu" size={17} />
          </button>

          <div className="font-black text-sm sm:text-[16px] tracking-wide truncate min-w-0">{titleText}</div>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-2 md:gap-3 shrink-0">
          {isChatRoom && (
            <>
              {canCallDm && room.startsWith('dm_') && onStartAudioCall && onStartVideoCall && (
                <>
                  <button
                    type="button"
                    onClick={onStartAudioCall}
                    className="p-1.5 sm:p-2 relative bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 rounded-xl cursor-pointer transition shrink-0 flex items-center justify-center"
                    title={t('header.startAudioCall')}
                    aria-label={t('header.startAudioCall')}
                  >
                    <Icon name="Phone" size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={onStartVideoCall}
                    className="p-1.5 sm:p-2 relative bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-400 border border-purple-500/25 rounded-xl cursor-pointer transition shrink-0 flex items-center justify-center"
                    title={t('header.startVideoCall')}
                    aria-label={t('header.startVideoCall')}
                  >
                    <Icon name="Video" size={16} />
                  </button>
                </>
              )}

              {!room.startsWith('dm_') && (
                <button
                  type="button"
                  onClick={() => setIsRoomMembersOpen(true)}
                  className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 cursor-pointer transition flex items-center gap-1 sm:gap-1.5 shrink-0"
                  title={
                    currentRoomMembersInfo.isPrivate
                      ? t('header.roomMembersPrivate', {
                          total: currentRoomMembersInfo.allMemberIds.length,
                          online: currentRoomMembersInfo.connectedUserIds.length,
                        })
                      : t('header.roomMembersPublic', {
                          online: currentRoomMembersInfo.connectedUserIds.length,
                        })
                  }
                  aria-label={t('header.openMembers')}
                >
                  <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <Icon name="Users" size={14} />
                  <span className="text-[11px] font-black tabular-nums">
                    {currentRoomMembersInfo.isPrivate
                      ? currentRoomMembersInfo.allMemberIds.length
                      : currentRoomMembersInfo.connectedUserIds.length}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsMobileChatSearchOpen((prev) => !prev)}
                className={`sm:hidden p-1.5 relative bg-transparent border-0 cursor-pointer transition shrink-0 ${
                  isMobileChatSearchOpen || chatSearchQuery.trim()
                    ? 'text-purple-600 dark:text-purple-400'
                    : 'text-slate-500 hover:text-purple-500'
                }`}
                title={t('header.searchMessages')}
                aria-label={t('header.searchMessages')}
              >
                <Icon name="Search" size={18} />
              </button>

              <button
                type="button"
                onClick={() => setIsRoomSettingsOpen(true)}
                className={`p-1.5 sm:p-2 relative bg-transparent border-0 cursor-pointer transition shrink-0 ${
                  isMuted ? 'text-rose-500 hover:text-rose-600' : 'text-slate-500 hover:text-purple-500'
                }`}
                title={isMuted ? t('header.roomSettingsMuted') : t('header.roomSettings')}
                aria-label={t('header.roomSettings')}
              >
                <Icon name={isMuted ? 'BellOff' : 'Settings'} size={18} />
              </button>

              <button
                type="button"
                onClick={() => setIsRoomBookmarksOpen(true)}
                className="p-1.5 sm:p-2 relative bg-transparent border-0 cursor-pointer text-slate-500 hover:text-amber-500 transition shrink-0"
                title={t('header.roomBookmarks')}
                aria-label={t('header.roomBookmarks')}
              >
                <Icon name="Bookmark" size={18} />
                {roomBookmarkCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                    {roomBookmarkCount > 99 ? '99+' : roomBookmarkCount}
                  </span>
                )}
              </button>
            </>
          )}

          {scheduledPostsCount > 0 && (
            <button
              type="button"
              onClick={() => setIsScheduledModalOpen(true)}
              className="p-1.5 sm:p-2 relative bg-transparent border-0 cursor-pointer text-sky-500 hover:text-sky-600 transition shrink-0"
              aria-label={t('header.scheduledList')}
              title={t('header.scheduledTitle', { count: scheduledPostsCount })}
            >
              <Icon name="Clock" size={18} />
              <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-4 px-1 rounded-full bg-sky-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                {scheduledPostsCount > 99 ? '99+' : scheduledPostsCount}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setNotificationsOpen(true)}
            className="p-1.5 sm:p-2 relative bg-transparent border-0 cursor-pointer text-slate-500 hover:text-purple-500 transition shrink-0"
            aria-label={t('header.openInbox')}
            title={t('header.inboxTitle')}
          >
            <Icon name="Bell" size={19} />
            {unreadInboxCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                {unreadInboxCount > 99 ? '99+' : unreadInboxCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setIsTweetFormOpen(true)}
            className={`${
              isChatRoom ? 'hidden sm:flex' : 'flex'
            } py-1.5 px-2.5 sm:py-2 sm:px-3.5 bg-[#7c3aed] text-white rounded-full text-xs font-extrabold items-center gap-1 shadow-sm shrink-0`}
            style={getCustomInlineStyle('primary')}
          >
            <Icon name="Plus" size={15} />
            <span className="hidden sm:inline">{t('nav.post')}</span>
          </button>

          <div
            onClick={() => setProfileTarget(loginUser.id)}
            className={`${isChatRoom ? 'hidden sm:block' : 'block'} cursor-pointer shrink-0`}
          >
            {renderAvatarBox(loginUser.id, false, 'w-8 h-8 font-black text-[10px]')}
          </div>
        </div>
      </div>
    </div>
  );
};

export default React.memo(TopHeader);
