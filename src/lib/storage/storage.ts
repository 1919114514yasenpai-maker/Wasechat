import { safeCookie } from './cookie';
import { idbSet, idbGet, idbRemove } from './idbCache';

// Synchronized keys that must persist via both localStorage and Cookies
const COOKIE_SYNC_KEYS = [
  'wase_login_user',
  'wasechat_theme',
  'wase_cookie_consent',
  'wase_policy_terms',
  'wase_policy_privacy'
];

// Heavy cache keys that benefit from IndexedDB persistence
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
    for (const key of IDB_CACHE_KEYS) {
      if (!localStorage.getItem(key)) {
        const val = await idbGet(key);
        if (val) {
          try {
            localStorage.setItem(key, val);
          } catch {}
        }
      }
    }
  } catch {}
}

export const safeStorage = {
  getItem: (k: string): string | null => {
    try {
      const val = localStorage.getItem(k);
      if (val !== null && val !== undefined) return val;
    } catch (e) {}

    // Fallback to Cookie if localStorage fails or returns null for key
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

    // Mirror heavy data and states to IndexedDB asynchronously
    if (IDB_CACHE_KEYS.includes(k) || k.startsWith('wase_')) {
      idbSet(k, v).catch(() => {});
    }

    // Always mirror essential login and preference keys to browser Cookies
    if (COOKIE_SYNC_KEYS.includes(k) || k.startsWith('wase_linked_')) {
      safeCookie.setItem(k, v, 60); // Save for 60 days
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
