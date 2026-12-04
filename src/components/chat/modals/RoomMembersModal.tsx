import React, { useState, useMemo, useEffect } from 'react';
import Icon from '../../common/Icon';
import { getGroupRoleBadgeClass, type GroupRolesMap } from '../../../lib/chat/roomHelpers';

interface RoomMembersModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  roomName: string;
  isPrivateRoom: boolean;
  creatorId?: string;
  groupRoles?: GroupRolesMap;
  connectedUserIds: string[];
  allMemberIds: string[];
  currentUserId: string;
  dbUsers: Record<string, any>;
  isDark: boolean;
  renderAvatar: (uid: string, sizeClass: string) => React.ReactNode;
  renderOfficialBadge: (uid: string) => React.ReactNode;
  onOpenProfile: (uid: string) => void;
  onInviteFriend?: () => void;
  canInviteMembers?: boolean;
  canKickOrBanMembers?: boolean;
  roomBans?: Record<string, any>;
  onKickMember?: (memberId: string) => Promise<void> | void;
  onToggleRoomBan?: (memberId: string, shouldBan: boolean) => Promise<void> | void;
}

function formatLastSeen(lastActive: number | undefined): string {
  if (!lastActive || !Number.isFinite(lastActive)) return 'オフライン';
  const diffMin = Math.floor((Date.now() - lastActive) / 60000);
  if (diffMin < 1) return 'オンライン';
  if (diffMin < 60) return `${diffMin}分前`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}時間前`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 7) return `${diffDays}日前`;
  return 'オフライン';
}

export const RoomMembersModal: React.FC<RoomMembersModalProps> = ({
  isOpen,
  onClose,
  roomId,
  roomName,
  isPrivateRoom,
  creatorId,
  groupRoles,
  connectedUserIds,
  allMemberIds,
  currentUserId,
  dbUsers,
  isDark,
  renderAvatar,
  renderOfficialBadge,
  onOpenProfile,
  onInviteFriend,
  canInviteMembers = true,
  canKickOrBanMembers = false,
  roomBans = {},
  onKickMember,
  onToggleRoomBan,
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'online'>(isPrivateRoom ? 'all' : 'online');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(isPrivateRoom ? 'all' : 'online');
      setSearchQuery('');
    }
  }, [isOpen, isPrivateRoom, roomId]);

  const connectedSet = useMemo(() => new Set(connectedUserIds), [connectedUserIds]);

  const displayedMembers = useMemo(() => {
    const baseList = isPrivateRoom
      ? activeTab === 'online'
        ? connectedUserIds
        : allMemberIds
      : connectedUserIds;

    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? baseList.filter((uid) => {
          const name = String(dbUsers?.[uid]?.name || '').toLowerCase();
          return uid.toLowerCase().includes(q) || name.includes(q);
        })
      : baseList;

    return [...filtered].sort((a, b) => {
      if (a === currentUserId) return -1;
      if (b === currentUserId) return 1;
      const aOnline = connectedSet.has(a) ? 1 : 0;
      const bOnline = connectedSet.has(b) ? 1 : 0;
      if (aOnline !== bOnline) return bOnline - aOnline;
      if (creatorId) {
        if (a === creatorId) return -1;
        if (b === creatorId) return 1;
      }
      return a.localeCompare(b);
    });
  }, [isPrivateRoom, activeTab, connectedUserIds, allMemberIds, searchQuery, dbUsers, currentUserId, connectedSet, creatorId]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className={`w-full sm:max-w-md max-h-[82dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border shadow-2xl overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700/80 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ヘッダー */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-2 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-100 bg-slate-50/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              <Icon name={isPrivateRoom ? 'Lock' : 'Users'} size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black truncate flex items-center gap-1.5">
                <span className="truncate">{roomName}</span>
                <span className="text-xs font-extrabold text-slate-400 shrink-0 tabular-nums">
                  ({isPrivateRoom ? allMemberIds.length : connectedUserIds.length})
                </span>
              </div>
              <div className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                <span>現在 {connectedUserIds.length}人が接続中</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white bg-transparent border-0 cursor-pointer transition shrink-0"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        {/* LINEグループ風メンバータブ */}
        <div
          className={`px-4 pt-3 pb-2 border-b shrink-0 space-y-2.5 ${
            isDark ? 'border-slate-800' : 'border-slate-100'
          }`}
        >
          <div
            className={`grid ${isPrivateRoom ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 p-1 rounded-2xl ${
              isDark ? 'bg-slate-800/80' : 'bg-slate-100'
            }`}
          >
            {isPrivateRoom && (
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`py-2 px-3 rounded-xl text-xs font-black transition border-0 cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === 'all'
                    ? isDark
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-white text-slate-900 shadow-sm'
                    : 'bg-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon name="Users" size={14} />
                <span>全メンバー</span>
                <span className="text-[10px] opacity-75 tabular-nums">({allMemberIds.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('online')}
              className={`py-2 px-3 rounded-xl text-xs font-black transition border-0 cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'online' || !isPrivateRoom
                  ? isDark
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white text-slate-900 shadow-sm'
                  : 'bg-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>接続中</span>
              <span className="text-[10px] opacity-75 tabular-nums">({connectedUserIds.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div
              className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border ${
                isDark
                  ? 'bg-slate-800/70 border-slate-700 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              <Icon name="Search" size={14} className="text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="メンバーを検索..."
                className="w-full bg-transparent border-0 outline-none text-xs font-semibold placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer p-0.5"
                >
                  <Icon name="X" size={12} />
                </button>
              )}
            </div>
            {isPrivateRoom && canInviteMembers && onInviteFriend && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInviteFriend();
                }}
                className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer flex items-center gap-1.5 shrink-0 shadow-sm transition"
              >
                <Icon name="UserPlus" size={14} />
                <span>招待</span>
              </button>
            )}
          </div>
        </div>

        {/* メンバー一覧 */}
        <div className="flex-1 overflow-y-auto min-h-0 p-3 space-y-1">
          {displayedMembers.length === 0 ? (
            <div className="py-12 text-center text-xs font-bold text-slate-400">
              {searchQuery ? '該当するメンバーが見つかりません' : '現在接続中のメンバーはいません'}
            </div>
          ) : (
            displayedMembers.map((uid) => {
              const userDoc = dbUsers?.[uid];
              const isConnected = connectedSet.has(uid);
              const isSelf = uid === currentUserId;
              const isCreator = Boolean(creatorId && uid === creatorId);
              const displayName = '';

              const canManageThisMember = isPrivateRoom && canKickOrBanMembers && !isSelf && !isCreator;

              return (
                <div
                  key={uid}
                  className={`w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 transition ${
                    isDark
                      ? 'bg-transparent hover:bg-slate-800/80 text-white'
                      : 'bg-transparent hover:bg-slate-100/90 text-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenProfile(uid);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left bg-transparent border-0 cursor-pointer p-0 text-inherit"
                  >
                    <div className="relative shrink-0">
                      {renderAvatar(uid, 'w-10 h-10 text-xs')}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 ${
                          isDark ? 'border-slate-900' : 'border-white'
                        } ${isConnected ? 'bg-emerald-500' : 'bg-slate-400/60'}`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-xs font-black truncate">
                          {displayName || `@${uid}`}
                        </span>
                        {renderOfficialBadge(uid)}
                        {isSelf && (
                          <span className="px-1.5 py-0.5 rounded-md bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[9px] font-black shrink-0">
                            自分
                          </span>
                        )}
                        {isPrivateRoom && isCreator && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[9px] font-black shrink-0">
                            グループ管理者
                          </span>
                        )}
                        {isPrivateRoom && groupRoles?.[uid]?.label && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md border text-[9px] font-black shrink-0 ${getGroupRoleBadgeClass(
                              groupRoles[uid].color
                            )}`}
                          >
                            {groupRoles[uid].label}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-bold text-slate-400 truncate">
                        {displayName ? `@${uid}` : userDoc?.statusMsg || userDoc?.status || ''}
                      </div>
                    </div>
                  </button>
                  <div className="shrink-0 flex items-center gap-1.5">
                    {canManageThisMember && onKickMember && (
                      <button
                        type="button"
                        disabled={busyMemberId === uid}
                        onClick={async (e) => {
                          e.stopPropagation();
                          setBusyMemberId(uid);
                          try {
                            await onKickMember(uid);
                          } finally {
                            setBusyMemberId(null);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-600 dark:text-amber-300 hover:text-white text-[10px] font-black border-0 cursor-pointer transition disabled:opacity-40"
                        title="ルームから追放"
                      >
                        追放
                      </button>
                    )}
                    {canManageThisMember && onToggleRoomBan && (
                      <button
                        type="button"
                        disabled={busyMemberId === uid}
                        onClick={async (e) => {
                          e.stopPropagation();
                          setBusyMemberId(uid);
                          try {
                            await onToggleRoomBan(uid, true);
                          } finally {
                            setBusyMemberId(null);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-600 dark:text-rose-300 hover:text-white text-[10px] font-black border-0 cursor-pointer transition disabled:opacity-40"
                        title="追放＆ルームBAN"
                      >
                        BAN
                      </button>
                    )}
                    {isConnected ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-black">
                        接続中
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-slate-400">
                        {formatLastSeen(userDoc?.lastActive)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {isPrivateRoom && canKickOrBanMembers && onToggleRoomBan && Object.keys(roomBans || {}).length > 0 && (
            <div className={`mt-3 pt-3 border-t space-y-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="text-[11px] font-black text-rose-500 px-1 flex items-center gap-1.5">
                <Icon name="Ban" size={12} />
                <span>ルームBAN中のユーザー ({Object.keys(roomBans).length}人)</span>
              </div>
              <div className="space-y-1">
                {Object.keys(roomBans).map((bannedUid) => (
                  <div
                    key={bannedUid}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                      isDark ? 'bg-slate-800/50 border-slate-700' : 'bg-rose-50/70 border-rose-200'
                    }`}
                  >
                    <span className="text-xs font-black truncate">@{bannedUid}</span>
                    <button
                      type="button"
                      disabled={busyMemberId === bannedUid}
                      onClick={async () => {
                        setBusyMemberId(bannedUid);
                        try {
                          await onToggleRoomBan(bannedUid, false);
                        } finally {
                          setBusyMemberId(null);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black border-0 cursor-pointer transition disabled:opacity-40"
                    >
                      BAN解除
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RoomMembersModal;
