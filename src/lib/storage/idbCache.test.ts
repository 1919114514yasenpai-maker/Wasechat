import { idbSet, idbGet, flushIdbCacheWrites, closeIdbCacheDb } from './idbCache';

describe('idbCache coalescing and navigation close', () => {
  const originalWindow = globalThis.window;
  const originalIndexedDb = globalThis.indexedDB;
  const originalLocalStorage = globalThis.localStorage;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      globalThis.window = originalWindow;
    }
    if (originalIndexedDb === undefined) {
      delete (globalThis as Record<string, unknown>).indexedDB;
    } else {
      globalThis.indexedDB = originalIndexedDb;
    }
    if (originalLocalStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      globalThis.localStorage = originalLocalStorage;
    }
  });

  test('coalesces rapid writes into a single IDB readwrite transaction and closes cleanly', async () => {
    const puts: Array<{ key: string; value: string }> = [];
    let txCount = 0;
    let dbClosed = false;

    const fakeDb = {
      objectStoreNames: { contains: () => true },
      onclose: null as null | (() => void),
      onversionchange: null as null | (() => void),
      close: () => {
        dbClosed = true;
      },
      transaction: () => {
        txCount += 1;
        let completeScheduled = false;
        const tx: {
          oncomplete: null | (() => void);
          onerror: null | (() => void);
          onabort: null | (() => void);
          objectStore: () => {
            put: (value: string, key: string) => void;
            get: () => { result?: string; onsuccess: null | (() => void); onerror: null | (() => void) };
            delete: () => { onsuccess: null | (() => void); onerror: null | (() => void) };
          };
        } = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore: () => ({
            put: (value: string, key: string) => {
              puts.push({ key, value });
              if (!completeScheduled) {
                completeScheduled = true;
                queueMicrotask(() => {
                  tx.oncomplete?.();
                });
              }
            },
            get: () => ({ onsuccess: null, onerror: null }),
            delete: () => ({ onsuccess: null, onerror: null }),
          }),
        };
        return tx;
      },
    };

    const fakeIndexedDb = {
      open: () => {
        const req: {
          result: typeof fakeDb;
          onsuccess: null | (() => void);
          onerror: null | (() => void);
          onblocked: null | (() => void);
          onupgradeneeded: null | ((e: unknown) => void);
        } = {
          result: fakeDb,
          onsuccess: null,
          onerror: null,
          onblocked: null,
          onupgradeneeded: null,
        };
        queueMicrotask(() => {
          req.onsuccess?.();
        });
        return req;
      },
    };

    const lsStore = new Map<string, string>();
    (globalThis as Record<string, unknown>).indexedDB = fakeIndexedDb;
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => lsStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsStore.set(k, v);
      },
      removeItem: (k: string) => {
        lsStore.delete(k);
      },
    };
    (globalThis as Record<string, unknown>).window = {
      indexedDB: fakeIndexedDb,
    };

    const p1 = idbSet('k1', 'v1');
    const p2 = idbSet('k1', 'v2');
    const p3 = idbSet('k2', 'v3');

    // Read-your-own-writes before flush completes
    await expect(idbGet('k1')).resolves.toBe('v2');

    await flushIdbCacheWrites();
    await Promise.all([p1, p2, p3]);

    expect(txCount).toBe(1);
    expect(puts).toEqual([
      { key: 'k1', value: 'v2' },
      { key: 'k2', value: 'v3' },
    ]);

    // Deduplicates identical repeated writes
    await idbSet('k1', 'v2');
    await flushIdbCacheWrites();
    expect(txCount).toBe(1);

    closeIdbCacheDb();
    expect(dbClosed).toBe(true);

    // Writes after navigation close are ignored
    await idbSet('k3', 'v4');
    await flushIdbCacheWrites();
    expect(txCount).toBe(1);
  });
});
