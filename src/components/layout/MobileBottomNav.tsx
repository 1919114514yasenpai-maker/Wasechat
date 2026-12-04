import React from 'react';
import Icon from '../common/Icon';
import { AppThemeStyles } from '../../lib/constants/themeStyles';

export interface MobileBottomNavProps {
  room: string;
  setRoom: (r: string) => void;
  timelineTab: string;
  setTimelineTab: (t: any) => void;
  setSelectedBlog: (v: any) => void;
  isChatRoom: boolean;
  unreadTalksHub: number;
  setIsTweetFormOpen: (v: boolean) => void;
  setIsMobileSidebarOpen: (v: boolean) => void;
  styles: AppThemeStyles;
  getCustomInlineStyle: (type: string) => React.CSSProperties;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  room,
  setRoom,
  timelineTab,
  setTimelineTab,
  setSelectedBlog,
  isChatRoom,
  unreadTalksHub,
  setIsTweetFormOpen,
  setIsMobileSidebarOpen,
  styles,
  getCustomInlineStyle,
}) => {
  const isMobileTalksActive =
    room === 'messages' || room === 'public_rooms' || room === 'private_rooms' || room === 'thread_rooms';

  return (
    <>
      {/* Mobile Floating Post Button on Timeline */}
      {room === 'timeline' && timelineTab !== 'bookmarks' && timelineTab !== 'media' && (
        <button
          type="button"
          onClick={() => setIsTweetFormOpen(true)}
          className="md:hidden fixed right-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-40 w-12 h-12 rounded-full bg-[#7c3aed] text-white flex items-center justify-center shadow-lg shadow-purple-500/30 active:scale-95 transition border-0 cursor-pointer"
          style={getCustomInlineStyle('primary')}
          aria-label="投稿を作成"
        >
          <Icon name="Plus" size={24} />
        </button>
      )}

      {/* Dedicated Smartphone Bottom Navigation Bar (In-flow shrink-0, hidden inside chat rooms) */}
      {!isChatRoom && (
        <nav
          className={`md:hidden shrink-0 z-40 border-t ${styles.headerClass} shadow-[0_-4px_16px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)] pb-[max(0.25rem,env(safe-area-inset-bottom,0px))]`}
          style={getCustomInlineStyle('card')}
        >
          <div className="h-14 grid grid-cols-5 items-center px-1">
            {/* 1. 見つける (Timeline + Reels) */}
            <button
              type="button"
              onClick={() => {
                setRoom('timeline');
                if (timelineTab === 'bookmarks') setTimelineTab('all');
                setSelectedBlog(null);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 h-full bg-transparent border-0 cursor-pointer ${
                room === 'timeline' && timelineTab !== 'bookmarks'
                  ? 'text-purple-600 dark:text-purple-400 font-extrabold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <Icon name="Sparkles" size={20} />
              <span className="text-[10px] leading-tight">見つける</span>
            </button>

            {/* 2. つながる (Talks Hub) */}
            <button
              type="button"
              onClick={() => {
                setRoom('messages');
                setSelectedBlog(null);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 h-full relative bg-transparent border-0 cursor-pointer ${
                isMobileTalksActive
                  ? 'text-purple-600 dark:text-purple-400 font-extrabold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <div className="relative">
                <Icon name="MessageSquare" size={20} />
                {unreadTalksHub > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 bg-rose-600 text-white text-[9px] font-black rounded-full min-w-[16px] h-[16px] flex items-center justify-center px-1 shadow-sm">
                    {unreadTalksHub > 99 ? '99+' : unreadTalksHub}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-tight">つながる</span>
            </button>

            {/* 3. 発信する (Blog) */}
            <button
              type="button"
              onClick={() => {
                setRoom('blog_view');
                setSelectedBlog(null);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 h-full bg-transparent border-0 cursor-pointer ${
                room === 'blog_view'
                  ? 'text-purple-600 dark:text-purple-400 font-extrabold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <Icon name="BookOpen" size={20} />
              <span className="text-[10px] leading-tight">発信する</span>
            </button>

            {/* 4. 設定 */}
            <button
              type="button"
              onClick={() => {
                setRoom('settings_page');
                setSelectedBlog(null);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 h-full bg-transparent border-0 cursor-pointer ${
                room === 'settings_page' || room === 'notification_test'
                  ? 'text-purple-600 dark:text-purple-400 font-extrabold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <Icon name="Settings" size={20} />
              <span className="text-[10px] leading-tight">設定</span>
            </button>

            {/* 5. Menu Drawer */}
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5 h-full bg-transparent border-0 cursor-pointer text-slate-500 dark:text-slate-400 font-medium"
              aria-label="メニューを開く"
            >
              <Icon name="Menu" size={20} />
              <span className="text-[10px] leading-tight">メニュー</span>
            </button>
          </div>
        </nav>
      )}
    </>
  );
};

export default React.memo(MobileBottomNav);
