export type BookmarkTargetType = 'tweet' | 'message';

export interface BookmarkListItem {
  id: string;
  ownerId: string;
  ownerUid: string;
  name: string;
  emoji: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkItem {
  id: string;
  ownerId: string;
  ownerUid: string;
  targetType: BookmarkTargetType;
  targetId: string;
  roomId?: string;
  roomName?: string;
  listIds: string[];
  authorId: string;
  isAnonymous?: boolean;
  previewText: string;
  previewImg?: string;
  isSticker?: boolean;
  sourceTime?: number;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ShareTargetRoomOption {
  id: string;
  label: string;
  category: 'dm' | 'private' | 'public';
}

export const BOOKMARK_LIST_EMOJIS = [
  '📌', '🔖', '⭐', '💡', '📸', '💬',
  '🎵', '🎮', '📚', '🗓️', '🍳', '✨',
];

export const MAX_BOOKMARK_LISTS = 20;
export const MAX_BOOKMARKS = 300;
export const MAX_LISTS_PER_BOOKMARK = 10;

export function computeBookmarkDocId(
  ownerId: string,
  targetType: BookmarkTargetType,
  targetId: string
): string {
  const input = `${ownerId}::${targetType}::${targetId}`;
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
  return `bm_${hex1}${hex2}`;
}

export function formatBookmarkShareText(
  list: BookmarkListItem,
  items: BookmarkItem[]
): string {
  const header = `${list.emoji || '📌'} まとめリスト「${list.name}」(${items.length}件)`;
  const desc = list.description?.trim() ? `\n${list.description.trim()}` : '';
  const lines: string[] = [];
  for (let i = 0; i < items.length && i < 8; i++) {
    const item = items[i];
    const who = item.isAnonymous || item.authorId === 'anon' ? '匿名' : `@${item.authorId}`;
    const body = (item.previewText || (item.previewImg ? '[画像]' : '投稿')).replace(/\s+/g, ' ').slice(0, 65);
    const notePart = item.note?.trim() ? `（メモ: ${item.note.trim().slice(0, 35)}）` : '';
    lines.push(`${i + 1}. ${who}: ${body}${notePart}`);
  }
  if (items.length > 8) {
    lines.push(`…ほか ${items.length - 8} 件`);
  }
  const full = `${header}${desc}\n\n${lines.join('\n')}`;
  return full.length > 960 ? full.slice(0, 957) + '...' : full;
}
