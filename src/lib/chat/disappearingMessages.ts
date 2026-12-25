export interface DisappearingTimerOption {
  ms: number;
  label: string;
  shortLabel: string;
}

export const MAX_DISAPPEARING_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const DISAPPEARING_TIMER_OPTIONS: readonly DisappearingTimerOption[] = [
  { ms: 0, label: 'オフ', shortLabel: 'オフ' },
  { ms: 30 * 1000, label: '30秒', shortLabel: '30秒' },
  { ms: 5 * 60 * 1000, label: '5分', shortLabel: '5分' },
  { ms: 60 * 60 * 1000, label: '1時間', shortLabel: '1時間' },
  { ms: 24 * 60 * 60 * 1000, label: '24時間', shortLabel: '24時間' },
  { ms: 7 * 24 * 60 * 60 * 1000, label: '7日間', shortLabel: '7日' },
  { ms: 30 * 24 * 60 * 60 * 1000, label: '30日間', shortLabel: '30日' },
];

export const ALLOWED_DISAPPEARING_TTL_MS = new Set<number>(
  DISAPPEARING_TIMER_OPTIONS.map((o) => o.ms)
);

export function normalizeDisappearingTtlMs(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const rounded = Math.round(value);
  if (rounded <= 0) return 0;
  if (ALLOWED_DISAPPEARING_TTL_MS.has(rounded)) return rounded;
  return Math.min(rounded, MAX_DISAPPEARING_TTL_MS);
}

export function formatDisappearingTtlLabel(ttlMs: number | undefined | null): string {
  const clean = normalizeDisappearingTtlMs(ttlMs);
  if (clean <= 0) return 'オフ';
  const matched = DISAPPEARING_TIMER_OPTIONS.find((o) => o.ms === clean);
  if (matched) return matched.label;
  if (clean < 60 * 1000) return `${Math.ceil(clean / 1000)}秒`;
  if (clean < 60 * 60 * 1000) return `${Math.ceil(clean / (60 * 1000))}分`;
  if (clean < 24 * 60 * 60 * 1000) return `${Math.ceil(clean / (60 * 60 * 1000))}時間`;
  return `${Math.ceil(clean / (24 * 60 * 60 * 1000))}日間`;
}

export function formatDisappearingRemaining(expiresAt: number | undefined | null, now: number = Date.now()): string {
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0) return '';
  const diff = expiresAt - now;
  if (diff <= 0) return '消滅済';
  if (diff < 60 * 1000) return `${Math.max(1, Math.ceil(diff / 1000))}秒`;
  if (diff < 60 * 60 * 1000) return `${Math.ceil(diff / (60 * 1000))}分`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.ceil(diff / (60 * 60 * 1000))}時間`;
  return `${Math.ceil(diff / (24 * 60 * 60 * 1000))}日`;
}

export function isMessageExpired(
  msg: { expiresAt?: unknown } | null | undefined,
  now: number = Date.now()
): boolean {
  if (!msg || typeof msg.expiresAt !== 'number' || !Number.isFinite(msg.expiresAt) || msg.expiresAt <= 0) {
    return false;
  }
  return msg.expiresAt <= now;
}

export function isDisappearingEligibleRoom(roomId: string | undefined | null): boolean {
  if (!roomId || typeof roomId !== 'string') return false;
  return roomId.startsWith('dm_') || (roomId.startsWith('pri_') && roomId !== 'private_rooms');
}

export function buildMessageExpiresAt(ttlMs: number | undefined | null, baseTime: number = Date.now()): number | undefined {
  const clean = normalizeDisappearingTtlMs(ttlMs);
  if (clean <= 0) return undefined;
  return baseTime + clean;
}

export function resolveMessageTtlMs(
  overrideTtlMs: number | null | undefined,
  roomDefaultTtlMs: number | null | undefined
): number {
  if (overrideTtlMs !== null && overrideTtlMs !== undefined) {
    return normalizeDisappearingTtlMs(overrideTtlMs);
  }
  return normalizeDisappearingTtlMs(roomDefaultTtlMs);
}

export function computeUpdatedMessageExpiresAt(
  ttlMs: number,
  messageTime: number,
  now: number = Date.now()
): number | null {
  const clean = normalizeDisappearingTtlMs(ttlMs);
  if (clean <= 0) return null;
  const baseMsgTime = typeof messageTime === 'number' && Number.isFinite(messageTime) && messageTime > 0 ? messageTime : now;
  return Math.min(now + clean, baseMsgTime + MAX_DISAPPEARING_TTL_MS);
}
