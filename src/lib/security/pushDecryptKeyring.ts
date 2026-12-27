import { E2EE_TEXT_PREFIX } from './e2ee';

export const PUSH_KEYS_DB_NAME = 'wasechat_push_keys_v1';
export const PUSH_KEYS_DB_VERSION = 1;
export const PUSH_KEYS_STORE = 'room_keys';
const MAX_KEYS_PER_ROOM = 8;

let cachedPushKeyDbPromise: Promise<IDBDatabase | null> | null = null;
let openPushKeysDbInstance: IDBDatabase | null = null;

export function closePushKeysDb(): void {
  if (openPushKeysDbInstance) {
    try {
      openPushKeysDbInstance.close();
    } catch {}
    openPushKeysDbInstance = null;
  }
  cachedPushKeyDbPromise = null;
}

function openPushKeysDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedPushKeyDbPromise) return cachedPushKeyDbPromise;
  cachedPushKeyDbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!db) {
        cachedPushKeyDbPromise = null;
        openPushKeysDbInstance = null;
      } else {
        openPushKeysDbInstance = db;
      }
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), 3000);
    try {
      const req = indexedDB.open(PUSH_KEYS_DB_NAME, PUSH_KEYS_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PUSH_KEYS_STORE)) {
          db.createObjectStore(PUSH_KEYS_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          if (openPushKeysDbInstance === db) openPushKeysDbInstance = null;
          cachedPushKeyDbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          if (openPushKeysDbInstance === db) openPushKeysDbInstance = null;
          cachedPushKeyDbPromise = null;
        };
        finish(db);
      };
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
  return cachedPushKeyDbPromise;
}

export async function savePushRoomCryptoKeysBatch(
  entries: Array<{ roomId: string; keys: CryptoKey[] }>
): Promise<number> {
  const validEntries = entries
    .map((e) => ({
      roomId: e.roomId,
      keys: Array.isArray(e.keys) ? e.keys.filter(Boolean).slice(0, MAX_KEYS_PER_ROOM) : [],
    }))
    .filter((e) => e.roomId && (e.roomId.startsWith('dm_') || e.roomId.startsWith('pri_')) && e.keys.length > 0);
  if (validEntries.length === 0) return 0;
  const db = await openPushKeysDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PUSH_KEYS_STORE, 'readwrite');
      const store = tx.objectStore(PUSH_KEYS_STORE);
      const now = Date.now();
      for (const entry of validEntries) {
        store.put({ keys: entry.keys, updatedAt: now }, entry.roomId);
      }
      tx.oncomplete = () => resolve(validEntries.length);
      tx.onerror = () => resolve(0);
      tx.onabort = () => resolve(0);
    } catch {
      resolve(0);
    }
  });
}

export async function savePushRoomCryptoKeys(roomId: string, keys: CryptoKey[]): Promise<boolean> {
  const saved = await savePushRoomCryptoKeysBatch([{ roomId, keys }]);
  return saved > 0;
}

export async function clearPushRoomCryptoKeys(): Promise<boolean> {
  const db = await openPushKeysDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PUSH_KEYS_STORE, 'readwrite');
      tx.objectStore(PUSH_KEYS_STORE).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function base64UrlToBytesLocal(b64u: string): Uint8Array {
  let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function formatDecryptedPushPreview(rawPlain: string, isSticker = false): string {
  if (isSticker) return 'スタンプを送信しました';
  const cleaned = String(rawPlain || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (!cleaned || cleaned === '__custom_sticker__') {
    return cleaned === '__custom_sticker__' ? 'スタンプを送信しました' : '画像を送信しました';
  }
  return cleaned.length > 140 ? `${cleaned.slice(0, 140)}…` : cleaned;
}

export async function decryptPushCipherTextWithKeys(
  roomId: string,
  cipherText: string,
  keys: CryptoKey[]
): Promise<string | null> {
  if (
    !roomId ||
    !Array.isArray(keys) ||
    keys.length === 0 ||
    typeof cipherText !== 'string' ||
    !cipherText.startsWith(E2EE_TEXT_PREFIX)
  ) {
    return null;
  }
  const rest = cipherText.slice(E2EE_TEXT_PREFIX.length);
  const sep = rest.indexOf(':');
  if (sep <= 0) return null;
  let iv: Uint8Array;
  let ct: Uint8Array;
  try {
    iv = base64UrlToBytesLocal(rest.slice(0, sep));
    ct = base64UrlToBytesLocal(rest.slice(sep + 1));
  } catch {
    return null;
  }
  const aad = new TextEncoder().encode(roomId);
  for (const key of keys) {
    if (!key) continue;
    try {
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource },
        key,
        ct as BufferSource
      );
      return new TextDecoder().decode(plainBuf);
    } catch {}
  }
  return null;
}
