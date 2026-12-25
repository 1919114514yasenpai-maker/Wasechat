import { getAppVersionLabel, getReleaseChannel, type ReleaseChannel } from '../constants/appVersion';
import { getCurrentLocale, translate } from '../i18n';

export interface SessionStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export const DEVICE_SESSION_STORAGE_KEY = 'wase_device_session_id';
export const SESSION_HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;
export const SESSION_REVOKED_PRUNE_AGE_MS = 14 * 24 * 60 * 60 * 1000;
export const MAX_ACTIVE_SESSIONS_QUERY = 30;

export type SessionDeviceType = 'mobile' | 'tablet' | 'desktop' | 'unknown';

export interface UserSessionRecord {
  id: string;
  userId: string;
  authUid: string;
  deviceLabel: string;
  deviceType: SessionDeviceType;
  browser: string;
  os: string;
  channel: ReleaseChannel;
  appVersion?: string;
  createdAt: number;
  lastActiveAt: number;
  revoked: boolean;
  revokedAt?: number | null;
  revokedBy?: string | null;
}

export interface SessionClientInfo {
  deviceLabel: string;
  deviceType: SessionDeviceType;
  browser: string;
  os: string;
  channel: ReleaseChannel;
  appVersion: string;
}

const SESSION_ID_RE = /^sess_[a-zA-Z0-9_-]{8,90}$/;

export function isValidSessionId(sessionId: unknown): sessionId is string {
  return typeof sessionId === 'string' && SESSION_ID_RE.test(sessionId);
}

export function generateDeviceSessionId(): string {
  const bytes = new Uint8Array(16);
  const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `sess_${hex}`;
}

export function getOrCreateLocalSessionId(storage: Pick<SessionStorageLike, 'getItem' | 'setItem'>): string {
  try {
    const existing = storage.getItem(DEVICE_SESSION_STORAGE_KEY);
    if (isValidSessionId(existing)) {
      return existing;
    }
  } catch {}
  const nextId = generateDeviceSessionId();
  try {
    storage.setItem(DEVICE_SESSION_STORAGE_KEY, nextId);
  } catch {}
  return nextId;
}

export function rotateLocalSessionId(storage: Pick<SessionStorageLike, 'setItem' | 'removeItem'>): string {
  const nextId = generateDeviceSessionId();
  try {
    storage.setItem(DEVICE_SESSION_STORAGE_KEY, nextId);
  } catch {
    try {
      storage.removeItem(DEVICE_SESSION_STORAGE_KEY);
    } catch {}
  }
  return nextId;
}

export function parseSessionClientInfo(options?: {
  userAgent?: string;
  pathname?: string;
  isStandalonePwa?: boolean;
}): SessionClientInfo {
  const ua =
    typeof options?.userAgent === 'string'
      ? options.userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';

  const isStandalone =
    typeof options?.isStandalonePwa === 'boolean'
      ? options.isStandalonePwa
      : typeof window !== 'undefined' &&
        Boolean(
          window.matchMedia?.('(display-mode: standalone)')?.matches ||
            (window.navigator as any)?.standalone === true
        );

  let os = 'Unknown';
  if (/iPhone|iPod/i.test(ua) || (/iPad/i.test(ua))) {
    os = 'iOS';
  } else if (/Macintosh|Mac OS X/i.test(ua) && /Mobile|Touch/i.test(ua)) {
    os = 'iPadOS';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Windows NT/i.test(ua)) {
    os = 'Windows';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  let browser = 'Browser';
  if (/EdgA|EdgiOS|Edg\//i.test(ua)) {
    browser = 'Edge';
  } else if (/OPR\/|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/Firefox\/|FxiOS\//i.test(ua)) {
    browser = 'Firefox';
  } else if (/SamsungBrowser\//i.test(ua)) {
    browser = 'Samsung Browser';
  } else if (/LINE\//i.test(ua)) {
    browser = 'LINE Browser';
  } else if (/CriOS\/|Chrome\//i.test(ua)) {
    browser = 'Chrome';
  } else if (/Safari\//i.test(ua) && !/Chrome|Chromium|CriOS|Android/i.test(ua)) {
    browser = 'Safari';
  }

  let deviceType: SessionDeviceType = 'unknown';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || os === 'iPadOS' || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'tablet';
  } else if (/iPhone|iPod|Android.*Mobile|Windows Phone|Mobile/i.test(ua)) {
    deviceType = 'mobile';
  } else if (os === 'Windows' || os === 'macOS' || os === 'Linux' || os === 'ChromeOS') {
    deviceType = 'desktop';
  }

  const pwaSuffix = isStandalone ? ' (PWA)' : '';
  const rawLabel = `${browser} · ${os}${pwaSuffix}`;
  const deviceLabel = rawLabel.slice(0, 80);

  return {
    deviceLabel,
    deviceType,
    browser: browser.slice(0, 40),
    os: os.slice(0, 40),
    channel: getReleaseChannel(options?.pathname),
    appVersion: getAppVersionLabel(options?.pathname).slice(0, 32),
  };
}

export function buildSessionCreatePayload(params: {
  sessionId: string;
  userId: string;
  authUid: string;
  clientInfo: SessionClientInfo;
  now?: number;
}): UserSessionRecord {
  const now = typeof params.now === 'number' && params.now > 0 ? Math.floor(params.now) : Date.now();
  return {
    id: params.sessionId,
    userId: params.userId,
    authUid: params.authUid,
    deviceLabel: params.clientInfo.deviceLabel.slice(0, 80),
    deviceType: params.clientInfo.deviceType,
    browser: params.clientInfo.browser.slice(0, 40),
    os: params.clientInfo.os.slice(0, 40),
    channel: params.clientInfo.channel,
    appVersion: params.clientInfo.appVersion.slice(0, 32),
    createdAt: now,
    lastActiveAt: now,
    revoked: false,
  };
}

export function buildSessionHeartbeatPayload(params: {
  clientInfo: SessionClientInfo;
  createdAt?: number;
  now?: number;
}): Pick<
  UserSessionRecord,
  'lastActiveAt' | 'deviceLabel' | 'deviceType' | 'browser' | 'os' | 'channel' | 'appVersion'
> {
  const rawNow = typeof params.now === 'number' && params.now > 0 ? Math.floor(params.now) : Date.now();
  const minCreated = typeof params.createdAt === 'number' && params.createdAt > 0 ? Math.floor(params.createdAt) : 0;
  return {
    lastActiveAt: Math.max(rawNow, minCreated),
    deviceLabel: params.clientInfo.deviceLabel.slice(0, 80),
    deviceType: params.clientInfo.deviceType,
    browser: params.clientInfo.browser.slice(0, 40),
    os: params.clientInfo.os.slice(0, 40),
    channel: params.clientInfo.channel,
    appVersion: params.clientInfo.appVersion.slice(0, 32),
  };
}

export function buildSessionRevokePayload(revokedBySessionId?: string | null, now?: number) {
  const ts = typeof now === 'number' && now > 0 ? Math.floor(now) : Date.now();
  return {
    revoked: true as const,
    revokedAt: ts,
    revokedBy: isValidSessionId(revokedBySessionId) ? revokedBySessionId : null,
  };
}

export function shouldSendSessionHeartbeat(
  existing: Partial<UserSessionRecord> | null | undefined,
  clientInfo: SessionClientInfo,
  now: number = Date.now(),
  intervalMs: number = SESSION_HEARTBEAT_INTERVAL_MS
): boolean {
  if (!existing || existing.revoked === true) return false;
  const lastActive = typeof existing.lastActiveAt === 'number' ? existing.lastActiveAt : 0;
  if (now - lastActive >= intervalMs) return true;
  if (existing.channel !== clientInfo.channel) return true;
  if (existing.appVersion !== clientInfo.appVersion) return true;
  if (existing.deviceLabel !== clientInfo.deviceLabel) return true;
  return false;
}

export function normalizeAndSortSessions(
  rawList: any[],
  currentSessionId: string
): {
  active: UserSessionRecord[];
  revoked: UserSessionRecord[];
  current: UserSessionRecord | null;
} {
  const byId = new Map<string, UserSessionRecord>();
  for (const item of rawList || []) {
    if (!item || typeof item !== 'object') continue;
    if (!isValidSessionId(item.id)) continue;
    const record: UserSessionRecord = {
      id: item.id,
      userId: String(item.userId || ''),
      authUid: String(item.authUid || ''),
      deviceLabel: String(item.deviceLabel || 'Unknown Device'),
      deviceType: (['mobile', 'tablet', 'desktop', 'unknown'].includes(item.deviceType)
        ? item.deviceType
        : 'unknown') as SessionDeviceType,
      browser: String(item.browser || 'Browser'),
      os: String(item.os || 'Unknown'),
      channel: item.channel === 'beta' ? 'beta' : 'lts',
      appVersion: typeof item.appVersion === 'string' ? item.appVersion : undefined,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : 0,
      lastActiveAt: typeof item.lastActiveAt === 'number' ? item.lastActiveAt : 0,
      revoked: item.revoked === true,
      revokedAt: typeof item.revokedAt === 'number' ? item.revokedAt : null,
      revokedBy: typeof item.revokedBy === 'string' ? item.revokedBy : null,
    };
    byId.set(record.id, record);
  }

  const all = Array.from(byId.values());
  const active = all
    .filter((s) => !s.revoked)
    .sort((a, b) => {
      if (a.id === currentSessionId && b.id !== currentSessionId) return -1;
      if (b.id === currentSessionId && a.id !== currentSessionId) return 1;
      return (b.lastActiveAt || b.createdAt || 0) - (a.lastActiveAt || a.createdAt || 0);
    });
  const revoked = all.filter((s) => s.revoked);
  const current = byId.get(currentSessionId) || null;
  return { active, revoked, current };
}

export function formatSessionRelativeTime(ts: number, now: number = Date.now()): string {
  if (!Number.isFinite(ts) || ts <= 0) return translate('session.unknownTime');
  const diff = Math.max(0, now - ts);
  if (diff < 60 * 1000) return translate('session.justNow');
  const mins = Math.floor(diff / (60 * 1000));
  if (mins < 60) return translate('session.minsAgo', { count: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return translate('session.hoursAgo', { count: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return translate('session.yesterday');
  if (days < 7) return translate('session.daysAgo', { count: days });
  try {
    return new Date(ts).toLocaleString(getCurrentLocale(), {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
