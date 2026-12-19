export interface ReadReceiptEntry {
  userId: string;
  readAt: number | null;
}

/**
 * Checks whether a given userId has already recorded a per-message read receipt
 * in either the map format (`{ [userId]: timestampMs }`) or legacy array format.
 */
export function hasUserReadMessage(msg: any, userId: string): boolean {
  if (!msg || !userId) return false;
  const rb = msg.readBy;
  if (!rb) return false;
  if (Array.isArray(rb)) {
    return rb.includes(userId);
  }
  if (typeof rb === 'object') {
    return Object.prototype.hasOwnProperty.call(rb, userId) && Boolean(rb[userId]);
  }
  return false;
}

/**
 * Builds the deduplicated list of users who have read a chat message,
 * merging per-message `readBy` records (map or legacy array) with any
 * available `dbUsers[uId].lastReadTimes[roomId]` timestamps.
 */
export function getMessageReadEntries(
  msg: any,
  options?: {
    excludeUserId?: string;
    dbUsers?: Record<string, any>;
  }
): ReadReceiptEntry[] {
  if (!msg) return [];
  const exclude = new Set<string>();
  if (msg.u) exclude.add(String(msg.u));
  if (options?.excludeUserId) exclude.add(String(options.excludeUserId));

  const map = new Map<string, number | null>();
  const rb = msg.readBy;

  if (Array.isArray(rb)) {
    for (const rawId of rb) {
      const uid = String(rawId || '').trim();
      if (!uid || exclude.has(uid)) continue;
      map.set(uid, map.get(uid) ?? null);
    }
  } else if (rb && typeof rb === 'object') {
    for (const [rawId, rawVal] of Object.entries(rb)) {
      const uid = String(rawId || '').trim();
      if (!uid || exclude.has(uid) || !rawVal) continue;
      const ts = typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal > 0 ? rawVal : null;
      const prev = map.get(uid);
      if (prev === undefined || (ts !== null && (prev === null || ts > prev))) {
        map.set(uid, ts);
      }
    }
  }

  const dbUsers = options?.dbUsers;
  const rId = msg.roomId;
  const msgTime = typeof msg.time === 'number' ? msg.time : 0;
  if (dbUsers && rId && msgTime > 0) {
    for (const uid of Object.keys(dbUsers)) {
      if (!uid || exclude.has(uid)) continue;
      const lastRead = dbUsers[uid]?.lastReadTimes?.[rId];
      if (typeof lastRead === 'number' && lastRead >= msgTime) {
        const prev = map.get(uid);
        if (prev === undefined) {
          map.set(uid, lastRead);
        }
      }
    }
  }

  return Array.from(map.entries())
    .map(([userId, readAt]) => ({ userId, readAt }))
    .sort((a, b) => {
      if (a.readAt !== null && b.readAt !== null && a.readAt !== b.readAt) {
        return b.readAt - a.readAt;
      }
      if (a.readAt !== null && b.readAt === null) return -1;
      if (a.readAt === null && b.readAt !== null) return 1;
      return a.userId.localeCompare(b.userId);
    });
}

/**
 * Selects recent messages in the active room that need a per-message read receipt
 * written for `userId`, capped to keep Firestore write usage bounded.
 */
export function getMessagesNeedingReadReceipt(
  messages: any[],
  roomId: string,
  userId: string,
  alreadyMarkedIds?: Set<string>,
  maxBatch: number = 20
): any[] {
  if (!roomId || !userId || !Array.isArray(messages) || messages.length === 0) return [];
  const candidates: any[] = [];
  for (let i = messages.length - 1; i >= 0 && candidates.length < maxBatch; i--) {
    const m = messages[i];
    if (!m || !m.id || m.roomId !== roomId) continue;
    if (m.u === userId) continue;
    if (alreadyMarkedIds?.has(m.id)) continue;
    if (hasUserReadMessage(m, userId)) continue;
    candidates.push(m);
  }
  return candidates;
}

/**
 * Formats a read-receipt timestamp concisely for Japanese UI display.
 */
export function formatReadTime(ts: number | null | undefined, nowTs: number = Date.now()): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return '';
  const d = new Date(ts);
  const now = new Date(nowTs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `${hh}:${mm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}
