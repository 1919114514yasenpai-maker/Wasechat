// IndexedDB persistence cache wrapper with localStorage fallback
const DB_NAME = 'wasechat_idb_cache';
const STORE_NAME = 'keyval';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function getDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (db: IDBDatabase | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!db) dbPromise = null;
        resolve(db);
      };
      const timer = setTimeout(() => finish(null), 4500);
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onerror = () => finish(null);
        request.onblocked = () => finish(null);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            try { db.close(); } catch {}
            dbPromise = null;
          };
          finish(db);
        };
        request.onupgradeneeded = (event) => {
          const db = (event.target as IDBOpenDBRequest).result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
      } catch {
        finish(null);
      }
    });
  }
  return dbPromise;
}

export async function idbSet(key: string, value: string): Promise<void> {
  try {
    const db = await getDb();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      return;
    }
  } catch {}
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export async function idbGet(key: string): Promise<string | null> {
  try {
    const db = await getDb();
    if (db) {
      const res = await new Promise<any>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (res !== undefined && res !== null) return res;
    }
  } catch {}
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function idbRemove(key: string): Promise<void> {
  try {
    const db = await getDb();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    }
  } catch {}
  try {
    localStorage.removeItem(key);
  } catch {}
}
