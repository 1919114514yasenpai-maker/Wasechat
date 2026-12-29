import {
  TIMEOUT_PRESETS,
  encodeTimeoutReason,
  formatTimeoutRemaining,
  isUserTimedOut,
  parseTimeoutFromBanDoc,
  stripTimeoutMarker,
} from './timeoutHelpers';

describe('timeoutHelpers', () => {
  test('encodes and parses timeout inside bans.reason cleanly', () => {
    const until = 1_800_000_000_000;
    const encoded = encodeTimeoutReason(until, '連投スパムのため一時制限');
    expect(encoded).toContain(`[[timeout:${until}]]`);
    const parsed = parseTimeoutFromBanDoc('alice', {
      banned: false,
      time: until - 600_000,
      adminId: 'admin',
      reason: encoded,
    });
    expect(parsed).toEqual({
      userId: 'alice',
      mutedUntil: until,
      reason: '連投スパムのため一時制限',
      adminId: 'admin',
      updatedAt: until - 600_000,
    });
    expect(stripTimeoutMarker(encoded)).toBe('連投スパムのため一時制限');
  });

  test('supports explicit mutedUntil numeric field and checks expiration', () => {
    const now = 1_700_000_000_000;
    const rec = parseTimeoutFromBanDoc('bob', {
      banned: false,
      mutedUntil: now + 60_000,
      reason: 'テスト',
    });
    expect(isUserTimedOut(rec, now)).toBe(true);
    expect(isUserTimedOut(rec, now + 60_000)).toBe(false);
    expect(isUserTimedOut(rec, now + 60_001)).toBe(false);
  });

  test('formats remaining timeout durations in Japanese', () => {
    const now = 1_700_000_000_000;
    expect(formatTimeoutRemaining(now + 45_000, now)).toBe('45秒');
    expect(formatTimeoutRemaining(now + 9 * 60_000 + 42_000, now)).toBe('9分42秒');
    expect(formatTimeoutRemaining(now + 2 * 3600_000 + 15 * 60_000, now)).toBe('2時間15分');
    expect(TIMEOUT_PRESETS[0].durationMs).toBe(10 * 60 * 1000);
  });
});
