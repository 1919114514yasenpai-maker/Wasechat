export interface BlockedUserEntry {
  blockedAt: number;
  reason?: string;
}

export type BlockedUsersMap = Record<string, BlockedUserEntry>;

const VALID_USER_ID_RE = /^[a-zA-Z0-9_\-]{1,48}$/;
export const MAX_BLOCKED_USERS = 500;

export function getBlockedUsersStorageKey(userId: string): string {
  return `wase_blocked_users_${userId}`;
}

export function normalizeBlockedUsersMap(raw: unknown): BlockedUsersMap {
  const result: BlockedUsersMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;

  for (const [uid, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_USER_ID_RE.test(uid)) continue;
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      result[uid] = { blockedAt: value };
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      const obj = value as Record<string, unknown>;
      const ts =
        typeof obj.blockedAt === 'number' && Number.isFinite(obj.blockedAt) && obj.blockedAt >= 0
          ? obj.blockedAt
          : Date.now();
      const entry: BlockedUserEntry = { blockedAt: ts };
      if (typeof obj.reason === 'string' && obj.reason.trim()) {
        entry.reason = obj.reason.trim().slice(0, 120);
      }
      result[uid] = entry;
    }
    if (Object.keys(result).length >= MAX_BLOCKED_USERS) break;
  }
  return result;
}

export function isUserBlocked(
  blockedUsers: BlockedUsersMap | null | undefined,
  targetUserId: string | null | undefined,
  viewerId?: string | null
): boolean {
  if (!blockedUsers || !targetUserId) return false;
  const cleanTarget = String(targetUserId).trim().replace(/^@+/, '');
  if (!cleanTarget || cleanTarget === 'anon') return false;
  if (viewerId && cleanTarget === viewerId) return false;
  return Boolean(blockedUsers[cleanTarget]);
}

export function getBlockedUserIds(blockedUsers: BlockedUsersMap | null | undefined): string[] {
  if (!blockedUsers || typeof blockedUsers !== 'object') return [];
  return Object.entries(blockedUsers)
    .filter(([uid, entry]) => VALID_USER_ID_RE.test(uid) && Boolean(entry))
    .sort((a, b) => (b[1]?.blockedAt || 0) - (a[1]?.blockedAt || 0))
    .map(([uid]) => uid);
}

export function extractDmPeerFromRoomId(
  roomId: string | null | undefined,
  viewerId: string | null | undefined
): string | null {
  if (!roomId || !viewerId || !roomId.startsWith('dm_')) return null;
  const rest = roomId.slice(3);
  if (!rest) return null;
  if (rest.startsWith(`${viewerId}_`)) {
    return rest.slice(viewerId.length + 1) || null;
  }
  if (rest.endsWith(`_${viewerId}`)) {
    return rest.slice(0, rest.length - viewerId.length - 1) || null;
  }
  const parts = rest.split('_').filter(Boolean);
  const other = parts.find((p) => p !== viewerId);
  return other || null;
}

export function loadBlockedUsersLocal(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string | null | undefined
): BlockedUsersMap {
  if (!storage || !userId) return {};
  try {
    const raw = storage.getItem(getBlockedUsersStorageKey(userId));
    if (!raw) return {};
    return normalizeBlockedUsersMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveBlockedUsersLocal(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  userId: string | null | undefined,
  map: BlockedUsersMap
): void {
  if (!storage || !userId) return;
  try {
    const normalized = normalizeBlockedUsersMap(map);
    storage.setItem(getBlockedUsersStorageKey(userId), JSON.stringify(normalized));
  } catch {}
}
