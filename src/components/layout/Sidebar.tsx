import React from 'react';
import Icon from '../common/Icon';
import OfficialBadge, { isOfficialUserVerified } from '../common/OfficialBadge';
import { safeStorage } from '../../lib/storage/storage';

export interface SidebarProps {
  theme: string;
  loginUser: any;
  dbUsers: Record<string, any>;
  activeUserAuthRecord: any;
  room: string;
  setRoom: (r: string) => void;
  timelineTab: string;
  setTimelineTab: (t: any) => void;
  setTalksHubTab: (t: 'dm' | 'private' | 'public' | 'thread') => void;
  setIsMobileSidebarOpen: (v: boolean) => void;
  setSelectedBlog: (v: any) => void;
  isDesktopSidebarCollapsed: boolean;
  setIsDesktopSidebarCollapsed: (v: boolean) => void;
  isMenuSectionCollapsed: boolean;
  setIsMenuSectionCollapsed: (v: boolean) => void;
  isPrivateSectionCollapsed: boolean;
  setIsPrivateSectionCollapsed: (v: boolean) => void;
  unreadTalksHub: number;
  renderUnreadBadge: (count: number, className?: string) => React.ReactNode;
  openFriendQrModal: (tab?: 'my_qr' | 'scan') => void;
  setIsMissionsModalOpen: (v: boolean) => void;
  pendingReceivedCheersCount: number;
  readyMissionCount: number;
  bookmarksCount: number;
  handleShareApp: () => void;
  isAdmin: boolean;
  setIsBroadcastModalOpen: (v: boolean) => void;
  toggleTheme: () => void;
  lowDataMode: boolean;
  toggleLowDataMode: () => void;
  activeCustomTheme: any;
  setActiveCustomTheme: (v: any) => void;
  setIsCookieModalOpen: (v: boolean) => void;
  setProfileTarget: (uid: string) => void;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  handleLogout: () => void;
}

const NAV_ITEMS = [
  { i: 'timeline', n: 'Sparkles', l: '見つける' },
  { i: 'blog_view', n: 'BookOpen', l: '発信する' },
  { i: 'news', n: 'Megaphone', l: '公式ニュース' },
  { i: 'shop', n: 'Store', l: '着せ替え・スタンプ' },
  { i: 'settings_page', n: 'Settings', l: '設定' },
];

export const Sidebar: React.FC<SidebarProps> = ({
  theme,
  loginUser,
  dbUsers,
  activeUserAuthRecord,
  room,
  setRoom,
  timelineTab,
  setTimelineTab,
  setTalksHubTab,
  setIsMobileSidebarOpen,
  setSelectedBlog,
  isDesktopSidebarCollapsed,
  setIsDesktopSidebarCollapsed,
  isMenuSectionCollapsed,
  setIsMenuSectionCollapsed,
  isPrivateSectionCollapsed,
  setIsPrivateSectionCollapsed,
  unreadTalksHub,
  renderUnreadBadge,
  openFriendQrModal,
  setIsMissionsModalOpen,
  pendingReceivedCheersCount,
  readyMissionCount,
  bookmarksCount,
  handleShareApp,
  isAdmin,
  setIsBroadcastModalOpen,
  toggleTheme,
  lowDataMode,
  toggleLowDataMode,
  activeCustomTheme,
  setActiveCustomTheme,
  setIsCookieModalOpen,
  setProfileTarget,
  renderAvatarBox,
  handleLogout,
}) => {
  const isDark = theme === 'dark';
  const linkTextTheme = isDark ? 'text-white' : 'text-slate-700 bg-transparent';
  const textMutedTheme = isDark ? 'text-purple-400' : 'text-purple-600';
  const hoverBg = isDark ? 'hover:bg-white/10' : 'hover:bg-slate-100';
  const activeBg = isDark ? 'bg-[#7c3aed]/25 border-transparent font-extrabold' : 'bg-[#7c3aed]/10 text-purple-700 font-extrabold';
  const borderTheme = isDark ? 'border-white/10' : 'border-slate-200';
  const borderOutline = isDark ? 'border-white/20' : 'border-slate-300';
  const footerBg = isDark ? 'bg-white/5 hover:bg-white/10' : 'bg-slate-100 hover:bg-slate-200/80';

  const isOfficialAccount = Boolean(loginUser && dbUsers[loginUser.id]?.isOfficial);
  const isTalksHubActive = room === 'messages' || room === 'public_rooms' || room === 'private_rooms' || room === 'thread_rooms';
  const missionBadgeCount = pendingReceivedCheersCount + readyMissionCount;

  if (isDesktopSidebarCollapsed) {
    return (
      <div className="flex flex-col h-full w-full justify-between items-center py-1 select-none">
        <div className="space-y-2.5 flex-1 flex flex-col items-center overflow-y-auto no-scrollbar w-full pt-1">
          <button
            onClick={() => {
              setIsDesktopSidebarCollapsed(false);
              safeStorage.setItem('wase_sidebar_collapsed', 'false');
            }}
            className="p-2.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl text-white shadow-md hover:scale-105 transition cursor-pointer mb-2"
            title="メニューを展開する"
          >
            <Icon name="PanelLeftOpen" size={20} />
          </button>

          <button
            onClick={() => {
              if (isOfficialAccount) setTalksHubTab('dm');
              setRoom('messages');
              setIsMobileSidebarOpen(false);
              setSelectedBlog(null);
            }}
            className={`relative p-2.5 rounded-xl flex items-center justify-center transition ${
              isTalksHubActive ? activeBg + ' text-purple-600 dark:text-white' : linkTextTheme + ' ' + hoverBg
            }`}
            title={isOfficialAccount ? 'つながる' : 'つながる（DM・個室・公開・スレッド）'}
          >
            <Icon name="MessageSquare" size={18} />
            {renderUnreadBadge(unreadTalksHub, 'absolute -top-1 -right-1')}
          </button>

          {NAV_ITEMS.map((m) => {
            const isActive =
              m.i === 'timeline'
                ? room === 'timeline' && timelineTab !== 'bookmarks'
                : m.i === 'settings_page'
                ? room === 'settings_page' || room === 'notification_test'
                : room === m.i;
            return (
              <button
                key={m.i}
                onClick={() => {
                  if (m.i === 'timeline' && timelineTab === 'bookmarks') setTimelineTab('all');
                  setRoom(m.i);
                  setIsMobileSidebarOpen(false);
                  setSelectedBlog(null);
                }}
                className={`relative p-2.5 rounded-xl flex items-center justify-center transition ${
                  isActive ? activeBg + ' text-purple-600 dark:text-white' : linkTextTheme + ' ' + hoverBg
                }`}
                title={m.l}
              >
                <Icon name={m.n} size={18} />
              </button>
            );
          })}

          <button
            onClick={() => {
              openFriendQrModal('my_qr');
              setIsMobileSidebarOpen(false);
            }}
            className={`p-2.5 rounded-xl flex items-center justify-center transition ${linkTextTheme} ${hoverBg}`}
            title="QRで友達追加・マイQR"
          >
            <Icon name="QrCode" size={18} />
          </button>
          <button
            onClick={() => {
              setIsMissionsModalOpen(true);
              setIsMobileSidebarOpen(false);
            }}
            className={`relative p-2.5 rounded-xl flex items-center justify-center transition ${linkTextTheme} ${hoverBg}`}
            title="お題・ミッション"
          >
            <Icon name="Trophy" size={18} />
            {missionBadgeCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                {missionBadgeCount}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              setRoom('timeline');
              setTimelineTab('bookmarks');
              setIsMobileSidebarOpen(false);
              setSelectedBlog(null);
            }}
            className={`relative p-2.5 rounded-xl flex items-center justify-center transition ${
              room === 'timeline' && timelineTab === 'bookmarks'
                ? activeBg + ' text-amber-500 dark:text-amber-400'
                : linkTextTheme + ' ' + hoverBg
            }`}
            title="ブックマーク"
          >
            <Icon name="Bookmark" size={18} />
            {bookmarksCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center">
                {bookmarksCount > 99 ? '99+' : bookmarksCount}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              handleShareApp();
              setIsMobileSidebarOpen(false);
            }}
            className={`p-2.5 rounded-xl flex items-center justify-center transition ${linkTextTheme} ${hoverBg}`}
            title="アプリをシェア"
          >
            <Icon name="Share2" size={18} />
          </button>
          {isAdmin && (
            <button
              onClick={() => {
                setRoom('admin_settings');
                setIsMobileSidebarOpen(false);
              }}
              className={`p-2.5 rounded-xl flex items-center justify-center transition ${
                room === 'admin_settings' ? activeBg : linkTextTheme + ' ' + hoverBg
              }`}
              title="管理者設定"
            >
              <Icon name="Shield" size={18} />
            </button>
          )}
        </div>

        <div className="pt-3 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t border-slate-200 dark:border-white/10 mt-auto flex flex-col items-center gap-2.5 shrink-0 w-full">
          <button
            onClick={toggleTheme}
            className={`p-2.5 rounded-xl flex items-center justify-center border transition ${hoverBg} ${borderOutline} ${
              isDark ? 'text-white' : 'text-slate-800'
            }`}
            title={theme === 'dark' ? 'ライトへ' : 'ダークへ'}
          >
            <Icon name={theme === 'dark' ? 'Sun' : 'Moon'} size={16} />
          </button>
          {loginUser && (
            <div onClick={() => setProfileTarget(loginUser.id)} className="cursor-pointer" title={`@${loginUser.id}`}>
              {renderAvatarBox(loginUser.id, false, 'w-9 h-9 text-[10px]')}
            </div>
          )}
          <button
            onClick={() => {
              setIsDesktopSidebarCollapsed(false);
              safeStorage.setItem('wase_sidebar_collapsed', 'false');
            }}
            className="p-2 text-slate-400 hover:text-purple-500 transition cursor-pointer"
            title="メニューを展開"
          >
            <Icon name="ChevronRight" size={18} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full justify-between select-none">
      <div className="space-y-1 flex-1 overflow-y-auto pr-1 scrollbar-thin pb-0 pt-2 px-3.5">
        <div className="flex items-center justify-between mb-3 px-2 pt-1">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl text-white shadow-md">
              <Icon name="Zap" size={18} />
            </span>
            <span className={`font-black text-lg ${isDark ? 'text-white' : 'text-slate-800'}`}>Wasechat</span>
          </div>
          <button
            onClick={() => {
              setIsDesktopSidebarCollapsed(true);
              safeStorage.setItem('wase_sidebar_collapsed', 'true');
            }}
            className="hidden md:flex p-1.5 text-slate-400 hover:text-purple-500 hover:bg-purple-600/10 rounded-xl transition cursor-pointer"
            title="メニューを畳む"
          >
            <Icon name="PanelLeftClose" size={18} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !isMenuSectionCollapsed;
            setIsMenuSectionCollapsed(next);
            safeStorage.setItem('wase_menu_section_collapsed', String(next));
          }}
          aria-expanded={!isMenuSectionCollapsed}
          className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg transition cursor-pointer bg-transparent border-0 mb-1 ${hoverBg}`}
          title={isMenuSectionCollapsed ? 'メニューを展開' : 'メニューを畳む'}
        >
          <span className="flex items-center gap-2">
            <span className={`${textMutedTheme} text-[11px] font-black uppercase tracking-wide`}>メニュー</span>
            {isMenuSectionCollapsed && renderUnreadBadge(unreadTalksHub)}
          </span>
          <Icon
            name="ChevronRight"
            size={16}
            className={`${textMutedTheme} transition-transform duration-200 shrink-0 ${!isMenuSectionCollapsed ? 'rotate-90' : ''}`}
          />
        </button>

        <div
          className={`grid transition-all duration-300 ease-in-out ${
            isMenuSectionCollapsed ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'
          }`}
        >
          <div className="overflow-hidden min-h-0 space-y-1">
            <button
              onClick={() => {
                if (isOfficialAccount) setTalksHubTab('dm');
                setRoom('messages');
                setIsMobileSidebarOpen(false);
                setSelectedBlog(null);
              }}
              className={`w-full p-3 rounded-xl flex items-center justify-between gap-2 transition text-left text-xs font-black ${
                isTalksHubActive ? activeBg + ' text-purple-600 dark:text-white' : linkTextTheme + ' ' + hoverBg
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0 truncate">
                <Icon name="MessageSquare" className="shrink-0" />
                <span className="truncate">
                  つながる
                  {!isOfficialAccount && <span className="ml-1 text-[9.5px] font-bold opacity-65">（DM・個室・公開・スレ）</span>}
                </span>
              </span>
              {renderUnreadBadge(unreadTalksHub)}
            </button>

            {NAV_ITEMS.map((m) => {
              const isActive =
                m.i === 'timeline'
                  ? room === 'timeline' && timelineTab !== 'bookmarks'
                  : m.i === 'settings_page'
                  ? room === 'settings_page' || room === 'notification_test'
                  : room === m.i;
              return (
                <button
                  key={m.i}
                  onClick={() => {
                    if (m.i === 'timeline' && timelineTab === 'bookmarks') setTimelineTab('all');
                    setRoom(m.i);
                    setIsMobileSidebarOpen(false);
                    setSelectedBlog(null);
                  }}
                  className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black ${
                    isActive ? activeBg + ' text-purple-600 dark:text-white' : linkTextTheme + ' ' + hoverBg
                  }`}
                >
                  <Icon name={m.n} /> {m.l}
                </button>
              );
            })}

            {isOfficialAccount && (
              <button
                onClick={() => {
                  setIsBroadcastModalOpen(true);
                  setIsMobileSidebarOpen(false);
                }}
                className="w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black text-white bg-blue-500 hover:bg-blue-600 shadow-sm mt-2"
              >
                <Icon name="Send" /> フォロワーに一斉DM
              </button>
            )}
          </div>
        </div>

        <div className="pt-3">
          <button
            type="button"
            onClick={() => {
              const next = !isPrivateSectionCollapsed;
              setIsPrivateSectionCollapsed(next);
              safeStorage.setItem('wase_private_section_collapsed', String(next));
            }}
            aria-expanded={!isPrivateSectionCollapsed}
            className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg transition cursor-pointer bg-transparent border-0 mb-1 ${hoverBg}`}
            title={isPrivateSectionCollapsed ? 'その他を展開' : 'その他を畳む'}
          >
            <span className="flex items-center gap-2">
              <span className={`${textMutedTheme} text-[11px] font-black uppercase tracking-wide`}>その他・ツール</span>
            </span>
            <Icon
              name="ChevronRight"
              size={16}
              className={`${textMutedTheme} transition-transform duration-200 shrink-0 ${!isPrivateSectionCollapsed ? 'rotate-90' : ''}`}
            />
          </button>

          <div
            className={`grid transition-all duration-300 ease-in-out ${
              isPrivateSectionCollapsed ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'
            }`}
          >
            <div className="overflow-hidden min-h-0 space-y-1">
              <button
                onClick={() => {
                  openFriendQrModal('my_qr');
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black ${linkTextTheme} ${hoverBg}`}
              >
                <Icon name="QrCode" /> QRで友達追加
              </button>

              <button
                onClick={() => {
                  setIsMissionsModalOpen(true);
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full p-3 rounded-xl flex items-center justify-between gap-3 transition text-left text-xs font-black ${linkTextTheme} ${hoverBg}`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon name="Trophy" className="text-amber-500" /> お題・ミッション
                </span>
                {missionBadgeCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black tabular-nums">
                    {missionBadgeCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => {
                  setRoom('timeline');
                  setTimelineTab('bookmarks');
                  setIsMobileSidebarOpen(false);
                  setSelectedBlog(null);
                }}
                className={`w-full p-3 rounded-xl flex items-center justify-between gap-3 transition text-left text-xs font-black ${
                  room === 'timeline' && timelineTab === 'bookmarks'
                    ? activeBg + ' text-amber-500 dark:text-amber-400'
                    : linkTextTheme + ' ' + hoverBg
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon name="Bookmark" /> ブックマーク
                </span>
                {bookmarksCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-black tabular-nums">
                    {bookmarksCount > 99 ? '99+' : bookmarksCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => {
                  handleShareApp();
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black ${linkTextTheme} ${hoverBg}`}
              >
                <Icon name="Share2" /> アプリをシェア
              </button>

              {isAdmin && (
                <button
                  onClick={() => {
                    setRoom('admin_settings');
                    setIsMobileSidebarOpen(false);
                  }}
                  className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black ${
                    room === 'admin_settings' ? activeBg : linkTextTheme + ' ' + hoverBg
                  }`}
                >
                  <Icon name="Shield" /> 管理者設定
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className={`pt-4 px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t ${borderTheme} mt-auto space-y-2.5 shrink-0`}>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={toggleTheme}
            className={`w-full p-2 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-black border transition ${hoverBg} ${borderOutline} ${
              isDark ? 'text-white' : 'text-slate-800'
            } shadow-sm cursor-pointer`}
          >
            <Icon name={theme === 'dark' ? 'Sun' : 'Moon'} size={13} />
            {theme === 'dark' ? 'ライト' : 'ダーク'}
          </button>
          <button
            onClick={toggleLowDataMode}
            className={`w-full p-2 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-black border transition shadow-sm cursor-pointer ${
              lowDataMode
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-500 dark:text-emerald-300'
                : `${hoverBg} ${borderOutline} ${isDark ? 'text-white' : 'text-slate-800'}`
            }`}
            title="通信制限時に画像を遅延読込・通信量を削減します"
          >
            <Icon name="Zap" size={13} />
            {lowDataMode ? '軽量ON' : '軽量OFF'}
          </button>
        </div>
        {activeCustomTheme && (
          <button
            onClick={() => {
              setActiveCustomTheme(null);
              safeStorage.removeItem('wasechat_custom_theme');
            }}
            className="w-full p-2 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 rounded-xl text-[10px] font-black transition flex items-center justify-center gap-1 mb-1"
          >
            <Icon name="Palette" size={12} />
            着せ替え解除
          </button>
        )}
        <button
          onClick={() => setIsCookieModalOpen(true)}
          className="w-full p-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-[10px] font-black transition flex items-center justify-center gap-1.5 border border-amber-500/20 cursor-pointer mb-1"
        >
          <span className="text-xs">🍪</span> Cookie設定・状態
        </button>
        <div
          onClick={() => setProfileTarget(loginUser.id)}
          className={`flex items-center gap-3 p-2 rounded-2xl border ${borderOutline} ${footerBg} shadow-sm cursor-pointer`}
        >
          <div className="shrink-0">{renderAvatarBox(loginUser.id, false, 'w-10 h-10')}</div>
          <div className="flex-1 min-w-0">
            <div className={`flex items-center gap-1 font-bold text-xs min-w-0 ${isDark ? 'text-white' : 'text-slate-800'}`}>
              <span className="truncate">@{loginUser.id}</span>
              {activeUserAuthRecord?.isOfficial && (
                <OfficialBadge verified={isOfficialUserVerified(activeUserAuthRecord)} size={13} />
              )}
            </div>
            <div className="text-[10px] text-amber-500 font-extrabold">🪙 {loginUser.coins || 0}</div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleLogout();
            }}
            className={`p-2 transition ${isDark ? 'text-white/75 hover:text-red-500' : 'text-slate-500 hover:text-red-550'}`}
            title="ログアウト"
          >
            <Icon name="LogOut" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default React.memo(Sidebar);
