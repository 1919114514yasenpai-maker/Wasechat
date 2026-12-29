export const SUB_THREAD_PREFIX = '[[th:';
export const SUB_THREAD_SUFFIX = ']]\n';

const SAFE_ROOT_ID_RE = /^msg_[a-zA-Z0-9_-]{1,120}$/;

export interface ParsedSubThreadMessage {
  rootId: string;
  bodyText: string;
}

export function isValidSubThreadRootId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ROOT_ID_RE.test(value);
}

export function formatSubThreadMessage(rootId: string, bodyText: string): string {
  if (!isValidSubThreadRootId(rootId)) {
    throw new Error('無効なスレッド親メッセージIDです');
  }
  const cleanBody = String(bodyText ?? '');
  const header = `${SUB_THREAD_PREFIX}${rootId}${SUB_THREAD_SUFFIX}`;
  const maxBodyLen = Math.max(0, 1000 - header.length);
  return `${header}${cleanBody.slice(0, maxBodyLen)}`;
}

export function parseSubThreadMessage(rawText: string | undefined | null): ParsedSubThreadMessage | null {
  if (typeof rawText !== 'string' || !rawText.startsWith(SUB_THREAD_PREFIX)) return null;
  const closeIdx = rawText.indexOf(SUB_THREAD_SUFFIX);
  if (closeIdx === -1) return null;
  const rootId = rawText.slice(SUB_THREAD_PREFIX.length, closeIdx).trim();
  if (!isValidSubThreadRootId(rootId)) return null;
  const bodyText = rawText.slice(closeIdx + SUB_THREAD_SUFFIX.length);
  return { rootId, bodyText };
}

export function stripSubThreadPrefix(rawText: string | undefined | null): string {
  const parsed = parseSubThreadMessage(rawText);
  return parsed ? parsed.bodyText : String(rawText ?? '');
}

export function getSubThreadRootIdFromMessage(
  message: { threadRootId?: unknown } | null | undefined,
  displayText: string | undefined | null
): string | null {
  if (message && isValidSubThreadRootId(message.threadRootId)) {
    return message.threadRootId;
  }
  const parsed = parseSubThreadMessage(displayText);
  return parsed ? parsed.rootId : null;
}

export function groupSubThreadReplies<T extends { id?: string; time?: number; threadRootId?: unknown }>(
  messages: readonly T[],
  getDisplayText: (m: T) => string
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const m of messages) {
    if (!m) continue;
    const rootId = getSubThreadRootIdFromMessage(m, getDisplayText(m));
    if (!rootId || rootId === m.id) continue;
    const list = map.get(rootId);
    if (list) {
      list.push(m);
    } else {
      map.set(rootId, [m]);
    }
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.time || 0) - (b.time || 0));
  }
  return map;
}
