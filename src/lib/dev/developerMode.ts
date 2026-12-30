import { safeStorage } from '../storage/storage';

export const DEV_SETTINGS_STORAGE_KEY = 'wasechat_dev_settings_v1';
export const MAX_DEV_EVENTS = 50;

export interface DeveloperSettings {
  enabled: boolean;
  showMessageIds: boolean;
  showRoomInfo: boolean;
  showPerfOverlay: boolean;
}

export const DEFAULT_DEV_SETTINGS: DeveloperSettings = {
  enabled: false,
  showMessageIds: true,
  showRoomInfo: true,
  showPerfOverlay: false,
};

export interface DevStorageEntry {
  key: string;
  bytes: number;
  isProtected: boolean;
  isClearableCache: boolean;
}

export interface DevEventEntry {
  id: number;
  at: number;
  type: 'info' | 'room' | 'dev' | 'error';
  message: string;
}

export interface DeveloperSnapshotInput {
  appVersion: string;
  channel: 'beta' | 'lts';
  locale: string;
  theme: string;
  lowDataMode: boolean;
  room: string;
  roomType: string;
  messageCount: number;
  userId?: string | null;
  authMode: 'signed_in' | 'anonymous' | 'signed_out';
  authProviders: string[];
  e2eeStatus: string;
  hasLocalE2eeKey: boolean;
  storageKeyCount: number;
  storageTotalBytes: number;
  swState?: string;
}

const PROTECTED_KEY_RE =
  /e2ee|priv|secret|passkey|password|masterkey|token|auth|session|credential|dev_settings|wasechat_lang/i;
const CLEARABLE_CACHE_KEY_RE =
  /^(?:wasechat_cache_|wase_cache_|wase_all_messages$|wasechat_ogp_cache)/i;

const devEventBuffer: DevEventEntry[] = [];
let nextDevEventId = 1;

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function normalizeDeveloperSettings(raw: unknown): DeveloperSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DEV_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    enabled: normalizeBoolean(obj.enabled, DEFAULT_DEV_SETTINGS.enabled),
    showMessageIds: normalizeBoolean(obj.showMessageIds, DEFAULT_DEV_SETTINGS.showMessageIds),
    showRoomInfo: normalizeBoolean(obj.showRoomInfo, DEFAULT_DEV_SETTINGS.showRoomInfo),
    showPerfOverlay: normalizeBoolean(obj.showPerfOverlay, DEFAULT_DEV_SETTINGS.showPerfOverlay),
  };
}

export function loadDeveloperSettings(): DeveloperSettings {
  try {
    const raw = safeStorage.getItem(DEV_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DEV_SETTINGS };
    return normalizeDeveloperSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DEV_SETTINGS };
  }
}

export function saveDeveloperSettings(settings: DeveloperSettings): DeveloperSettings {
  const normalized = normalizeDeveloperSettings(settings);
  try {
    safeStorage.setItem(DEV_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {}
  return normalized;
}

export function resetDeveloperSettings(): DeveloperSettings {
  const next = { ...DEFAULT_DEV_SETTINGS };
  try {
    safeStorage.removeItem(DEV_SETTINGS_STORAGE_KEY);
  } catch {}
  return next;
}

export function isProtectedStorageKey(key: string): boolean {
  return PROTECTED_KEY_RE.test(String(key || ''));
}

export function isClearableCacheKey(key: string): boolean {
  const clean = String(key || '');
  return !isProtectedStorageKey(clean) && CLEARABLE_CACHE_KEY_RE.test(clean);
}

export function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length * 2;
}

export function formatByteSize(bytes: number): string {
  const safe = Math.max(0, Math.floor(Number(bytes) || 0));
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

export function inspectLocalStorageKeys(storage?: Pick<Storage, 'length' | 'key' | 'getItem'> | null): {
  entries: DevStorageEntry[];
  totalBytes: number;
  clearableCount: number;
  clearableBytes: number;
} {
  const target =
    storage !== undefined
      ? storage
      : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
        ? (globalThis as { localStorage?: Storage }).localStorage ?? null
        : null;

  if (!target) {
    return { entries: [], totalBytes: 0, clearableCount: 0, clearableBytes: 0 };
  }

  const entries: DevStorageEntry[] = [];
  let totalBytes = 0;
  let clearableCount = 0;
  let clearableBytes = 0;

  try {
    const count = target.length;
    for (let i = 0; i < count; i++) {
      const key = target.key(i);
      if (!key) continue;
      const val = target.getItem(key) || '';
      const bytes = getUtf8ByteLength(key) + getUtf8ByteLength(val);
      const isProtected = isProtectedStorageKey(key);
      const isClearableCache = !isProtected && CLEARABLE_CACHE_KEY_RE.test(key);
      entries.push({ key, bytes, isProtected, isClearableCache });
      totalBytes += bytes;
      if (isClearableCache) {
        clearableCount += 1;
        clearableBytes += bytes;
      }
    }
  } catch {
    return { entries: [], totalBytes: 0, clearableCount: 0, clearableBytes: 0 };
  }

  entries.sort((a, b) => b.bytes - a.bytes);
  return { entries, totalBytes, clearableCount, clearableBytes };
}

export function clearSafeCacheKeys(
  storage?: Pick<Storage, 'length' | 'key' | 'removeItem'> | null
): { removedKeys: string[] } {
  const target =
    storage !== undefined
      ? storage
      : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
        ? (globalThis as { localStorage?: Storage }).localStorage ?? null
        : null;

  if (!target) return { removedKeys: [] };

  const toRemove: string[] = [];
  try {
    for (let i = 0; i < target.length; i++) {
      const key = target.key(i);
      if (key && isClearableCacheKey(key)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      target.removeItem(key);
    }
  } catch {
    return { removedKeys: [] };
  }
  return { removedKeys: toRemove };
}

export function detectRoomTypeLabel(roomId: string): 'dm' | 'pri' | 'public' | 'thread' | 'page' {
  const clean = String(roomId || '');
  if (clean.startsWith('dm_')) return 'dm';
  if (clean.startsWith('pri_')) return 'pri';
  if (clean.startsWith('thread_')) return 'thread';
  if (
    clean === 'timeline' ||
    clean === 'blogs' ||
    clean === 'news' ||
    clean === 'shop' ||
    clean === 'friends' ||
    clean === 'messages' ||
    clean === 'public_rooms' ||
    clean === 'private_rooms' ||
    clean === 'thread_rooms' ||
    clean === 'settings_page' ||
    clean === 'notification_test' ||
    clean === 'admin' ||
    clean === 'studio'
  ) {
    return 'page';
  }
  return 'public';
}

export function buildDeveloperSnapshot(input: DeveloperSnapshotInput): Record<string, unknown> {
  const hasWindow = typeof window !== 'undefined';
  const hasNavigator = typeof navigator !== 'undefined';
  const safeUserId =
    typeof input.userId === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(input.userId)
      ? input.userId
      : null;

  return {
    app: {
      name: 'Wasechat',
      version: input.appVersion,
      channel: input.channel,
      locale: input.locale,
      theme: input.theme,
      lowDataMode: input.lowDataMode,
    },
    view: {
      room: String(input.room || '').slice(0, 128),
      roomType: input.roomType,
      visibleMessages: Math.max(0, Math.floor(input.messageCount || 0)),
    },
    account: {
      userId: safeUserId,
      authMode: input.authMode,
      providers: input.authProviders.slice(0, 6),
      e2eeStatus: input.e2eeStatus,
      hasLocalE2eeKey: input.hasLocalE2eeKey,
    },
    storage: {
      localStorageKeys: input.storageKeyCount,
      localStorageBytes: input.storageTotalBytes,
      serviceWorker: input.swState || 'unknown',
    },
    runtime: {
      online: hasNavigator ? navigator.onLine : true,
      viewport: hasWindow ? `${window.innerWidth}x${window.innerHeight}` : 'n/a',
      dpr: hasWindow ? Number(window.devicePixelRatio || 1) : 1,
      capturedAt: new Date().toISOString(),
    },
  };
}

export function recordDevEvent(type: DevEventEntry['type'], message: string): void {
  const safeMessage = String(message || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, 180);
  if (!safeMessage) return;

  devEventBuffer.unshift({
    id: nextDevEventId++,
    at: Date.now(),
    type,
    message: safeMessage,
  });
  if (devEventBuffer.length > MAX_DEV_EVENTS) {
    devEventBuffer.length = MAX_DEV_EVENTS;
  }
}

export function getDevEvents(): DevEventEntry[] {
  return [...devEventBuffer];
}

export function clearDevEvents(): void {
  devEventBuffer.length = 0;
}
