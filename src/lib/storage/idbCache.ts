const DB_NAME = 'wasechat_idb_cache';
const STORE_NAME = 'keyval';
const DB_VERSION = 1;
const COALESCE_DELAY_MS = 180;

let dbPromise: Promise<IDBDatabase | null> | null = null;
let openDbInstance: IDBDatabase | null = null;
let closingForNavigation = false;

const pendingWrites = new Map<string, string>();
const lastWrittenValues = new Map<string, string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushResolvers: Array<() => void> = [];
let flushInFlightPromise: Promise<void> | null = null;

function clearPendingFlushTimer(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

export function closeIdbCacheDb(): void {
  closingForNavigation = true;
  clearPendingFlushTimer();
  pendingWrites.clear();
  const waiters = flushResolvers.splice(0, flushResolvers.length);
  waiters.forEach((resolve) => {
    try {
      resolve();
    } catch {}
  });
  if (openDbInstance) {
    try {
      openDbInstance.close();
    } catch {}
    openDbInstance = null;
  }
  dbPromise = null;
}

function getDb(): Promise<IDBDatabase | null> {
  if (closingForNavigation) return Promise.resolve(null);
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (db: IDBDatabase | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!db) {
          dbPromise = null;
          openDbInstance = null;
        } else {
          openDbInstance = db;
        }
        resolve(db);
      };
      const timer = setTimeout(() => finish(null), 4500);
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onerror = () => finish(null);
        request.onblocked = () => finish(null);
        request.onsuccess = () => {
          const db = request.result;
          db.onclose = () => {
            if (openDbInstance === db) openDbInstance = null;
            dbPromise = null;
          };
          db.onversionchange = () => {
            try { db.close(); } catch {}
            if (openDbInstance === db) openDbInstance = null;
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

async function flushPendingWritesNow(): Promise<void> {
  clearPendingFlushTimer();
  const waiters = flushResolvers.splice(0, flushResolvers.length);
  if (pendingWrites.size === 0 || closingForNavigation) {
    waiters.forEach((r) => r());
    return;
  }

  const batch = Array.from(pendingWrites.entries());
  pendingWrites.clear();

  try {
    const db = await getDb();
    if (db && !closingForNavigation) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const [key, value] of batch) {
          store.put(value, key);
          lastWrittenValues.set(key, value);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
      });
      waiters.forEach((r) => r());
      return;
    }
  } catch {}

  for (const [key, value] of batch) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }
  waiters.forEach((r) => r());
}

export async function idbSet(key: string, value: string): Promise<void> {
  if (closingForNavigation) return;
  if (lastWrittenValues.get(key) === value && !pendingWrites.has(key)) {
    return;
  }
  pendingWrites.set(key, value);
  return new Promise<void>((resolve) => {
    flushResolvers.push(resolve);
    if (flushTimer === null) {
      flushTimer = setTimeout(() => {
        flushInFlightPromise = flushPendingWritesNow().finally(() => {
          flushInFlightPromise = null;
          if (pendingWrites.size > 0 && !closingForNavigation && flushTimer === null) {
            flushTimer = setTimeout(() => {
              void flushPendingWritesNow();
            }, COALESCE_DELAY_MS);
          }
        });
      }, COALESCE_DELAY_MS);
    }
  });
}

export async function flushIdbCacheWrites(): Promise<void> {
  if (flushInFlightPromise) {
    await flushInFlightPromise.catch(() => {});
  }
  if (pendingWrites.size > 0) {
    await flushPendingWritesNow().catch(() => {});
  }
}

export async function idbGet(key: string): Promise<string | null> {
  if (pendingWrites.has(key)) {
    return pendingWrites.get(key) ?? null;
  }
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
      if (res !== undefined && res !== null) {
        if (typeof res === 'string') lastWrittenValues.set(key, res);
        return res;
      }
    }
  } catch {}
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function idbRemove(key: string): Promise<void> {
  pendingWrites.delete(key);
  lastWrittenValues.delete(key);
  try {
    const db = await getDb();
    if (db && !closingForNavigation) {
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
