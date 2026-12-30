import { safeCookie } from './cookie';
import { idbSet, idbGet, idbRemove } from './idbCache';

const COOKIE_SYNC_KEYS = [
  'wase_login_user',
  'wasechat_theme',
  'wasechat_language',
  'wase_cookie_consent',
  'wase_policy_terms',
  'wase_policy_privacy'
];

const IDB_CACHE_KEYS = [
  'wase_all_messages',
  'wase_tweets',
  'wase_blogs',
  'wase_all_replies',
  'wase_db_users',
  'wase_all_friends',
  'wase_stories'
];

export async function initIdbCacheRestore(): Promise<void> {
  try {
    const missingKeys = IDB_CACHE_KEYS.filter((key) => {
      try {
        return !localStorage.getItem(key);
      } catch {
        return false;
      }
    });
    if (missingKeys.length === 0) return;

    await Promise.all(
      missingKeys.map(async (key) => {
        try {
          const val = await idbGet(key);
          if (val) {
            try {
              localStorage.setItem(key, val);
            } catch {}
          }
        } catch {}
      })
    );
  } catch {}
}

export const safeStorage = {
  getItem: (k: string): string | null => {
    try {
      const val = localStorage.getItem(k);
      if (val !== null && val !== undefined) return val;
    } catch (e) {}

    return safeCookie.getItem(k);
  },
  setItem: (k: string, v: string): void => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
      if (e instanceof Error && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
        console.warn('Storage quota exceeded. Non-critical data saved to Cookies fallback.');
      }
    }

    if (IDB_CACHE_KEYS.includes(k) || k.startsWith('wase_')) {
      idbSet(k, v).catch(() => {});
    }

    if (COOKIE_SYNC_KEYS.includes(k) || k.startsWith('wase_linked_')) {
      safeCookie.setItem(k, v, 60);
    } else if (k === 'wase_device_seal_v1') {
      safeCookie.removeItem(k);
    }
  },
  removeItem: (k: string): void => {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
    idbRemove(k).catch(() => {});
    safeCookie.removeItem(k);
  }
};
