import {
  MAX_DISAPPEARING_TTL_MS,
  buildMessageExpiresAt,
  computeUpdatedMessageExpiresAt,
  formatDisappearingRemaining,
  formatDisappearingTtlLabel,
  isDisappearingEligibleRoom,
  isMessageExpired,
  normalizeDisappearingTtlMs,
  resolveMessageTtlMs,
} from './disappearingMessages';

describe('disappearingMessages helpers', () => {
  test('normalizes TTL values safely', () => {
    expect(normalizeDisappearingTtlMs(undefined)).toBe(0);
    expect(normalizeDisappearingTtlMs(-5)).toBe(0);
    expect(normalizeDisappearingTtlMs(60_000)).toBe(60_000);
    expect(normalizeDisappearingTtlMs(MAX_DISAPPEARING_TTL_MS + 99999)).toBe(MAX_DISAPPEARING_TTL_MS);
  });

  test('formats labels and remaining times', () => {
    expect(formatDisappearingTtlLabel(0)).toBe('オフ');
    expect(formatDisappearingTtlLabel(30_000)).toBe('30秒');
    expect(formatDisappearingTtlLabel(24 * 60 * 60 * 1000)).toBe('24時間');
    expect(formatDisappearingRemaining(10_000, 12_000)).toBe('消滅済');
    expect(formatDisappearingRemaining(25_000, 10_000)).toBe('15秒');
    expect(formatDisappearingRemaining(10_000 + 2 * 60 * 60 * 1000, 10_000)).toBe('2時間');
  });

  test('checks eligibility and expiration accurately', () => {
    expect(isDisappearingEligibleRoom('dm_a_b')).toBe(true);
    expect(isDisappearingEligibleRoom('pri_room1')).toBe(true);
    expect(isDisappearingEligibleRoom('private_rooms')).toBe(false);
    expect(isDisappearingEligibleRoom('public')).toBe(false);

    expect(buildMessageExpiresAt(0, 1000)).toBeUndefined();
    expect(buildMessageExpiresAt(30_000, 1000)).toBe(31_000);

    expect(isMessageExpired({}, 5000)).toBe(false);
    expect(isMessageExpired({ expiresAt: 5001 }, 5000)).toBe(false);
    expect(isMessageExpired({ expiresAt: 5000 }, 5000)).toBe(true);
  });

  test('resolves per-message overrides and clamps updated expiry', () => {
    expect(resolveMessageTtlMs(null, 60_000)).toBe(60_000);
    expect(resolveMessageTtlMs(undefined, 60_000)).toBe(60_000);
    expect(resolveMessageTtlMs(0, 60_000)).toBe(0);
    expect(resolveMessageTtlMs(30_000, 0)).toBe(30_000);

    expect(computeUpdatedMessageExpiresAt(0, 1000, 5000)).toBeNull();
    expect(computeUpdatedMessageExpiresAt(30_000, 1000, 5000)).toBe(35_000);
    expect(computeUpdatedMessageExpiresAt(MAX_DISAPPEARING_TTL_MS, 1000, 5000)).toBe(
      1000 + MAX_DISAPPEARING_TTL_MS
    );
  });
});
