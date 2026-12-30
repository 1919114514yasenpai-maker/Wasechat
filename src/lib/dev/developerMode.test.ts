import {
  buildDeveloperSnapshot,
  clearDevEvents,
  clearSafeCacheKeys,
  DEFAULT_DEV_SETTINGS,
  detectRoomTypeLabel,
  DEV_SETTINGS_STORAGE_KEY,
  formatByteSize,
  getDevEvents,
  inspectLocalStorageKeys,
  isClearableCacheKey,
  isProtectedStorageKey,
  loadDeveloperSettings,
  MAX_DEV_EVENTS,
  normalizeDeveloperSettings,
  recordDevEvent,
  resetDeveloperSettings,
  saveDeveloperSettings,
} from './developerMode';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    snapshot: () => Object.fromEntries(map.entries()),
  };
}

describe('developerMode helpers', () => {
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  beforeEach(() => {
    const store = createMemoryStorage();
    (globalThis as { localStorage?: Storage }).localStorage = store as unknown as Storage;
    clearDevEvents();
  });

  afterAll(() => {
    if (originalLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
    }
  });

  it('loads defaults, persists updates, and resets cleanly', () => {
    expect(loadDeveloperSettings()).toEqual(DEFAULT_DEV_SETTINGS);

    saveDeveloperSettings({
      enabled: true,
      showMessageIds: true,
      showRoomInfo: false,
      showPerfOverlay: true,
    });
    expect(loadDeveloperSettings()).toEqual({
      enabled: true,
      showMessageIds: true,
      showRoomInfo: false,
      showPerfOverlay: true,
    });

    const reset = resetDeveloperSettings();
    expect(reset).toEqual(DEFAULT_DEV_SETTINGS);
    expect(globalThis.localStorage.getItem(DEV_SETTINGS_STORAGE_KEY)).toBeNull();
  });

  it('normalizes malformed settings safely', () => {
    expect(normalizeDeveloperSettings(null)).toEqual(DEFAULT_DEV_SETTINGS);
    expect(
      normalizeDeveloperSettings({
        enabled: 'yes',
        showMessageIds: false,
        showPerfOverlay: true,
      })
    ).toEqual({
      enabled: false,
      showMessageIds: false,
      showRoomInfo: true,
      showPerfOverlay: true,
    });
  });

  it('protects sensitive keys and only clears explicit cache keys', () => {
    const store = createMemoryStorage({
      wase_all_messages: '[{"id":"m1"}]',
      wasechat_cache_feed: 'cached',
      wasechat_e2ee_keypair: '{"privJwk":"secret"}',
      wasechat_device_session_id: 'sess_1234',
      wasechat_dev_settings_v1: '{"enabled":true}',
      wasechat_lang: 'ja',
    });

    expect(isProtectedStorageKey('wasechat_e2ee_keypair')).toBe(true);
    expect(isProtectedStorageKey('wasechat_device_session_id')).toBe(true);
    expect(isClearableCacheKey('wasechat_e2ee_keypair')).toBe(false);
    expect(isClearableCacheKey('wase_all_messages')).toBe(true);
    expect(isClearableCacheKey('wasechat_cache_feed')).toBe(true);

    const report = inspectLocalStorageKeys(store);
    expect(report.entries).toHaveLength(6);
    expect(report.clearableCount).toBe(2);
    expect(report.totalBytes).toBeGreaterThan(report.clearableBytes);

    const { removedKeys } = clearSafeCacheKeys(store);
    expect(removedKeys.sort()).toEqual(['wase_all_messages', 'wasechat_cache_feed']);
    expect(store.getItem('wasechat_e2ee_keypair')).toBe('{"privJwk":"secret"}');
    expect(store.getItem('wasechat_device_session_id')).toBe('sess_1234');
    expect(store.getItem('wasechat_dev_settings_v1')).toBe('{"enabled":true}');
  });

  it('builds an allowlisted diagnostic snapshot with no raw secrets', () => {
    const snap = buildDeveloperSnapshot({
      appVersion: 'v1.0.3.40 (Beta)',
      channel: 'beta',
      locale: 'ja',
      theme: 'dark',
      lowDataMode: false,
      room: 'dm_alice_bob',
      roomType: detectRoomTypeLabel('dm_alice_bob'),
      messageCount: 12,
      userId: 'alice',
      authMode: 'signed_in',
      authProviders: ['google.com'],
      e2eeStatus: 'zero_knowledge_synced',
      hasLocalE2eeKey: true,
      storageKeyCount: 5,
      storageTotalBytes: 2048,
      swState: 'active',
    });

    expect(snap.view).toEqual({
      room: 'dm_alice_bob',
      roomType: 'dm',
      visibleMessages: 12,
    });
    expect(snap.account).toEqual({
      userId: 'alice',
      authMode: 'signed_in',
      providers: ['google.com'],
      e2eeStatus: 'zero_knowledge_synced',
      hasLocalE2eeKey: true,
    });
    expect(JSON.stringify(snap)).not.toContain('privJwk');
    expect(formatByteSize(2048)).toBe('2.0 KB');
  });

  it('caps in-memory dev event ring buffer', () => {
    for (let i = 0; i < MAX_DEV_EVENTS + 10; i++) {
      recordDevEvent('info', `event-${i}`);
    }
    const events = getDevEvents();
    expect(events).toHaveLength(MAX_DEV_EVENTS);
    expect(events[0].message).toBe(`event-${MAX_DEV_EVENTS + 9}`);
    clearDevEvents();
    expect(getDevEvents()).toHaveLength(0);
  });
});
