import React from 'react';
import Icon from '../common/Icon';
import {
  MUTE_DURATION_OPTIONS,
  isRoomMutedForUser,
  formatMuteRemainingLabel,
  GROUP_ROLE_COLORS,
  getGroupRoleBadgeClass,
  type GroupRoleColor,
  type GroupRolesMap,
} from '../../lib/chat/roomHelpers';

export {
  MUTE_DURATION_OPTIONS,
  isRoomMutedForUser,
  pruneExpiredMutedRooms,
  formatMuteRemainingLabel,
  type MutedRoomsMap,
  type MuteDurationOption,
} from '../../lib/chat/roomHelpers';

interface RoomSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  roomName: string;
  isDark: boolean;
  muteUntil: number | undefined;
  nowTick: number;
  isSaving: boolean;
  onSetMuteDuration: (durationMs: number) => void;
  onUnmute: () => void;
  isPrivateRoom: boolean;
  onInviteFriend?: () => void;
  onLeavePrivateRoom?: () => void;
  e2eeActive?: boolean;
  e2eeStatusText?: string;
  e2eeSafetyNumber?: string;
  privateRoomE2eeKey?: string;
  onSavePrivateRoomE2eeKey?: (key: string | null) => void;
  onGenerateRandomE2eeKey?: () => string;
  onCopyText?: (text: string, label: string) => void;
  isRoomHidden?: boolean;
  onToggleHideRoom?: () => void;
  onClearRoomHistory?: () => void;
  isPrivateRoomAdmin?: boolean;
  isDeletingPrivateRoom?: boolean;
  onDeletePrivateRoomPermanently?: () => Promise<void> | void;
  groupMembers?: string[];
  groupRoles?: GroupRolesMap;
  dbUsers?: Record<string, any>;
  onSaveGroupRole?: (memberId: string, label: string, color: GroupRoleColor) => Promise<void> | void;
  onRemoveGroupRole?: (memberId: string) => Promise<void> | void;
}

export const RoomSettingsModal: React.FC<RoomSettingsModalProps> = ({
  isOpen,
  onClose,
  roomId,
  roomName,
  isDark,
  muteUntil,
  nowTick,
  isSaving,
  onSetMuteDuration,
  onUnmute,
  isPrivateRoom,
  onInviteFriend,
  onLeavePrivateRoom,
  e2eeActive = false,
  e2eeStatusText = '',
  e2eeSafetyNumber = '',
  privateRoomE2eeKey = '',
  onSavePrivateRoomE2eeKey,
  onGenerateRandomE2eeKey,
  onCopyText,
  isRoomHidden = false,
  onToggleHideRoom,
  onClearRoomHistory,
  isPrivateRoomAdmin = false,
  isDeletingPrivateRoom = false,
  onDeletePrivateRoomPermanently,
  groupMembers = [],
  groupRoles = {},
  dbUsers = {},
  onSaveGroupRole,
  onRemoveGroupRole,
}) => {
  const [roomKeyDraft, setRoomKeyDraft] = React.useState(privateRoomE2eeKey);
  const [confirmClearHistory, setConfirmClearHistory] = React.useState(false);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = React.useState(false);
  const [selectedRoleMember, setSelectedRoleMember] = React.useState<string>('');
  const [roleLabelDraft, setRoleLabelDraft] = React.useState<string>('');
  const [roleColorDraft, setRoleColorDraft] = React.useState<GroupRoleColor>('purple');
  const [isSavingRole, setIsSavingRole] = React.useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setRoomKeyDraft(privateRoomE2eeKey || '');
      setConfirmClearHistory(false);
      setConfirmPermanentDelete(false);
      const firstMember = groupMembers[0] || '';
      setSelectedRoleMember(firstMember);
      const existing = firstMember ? groupRoles?.[firstMember] : undefined;
      setRoleLabelDraft(existing?.label || '');
      setRoleColorDraft(existing?.color || 'purple');
    }
  }, [isOpen, privateRoomE2eeKey, roomId]);

  if (!isOpen) return null;

  const isDmRoom = roomId.startsWith('dm_');
  const isMuted = isRoomMutedForUser({ [roomId]: muteUntil }, roomId, nowTick);
  const remainingLabel = isMuted ? formatMuteRemainingLabel(muteUntil, nowTick) : '';
  const roomTypeLabel = isDmRoom
    ? 'DM'
    : isPrivateRoom
    ? 'プライベートルーム'
    : 'トークルーム';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md max-h-[88dvh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700/80 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-100 bg-slate-50/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                isMuted
                  ? 'bg-rose-500/15 text-rose-500'
                  : 'bg-purple-500/15 text-purple-500'
              }`}
            >
              <Icon name={isMuted ? 'BellOff' : 'Settings'} size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black truncate">ルーム設定</div>
              <div className="text-[11px] font-bold text-slate-400 truncate">
                {roomTypeLabel}・{roomName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white bg-transparent border-0 cursor-pointer transition"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* E2EE（エンドツーエンド暗号化）設定 */}
          {(isDmRoom || isPrivateRoom) && (
            <div
              className={`rounded-2xl border p-3.5 space-y-3 ${
                e2eeActive
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : isDark
                  ? 'bg-slate-800/50 border-slate-700/80'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon
                    name={e2eeActive ? 'ShieldCheck' : 'Shield'}
                    size={16}
                    className={e2eeActive ? 'text-emerald-500' : 'text-slate-400'}
                  />
                  <span className="text-xs font-black">エンドツーエンド暗号化 (E2EE)</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${
                    e2eeActive
                      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                      : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {e2eeActive ? '保護中' : '待機中'}
                </span>
              </div>

              {e2eeStatusText && (
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-300 leading-relaxed">
                  {e2eeStatusText}
                </div>
              )}

              {isDmRoom && e2eeActive && e2eeSafetyNumber && (
                <div
                  className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 ${
                    isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-white border-emerald-200'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-black text-slate-400">安全番号（鍵指紋）</div>
                    <div className="text-sm font-mono font-black tracking-widest text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {e2eeSafetyNumber}
                    </div>
                  </div>
                  {onCopyText && (
                    <button
                      type="button"
                      onClick={() => onCopyText(e2eeSafetyNumber, '安全番号')}
                      className="p-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 border-0 cursor-pointer transition shrink-0"
                      title="安全番号をコピー"
                    >
                      <Icon name="Copy" size={14} />
                    </button>
                  )}
                </div>
              )}

              {isPrivateRoom && onSavePrivateRoomE2eeKey && (
                <div className="space-y-2">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={roomKeyDraft}
                      onChange={(e) => setRoomKeyDraft(e.target.value)}
                      placeholder="ルーム暗号化鍵（合言葉）を入力..."
                      className={`flex-1 min-w-0 px-3 py-2 rounded-xl text-xs font-mono border outline-none focus:ring-1 focus:ring-emerald-500 ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white'
                          : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                    {onGenerateRandomE2eeKey && (
                      <button
                        type="button"
                        onClick={() => setRoomKeyDraft(onGenerateRandomE2eeKey())}
                        className="px-2.5 py-2 rounded-xl bg-slate-500/15 hover:bg-slate-500/25 text-[11px] font-black border-0 cursor-pointer shrink-0 transition"
                        title="安全な鍵を自動生成"
                      >
                        生成
                      </button>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSavePrivateRoomE2eeKey(roomKeyDraft.trim() || null)}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black border-0 cursor-pointer transition"
                    >
                      {roomKeyDraft.trim() ? 'この鍵でE2EEを有効化' : 'E2EEを解除'}
                    </button>
                    {privateRoomE2eeKey && onCopyText && (
                      <button
                        type="button"
                        onClick={() => onCopyText(privateRoomE2eeKey, 'ルーム暗号化鍵')}
                        className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-xs font-black border-0 cursor-pointer transition flex items-center gap-1 shrink-0"
                      >
                        <Icon name="Copy" size={13} />
                        コピー
                      </button>
                    )}
                    {privateRoomE2eeKey && (
                      <button
                        type="button"
                        onClick={() => {
                          setRoomKeyDraft('');
                          onSavePrivateRoomE2eeKey(null);
                        }}
                        className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-black border-0 cursor-pointer transition shrink-0"
                      >
                        解除
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 通知ミュート設定 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon
                  name={isMuted ? 'BellOff' : 'Bell'}
                  size={16}
                  className={isMuted ? 'text-rose-500' : 'text-purple-500'}
                />
                <span className="text-xs font-black">通知ミュート</span>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black ${
                  isMuted
                    ? 'bg-rose-500/15 text-rose-500'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {isMuted ? `ミュート中（${remainingLabel}）` : '通知オン'}
              </span>
            </div>

            {isMuted && (
              <button
                type="button"
                disabled={isSaving}
                onClick={onUnmute}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-2 border-0 cursor-pointer transition shadow-sm"
              >
                <Icon name="Bell" size={15} />
                ミュートを解除する
              </button>
            )}

            <div className="grid grid-cols-3 gap-2">
              {MUTE_DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isSaving}
                  onClick={() => onSetMuteDuration(opt.durationMs)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-black border cursor-pointer transition flex items-center justify-center gap-1 disabled:opacity-50 ${
                    opt.durationMs === -1 && muteUntil === -1
                      ? 'bg-rose-500 text-white border-rose-500 shadow-sm'
                      : isDark
                      ? 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-200'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  <Icon name={opt.durationMs === -1 ? 'BellOff' : 'Clock'} size={13} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {(onToggleHideRoom || onClearRoomHistory) && (
            <div
              className={`pt-4 border-t space-y-2.5 ${
                isDark ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-black text-slate-400">トーク管理（自分のみ）</div>
                <span className="text-[10px] font-bold text-slate-400">相手の画面には影響しません</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {onToggleHideRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onToggleHideRoom();
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5 ${
                      isRoomHidden
                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300'
                        : isDark
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <Icon name={isRoomHidden ? 'Eye' : 'EyeOff'} size={14} />
                    {isRoomHidden ? 'トークを再表示' : 'トークを非表示'}
                  </button>
                )}
                {onClearRoomHistory && !confirmClearHistory && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearHistory(true)}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5"
                  >
                    <Icon name="Trash2" size={14} />
                    トークを削除
                  </button>
                )}
              </div>
              {onClearRoomHistory && confirmClearHistory && (
                <div
                  className={`rounded-2xl p-3 border space-y-2.5 ${
                    isDark
                      ? 'bg-rose-950/30 border-rose-500/30'
                      : 'bg-rose-50 border-rose-200'
                  }`}
                >
                  <p className="text-[11px] font-bold text-rose-600 dark:text-rose-300 leading-relaxed">
                    このトークの履歴を自分の画面から削除し、一覧から消します。相手側のトーク履歴は消えません。
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmClearHistory(false)}
                      className={`flex-1 py-2 rounded-xl text-xs font-black border-0 cursor-pointer transition ${
                        isDark
                          ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                          : 'bg-white hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClearHistory(false);
                        onClose();
                        onClearRoomHistory();
                      }}
                      className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black border-0 cursor-pointer transition"
                    >
                      自分側から削除する
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {isPrivateRoom && (onInviteFriend || onLeavePrivateRoom || (isPrivateRoomAdmin && onDeletePrivateRoomPermanently)) && (
            <div
              className={`pt-4 border-t space-y-2.5 ${
                isDark ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-black text-slate-400">プライベートルーム操作</div>
                {isPrivateRoomAdmin && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-black">
                    グループ管理者
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {onInviteFriend && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onInviteFriend();
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-purple-600/15 hover:bg-purple-600/25 text-purple-600 dark:text-purple-300 text-xs font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5"
                  >
                    <Icon name="UserPlus" size={14} />
                    友達を招待
                  </button>
                )}
                {onLeavePrivateRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLeavePrivateRoom();
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5"
                  >
                    <Icon name="LogOut" size={14} />
                    退出する
                  </button>
                )}
              </div>

              {isPrivateRoom && (isPrivateRoomAdmin || Object.keys(groupRoles || {}).length > 0) && (
                <div
                  className={`rounded-2xl p-3.5 border space-y-3 ${
                    isDark ? 'bg-slate-800/40 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-black flex items-center gap-1.5">
                      <Icon name="Shield" size={14} className="text-purple-500" />
                      <span>グループロール</span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-400">このグループ内のみ表示</span>
                  </div>

                  {/* 現在のグループロール一覧 */}
                  {Object.keys(groupRoles || {}).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(groupRoles || {}).map(([uid, role]) => {
                        if (!role?.label) return null;
                        const displayName = dbUsers?.[uid]?.name || `@${uid}`;
                        return (
                          <div
                            key={uid}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border text-[10px] font-black ${getGroupRoleBadgeClass(
                              role.color
                            )}`}
                          >
                            <span className="opacity-80">{displayName}</span>
                            <span>[{role.label}]</span>
                            {isPrivateRoomAdmin && onRemoveGroupRole && (
                              <button
                                type="button"
                                onClick={() => onRemoveGroupRole(uid)}
                                className="ml-0.5 hover:opacity-70 bg-transparent border-0 cursor-pointer p-0 text-current leading-none"
                                title="ロールを解除"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* グループ管理者用：ロール付与・編集フォーム */}
                  {isPrivateRoomAdmin && onSaveGroupRole && groupMembers.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <select
                        value={selectedRoleMember}
                        onChange={(e) => {
                          const uid = e.target.value;
                          setSelectedRoleMember(uid);
                          const existing = groupRoles?.[uid];
                          setRoleLabelDraft(existing?.label || '');
                          setRoleColorDraft(existing?.color || 'purple');
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      >
                        {groupMembers.map((uid) => (
                          <option key={uid} value={uid}>
                            {dbUsers?.[uid]?.name ? `${dbUsers[uid].name} (@${uid})` : `@${uid}`}
                          </option>
                        ))}
                      </select>

                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={roleLabelDraft}
                          onChange={(e) => setRoleLabelDraft(e.target.value.slice(0, 16))}
                          placeholder="ロール名（例: 副管理者・幹事）"
                          maxLength={16}
                          className={`flex-1 min-w-0 px-3 py-2 rounded-xl text-xs font-bold border outline-none focus:ring-1 focus:ring-purple-500 ${
                            isDark
                              ? 'bg-slate-950 border-slate-700 text-white'
                              : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        />
                        <button
                          type="button"
                          disabled={isSavingRole || !selectedRoleMember || !roleLabelDraft.trim()}
                          onClick={async () => {
                            if (!selectedRoleMember || !roleLabelDraft.trim()) return;
                            setIsSavingRole(true);
                            try {
                              await onSaveGroupRole(selectedRoleMember, roleLabelDraft.trim(), roleColorDraft);
                            } finally {
                              setIsSavingRole(false);
                            }
                          }}
                          className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer shrink-0 transition"
                        >
                          {isSavingRole ? '保存中' : '設定'}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {GROUP_ROLE_COLORS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setRoleColorDraft(c.id)}
                            title={c.name}
                            className={`w-6 h-6 rounded-full border-2 cursor-pointer transition flex items-center justify-center ${
                              c.dotClass
                            } ${
                              roleColorDraft === c.id
                                ? 'border-white ring-2 ring-purple-500 scale-110'
                                : 'border-transparent opacity-70 hover:opacity-100'
                            }`}
                          />
                        ))}
                        {roleLabelDraft.trim() && (
                          <span
                            className={`ml-auto px-2 py-0.5 rounded-md border text-[10px] font-black ${getGroupRoleBadgeClass(
                              roleColorDraft
                            )}`}
                          >
                            {roleLabelDraft.trim()}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {isPrivateRoomAdmin && onDeletePrivateRoomPermanently && (
                <div className="pt-1">
                  {!confirmPermanentDelete ? (
                    <button
                      type="button"
                      disabled={isDeletingPrivateRoom}
                      onClick={() => setConfirmPermanentDelete(true)}
                      className="w-full py-2.5 px-3 rounded-xl bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-black cursor-pointer transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Icon name="Trash2" size={14} />
                      グループを完全削除（管理者）
                    </button>
                  ) : (
                    <div
                      className={`rounded-2xl p-3.5 border space-y-2.5 ${
                        isDark
                          ? 'bg-rose-950/40 border-rose-500/40'
                          : 'bg-rose-50 border-rose-300'
                      }`}
                    >
                      <p className="text-[11px] font-black text-rose-600 dark:text-rose-300 leading-relaxed">
                        ⚠️ このプライベートルームとすべてのメッセージをFirestoreから完全削除します。全メンバーから見られなくなり、元に戻せません。
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isDeletingPrivateRoom}
                          onClick={() => setConfirmPermanentDelete(false)}
                          className={`flex-1 py-2 rounded-xl text-xs font-black border-0 cursor-pointer transition ${
                            isDark
                              ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                              : 'bg-white hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          キャンセル
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingPrivateRoom}
                          onClick={async () => {
                            await onDeletePrivateRoomPermanently();
                            setConfirmPermanentDelete(false);
                            onClose();
                          }}
                          className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer transition"
                        >
                          {isDeletingPrivateRoom ? '削除中...' : '完全削除する'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RoomSettingsModal;
