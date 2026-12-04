export type MutedRoomsMap = Record<string, number>;

export interface MuteDurationOption {
  id: string;
  label: string;
  durationMs: number; // -1 means indefinite
}

export const MUTE_DURATION_OPTIONS: MuteDurationOption[] = [
  { id: '15m', label: '15分', durationMs: 15 * 60 * 1000 },
  { id: '1h', label: '1時間', durationMs: 60 * 60 * 1000 },
  { id: '3h', label: '3時間', durationMs: 3 * 60 * 60 * 1000 },
  { id: '8h', label: '8時間', durationMs: 8 * 60 * 60 * 1000 },
  { id: '24h', label: '24時間', durationMs: 24 * 60 * 60 * 1000 },
  { id: 'forever', label: '解除するまで', durationMs: -1 },
];

export function isRoomMutedForUser(
  mutedRooms: Record<string, any> | undefined | null,
  roomId: string | undefined | null,
  now: number = Date.now()
): boolean {
  if (!mutedRooms || typeof mutedRooms !== 'object' || !roomId) return false;
  const until = mutedRooms[roomId];
  if (until === -1) return true;
  if (typeof until === 'number' && Number.isFinite(until) && until > now) return true;
  return false;
}

export function pruneExpiredMutedRooms(
  mutedRooms: Record<string, any> | undefined | null,
  now: number = Date.now()
): MutedRoomsMap {
  const result: MutedRoomsMap = {};
  if (!mutedRooms || typeof mutedRooms !== 'object') return result;
  const entries = Object.entries(mutedRooms);
  for (const [rId, until] of entries) {
    if (!rId || rId.length > 128) continue;
    if (until === -1) {
      result[rId] = -1;
    } else if (typeof until === 'number' && Number.isFinite(until) && until > now) {
      result[rId] = until;
    }
    if (Object.keys(result).length >= 200) break;
  }
  return result;
}

export function formatMuteRemainingLabel(
  muteUntil: number | undefined | null,
  now: number = Date.now()
): string {
  if (muteUntil === -1) return '解除するまで';
  if (typeof muteUntil !== 'number' || !Number.isFinite(muteUntil) || muteUntil <= now) {
    return '';
  }
  const diffMs = muteUntil - now;
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  if (totalMinutes < 60) {
    return `あと${totalMinutes}分`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours < 24) {
    return mins > 0 ? `あと${hours}時間${mins}分` : `あと${hours}時間`;
  }
  const d = new Date(muteUntil);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi} まで`;
}

// グループロール（プライベートルーム内だけで表示されるカスタムロール）
export type GroupRoleColor =
  | 'purple'
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'pink'
  | 'cyan'
  | 'slate';

export type GroupRoleLevel = 'admin' | 'co_admin' | 'moderator' | 'member' | 'custom';

export type RoomPermissionKey =
  | 'sendMessages'
  | 'inviteMembers'
  | 'pinMessages'
  | 'deleteOthersMessages'
  | 'kickOrBanMembers'
  | 'editRoomSettings'
  | 'manageRoles';

export type RoomPermissions = Record<RoomPermissionKey, boolean>;

export interface RoomPermissionItemMeta {
  key: RoomPermissionKey;
  label: string;
  desc: string;
  icon: string;
}

export const ROOM_PERMISSION_ITEMS: RoomPermissionItemMeta[] = [
  {
    key: 'sendMessages',
    label: 'メッセージ・スタンプ送信',
    desc: 'トークや画像・スタンプを送信できます（OFFで閲覧専用）',
    icon: 'MessageSquare',
  },
  {
    key: 'inviteMembers',
    label: 'メンバー招待',
    desc: '友達をこのプライベートルームに招待できます',
    icon: 'UserPlus',
  },
  {
    key: 'pinMessages',
    label: 'メッセージ固定（ピン留め）',
    desc: '重要なメッセージを上部バナーに固定・解除できます',
    icon: 'Pin',
  },
  {
    key: 'deleteOthersMessages',
    label: '他人のメッセージ削除',
    desc: 'ルール違反や不要な他メンバーの発言を削除できます',
    icon: 'Trash2',
  },
  {
    key: 'kickOrBanMembers',
    label: 'メンバー追放・ルームBAN',
    desc: 'メンバーをルームから外したり再入室を制限できます',
    icon: 'UserX',
  },
  {
    key: 'editRoomSettings',
    label: 'ルーム設定・E2EE鍵管理',
    desc: 'グループE2EE暗号鍵やルーム関連設定を変更できます',
    icon: 'Settings',
  },
  {
    key: 'manageRoles',
    label: '役職・カスタム権限の管理',
    desc: 'カスタムロールの作成とメンバーへの権限割り当てができます',
    icon: 'Shield',
  },
];

export const ROLE_PRESET_PERMISSIONS: Record<'admin' | 'co_admin' | 'moderator' | 'member', RoomPermissions> = {
  admin: {
    sendMessages: true,
    inviteMembers: true,
    pinMessages: true,
    deleteOthersMessages: true,
    kickOrBanMembers: true,
    editRoomSettings: true,
    manageRoles: true,
  },
  co_admin: {
    sendMessages: true,
    inviteMembers: true,
    pinMessages: true,
    deleteOthersMessages: true,
    kickOrBanMembers: true,
    editRoomSettings: true,
    manageRoles: true,
  },
  moderator: {
    sendMessages: true,
    inviteMembers: true,
    pinMessages: true,
    deleteOthersMessages: true,
    kickOrBanMembers: true,
    editRoomSettings: false,
    manageRoles: false,
  },
  member: {
    sendMessages: true,
    inviteMembers: true,
    pinMessages: false,
    deleteOthersMessages: false,
    kickOrBanMembers: false,
    editRoomSettings: false,
    manageRoles: false,
  },
};

export const DEFAULT_CUSTOM_ROLE_PERMISSIONS: RoomPermissions = {
  sendMessages: true,
  inviteMembers: false,
  pinMessages: false,
  deleteOthersMessages: false,
  kickOrBanMembers: false,
  editRoomSettings: false,
  manageRoles: false,
};

export const EMPTY_ROOM_PERMISSIONS: RoomPermissions = {
  sendMessages: false,
  inviteMembers: false,
  pinMessages: false,
  deleteOthersMessages: false,
  kickOrBanMembers: false,
  editRoomSettings: false,
  manageRoles: false,
};

export interface CustomRoomRole {
  id: string;
  label: string;
  color: GroupRoleColor;
  permissions: RoomPermissions;
  updatedAt?: number;
}

export type CustomRolesMap = Record<string, CustomRoomRole>;

export interface GroupRoleBadge {
  label: string;
  color: GroupRoleColor;
  level?: GroupRoleLevel;
  customRoleId?: string;
  permissions?: Partial<RoomPermissions>;
}

export const PRESET_GROUP_ROLES: { id: GroupRoleLevel; label: string; color: GroupRoleColor; desc: string }[] = [
  { id: 'admin', label: '管理者', color: 'rose', desc: '全設定・メンバー管理・削除のフル権限' },
  { id: 'co_admin', label: '共同管理者', color: 'purple', desc: '管理者とほぼ同等の設定・管理権限' },
  { id: 'moderator', label: 'モデレーター', color: 'blue', desc: 'メッセージ削除やメンバー管理権限' },
  { id: 'member', label: 'メンバー', color: 'slate', desc: '読み書き可能な標準権限' },
  { id: 'custom', label: 'カスタム', color: 'amber', desc: '個別に権限ON/OFFを設定できるロール' },
];

export type GroupRolesMap = Record<string, GroupRoleBadge>;

const VALID_COLORS: GroupRoleColor[] = ['purple', 'blue', 'emerald', 'amber', 'rose', 'pink', 'cyan', 'slate'];

export function sanitizeRoomPermissions(
  raw: unknown,
  fallback: RoomPermissions = ROLE_PRESET_PERMISSIONS.member
): RoomPermissions {
  const next: RoomPermissions = { ...fallback };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
  const obj = raw as Record<string, unknown>;
  for (const item of ROOM_PERMISSION_ITEMS) {
    if (typeof obj[item.key] === 'boolean') {
      next[item.key] = obj[item.key] as boolean;
    }
  }
  return next;
}

export function sanitizeCustomRoomRoles(raw: unknown): CustomRolesMap {
  const result: CustomRolesMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const [roleId, roleVal] of Object.entries(raw as Record<string, unknown>)) {
    if (!roleId || !/^[a-zA-Z0-9_\-]{1,48}$/.test(roleId)) continue;
    if (!roleVal || typeof roleVal !== 'object' || Array.isArray(roleVal)) continue;
    const obj = roleVal as Record<string, unknown>;
    const cleanLabel = typeof obj.label === 'string' ? obj.label.trim().slice(0, 16) : '';
    if (!cleanLabel) continue;
    const color = VALID_COLORS.includes(obj.color as GroupRoleColor)
      ? (obj.color as GroupRoleColor)
      : 'amber';
    result[roleId] = {
      id: roleId,
      label: cleanLabel,
      color,
      permissions: sanitizeRoomPermissions(obj.permissions, DEFAULT_CUSTOM_ROLE_PERMISSIONS),
      ...(typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? { updatedAt: obj.updatedAt } : {}),
    };
    if (Object.keys(result).length >= 20) break;
  }
  return result;
}

export function resolvePresetPermissions(level?: GroupRoleLevel, label?: string): RoomPermissions {
  if (level === 'admin') return { ...ROLE_PRESET_PERMISSIONS.admin };
  if (level === 'co_admin') return { ...ROLE_PRESET_PERMISSIONS.co_admin };
  if (level === 'moderator') return { ...ROLE_PRESET_PERMISSIONS.moderator };
  if (level === 'member') return { ...ROLE_PRESET_PERMISSIONS.member };
  if (level === 'custom') return { ...DEFAULT_CUSTOM_ROLE_PERMISSIONS };

  const clean = (label || '').trim();
  if (clean === '管理者') return { ...ROLE_PRESET_PERMISSIONS.admin };
  if (clean === '共同管理者') return { ...ROLE_PRESET_PERMISSIONS.co_admin };
  if (clean === 'モデレーター') return { ...ROLE_PRESET_PERMISSIONS.moderator };
  if (clean === 'メンバー') return { ...ROLE_PRESET_PERMISSIONS.member };
  return { ...ROLE_PRESET_PERMISSIONS.member };
}

export function resolveMemberRoomPermissions(params: {
  roomData?: any;
  userId?: string | null;
  isGlobalAdmin?: boolean;
  isPrivateRoom?: boolean;
}): RoomPermissions {
  const { roomData, userId, isGlobalAdmin = false, isPrivateRoom = false } = params;
  if (!isPrivateRoom) {
    return {
      sendMessages: Boolean(userId),
      inviteMembers: Boolean(userId),
      pinMessages: Boolean(userId),
      deleteOthersMessages: Boolean(isGlobalAdmin),
      kickOrBanMembers: false,
      editRoomSettings: Boolean(isGlobalAdmin),
      manageRoles: false,
    };
  }
  if (!userId) return { ...EMPTY_ROOM_PERMISSIONS };
  if (isGlobalAdmin || roomData?.creator === userId) {
    return { ...ROLE_PRESET_PERMISSIONS.admin };
  }
  if (roomData?.roomBans && typeof roomData.roomBans === 'object' && roomData.roomBans[userId]) {
    return { ...EMPTY_ROOM_PERMISSIONS };
  }

  const badge = roomData?.groupRoles?.[userId] as GroupRoleBadge | undefined;
  if (!badge) {
    return { ...ROLE_PRESET_PERMISSIONS.member };
  }

  let base = resolvePresetPermissions(badge.level, badge.label);
  if (badge.customRoleId && roomData?.customRoles?.[badge.customRoleId]) {
    const customTemplate = roomData.customRoles[badge.customRoleId];
    base = sanitizeRoomPermissions(customTemplate.permissions, base);
  }
  if (badge.permissions && typeof badge.permissions === 'object') {
    base = sanitizeRoomPermissions(badge.permissions, base);
  }
  return base;
}

export function countEnabledRoomPermissions(perms: Partial<RoomPermissions> | undefined | null): number {
  if (!perms || typeof perms !== 'object') return 0;
  return ROOM_PERMISSION_ITEMS.reduce((acc, item) => (perms[item.key] ? acc + 1 : acc), 0);
}

export const GROUP_ROLE_COLORS: {
  id: GroupRoleColor;
  name: string;
  dotClass: string;
  badgeClass: string;
}[] = [
  {
    id: 'purple',
    name: 'パープル',
    dotClass: 'bg-purple-500',
    badgeClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30',
  },
  {
    id: 'blue',
    name: 'ブルー',
    dotClass: 'bg-blue-500',
    badgeClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30',
  },
  {
    id: 'emerald',
    name: 'グリーン',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  },
  {
    id: 'amber',
    name: 'イエロー',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  {
    id: 'rose',
    name: 'レッド',
    dotClass: 'bg-rose-500',
    badgeClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
  },
  {
    id: 'pink',
    name: 'ピンク',
    dotClass: 'bg-pink-500',
    badgeClass: 'bg-pink-500/15 text-pink-600 dark:text-pink-300 border-pink-500/30',
  },
  {
    id: 'cyan',
    name: 'シアン',
    dotClass: 'bg-cyan-500',
    badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  },
  {
    id: 'slate',
    name: 'グレー',
    dotClass: 'bg-slate-500',
    badgeClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30',
  },
];

export function getGroupRoleBadgeClass(color?: string): string {
  const found = GROUP_ROLE_COLORS.find((c) => c.id === color);
  return found ? found.badgeClass : GROUP_ROLE_COLORS[0].badgeClass;
}

export function extractSingleReactionEmoji(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    if (typeof Intl !== 'undefined' && (Intl as any).Segmenter) {
      const seg = new (Intl as any).Segmenter('ja', { granularity: 'grapheme' });
      for (const item of seg.segment(trimmed)) {
        if (item.segment && item.segment.trim()) return item.segment.trim().slice(0, 16);
      }
    }
  } catch {}
  const chars = Array.from(trimmed);
  return (chars[0] || '').slice(0, 16);
}

export function parseQuotedReplyMessage(rawText: string | undefined | null) {
  if (!rawText || typeof rawText !== 'string') return null;
  const match = rawText.match(/^>>\s*@([^\s「」\r\n]+)\s*「([^」]*)」(?:\r?\n|\s+)?([\s\S]*)$/);
  if (!match) return null;
  const targetUser = match[1];
  const rawExcerpt = (match[2] || '').trim();
  const quotedPreview =
    rawExcerpt === '画像' || rawExcerpt === '[画像]'
      ? '[メディアファイル]'
      : rawExcerpt === 'スタンプ'
      ? '[スタンプ]'
      : rawExcerpt || '[メディアファイル]';
  const bodyText = (match[3] || '').trimStart();
  return { targetUser, quotedPreview, bodyText };
}

export function parsePrivateRoomInvite(
  text: string,
  allRoomsList: Array<{ id: string; name?: string }> = []
): { roomId: string; roomName: string } | null {
  if (!text) return null;
  const match = text.match(/[?&]inviteRoom=(pri_[a-zA-Z0-9_\-]{1,120})/);
  if (!match) return null;
  const inviteRoomId = match[1];
  const nameMatch = text.match(/「([^」]{1,64})」/);
  const fallbackName = allRoomsList.find((r) => r.id === inviteRoomId)?.name || inviteRoomId;
  return {
    roomId: inviteRoomId,
    roomName: nameMatch ? nameMatch[1] : fallbackName,
  };
}

