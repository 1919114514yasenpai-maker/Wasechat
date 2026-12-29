export interface TimeoutPreset {
  label: string;
  shortLabel: string;
  durationMs: number;
}

export const TIMEOUT_PRESETS: TimeoutPreset[] = [
  { label: '10分間ミュート', shortLabel: '10分', durationMs: 10 * 60 * 1000 },
  { label: '30分間ミュート', shortLabel: '30分', durationMs: 30 * 60 * 1000 },
  { label: '1時間ミュート', shortLabel: '1時間', durationMs: 60 * 60 * 1000 },
  { label: '6時間ミュート', shortLabel: '6時間', durationMs: 6 * 60 * 60 * 1000 },
  { label: '24時間ミュート', shortLabel: '24時間', durationMs: 24 * 60 * 60 * 1000 },
];

export interface TimeoutRecord {
  userId: string;
  mutedUntil: number;
  reason: string;
  adminId?: string;
  updatedAt?: number;
}

const TIMEOUT_MARKER_RE = /^\[\[timeout:(\d{10,16})\]\]\s*/;

/**
 * Encodes an expiration timestamp inside `bans.reason` so temporary timeouts
 * remain strictly compatible with existing Firestore `isValidBan` rules
 * (`['banned', 'time', 'adminId', 'reason']`) without requiring a schema change.
 */
export function encodeTimeoutReason(mutedUntil: number, reason?: string): string {
  const safeUntil = Math.max(0, Math.floor(Number(mutedUntil) || 0));
  const cleanReason = String(reason || '').replace(TIMEOUT_MARKER_RE, '').trim().slice(0, 820);
  if (safeUntil <= 0) return cleanReason;
  return `[[timeout:${safeUntil}]]${cleanReason ? ` ${cleanReason}` : ''}`;
}

export function stripTimeoutMarker(reason?: string | null): string {
  return String(reason || '').replace(TIMEOUT_MARKER_RE, '').trim();
}

export function parseTimeoutFromBanDoc(
  userId: string,
  docData: any
): TimeoutRecord | null {
  if (!docData || typeof docData !== 'object') return null;

  let mutedUntil = 0;
  const rawField = Number(docData.mutedUntil);
  if (Number.isFinite(rawField) && rawField > 0) {
    mutedUntil = Math.floor(rawField);
  }

  const rawReason = typeof docData.reason === 'string' ? docData.reason : '';
  const match = rawReason.match(TIMEOUT_MARKER_RE);
  if (mutedUntil <= 0 && match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      mutedUntil = Math.floor(parsed);
    }
  }

  if (mutedUntil <= 0) return null;

  return {
    userId,
    mutedUntil,
    reason: stripTimeoutMarker(rawReason),
    adminId: typeof docData.adminId === 'string' ? docData.adminId : undefined,
    updatedAt: Number.isFinite(Number(docData.time)) ? Number(docData.time) : undefined,
  };
}

export function isUserTimedOut(
  record: TimeoutRecord | null | undefined,
  now: number = Date.now()
): boolean {
  if (!record || !Number.isFinite(record.mutedUntil)) return false;
  return record.mutedUntil > now;
}

export function formatTimeoutRemaining(mutedUntil: number, now: number = Date.now()): string {
  const diffMs = Math.max(0, Math.floor(mutedUntil - now));
  const totalSec = Math.ceil(diffMs / 1000);
  if (totalSec <= 0) return '0秒';

  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (hours > 0) {
    return `${hours}時間${minutes > 0 ? `${minutes}分` : ''}`;
  }
  if (minutes > 0) {
    return `${minutes}分${seconds > 0 ? `${seconds}秒` : ''}`;
  }
  return `${seconds}秒`;
}

export function formatTimeoutDurationLabel(durationMs: number): string {
  const preset = TIMEOUT_PRESETS.find((p) => p.durationMs === durationMs);
  if (preset) return preset.shortLabel;
  return formatTimeoutRemaining(Date.now() + durationMs, Date.now());
}
