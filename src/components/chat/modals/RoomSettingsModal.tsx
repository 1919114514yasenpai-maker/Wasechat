import React from 'react';
import Icon from '../../common/Icon';
import {
  MUTE_DURATION_OPTIONS,
  isRoomMutedForUser,
  formatMuteRemainingLabel,
  GROUP_ROLE_COLORS,
  getGroupRoleBadgeClass,
  ROOM_PERMISSION_ITEMS,
  ROLE_PRESET_PERMISSIONS,
  DEFAULT_CUSTOM_ROLE_PERMISSIONS,
  resolvePresetPermissions,
  sanitizeRoomPermissions,
  countEnabledRoomPermissions,
  type GroupRoleColor,
  type GroupRoleBadge,
  type GroupRoleLevel,
  type GroupRolesMap,
  type RoomPermissionKey,
  type RoomPermissions,
  type CustomRoomRole,
  type CustomRolesMap,
} from '../../../lib/chat/roomHelpers';
import {
  DISAPPEARING_TIMER_OPTIONS,
  formatDisappearingTtlLabel,
} from '../../../lib/chat/disappearingMessages';
import type {
  PeerKeyTrustStatus,
  PeerSafetyVerificationRecord,
} from '../../../lib/security/safetyVerification';
import { isBetaFeatureEnabled } from '../../../lib/constants/appVersion';
import SafetyNumberVerifyModal from './SafetyNumberVerifyModal';

export {
  MUTE_DURATION_OPTIONS,
  isRoomMutedForUser,
  pruneExpiredMutedRooms,
  formatMuteRemainingLabel,
  type MutedRoomsMap,
  type MuteDurationOption,
} from '../../../lib/chat/roomHelpers';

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
  isCreatorOrGlobalAdmin?: boolean;
  canManageRoles?: boolean;
  canEditRoomSettings?: boolean;
  canInviteMembers?: boolean;
  roomCreatorId?: string;
  myRoomPermissions?: RoomPermissions;
  isDeletingPrivateRoom?: boolean;
  onDeletePrivateRoomPermanently?: () => Promise<void> | void;
  groupMembers?: string[];
  groupRoles?: GroupRolesMap;
  customRoles?: CustomRolesMap;
  dbUsers?: Record<string, any>;
  onSaveGroupRole?: (memberId: string, role: GroupRoleBadge) => Promise<void> | void;
  onRemoveGroupRole?: (memberId: string) => Promise<void> | void;
  onSaveCustomRoomRole?: (role: CustomRoomRole) => Promise<void> | void;
  onDeleteCustomRoomRole?: (roleId: string) => Promise<void> | void;
  dmPartnerId?: string | null;
  isDmPartnerBlocked?: boolean;
  onToggleBlockDmPartner?: () => void;
  peerTrustStatus?: PeerKeyTrustStatus;
  peerKeyChangedFromVerified?: boolean;
  peerVerificationRecord?: PeerSafetyVerificationRecord | null;
  onMarkPeerSafetyVerified?: () => void;
  onClearPeerSafetyVerified?: () => void;
  disappearingTtlMs?: number;
  isSavingDisappearing?: boolean;
  onSetDisappearingTtl?: (ttlMs: number) => Promise<void> | void;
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
  isCreatorOrGlobalAdmin,
  canManageRoles,
  canEditRoomSettings,
  canInviteMembers = true,
  roomCreatorId,
  myRoomPermissions,
  isDeletingPrivateRoom = false,
  onDeletePrivateRoomPermanently,
  groupMembers = [],
  groupRoles = {},
  customRoles = {},
  dbUsers: _dbUsers = {},
  onSaveGroupRole,
  onRemoveGroupRole,
  onSaveCustomRoomRole,
  onDeleteCustomRoomRole,
  dmPartnerId = null,
  isDmPartnerBlocked = false,
  onToggleBlockDmPartner,
  peerTrustStatus = 'none',
  peerKeyChangedFromVerified = false,
  peerVerificationRecord = null,
  onMarkPeerSafetyVerified,
  onClearPeerSafetyVerified,
  disappearingTtlMs = 0,
  isSavingDisappearing = false,
  onSetDisappearingTtl,
}) => {
  const effectiveCanManageRoles = canManageRoles ?? isPrivateRoomAdmin;
  const effectiveCanEditRoomSettings = canEditRoomSettings ?? isPrivateRoomAdmin;
  const effectiveIsCreatorOrGlobalAdmin = isCreatorOrGlobalAdmin ?? isPrivateRoomAdmin;
  const safetyQrEnabled = isBetaFeatureEnabled('safety_qr_verify');
  const disappearingEnabled = isBetaFeatureEnabled('disappearing_messages');

  const [roomKeyDraft, setRoomKeyDraft] = React.useState(privateRoomE2eeKey);
  const [confirmClearHistory, setConfirmClearHistory] = React.useState(false);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = React.useState(false);
  const [isSafetyVerifyOpen, setIsSafetyVerifyOpen] = React.useState(false);
  const [selectedRoleMember, setSelectedRoleMember] = React.useState<string>('');
  const [roleLabelDraft, setRoleLabelDraft] = React.useState<string>('');
  const [roleColorDraft, setRoleColorDraft] = React.useState<GroupRoleColor>('purple');
  const [roleLevelDraft, setRoleLevelDraft] = React.useState<GroupRoleLevel>('member');
  const [selectedCustomRoleId, setSelectedCustomRoleId] = React.useState<string>('');
  const [rolePermsDraft, setRolePermsDraft] = React.useState<RoomPermissions>(() => ({
    ...ROLE_PRESET_PERMISSIONS.member,
  }));
  const [isSavingRole, setIsSavingRole] = React.useState(false);

  const [isCustomRoleEditorOpen, setIsCustomRoleEditorOpen] = React.useState(false);
  const [editingCustomRoleId, setEditingCustomRoleId] = React.useState<string | null>(null);
  const [customRoleNameDraft, setCustomRoleNameDraft] = React.useState('');
  const [customRoleColorDraft, setCustomRoleColorDraft] = React.useState<GroupRoleColor>('amber');
  const [customRolePermsDraft, setCustomRolePermsDraft] = React.useState<RoomPermissions>(() => ({
    ...DEFAULT_CUSTOM_ROLE_PERMISSIONS,
  }));
  const [isSavingCustomRole, setIsSavingCustomRole] = React.useState(false);

  const loadMemberRoleDraft = React.useCallback(
    (uid: string) => {
      const existing = uid ? groupRoles?.[uid] : undefined;
      if (existing) {
        setRoleLabelDraft(existing.label || 'メンバー');
        setRoleColorDraft(existing.color || 'purple');
        setRoleLevelDraft(existing.level || 'custom');
        setSelectedCustomRoleId(existing.customRoleId || '');
        const templatePerms =
          existing.customRoleId && customRoles?.[existing.customRoleId]
            ? customRoles[existing.customRoleId].permissions
            : resolvePresetPermissions(existing.level, existing.label);
        setRolePermsDraft(sanitizeRoomPermissions(existing.permissions, templatePerms));
      } else {
        setRoleLabelDraft('メンバー');
        setRoleColorDraft('slate');
        setRoleLevelDraft('member');
        setSelectedCustomRoleId('');
        setRolePermsDraft({ ...ROLE_PRESET_PERMISSIONS.member });
      }
    },
    [groupRoles, customRoles]
  );

  React.useEffect(() => {
    if (isOpen) {
      setRoomKeyDraft(privateRoomE2eeKey || '');
      setConfirmClearHistory(false);
      setConfirmPermanentDelete(false);
      setIsCustomRoleEditorOpen(false);
      setEditingCustomRoleId(null);
      const selectableMembers = groupMembers.filter((uid) => uid !== roomCreatorId);
      const firstMember = selectableMembers[0] || groupMembers[0] || '';
      setSelectedRoleMember(firstMember);
      loadMemberRoleDraft(firstMember);
    }
  }, [isOpen, privateRoomE2eeKey, roomId]);

  if (!isOpen) return null;

  const toggleMemberPerm = (key: RoomPermissionKey) => {
    setRoleLevelDraft('custom');
    setSelectedCustomRoleId('');
    setRolePermsDraft((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleCustomRolePerm = (key: RoomPermissionKey) => {
    setCustomRolePermsDraft((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const openNewCustomRoleEditor = () => {
    setEditingCustomRoleId(null);
    setCustomRoleNameDraft('');
    setCustomRoleColorDraft('amber');
    setCustomRolePermsDraft({ ...DEFAULT_CUSTOM_ROLE_PERMISSIONS });
    setIsCustomRoleEditorOpen(true);
  };

  const openEditCustomRoleEditor = (role: CustomRoomRole) => {
    setEditingCustomRoleId(role.id);
    setCustomRoleNameDraft(role.label);
    setCustomRoleColorDraft(role.color || 'amber');
    setCustomRolePermsDraft(sanitizeRoomPermissions(role.permissions, DEFAULT_CUSTOM_ROLE_PERMISSIONS));
    setIsCustomRoleEditorOpen(true);
  };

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
                  className={`rounded-xl px-3 py-2.5 border space-y-2 ${
                    peerTrustStatus === 'key_changed' && safetyQrEnabled
                      ? isDark
                        ? 'bg-amber-950/40 border-amber-500/45'
                        : 'bg-amber-50 border-amber-300'
                      : isDark
                      ? 'bg-slate-950/70 border-slate-800'
                      : 'bg-white border-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-black text-slate-400 flex items-center gap-1.5">
                        <span>安全番号（鍵指紋）</span>
                        {safetyQrEnabled && peerTrustStatus === 'verified' && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-[9px]">
                            検証済み
                          </span>
                        )}
                        {safetyQrEnabled && peerTrustStatus === 'key_changed' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[9px]">
                            鍵が変更
                          </span>
                        )}
                      </div>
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
                  {safetyQrEnabled && onMarkPeerSafetyVerified && onClearPeerSafetyVerified && (
                    <button
                      type="button"
                      onClick={() => setIsSafetyVerifyOpen(true)}
                      className={`w-full py-2 px-3 rounded-xl text-[11px] font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5 ${
                        peerTrustStatus === 'key_changed'
                          ? 'bg-amber-600 hover:bg-amber-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      <Icon name="QrCode" size={13} />
                      <span>
                        {peerTrustStatus === 'key_changed'
                          ? '鍵が変更されました・QRで再照合'
                          : peerTrustStatus === 'verified'
                          ? '検証済みのQRを表示・管理'
                          : 'QRコードで本人照合'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {isPrivateRoom && effectiveCanEditRoomSettings && onSavePrivateRoomE2eeKey && (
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
              {isPrivateRoom && !effectiveCanEditRoomSettings && (
                <div className="text-[11px] font-bold text-slate-400">
                  ※ E2EE鍵の設定変更には「ルーム設定・E2EE鍵管理」権限が必要です
                </div>
              )}
            </div>
          )}

          {isDmRoom && dmPartnerId && onToggleBlockDmPartner && (
            <div
              className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                isDmPartnerBlocked
                  ? 'bg-rose-500/10 border-rose-500/30'
                  : isDark
                  ? 'bg-slate-800/40 border-slate-700/80'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-black flex items-center gap-1.5">
                  <Icon name="UserX" size={14} className={isDmPartnerBlocked ? 'text-rose-500' : 'text-slate-400'} />
                  <span>@{dmPartnerId} をブロック</span>
                </div>
                <p className="text-[10px] font-bold text-slate-400 mt-0.5 leading-relaxed">
                  {isDmPartnerBlocked
                    ? 'ブロック中です。メッセージや投稿・通知が非表示になります（相手には通知されません）。'
                    : 'ブロックすると、相手のメッセージ・投稿・通知を自分の画面で非表示にします。'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleBlockDmPartner}
                className={`px-3 py-2 rounded-xl text-xs font-black border-0 cursor-pointer shrink-0 transition ${
                  isDmPartnerBlocked
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-500'
                }`}
              >
                {isDmPartnerBlocked ? 'ブロック解除' : 'ブロックする'}
              </button>
            </div>
          )}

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

          {isPrivateRoom && (onInviteFriend || onLeavePrivateRoom || effectiveCanManageRoles || Object.keys(groupRoles || {}).length > 0 || Object.keys(customRoles || {}).length > 0 || (effectiveIsCreatorOrGlobalAdmin && onDeletePrivateRoomPermanently)) && (
            <div
              className={`pt-4 border-t space-y-3 ${
                isDark ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-black text-slate-400">プライベートルーム操作</div>
                {effectiveIsCreatorOrGlobalAdmin ? (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-black">
                    グループ管理者
                  </span>
                ) : effectiveCanManageRoles ? (
                  <span className="px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[10px] font-black">
                    権限管理可能
                  </span>
                ) : null}
              </div>

              {myRoomPermissions && (
                <div
                  className={`rounded-2xl p-3 border space-y-1.5 ${
                    isDark ? 'bg-slate-800/30 border-slate-700/60' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-black text-slate-400">
                    <span>あなたに付与された権限</span>
                    <span>{countEnabledRoomPermissions(myRoomPermissions)} / {ROOM_PERMISSION_ITEMS.length}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {ROOM_PERMISSION_ITEMS.map((item) => (
                      <span
                        key={item.key}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          myRoomPermissions[item.key]
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-slate-500/10 text-slate-400 line-through opacity-60'
                        }`}
                      >
                        {item.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {canInviteMembers && onInviteFriend && (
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

              {(effectiveCanManageRoles || Object.keys(groupRoles || {}).length > 0 || Object.keys(customRoles || {}).length > 0) && (
                <div
                  className={`rounded-2xl p-3.5 border space-y-3.5 ${
                    isDark ? 'bg-slate-800/40 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-black flex items-center gap-1.5">
                      <Icon name="Shield" size={14} className="text-purple-500" />
                      <span>グループロール・カスタム権限</span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-400">このルーム内のみ適用</span>
                  </div>

                  {Object.keys(groupRoles || {}).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(groupRoles || {}).map(([uid, role]) => {
                        if (!role?.label) return null;
                        const resolvedCount = countEnabledRoomPermissions(
                          sanitizeRoomPermissions(
                            role.permissions,
                            role.customRoleId && customRoles?.[role.customRoleId]
                              ? customRoles[role.customRoleId].permissions
                              : resolvePresetPermissions(role.level, role.label)
                          )
                        );
                        return (
                          <div
                            key={uid}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border text-[10px] font-black ${getGroupRoleBadgeClass(
                              role.color
                            )}`}
                          >
                            <span className="opacity-80">@{uid}</span>
                            <span>[{role.label}]</span>
                            <span className="opacity-70 text-[9px] tabular-nums">({resolvedCount}/7)</span>
                            {effectiveCanManageRoles && onRemoveGroupRole && uid !== roomCreatorId && (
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

                  {effectiveCanManageRoles && onSaveCustomRoomRole && (
                    <div
                      className={`rounded-xl p-3 border space-y-2.5 ${
                        isDark ? 'bg-slate-900/60 border-slate-700/70' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black text-amber-600 dark:text-amber-300 flex items-center gap-1">
                          <Icon name="Sliders" size={13} />
                          保存済みカスタムロール ({Object.keys(customRoles || {}).length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (isCustomRoleEditorOpen) {
                              setIsCustomRoleEditorOpen(false);
                            } else {
                              openNewCustomRoleEditor();
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-[10px] font-black border-0 cursor-pointer transition"
                        >
                          {isCustomRoleEditorOpen ? '閉じる' : '＋ 新規カスタムロール'}
                        </button>
                      </div>

                      {Object.keys(customRoles || {}).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {Object.values(customRoles || {}).map((cr) => {
                            const count = countEnabledRoomPermissions(cr.permissions);
                            return (
                              <div
                                key={cr.id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[10px] font-black ${getGroupRoleBadgeClass(
                                  cr.color
                                )}`}
                              >
                                <button
                                  type="button"
                                  onClick={() => openEditCustomRoleEditor(cr)}
                                  className="bg-transparent border-0 p-0 text-current font-black cursor-pointer flex items-center gap-1"
                                  title="編集する"
                                >
                                  <span>{cr.label}</span>
                                  <span className="opacity-70 text-[9px] tabular-nums">({count}/7)</span>
                                </button>
                                {onDeleteCustomRoomRole && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteCustomRoomRole(cr.id)}
                                    className="hover:opacity-70 bg-transparent border-0 cursor-pointer p-0 text-current leading-none"
                                    title="削除"
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {isCustomRoleEditorOpen && (
                        <div className="space-y-2.5 pt-2 border-t border-slate-500/15">
                          <input
                            type="text"
                            value={customRoleNameDraft}
                            onChange={(e) => setCustomRoleNameDraft(e.target.value.slice(0, 16))}
                            placeholder="カスタムロール名（例: 書記, VIP, 閲覧のみ）"
                            maxLength={16}
                            className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none focus:ring-1 focus:ring-amber-500 ${
                              isDark
                                ? 'bg-slate-950 border-slate-700 text-white'
                                : 'bg-slate-50 border-slate-300 text-slate-900'
                            }`}
                          />
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {GROUP_ROLE_COLORS.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setCustomRoleColorDraft(c.id)}
                                title={c.name}
                                className={`w-5 h-5 rounded-full border-2 cursor-pointer transition ${c.dotClass} ${
                                  customRoleColorDraft === c.id
                                    ? 'border-white ring-2 ring-amber-500 scale-110'
                                    : 'border-transparent opacity-70 hover:opacity-100'
                                }`}
                              />
                            ))}
                          </div>
                          <div className="space-y-1.5">
                            <div className="text-[10px] font-black text-slate-400">
                              このロールに許可する権限 ({countEnabledRoomPermissions(customRolePermsDraft)}/7)
                            </div>
                            {ROOM_PERMISSION_ITEMS.map((item) => {
                              const checked = Boolean(customRolePermsDraft[item.key]);
                              return (
                                <label
                                  key={item.key}
                                  onClick={() => toggleCustomRolePerm(item.key)}
                                  className={`flex items-start gap-2.5 p-2 rounded-xl border cursor-pointer transition ${
                                    checked
                                      ? isDark
                                        ? 'bg-amber-500/10 border-amber-500/35'
                                        : 'bg-amber-50 border-amber-200'
                                      : isDark
                                      ? 'bg-slate-950/60 border-slate-800'
                                      : 'bg-slate-50 border-slate-200'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {}}
                                    className="mt-0.5 accent-amber-500 cursor-pointer shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-black">{item.label}</div>
                                    <div className="text-[10px] text-slate-400 leading-snug">{item.desc}</div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setIsCustomRoleEditorOpen(false)}
                              className={`flex-1 py-2 rounded-xl text-xs font-black border-0 cursor-pointer ${
                                isDark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              キャンセル
                            </button>
                            <button
                              type="button"
                              disabled={isSavingCustomRole || !customRoleNameDraft.trim()}
                              onClick={async () => {
                                if (!customRoleNameDraft.trim()) return;
                                setIsSavingCustomRole(true);
                                try {
                                  const roleId =
                                    editingCustomRoleId ||
                                    `role_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
                                  await onSaveCustomRoomRole({
                                    id: roleId,
                                    label: customRoleNameDraft.trim().slice(0, 16),
                                    color: customRoleColorDraft,
                                    permissions: { ...customRolePermsDraft },
                                    updatedAt: Date.now(),
                                  });
                                  setIsCustomRoleEditorOpen(false);
                                  setEditingCustomRoleId(null);
                                } finally {
                                  setIsSavingCustomRole(false);
                                }
                              }}
                              className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer transition"
                            >
                              {isSavingCustomRole ? '保存中...' : editingCustomRoleId ? 'カスタムロールを更新' : 'カスタムロールを保存'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {effectiveCanManageRoles && onSaveGroupRole && groupMembers.length > 0 && (
                    <div className="space-y-3 pt-1">
                      <div className="text-[11px] font-black text-slate-400">メンバーの権限設定</div>
                      <select
                        value={selectedRoleMember}
                        onChange={(e) => {
                          const uid = e.target.value;
                          setSelectedRoleMember(uid);
                          loadMemberRoleDraft(uid);
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      >
                        {groupMembers.map((uid) => (
                          <option key={uid} value={uid}>
                            {uid === roomCreatorId ? `@${uid}（グループ作成者・全権限固定）` : `@${uid}`}
                          </option>
                        ))}
                      </select>

                      {selectedRoleMember === roomCreatorId ? (
                        <div className="text-[11px] font-bold text-amber-500 leading-relaxed px-1">
                          グループ作成者は常にすべての権限を保持するため、個別権限の制限はできません。別のメンバーを選択してください。
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRoleLevelDraft('co_admin');
                                setSelectedCustomRoleId('');
                                setRoleLabelDraft('共同管理者');
                                setRoleColorDraft('purple');
                                setRolePermsDraft({ ...ROLE_PRESET_PERMISSIONS.co_admin });
                              }}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold text-left cursor-pointer transition ${
                                roleLevelDraft === 'co_admin' && !selectedCustomRoleId
                                  ? 'bg-purple-500/20 border-purple-500 text-purple-600 dark:text-purple-300'
                                  : 'bg-slate-500/10 border-transparent text-slate-500'
                              }`}
                            >
                              ⭐ 共同管理者
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRoleLevelDraft('moderator');
                                setSelectedCustomRoleId('');
                                setRoleLabelDraft('モデレーター');
                                setRoleColorDraft('blue');
                                setRolePermsDraft({ ...ROLE_PRESET_PERMISSIONS.moderator });
                              }}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold text-left cursor-pointer transition ${
                                roleLevelDraft === 'moderator' && !selectedCustomRoleId
                                  ? 'bg-blue-500/20 border-blue-500 text-blue-600 dark:text-blue-300'
                                  : 'bg-slate-500/10 border-transparent text-slate-500'
                              }`}
                            >
                              🛡️ モデレーター
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRoleLevelDraft('member');
                                setSelectedCustomRoleId('');
                                setRoleLabelDraft('メンバー');
                                setRoleColorDraft('slate');
                                setRolePermsDraft({ ...ROLE_PRESET_PERMISSIONS.member });
                              }}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold text-left cursor-pointer transition ${
                                roleLevelDraft === 'member' && !selectedCustomRoleId
                                  ? 'bg-slate-500/20 border-slate-500 text-slate-700 dark:text-slate-200'
                                  : 'bg-slate-500/10 border-transparent text-slate-500'
                              }`}
                            >
                              👤 メンバー
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRoleLevelDraft('custom');
                                setSelectedCustomRoleId('');
                                if (!roleLabelDraft || ['共同管理者', 'モデレーター', 'メンバー'].includes(roleLabelDraft)) {
                                  setRoleLabelDraft('カスタム');
                                }
                                setRoleColorDraft('amber');
                              }}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold text-left cursor-pointer transition ${
                                roleLevelDraft === 'custom' && !selectedCustomRoleId
                                  ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300'
                                  : 'bg-slate-500/10 border-transparent text-slate-500'
                              }`}
                            >
                              ✨ カスタム設定
                            </button>
                          </div>

                          {Object.values(customRoles || {}).length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[10px] font-black text-slate-400">カスタムロールを適用:</div>
                              <div className="flex flex-wrap gap-1.5">
                                {Object.values(customRoles || {}).map((cr) => (
                                  <button
                                    key={cr.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedCustomRoleId(cr.id);
                                      setRoleLevelDraft('custom');
                                      setRoleLabelDraft(cr.label);
                                      setRoleColorDraft(cr.color);
                                      setRolePermsDraft(sanitizeRoomPermissions(cr.permissions, DEFAULT_CUSTOM_ROLE_PERMISSIONS));
                                    }}
                                    className={`px-2.5 py-1 rounded-xl border text-[10px] font-black cursor-pointer transition ${
                                      selectedCustomRoleId === cr.id
                                        ? `${getGroupRoleBadgeClass(cr.color)} ring-2 ring-purple-500`
                                        : getGroupRoleBadgeClass(cr.color)
                                    }`}
                                  >
                                    {cr.label} ({countEnabledRoomPermissions(cr.permissions)}/7)
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] font-black text-slate-400">
                              <span>個別権限（自由にON/OFF可能）</span>
                              <span>{countEnabledRoomPermissions(rolePermsDraft)} / 7 有効</span>
                            </div>
                            <div className="space-y-1.5">
                              {ROOM_PERMISSION_ITEMS.map((item) => {
                                const checked = Boolean(rolePermsDraft[item.key]);
                                return (
                                  <label
                                    key={item.key}
                                    onClick={() => toggleMemberPerm(item.key)}
                                    className={`flex items-start gap-2.5 p-2 rounded-xl border cursor-pointer transition ${
                                      checked
                                        ? isDark
                                          ? 'bg-purple-500/10 border-purple-500/35'
                                          : 'bg-purple-50 border-purple-200'
                                        : isDark
                                        ? 'bg-slate-950/60 border-slate-800'
                                        : 'bg-white border-slate-200'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {}}
                                      className="mt-0.5 accent-purple-600 cursor-pointer shrink-0"
                                    />
                                    <div className="min-w-0">
                                      <div className="text-[11px] font-black">{item.label}</div>
                                      <div className="text-[10px] text-slate-400 leading-snug">{item.desc}</div>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={roleLabelDraft}
                              onChange={(e) => setRoleLabelDraft(e.target.value.slice(0, 16))}
                              placeholder="カスタム役職名を入力..."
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
                                  await onSaveGroupRole(selectedRoleMember, {
                                    label: roleLabelDraft.trim(),
                                    color: roleColorDraft,
                                    level: roleLevelDraft,
                                    ...(selectedCustomRoleId ? { customRoleId: selectedCustomRoleId } : {}),
                                    permissions: { ...rolePermsDraft },
                                  });
                                } finally {
                                  setIsSavingRole(false);
                                }
                              }}
                              className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer shrink-0 transition"
                            >
                              {isSavingRole ? '保存中' : '適用'}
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
                                {roleLabelDraft.trim()} ({countEnabledRoomPermissions(rolePermsDraft)}/7)
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {effectiveIsCreatorOrGlobalAdmin && onDeletePrivateRoomPermanently && (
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

          {disappearingEnabled && (isDmRoom || isPrivateRoom) && onSetDisappearingTtl && (
            <div
              className={`p-3.5 rounded-2xl border space-y-2.5 ${
                isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-black text-sky-600 dark:text-sky-400">
                  <Icon name="Timer" size={15} />
                  <span>消滅メッセージ（Signal方式）</span>
                </span>
                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                    disappearingTtlMs > 0
                      ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300'
                      : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {formatDisappearingTtlLabel(disappearingTtlMs)}
                </span>
              </div>
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
                有効にすると、これから送信されるメッセージは指定時間後に自動で非表示となり、DBからも消去されます。
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {DISAPPEARING_TIMER_OPTIONS.map((opt) => {
                  const active = disappearingTtlMs === opt.ms;
                  return (
                    <button
                      key={opt.ms}
                      type="button"
                      disabled={isSavingDisappearing || (isPrivateRoom && !effectiveCanEditRoomSettings)}
                      onClick={() => void onSetDisappearingTtl(opt.ms)}
                      className={`py-1.5 px-1 rounded-xl text-[10px] font-black border cursor-pointer transition disabled:opacity-40 ${
                        active
                          ? 'bg-sky-600 text-white border-sky-500 shadow-sm'
                          : isDark
                          ? 'bg-slate-900 text-slate-300 border-slate-700 hover:border-sky-400'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
              {isPrivateRoom && !effectiveCanEditRoomSettings && (
                <p className="text-[10px] font-bold text-slate-400">
                  ※ プライベートルームのタイマー変更は設定編集権限のあるメンバーのみ可能です。
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      {safetyQrEnabled && isDmRoom && e2eeSafetyNumber && onMarkPeerSafetyVerified && onClearPeerSafetyVerified && (
        <SafetyNumberVerifyModal
          isOpen={isSafetyVerifyOpen}
          onClose={() => setIsSafetyVerifyOpen(false)}
          isDark={isDark}
          roomId={roomId}
          peerId={dmPartnerId || ''}
          peerDisplayName={roomName}
          safetyNumber={e2eeSafetyNumber}
          trustStatus={peerTrustStatus}
          keyChangedFromVerified={peerKeyChangedFromVerified}
          verificationRecord={peerVerificationRecord}
          onMarkVerified={onMarkPeerSafetyVerified}
          onClearVerification={onClearPeerSafetyVerified}
          onCopyText={onCopyText}
        />
      )}
    </div>
  );
};

export default RoomSettingsModal;
