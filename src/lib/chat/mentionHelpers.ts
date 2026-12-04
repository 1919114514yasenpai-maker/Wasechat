export type InboxNotificationType =
  | 'mention_tweet'
  | 'mention_reply'
  | 'mention_message'
  | 'reply_tweet'
  | 'like_tweet'
  | 'cheer_tweet'
  | 'cheer_blog'
  | 'sticker_react'
  | 'qa_reply';

export interface InboxNotificationItem {
  id: string;
  recipientId: string;
  recipientUid: string;
  senderId: string;
  senderUid: string;
  type: InboxNotificationType;
  sourceId: string;
  parentId?: string;
  roomId?: string;
  roomName?: string;
  excerpt: string;
  isAnonymous?: boolean;
  isRead: boolean;
  createdAt: number;
}

export interface LocalSessionNotification {
  id: string;
  type: 'tweet' | 'message';
  u: string;
  t?: string;
  time: number;
  room?: string;
  label?: string;
}

export interface MentionCandidate {
  id: string;
  name?: string;
  avatarUrl?: string;
  isOfficial?: boolean;
  isVerified?: boolean;
  isFriend?: boolean;
  isRoomMember?: boolean;
}

export const MAX_MENTIONS_PER_POST = 5;
export const MAX_INBOX_NOTIFICATIONS = 100;

export function extractMentionUserIds(
  text: string,
  maxCount: number = MAX_MENTIONS_PER_POST
): string[] {
  if (!text) return [];
  const matches = text.matchAll(/(?:^|[\s\n(（、「。!！?？])@([a-zA-Z0-9_\-]{1,48})/g);
  const result: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    const uid = m[1];
    if (uid && !seen.has(uid)) {
      seen.add(uid);
      result.push(uid);
      if (result.length >= maxCount) break;
    }
  }
  return result;
}

export function textMentionsUser(text: string | undefined | null, userId?: string | null): boolean {
  if (!text || !userId) return false;
  return extractMentionUserIds(text, 20).includes(userId);
}

export function getActiveMentionQuery(
  text: string,
  caretPos?: number | null
): { query: string; startIndex: number; endIndex: number } | null {
  if (typeof text !== 'string') return null;
  const cursor = typeof caretPos === 'number' && caretPos >= 0 ? Math.min(caretPos, text.length) : text.length;
  const before = text.slice(0, cursor);
  const match = before.match(/(?:^|[\s\n(（、「。!！?？])@([a-zA-Z0-9_\-]{0,32})$/);
  if (!match) return null;
  const query = match[1] || '';
  const atPos = before.lastIndexOf('@' + query);
  if (atPos < 0) return null;
  return {
    query,
    startIndex: atPos,
    endIndex: cursor,
  };
}

export function insertMentionToken(
  text: string,
  userId: string,
  caretPos?: number | null
): { nextText: string; nextCaret: number } {
  const active = getActiveMentionQuery(text, caretPos);
  if (!active) {
    const spacer = text && !text.endsWith(' ') && !text.endsWith('\n') ? ' ' : '';
    const nextText = `${text}${spacer}@${userId} `;
    return { nextText, nextCaret: nextText.length };
  }
  const inserted = `@${userId} `;
  const nextText = text.slice(0, active.startIndex) + inserted + text.slice(active.endIndex);
  const nextCaret = active.startIndex + inserted.length;
  return { nextText, nextCaret };
}

export function computeDeterministicNotifId(parts: string[]): string {
  const input = parts.join('::');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `notif_${hex1}${hex2}`;
}
