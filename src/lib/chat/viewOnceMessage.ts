export const VIEW_ONCE_CONSUMED_MARKER = '__view_once_consumed__';

export interface ViewOnceMessageLike {
  id?: string;
  u?: string;
  roomId?: string;
  t?: string;
  img?: string;
  viewOnce?: boolean;
  viewOnceConsumed?: boolean;
  viewOnceOpenedBy?: Record<string, number>;
}

export function isViewOnceSupportedRoom(roomId?: string | null): boolean {
  return typeof roomId === 'string' && roomId.startsWith('dm_');
}

export function isViewOnceMessage(msg: ViewOnceMessageLike | null | undefined): boolean {
  return Boolean(msg?.viewOnce === true);
}

export function hasUserOpenedViewOnce(
  msg: ViewOnceMessageLike | null | undefined,
  userId?: string | null
): boolean {
  if (!msg || !userId) return false;
  const map = msg.viewOnceOpenedBy;
  if (!map || typeof map !== 'object') return false;
  return Boolean(map[userId]);
}

export function isViewOnceConsumedForUser(
  msg: ViewOnceMessageLike | null | undefined,
  userId?: string | null
): boolean {
  if (!isViewOnceMessage(msg)) return false;
  if (msg?.viewOnceConsumed === true || msg?.t === VIEW_ONCE_CONSUMED_MARKER) return true;
  if (hasUserOpenedViewOnce(msg, userId)) return true;
  return false;
}

export function canUserOpenViewOnce(
  msg: ViewOnceMessageLike | null | undefined,
  userId?: string | null
): boolean {
  if (!isViewOnceMessage(msg) || !userId) return false;
  if (msg?.roomId && !isViewOnceSupportedRoom(msg.roomId)) return false;
  if (msg?.u === userId) return false;
  return !isViewOnceConsumedForUser(msg, userId);
}

export function getViewOnceOpenedUsers(
  msg: ViewOnceMessageLike | null | undefined
): string[] {
  if (!msg?.viewOnceOpenedBy || typeof msg.viewOnceOpenedBy !== 'object') return [];
  return Object.keys(msg.viewOnceOpenedBy).filter((uid) => Boolean(msg.viewOnceOpenedBy?.[uid]));
}
