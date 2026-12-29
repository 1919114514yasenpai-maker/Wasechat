export const TYPING_TTL_MS = 6_000;
export const TYPING_THROTTLE_MS = 2_200;
export const TYPING_IDLE_STOP_MS = 4_500;

export interface TypingEntry {
  userId: string;
  name?: string;
  updatedAt: number;
}

export function sanitizeTypingRoomId(roomId: string): string {
  const cleaned = String(roomId || '')
    .trim()
    .replace(/[.#$[\]/]/g, '_')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return cleaned || 'general';
}

export function filterActiveTypers(
  entriesMap: Record<string, TypingEntry | null | undefined> | null | undefined,
  myUserId: string | null | undefined,
  now: number = Date.now(),
  blockedUsers: string[] = []
): TypingEntry[] {
  if (!entriesMap || typeof entriesMap !== 'object') return [];
  const blockedSet = new Set(blockedUsers.filter(Boolean));
  const byUserId = new Map<string, TypingEntry>();

  for (const raw of Object.values(entriesMap)) {
    if (!raw || typeof raw !== 'object') continue;
    const uid = typeof raw.userId === 'string' ? raw.userId.trim() : '';
    const updatedAt = Number(raw.updatedAt);
    if (!uid) continue;
    if (myUserId && uid === myUserId) continue;
    if (blockedSet.has(uid)) continue;
    if (!Number.isFinite(updatedAt)) continue;
    if (now - updatedAt > TYPING_TTL_MS || updatedAt > now + 30_000) continue;

    const prev = byUserId.get(uid);
    if (!prev || updatedAt > prev.updatedAt) {
      byUserId.set(uid, {
        userId: uid,
        name: typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : undefined,
        updatedAt,
      });
    }
  }

  return Array.from(byUserId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function formatTypingIndicatorText(
  typers: TypingEntry[],
  dbUsers: Record<string, any> = {}
): string {
  if (!Array.isArray(typers) || typers.length === 0) return '';
  const names = typers.map((t) => {
    const dbName = dbUsers?.[t.userId]?.name;
    const candidate =
      (typeof dbName === 'string' && dbName.trim()) ||
      (typeof t.name === 'string' && t.name.trim()) ||
      t.userId;
    return candidate.slice(0, 24);
  });

  if (names.length === 1) return `${names[0]}が入力中…`;
  if (names.length === 2) return `${names[0]}、${names[1]}が入力中…`;
  return `${names[0]}ほか${names.length - 1}人が入力中…`;
}
