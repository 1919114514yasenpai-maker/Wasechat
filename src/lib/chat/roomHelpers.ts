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

export interface GroupRoleBadge {
  label: string;
  color: GroupRoleColor;
}

export type GroupRolesMap = Record<string, GroupRoleBadge>;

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

