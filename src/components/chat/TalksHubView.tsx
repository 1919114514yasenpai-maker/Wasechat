import React, { useMemo } from 'react';
import Icon from '../common/Icon';
import OfficialBadge, { isOfficialUserVerified } from '../common/OfficialBadge';
import { isUserBlocked, type BlockedUsersMap } from '../../lib/social/blockHelpers';
import { isViewOnceMessage } from '../../lib/chat/viewOnceMessage';
import { useI18n } from '../../lib/i18n/useI18n';
import { formatSpoilerPreview } from '../../lib/chat/spoiler';

export interface TalksHubViewProps {
  room: string;
  setRoom: (r: string) => void;
  talksHubTab: 'dm' | 'private' | 'public' | 'thread';
  setTalksHubTab: (t: 'dm' | 'private' | 'public' | 'thread') => void;
  loginUser: any;
  dbUsers: Record<string, any>;
  allFriends: any[];
  joinedPrivateRooms: string[];
  allRoomsList: any[];
  publicRooms: Record<string, string>;
  threadRooms: Record<string, string>;
  allMessages: any[];
  deletedDocIds: string[];
  clearedRooms: Record<string, number>;
  styles: any;
  isPending: boolean;
  friendIdInput: string;
  setFriendIdInput: (v: string) => void;
  showHiddenDms: boolean;
  setShowHiddenDms: (v: boolean) => void;
  showHiddenPrivateRooms: boolean;
  setShowHiddenPrivateRooms: (v: boolean) => void;
  joinPrivateId: string;
  setJoinPrivateId: (v: string) => void;
  joinPrivatePass: string;
  setJoinPrivatePass: (v: string) => void;
  newPrivateName: string;
  setNewPrivateName: (v: string) => void;
  newPrivatePass: string;
  setNewPrivatePass: (v: string) => void;
  newRoomNameInput: string;
  setNewRoomNameInput: (v: string) => void;
  roomSearchQuery: string;
  setRoomSearchQuery: (v: string) => void;
  handleAddFriend: () => void;
  handleAddFriendById: (id: string, isQr?: boolean) => Promise<any>;
  openFriendQrModal: (tab?: 'my_qr' | 'scan') => void;
  handleJoinPrivateRoom: () => void;
  handleCreatePrivateRoom: () => void;
  handleCreatePublicOrThreadRoom: (name: string, isThread: boolean) => Promise<void>;
  getUnreadCount: (roomId: string) => number;
  renderUnreadBadge: (count: number, className?: string) => React.ReactNode;
  isRoomHiddenInList: (roomId: string) => boolean;
  handleUnhideRoom: (roomId: string, name: string) => void;
  isUserPrivateRoomAdmin: (roomId: string) => boolean;
  getDisplayMessageText: (msg: any) => string;
  setChatActionSheetTarget: (t: any) => void;
  setChatDeleteConfirmTarget: (t: any) => void;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string, clickable?: boolean) => React.ReactNode;
  renderUserLabel: (userId: string, textClassName?: string) => React.ReactNode;
  getCustomInlineStyle: (type: 'bg' | 'card' | 'primary' | 'primaryBorder') => React.CSSProperties;
  showToast: (msg: string) => void;
  pendingScheduledMessageCount?: number;
  onOpenScheduledModal?: () => void;
  e2eeNeedsRestore?: boolean;
  onOpenE2eeRestore?: () => void;
  blockedUsers?: BlockedUsersMap;
}

const TalksHubView: React.FC<TalksHubViewProps> = ({
  room,
  setRoom,
  talksHubTab,
  setTalksHubTab,
  loginUser,
  dbUsers,
  allFriends,
  joinedPrivateRooms,
  allRoomsList,
  publicRooms,
  threadRooms,
  allMessages,
  deletedDocIds,
  clearedRooms,
  styles,
  isPending,
  friendIdInput,
  setFriendIdInput,
  showHiddenDms,
  setShowHiddenDms,
  showHiddenPrivateRooms,
  setShowHiddenPrivateRooms,
  joinPrivateId,
  setJoinPrivateId,
  joinPrivatePass,
  setJoinPrivatePass,
  newPrivateName,
  setNewPrivateName,
  newPrivatePass,
  setNewPrivatePass,
  newRoomNameInput,
  setNewRoomNameInput,
  roomSearchQuery,
  setRoomSearchQuery,
  handleAddFriend,
  handleAddFriendById,
  openFriendQrModal,
  handleJoinPrivateRoom,
  handleCreatePrivateRoom,
  handleCreatePublicOrThreadRoom,
  getUnreadCount,
  renderUnreadBadge,
  isRoomHiddenInList,
  handleUnhideRoom,
  isUserPrivateRoomAdmin,
  getDisplayMessageText,
  setChatActionSheetTarget,
  setChatDeleteConfirmTarget,
  renderAvatarBox,
  renderUserLabel,
  getCustomInlineStyle,
  showToast,
  pendingScheduledMessageCount = 0,
  onOpenScheduledModal,
  e2eeNeedsRestore = false,
  onOpenE2eeRestore,
  blockedUsers = {},
}) => {
  const { t } = useI18n();
  const isOfficialUser = Boolean(loginUser && dbUsers[loginUser.id]?.isOfficial);
  const activeTalksTab: 'dm' | 'private' | 'public' | 'thread' = isOfficialUser
    ? 'dm'
    : room === 'public_rooms'
    ? 'public'
    : room === 'private_rooms'
    ? 'private'
    : room === 'thread_rooms'
    ? 'thread'
    : talksHubTab;

  const myFriendsArr = useMemo(() => {
    const set = new Set<string>(
      Array.isArray(dbUsers[loginUser?.id || '']?.friends) ? dbUsers[loginUser?.id || ''].friends : []
    );
    allFriends.forEach((f) => {
      if (f.user === loginUser?.id) set.add(f.friend);
      if (f.friend === loginUser?.id) set.add(f.user);
    });
    return Array.from(set);
  }, [dbUsers, loginUser?.id, allFriends]);

  const myFriendsSet = useMemo(() => new Set<string>(myFriendsArr), [myFriendsArr]);

  const latestMsgByRoom = useMemo(() => {
    const deletedSet = new Set(deletedDocIds);
    const latestMap = new Map<string, any>();
    for (let i = 0; i < allMessages.length; i++) {
      const m = allMessages[i];
      if (!m || !m.roomId || deletedSet.has(m.id)) continue;
      const clearedAt = clearedRooms[m.roomId] || 0;
      if ((m.time || 0) <= clearedAt) continue;
      const existing = latestMap.get(m.roomId);
      if (!existing || (m.time || 0) > (existing.time || 0)) {
        latestMap.set(m.roomId, m);
      }
    }
    return latestMap;
  }, [allMessages, deletedDocIds, clearedRooms]);

  const matchedUsers = useMemo(() => {
    const q = friendIdInput.trim().toLowerCase();
    if (!q) return [];
    return Object.values(dbUsers).filter(
      (u: any) =>
        u &&
        u.id &&
        u.id !== loginUser?.id &&
        (u.id.toLowerCase().includes(q) || (u.name && u.name.toLowerCase().includes(q)))
    );
  }, [dbUsers, friendIdInput, loginUser?.id]);

  const dmUnreadTotal = myFriendsArr.reduce(
    (acc, fId) => acc + getUnreadCount('dm_' + [loginUser.id, fId].sort().join('_')),
    0
  );
  const privateUnreadTotal = joinedPrivateRooms.reduce((acc, rId) => acc + getUnreadCount(rId), 0);
  const publicUnreadTotal = Object.keys(publicRooms).reduce((acc, rId) => acc + getUnreadCount(rId), 0);
  const threadUnreadTotal = Object.keys(threadRooms).reduce((acc, rId) => acc + getUnreadCount(rId), 0);

  const headerIconName =
    activeTalksTab === 'private'
      ? 'Lock'
      : activeTalksTab === 'public'
      ? 'Globe'
      : activeTalksTab === 'thread'
      ? 'Flame'
      : 'Users';
  const headerTitle =
    activeTalksTab === 'private'
      ? t('talks.privateRooms')
      : activeTalksTab === 'public'
      ? t('talks.publicChats')
      : activeTalksTab === 'thread'
      ? t('talks.publicThreads')
      : t('talks.hubTitle');

  const hiddenFriendsArr = myFriendsArr.filter((fId) => {
    const dmRoomId = 'dm_' + [loginUser.id, fId].sort().join('_');
    return isRoomHiddenInList(dmRoomId);
  });
  const visibleFriendsArr = myFriendsArr.filter((fId) => {
    const dmRoomId = 'dm_' + [loginUser.id, fId].sort().join('_');
    return !isRoomHiddenInList(dmRoomId);
  });
  const targetList = showHiddenDms ? hiddenFriendsArr : visibleFriendsArr;

  const hiddenPriRooms = joinedPrivateRooms.filter((priId) => isRoomHiddenInList(priId));
  const visiblePriRooms = joinedPrivateRooms.filter((priId) => !isRoomHiddenInList(priId));
  const targetPriList = showHiddenPrivateRooms ? hiddenPriRooms : visiblePriRooms;

  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn p-2.5 sm:p-4 md:p-6 pb-2.5 md:pb-6 w-full relative min-h-0">
      <div className="max-w-3xl mx-auto w-full flex-1 flex flex-col overflow-hidden min-h-0">
        <div className={`w-full flex-1 min-h-0 p-3.5 sm:p-5 ${styles.bgCard} border ${styles.borderMain} rounded-2xl flex flex-col z-20`}>
          <div className="border-b pb-3 mb-3 border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm sm:text-base flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
              <Icon name={headerIconName} size={17} /> {headerTitle}
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              {pendingScheduledMessageCount > 0 && onOpenScheduledModal && (
                <button
                  type="button"
                  onClick={onOpenScheduledModal}
                  className="px-2.5 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 rounded-xl text-[11px] font-black border-0 cursor-pointer flex items-center gap-1 transition"
                >
                  <Icon name="Clock" size={12} /> {t('talks.scheduledCount', { count: pendingScheduledMessageCount })}
                </button>
              )}
              {activeTalksTab === 'public' && (
                <button
                  type="button"
                  onClick={() => { setRoom('public'); showToast(t('talks.enteredMainPublic')); }}
                  className="px-3 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-[11px] font-black shadow-sm border-0 cursor-pointer flex items-center gap-1 shrink-0"
                >
                  <Icon name="MessageSquare" size={12} /> {t('talks.enterMainPublic')}
                </button>
              )}
              {activeTalksTab === 'thread' && (
                <button
                  type="button"
                  onClick={() => { setRoom('public_24h'); showToast(t('talks.enteredMainThread')); }}
                  className="px-3 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white rounded-xl text-[11px] font-black shadow-sm border-0 cursor-pointer flex items-center gap-1 shrink-0"
                >
                  <Icon name="Flame" size={12} /> {t('talks.enterMainPublic')}
                </button>
              )}
            </div>
          </div>

          {!isOfficialUser && (
            <div className={`grid grid-cols-4 gap-0.5 p-1 rounded-xl border ${styles.borderMain} ${styles.bgInput} mb-3 shrink-0`}>
              {[
                { id: 'dm' as const, icon: 'MessageSquare', label: t('talks.tabDm'), unread: dmUnreadTotal },
                { id: 'private' as const, icon: 'Lock', label: t('talks.tabPrivate'), unread: privateUnreadTotal },
                { id: 'public' as const, icon: 'Globe', label: t('talks.tabPublic'), unread: publicUnreadTotal },
                { id: 'thread' as const, icon: 'Flame', label: t('talks.tabThread'), unread: threadUnreadTotal },
              ].map((tabItem) => {
                const isActive = activeTalksTab === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => { setTalksHubTab(tabItem.id); if (room !== 'messages') setRoom('messages'); }}
                    className={`py-1.5 px-1 rounded-lg text-[10px] font-black transition border-0 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
                      isActive
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'bg-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    style={isActive ? getCustomInlineStyle('primary') : undefined}
                  >
                    <Icon name={tabItem.icon} size={11} />
                    <span>{tabItem.label}</span>
                    {tabItem.unread > 0 && (
                      <span className={`px-1 rounded-full text-[9px] font-black leading-tight ${isActive ? 'bg-white/25 text-white' : 'bg-rose-500 text-white'}`}>
                        {tabItem.unread > 99 ? '99+' : tabItem.unread}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {activeTalksTab === 'dm' && (
            <>
              {e2eeNeedsRestore && onOpenE2eeRestore && (
                <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon name="Key" size={14} className="text-amber-500 shrink-0" />
                    <span className="font-bold text-amber-800 dark:text-amber-200 text-[11px] leading-snug">
                      {t('talks.e2eeRestoreNotice')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenE2eeRestore}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black border-0 cursor-pointer shrink-0 transition"
                  >
                    {t('talks.restoreKey')}
                  </button>
                </div>
              )}
              <div className="mb-3 space-y-2">
                <div className="flex gap-1.5">
                  <input value={friendIdInput} onChange={(e) => setFriendIdInput(e.target.value)} placeholder={t('talks.peerIdPlaceholder')} className={`flex-1 p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-purple-500`} onKeyDown={(e) => { if (e.key === 'Enter') handleAddFriend(); }} />
                  <button onClick={handleAddFriend} className="px-3 bg-purple-600 hover:bg-purple-750 text-white font-extrabold rounded-xl text-xs select-none shadow-sm cursor-pointer border-0" style={getCustomInlineStyle('primary')}>{t('talks.add')}</button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => openFriendQrModal('my_qr')}
                    className={`py-2 px-2.5 rounded-xl border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition`}
                  >
                    <Icon name="QrCode" size={14} className="text-purple-500" />
                    {t('talks.myQr')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openFriendQrModal('scan')}
                    className="py-2 px-2.5 rounded-xl bg-purple-600/15 hover:bg-purple-600/25 border border-purple-500/30 text-purple-600 dark:text-purple-300 text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Icon name="ScanLine" size={14} />
                    {t('talks.scanQr')}
                  </button>
                </div>

                {friendIdInput.trim().length > 0 && (
                  <div className={`mt-2 p-2 rounded-xl border ${styles.borderMain} max-h-40 overflow-y-auto space-y-1.5 ${styles.bgCardInner} text-xs`}>
                    <div className="text-[9px] font-black text-slate-400 uppercase px-1 mb-1 flex items-center gap-1"><Icon name="Search" size={10} /> {t('talks.userSearchResults')}</div>
                    {matchedUsers.map((u: any) => {
                      const isAlreadyFriend = myFriendsSet.has(u.id);
                      return (
                        <div key={u.id} className="flex items-center justify-between gap-2 p-1.5 rounded-lg hover:bg-purple-600/10">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {renderAvatarBox(u.id, false, 'w-6 h-6 text-[8px]')}
                            <div className="truncate text-left min-w-0 flex-1">
                              <div className="font-extrabold text-[11px] flex items-center gap-1 min-w-0">
                                <span className="truncate">@{u.id}</span>
                                {u.isOfficial && <OfficialBadge verified={isOfficialUserVerified(u)} size={12} />}
                              </div>
                              <div className="text-[9px] opacity-70 truncate">{u.name || t('talks.userFallback')}</div>
                            </div>
                          </div>
                          {isAlreadyFriend ? (
                            <span className="text-[10px] text-emerald-500 font-bold px-1 select-none shrink-0">{t('talks.friendBadge')}</span>
                          ) : (
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                await handleAddFriendById(u.id, false);
                              }}
                              className="px-2 py-1 bg-purple-600 text-white font-extrabold rounded-lg text-[9px] border-0 cursor-pointer shrink-0"
                            >
                              {t('talks.add')}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {matchedUsers.length === 0 && (
                      <div className="text-center py-2 text-[10px] text-slate-400">{t('talks.noMatchingUsers')}</div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 pb-2">
                <div className="flex items-center justify-between gap-1.5 mb-2 px-0.5">
                  <div className={`flex-1 grid grid-cols-2 p-0.5 rounded-xl border ${styles.borderMain} ${styles.bgInput}`}>
                    <button
                      type="button"
                      onClick={() => setShowHiddenDms(false)}
                      className={`py-1 px-2 rounded-lg text-[10px] font-black transition border-0 cursor-pointer ${
                        !showHiddenDms
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'bg-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('talks.talksCount', { count: visibleFriendsArr.length })}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowHiddenDms(true)}
                      className={`py-1 px-2 rounded-lg text-[10px] font-black transition border-0 cursor-pointer flex items-center justify-center gap-1 ${
                        showHiddenDms
                          ? 'bg-slate-700 text-white shadow-sm'
                          : 'bg-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon name="EyeOff" size={11} />
                      {t('talks.hiddenCount', { count: hiddenFriendsArr.length })}
                    </button>
                  </div>
                </div>

                {myFriendsArr.length === 0 ? (
                  <div className="text-center py-10 text-[10px] text-slate-500 italic">{t('talks.noFriendsYet')}</div>
                ) : targetList.length === 0 ? (
                  <div className="text-center py-10 px-3 space-y-2">
                    <p className="text-[11px] font-bold text-slate-400">
                      {showHiddenDms ? t('talks.noHiddenTalks') : t('talks.noVisibleTalks')}
                    </p>
                    {!showHiddenDms && hiddenFriendsArr.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowHiddenDms(true)}
                        className="px-3 py-1.5 rounded-xl bg-slate-500/10 hover:bg-slate-500/20 text-[10px] font-black text-slate-500 dark:text-slate-300 border-0 cursor-pointer transition"
                      >
                        {t('talks.viewHiddenList', { count: hiddenFriendsArr.length })}
                      </button>
                    )}
                  </div>
                ) : (
                  targetList.map((fId) => {
                    const dmRoomId = 'dm_' + [loginUser.id, fId].sort().join('_');
                    const isCurrentActive = room === dmRoomId;
                    const isOnline = dbUsers[fId] && Date.now() - (dbUsers[fId].lastActive || 0) < 5 * 60 * 1000;
                    const unread = getUnreadCount(dmRoomId);
                    const isHiddenNow = isRoomHiddenInList(dmRoomId);
                    const clearedAt = clearedRooms[dmRoomId] || 0;
                    const latestMsg = latestMsgByRoom.get(dmRoomId);
                    const isFriendBlocked = isUserBlocked(blockedUsers, fId, loginUser?.id);
                    const previewText = isFriendBlocked
                      ? t('talks.blockedPreview')
                      : latestMsg
                      ? (() => {
                          if (isViewOnceMessage(latestMsg)) return t('talks.viewOncePreview');
                          const dt = formatSpoilerPreview(getDisplayMessageText(latestMsg), t('spoiler.previewLabel'));
                          if (dt && dt.startsWith('__custom_emoji__')) return t('talks.customEmoji');
                          if (dt === '__custom_sticker__' || latestMsg.isSticker) return t('talks.sticker');
                          if (dt) return dt;
                          if (latestMsg.img) {
                            return t('talks.image');
                          }
                          return t('talks.message');
                        })()
                      : clearedAt > 0
                      ? t('talks.clearedHistory')
                      : t('talks.enterRoom');
                    const friendDisplayName = `@${fId}`;

                    return (
                      <div
                        key={fId}
                        className={`group w-full p-2.5 sm:p-3 rounded-xl border flex items-center justify-between transition cursor-pointer select-none ${isCurrentActive ? 'bg-purple-600/20 text-purple-300 border-purple-500' : `${styles.bgCard} border ${styles.borderMain} hover:border-purple-300`} ${isFriendBlocked ? 'opacity-70' : ''}`}
                        onClick={() => {
                          if (isHiddenNow) handleUnhideRoom(dmRoomId, friendDisplayName);
                          setRoom(dmRoomId);
                          showToast(t('talks.enteredDmToast', { id: fId }));
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setChatActionSheetTarget({
                            roomId: dmRoomId,
                            name: friendDisplayName,
                            isHidden: isHiddenNow,
                          });
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="relative shrink-0">
                            {renderAvatarBox(fId, false, 'w-8 h-8 text-[10px]')}
                            {isOnline && !isFriendBlocked && <span className="w-2 h-2 rounded-full bg-emerald-500 absolute -bottom-0.5 -right-0.5 border border-black"></span>}
                          </div>
                          <div className="truncate text-left min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {renderUserLabel(fId, 'font-extrabold text-xs')}
                              {isFriendBlocked && (
                                <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-500 text-[9px] font-black shrink-0">
                                  {t('talks.blockedBadge')}
                                </span>
                              )}
                            </div>
                            <p className={`truncate text-[10px] ${styles.textMuted} mt-0.5`}>{previewText}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 ml-1">
                          {showHiddenDms ? (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUnhideRoom(dmRoomId, friendDisplayName);
                                }}
                                className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-[10px] font-black border-0 cursor-pointer transition"
                                title={t('talks.unhide')}
                              >
                                {t('talks.unhide')}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setChatDeleteConfirmTarget({ roomId: dmRoomId, name: friendDisplayName });
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 bg-transparent border-0 cursor-pointer transition"
                                title={t('talks.deleteSelfTitle')}
                              >
                                <Icon name="Trash2" size={13} />
                              </button>
                            </>
                          ) : (
                            <>
                              {renderUnreadBadge(unread)}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setChatActionSheetTarget({
                                    roomId: dmRoomId,
                                    name: friendDisplayName,
                                    isHidden: isHiddenNow,
                                  });
                                }}
                                className="px-1.5 py-1 rounded-lg text-slate-400 hover:text-purple-500 hover:bg-purple-500/10 bg-transparent border-0 cursor-pointer text-xs font-black leading-none transition"
                                title={t('talks.menuTitle')}
                                aria-label={t('talks.menuAria')}
                              >
                                ⋯
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {activeTalksTab === 'private' && (
            <>
              <div className="space-y-3 mb-3 border-b pb-3 border-slate-200 dark:border-slate-800">
                <div className="space-y-1.5 select-none">
                  <span className="text-[10px] font-black text-purple-500 uppercase block">{t('talks.joinByIdTitle')}</span>
                  <div className="flex gap-1.5">
                    <input
                      value={joinPrivateId}
                      onChange={(e) => setJoinPrivateId(e.target.value)}
                      placeholder={t('talks.roomIdOrNamePlaceholder')}
                      className={`flex-1 p-2 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-purple-500`}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleJoinPrivateRoom(); }}
                    />
                    <button
                      onClick={handleJoinPrivateRoom}
                      disabled={isPending}
                      className="px-3 bg-purple-600 hover:bg-purple-750 text-white font-extrabold rounded-xl text-xs select-none shadow-sm cursor-pointer border-0 shrink-0"
                      style={getCustomInlineStyle('primary')}
                    >
                      {t('talks.enter')}
                    </button>
                  </div>
                  <input
                    type="password"
                    value={joinPrivatePass}
                    onChange={(e) => setJoinPrivatePass(e.target.value)}
                    placeholder={t('talks.passcodeJoinPlaceholder')}
                    className={`w-full p-2 ${styles.bgInput} rounded-xl text-[11px] font-bold outline-none border focus:border-purple-500`}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleJoinPrivateRoom(); }}
                  />
                </div>

                <div className="space-y-1.5 select-none">
                  <span className="text-[10px] font-black text-teal-500 uppercase block">{t('talks.createPrivateTitle')}</span>
                  <div className="flex gap-1.5">
                    <input
                      value={newPrivateName}
                      onChange={(e) => setNewPrivateName(e.target.value)}
                      placeholder={t('talks.newPrivateNamePlaceholder')}
                      className={`flex-1 p-2 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-teal-500`}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleCreatePrivateRoom(); }}
                    />
                    <button
                      onClick={handleCreatePrivateRoom}
                      disabled={isPending}
                      className="px-3 bg-teal-600 hover:bg-teal-700 text-white font-extrabold rounded-xl text-xs select-none shadow-sm cursor-pointer border-0 shrink-0"
                    >
                      {t('talks.create')}
                    </button>
                  </div>
                  <input
                    type="password"
                    value={newPrivatePass}
                    onChange={(e) => setNewPrivatePass(e.target.value)}
                    placeholder={t('talks.passcodeNewPlaceholder')}
                    className={`w-full p-2 ${styles.bgInput} rounded-xl text-[11px] font-bold outline-none border focus:border-teal-500`}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleCreatePrivateRoom(); }}
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1 pb-2">
                <div className={`grid grid-cols-2 p-0.5 rounded-xl border ${styles.borderMain} ${styles.bgInput} mb-1.5`}>
                  <button
                    type="button"
                    onClick={() => setShowHiddenPrivateRooms(false)}
                    className={`py-1 px-2 rounded-lg text-[10px] font-black transition border-0 cursor-pointer ${
                      !showHiddenPrivateRooms
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'bg-transparent text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {t('talks.joinedCount', { count: visiblePriRooms.length })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHiddenPrivateRooms(true)}
                    className={`py-1 px-2 rounded-lg text-[10px] font-black transition border-0 cursor-pointer flex items-center justify-center gap-1 ${
                      showHiddenPrivateRooms
                        ? 'bg-slate-700 text-white shadow-sm'
                        : 'bg-transparent text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Icon name="EyeOff" size={11} />
                    {t('talks.hiddenCount', { count: hiddenPriRooms.length })}
                  </button>
                </div>

                {joinedPrivateRooms.length === 0 ? (
                  <div className="text-center py-8 text-[10px] text-slate-500 italic">{t('talks.noJoinedRooms')}</div>
                ) : targetPriList.length === 0 ? (
                  <div className="text-center py-8 text-[11px] font-bold text-slate-400">
                    {showHiddenPrivateRooms ? t('talks.noHiddenRooms') : t('talks.noVisibleRooms')}
                  </div>
                ) : (
                  targetPriList.map((priId) => {
                    const roomData = allRoomsList.find((r) => r.id === priId);
                    const rName = roomData?.name || priId;
                    const isCurrentActive = room === priId;
                    const unread = getUnreadCount(priId);
                    const isHiddenNow = isRoomHiddenInList(priId);
                    const isGroupAdmin = isUserPrivateRoomAdmin(priId);

                    return (
                      <div
                        key={priId}
                        className={`w-full p-2.5 rounded-xl border flex items-center justify-between transition cursor-pointer select-none ${isCurrentActive ? 'bg-purple-600/20 text-purple-300 border-purple-500' : `${styles.bgCard} border ${styles.borderMain} hover:border-purple-300`}`}
                        onClick={() => {
                          if (isHiddenNow) handleUnhideRoom(priId, rName);
                          setRoom(priId);
                          showToast(t('talks.enteredRoomToast', { name: rName }));
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setChatActionSheetTarget({
                            roomId: priId,
                            name: rName,
                            isPrivate: true,
                            isPrivateAdmin: isGroupAdmin,
                            isHidden: isHiddenNow,
                          });
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="p-1.5 bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-lg shrink-0">
                            <Icon name="Lock" size={14} />
                          </span>
                          <div className="truncate text-left min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-extrabold text-xs truncate">{rName}</span>
                              {isGroupAdmin && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[9px] font-black shrink-0">
                                  {t('talks.adminBadge')}
                                </span>
                              )}
                            </div>
                            <p className={`truncate text-[9px] ${styles.textMuted} mt-0.5`}>
                              {clearedRooms[priId] ? t('talks.clearedHistory') : t('talks.encryptedRoomDesc')}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 ml-1">
                          {showHiddenPrivateRooms ? (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUnhideRoom(priId, rName);
                                }}
                                className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-[10px] font-black border-0 cursor-pointer transition"
                              >
                                {t('talks.unhide')}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setChatDeleteConfirmTarget({ roomId: priId, name: rName });
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 bg-transparent border-0 cursor-pointer transition"
                                title={t('talks.deleteSelfTitle')}
                              >
                                <Icon name="Trash2" size={13} />
                              </button>
                            </>
                          ) : (
                            <>
                              {renderUnreadBadge(unread)}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setChatActionSheetTarget({
                                    roomId: priId,
                                    name: rName,
                                    isPrivate: true,
                                    isPrivateAdmin: isGroupAdmin,
                                    isHidden: isHiddenNow,
                                  });
                                }}
                                className="px-1.5 py-1 text-slate-400 hover:text-purple-500 transition rounded-lg hover:bg-purple-500/10 bg-transparent border-0 cursor-pointer text-xs font-black leading-none shrink-0"
                                title={t('talks.menuTitle')}
                              >
                                ⋯
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {(activeTalksTab === 'public' || activeTalksTab === 'thread') && (() => {
            const isThread = activeTalksTab === 'thread';
            const roomDict = isThread ? threadRooms : publicRooms;
            return (
              <>
                <div className="space-y-3 mb-3 border-b pb-3 border-slate-200 dark:border-slate-800">
                  <div className="space-y-1 select-none">
                    <span className="text-[10px] font-black text-teal-500 uppercase block">
                      {isThread ? t('talks.createThreadTitle') : t('talks.createPublicTitle')}
                    </span>
                    <div className="flex gap-1.5">
                      <input
                        value={newRoomNameInput}
                        onChange={(e) => setNewRoomNameInput(e.target.value)}
                        placeholder={isThread ? t('talks.threadNamePlaceholder') : t('talks.publicNamePlaceholder')}
                        className={`flex-1 p-2 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-teal-500`}
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            await handleCreatePublicOrThreadRoom(newRoomNameInput, isThread);
                          }
                        }}
                      />
                      <button
                        onClick={() => handleCreatePublicOrThreadRoom(newRoomNameInput, isThread)}
                        disabled={isPending}
                        className="px-3 bg-teal-600 hover:bg-teal-700 text-white font-extrabold rounded-xl text-xs select-none shadow-sm cursor-pointer border-0 shrink-0"
                      >
                        {t('talks.create')}
                      </button>
                    </div>
                  </div>

                  <div className="relative flex items-center select-none pt-1">
                    <span className="absolute left-2.5 text-slate-400"><Icon name="Search" size={13} /></span>
                    <input
                      value={roomSearchQuery}
                      onChange={(e) => setRoomSearchQuery(e.target.value)}
                      placeholder={isThread ? t('talks.searchThreadPlaceholder') : t('talks.searchPublicPlaceholder')}
                      className={`w-full pl-8 pr-7 py-1.5 text-xs font-bold rounded-xl outline-none border transition-all ${styles.bgInput} focus:border-purple-500`}
                    />
                    {roomSearchQuery && (
                      <button
                        onClick={() => setRoomSearchQuery('')}
                        className="absolute right-2 text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-0.5"
                      >
                        <Icon name="X" size={11} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 pr-1 pb-2">
                  <span className={`text-[10px] font-black ${styles.textMuted} uppercase px-1 mb-1 block select-none`}>
                    {isThread ? t('talks.threadListTitle') : t('talks.publicListTitle')}
                  </span>
                  {Object.keys(roomDict)
                    .filter((key) => (roomDict[key] || '').toLowerCase().includes(roomSearchQuery.toLowerCase()))
                    .map((key) => {
                      const rName = roomDict[key];
                      const isCurrentActive = room === key;
                      const unread = getUnreadCount(key);
                      const isMain = key === (isThread ? 'public_24h' : 'public');

                      return (
                        <div
                          key={key}
                          className={`w-full p-2.5 rounded-xl border flex items-center justify-between transition cursor-pointer select-none ${isCurrentActive ? 'bg-purple-600/20 text-purple-300 border-purple-500' : `${styles.bgCard} border ${styles.borderMain} hover:border-purple-300`}`}
                          onClick={() => { setRoom(key); showToast(t('talks.enteredRoomToast', { name: rName })); }}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className={`p-1.5 rounded-lg shrink-0 ${isThread ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-purple-500/10 text-purple-600 dark:text-purple-400'}`}>
                              <Icon name={isThread ? 'Hash' : 'MessageSquare'} size={14} />
                            </span>
                            <div className="truncate text-left min-w-0 flex-1">
                              <div className="font-extrabold text-xs truncate flex items-center gap-1.5">
                                <span className="truncate">{rName}</span>
                                {isMain && (
                                  <span className={`text-[8px] px-1 py-0.5 rounded font-black shrink-0 ${isThread ? 'bg-amber-500/20 text-amber-400' : 'bg-purple-500/20 text-purple-400'}`}>
                                    MAIN
                                  </span>
                                )}
                              </div>
                              <p className={`truncate text-[9px] ${styles.textMuted} mt-0.5`}>
                                {isThread ? t('talks.enterThreadDesc') : t('talks.enterPublicDesc')}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 ml-1">
                            {renderUnreadBadge(unread)}
                            <button
                              onClick={(e) => { e.stopPropagation(); setRoom(key); showToast(t('talks.enteredRoomToast', { name: rName })); }}
                              className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-lg text-[10px] transition border-0 cursor-pointer shrink-0"
                            >
                              {t('talks.enter')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
};

export default TalksHubView;
