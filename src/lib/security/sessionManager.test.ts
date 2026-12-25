import {
  buildSessionCreatePayload,
  buildSessionHeartbeatPayload,
  buildSessionRevokePayload,
  formatSessionRelativeTime,
  generateDeviceSessionId,
  getOrCreateLocalSessionId,
  isValidSessionId,
  normalizeAndSortSessions,
  parseSessionClientInfo,
  rotateLocalSessionId,
  shouldSendSessionHeartbeat,
  SESSION_HEARTBEAT_INTERVAL_MS,
} from './sessionManager';

describe('sessionManager utilities', () => {
  const createMemoryStorage = (initial: Record<string, string> = {}) => {
    const map = new Map<string, string>(Object.entries(initial));
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
  };

  test('generates, persists, and rotates valid session IDs', () => {
    const id1 = generateDeviceSessionId();
    expect(isValidSessionId(id1)).toBe(true);
    expect(id1).toMatch(/^sess_[a-zA-Z0-9_-]{8,90}$/);

    const storage = createMemoryStorage();
    const persisted = getOrCreateLocalSessionId(storage);
    expect(getOrCreateLocalSessionId(storage)).toBe(persisted);

    const rotated = rotateLocalSessionId(storage);
    expect(rotated).not.toBe(persisted);
    expect(isValidSessionId(rotated)).toBe(true);
    expect(getOrCreateLocalSessionId(storage)).toBe(rotated);
  });

  test('ignores tampered stored session IDs and creates a valid replacement', () => {
    const storage = createMemoryStorage({ wase_device_session_id: 'bad id!!' });
    const next = getOrCreateLocalSessionId(storage);
    expect(isValidSessionId(next)).toBe(true);
    expect(next).not.toBe('bad id!!');
  });

  test('parses mobile, tablet, desktop user agents cleanly', () => {
    const iphone = parseSessionClientInfo({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      pathname: '/beta.html',
      isStandalonePwa: true,
    });
    expect(iphone.os).toBe('iOS');
    expect(iphone.browser).toBe('Safari');
    expect(iphone.deviceType).toBe('mobile');
    expect(iphone.channel).toBe('beta');
    expect(iphone.deviceLabel).toBe('Safari · iOS (PWA)');

    const winEdge = parseSessionClientInfo({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
      pathname: '/',
      isStandalonePwa: false,
    });
    expect(winEdge.os).toBe('Windows');
    expect(winEdge.browser).toBe('Edge');
    expect(winEdge.deviceType).toBe('desktop');
    expect(winEdge.channel).toBe('lts');

    const androidTablet = parseSessionClientInfo({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      pathname: '/beta.html',
      isStandalonePwa: false,
    });
    expect(androidTablet.os).toBe('Android');
    expect(androidTablet.deviceType).toBe('tablet');
  });

  test('builds valid create, heartbeat, and revoke payloads', () => {
    const clientInfo = parseSessionClientInfo({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      pathname: '/beta.html',
      isStandalonePwa: false,
    });
    const created = buildSessionCreatePayload({
      sessionId: 'sess_abcdef123456',
      userId: 'alice',
      authUid: 'uid_alice',
      clientInfo,
      now: 10000,
    });
    expect(created.revoked).toBe(false);
    expect(created.createdAt).toBe(10000);
    expect(created.lastActiveAt).toBe(10000);

    const hb = buildSessionHeartbeatPayload({
      clientInfo,
      createdAt: 10000,
      now: 9000,
    });
    expect(hb.lastActiveAt).toBe(10000);

    const rev = buildSessionRevokePayload('sess_admin_123456', 25000);
    expect(rev).toEqual({
      revoked: true,
      revokedAt: 25000,
      revokedBy: 'sess_admin_123456',
    });
  });

  test('throttles heartbeats properly unless metadata changed or session is revoked', () => {
    const info = parseSessionClientInfo({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36',
      pathname: '/beta.html',
      isStandalonePwa: false,
    });
    const now = 1_000_000;
    expect(
      shouldSendSessionHeartbeat(
        { lastActiveAt: now - 60_000, channel: info.channel, appVersion: info.appVersion, deviceLabel: info.deviceLabel, revoked: false },
        info,
        now
      )
    ).toBe(false);

    expect(
      shouldSendSessionHeartbeat(
        { lastActiveAt: now - SESSION_HEARTBEAT_INTERVAL_MS - 1, channel: info.channel, appVersion: info.appVersion, deviceLabel: info.deviceLabel, revoked: false },
        info,
        now
      )
    ).toBe(true);

    expect(
      shouldSendSessionHeartbeat(
        { lastActiveAt: now - 10_000, channel: 'lts', appVersion: info.appVersion, deviceLabel: info.deviceLabel, revoked: false },
        info,
        now
      )
    ).toBe(true);

    expect(
      shouldSendSessionHeartbeat(
        { lastActiveAt: 0, revoked: true },
        info,
        now
      )
    ).toBe(false);
  });

  test('normalizes and sorts current session first and active sessions by lastActiveAt desc', () => {
    const res = normalizeAndSortSessions(
      [
        { id: 'sess_older_1234', userId: 'alice', authUid: 'u1', lastActiveAt: 1000, createdAt: 500, revoked: false },
        { id: 'sess_current_12', userId: 'alice', authUid: 'u1', lastActiveAt: 2000, createdAt: 900, revoked: false },
        { id: 'sess_newer_5678', userId: 'alice', authUid: 'u2', lastActiveAt: 5000, createdAt: 1000, revoked: false },
        { id: 'sess_revoked_99', userId: 'alice', authUid: 'u3', lastActiveAt: 9000, createdAt: 1000, revoked: true },
      ],
      'sess_current_12'
    );
    expect(res.active.map((s) => s.id)).toEqual(['sess_current_12', 'sess_newer_5678', 'sess_older_1234']);
    expect(res.revoked.map((s) => s.id)).toEqual(['sess_revoked_99']);
    expect(res.current?.id).toBe('sess_current_12');
  });

  test('formats Japanese relative timestamps', () => {
    const now = 1_700_000_000_000;
    expect(formatSessionRelativeTime(now - 10_000, now)).toBe('たった今');
    expect(formatSessionRelativeTime(now - 5 * 60_000, now)).toBe('5分前');
    expect(formatSessionRelativeTime(now - 3 * 3600_000, now)).toBe('3時間前');
    expect(formatSessionRelativeTime(now - 30 * 3600_000, now)).toBe('昨日');
  });
});
