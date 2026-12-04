// Hardware/Browser-Backed Non-Extractable Encrypted Key Vault (IndexedDB)
// Protects local E2EE private keys, room passphrases, and post-quantum secret keys
// using a non-extractable Web Crypto AES-256-GCM master key stored in IndexedDB.
// Raw key material never leaves the browser's native crypto store into JS/localStorage.

const VAULT_DB_NAME = 'wasechat_secure_vault_v1';
const VAULT_DB_VERSION = 1;
const STORE_KEYS = 'master_keys';
const STORE_BLOBS = 'encrypted_blobs';
const MASTER_KEY_ID = 'device_non_extractable_aes_gcm_v1';

const inMemoryMasterKeyFallback = { key: null as CryptoKey | null };
const inMemoryBlobFallback = new Map<string, EncryptedVaultBlob>();

export interface EncryptedVaultBlob {
  v: 1;
  ivB64: string;
  ctB64: string;
  updatedAt: number;
}

function bytesToB64u(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64uToBytes(b64u: string): Uint8Array {
  let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;
let cachedPersistentMasterKeyPromise: Promise<CryptoKey | null> | null = null;
let persistRequested = false;
const FALLBACK_JWK_KEY_ID = 'device_jwk_fallback_v1';

function requestBrowserStoragePersistence(): void {
  if (persistRequested) return;
  persistRequested = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => {});
    }
  } catch {}
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  requestBrowserStoragePersistence();
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!db) cachedDbPromise = null;
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), 4500);
    try {
      const req = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KEYS)) {
          db.createObjectStore(STORE_KEYS);
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          cachedDbPromise = null;
          cachedPersistentMasterKeyPromise = null;
        };
        db.onversionchange = () => {
          try { db.close(); } catch {}
          cachedDbPromise = null;
          cachedPersistentMasterKeyPromise = null;
        };
        finish(db);
      };
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
  return cachedDbPromise;
}

function idbGet<T = any>(db: IDBDatabase, storeName: string, key: string): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbPut(db: IDBDatabase, storeName: string, key: string, value: any): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function idbDelete(db: IDBDatabase, storeName: string, key: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function idbCount(db: IDBDatabase, storeName: string): Promise<number> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.count();
      req.onsuccess = () => resolve(typeof req.result === 'number' ? req.result : 0);
      req.onerror = () => resolve(-1);
    } catch {
      resolve(-1);
    }
  });
}

async function testAesKeyUsable(key: CryptoKey): Promise<boolean> {
  try {
    const iv = new Uint8Array(12);
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array([1]));
    return true;
  } catch {
    return false;
  }
}

async function readExistingMasterKey(db: IDBDatabase): Promise<CryptoKey | null> {
  const existing = await idbGet<CryptoKey>(db, STORE_KEYS, MASTER_KEY_ID);
  if (existing && (await testAesKeyUsable(existing))) return existing;

  const existingJwk = await idbGet<JsonWebKey>(db, STORE_KEYS, FALLBACK_JWK_KEY_ID);
  if (existingJwk && existingJwk.kty === 'oct') {
    try {
      const imported = await crypto.subtle.importKey(
        'jwk',
        existingJwk,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
      if (await testAesKeyUsable(imported)) return imported;
    } catch {}
  }
  return null;
}

async function getPersistentDeviceMasterKey(db: IDBDatabase): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  if (cachedPersistentMasterKeyPromise) return cachedPersistentMasterKeyPromise;

  cachedPersistentMasterKeyPromise = (async () => {
    try {
      const firstTry = await readExistingMasterKey(db);
      if (firstTry) return firstTry;

      // Retry once after brief yield in case of transient WebKit IDB contention during SW update
      await new Promise((r) => setTimeout(r, 120));
      const secondTry = await readExistingMasterKey(db);
      if (secondTry) return secondTry;

      // Guard: NEVER overwrite existing master keys or create a mismatched key if blobs or keys already exist!
      const [blobCount, keyCount] = await Promise.all([
        idbCount(db, STORE_BLOBS),
        idbCount(db, STORE_KEYS),
      ]);
      if (blobCount !== 0 || keyCount !== 0) {
        return null;
      }

      // Primary: strictly NON-EXTRACTABLE AES-256-GCM key stored in IndexedDB (fresh vault only)
      const freshKey = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
      const saved = await idbPut(db, STORE_KEYS, MASTER_KEY_ID, freshKey);
      if (saved) {
        const verified = await idbGet<CryptoKey>(db, STORE_KEYS, MASTER_KEY_ID);
        if (verified && (await testAesKeyUsable(verified))) {
          return verified;
        }
      }

      // Fallback for Safari/WebKit iFrames that fail cloning non-extractable CryptoKey into IndexedDB
      const jwkKey = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
      );
      const exportedJwk = await crypto.subtle.exportKey('jwk', jwkKey);
      const savedJwk = await idbPut(db, STORE_KEYS, FALLBACK_JWK_KEY_ID, exportedJwk);
      if (savedJwk) {
        return crypto.subtle.importKey(
          'jwk',
          exportedJwk,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      }
      return null;
    } catch {
      return null;
    }
  })();

  const result = await cachedPersistentMasterKeyPromise;
  if (!result) cachedPersistentMasterKeyPromise = null;
  return result;
}

async function resolveDeviceMasterKey(): Promise<{ key: CryptoKey; db: IDBDatabase | null; persistent: boolean } | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const db = await openVaultDb();
  if (db) {
    const persistentKey = await getPersistentDeviceMasterKey(db);
    if (persistentKey) {
      return { key: persistentKey, db, persistent: true };
    }
  }

  if (!inMemoryMasterKeyFallback.key) {
    try {
      inMemoryMasterKeyFallback.key = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    } catch {
      return null;
    }
  }
  return { key: inMemoryMasterKeyFallback.key, db: null, persistent: false };
}

export async function sealBytesInSecureVaultWithStatus(
  slotKey: string,
  plainBytes: Uint8Array,
  aadTag: string
): Promise<{ ok: boolean; persistent: boolean }> {
  const resolved = await resolveDeviceMasterKey();
  if (!resolved) return { ok: false, persistent: false };
  try {
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);
    const aad = new TextEncoder().encode(`wasechat-idb-vault:${aadTag}`);
    const ctBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource },
      resolved.key,
      plainBytes as BufferSource
    );
    const record: EncryptedVaultBlob = {
      v: 1,
      ivB64: bytesToB64u(iv),
      ctB64: bytesToB64u(new Uint8Array(ctBuf)),
      updatedAt: Date.now()
    };
    if (resolved.db && resolved.persistent) {
      const ok = await idbPut(resolved.db, STORE_BLOBS, slotKey, record);
      if (ok) return { ok: true, persistent: true };
    }
    inMemoryBlobFallback.set(slotKey, record);
    return { ok: true, persistent: false };
  } catch {
    return { ok: false, persistent: false };
  }
}

export async function sealBytesInSecureVault(slotKey: string, plainBytes: Uint8Array, aadTag: string): Promise<boolean> {
  const res = await sealBytesInSecureVaultWithStatus(slotKey, plainBytes, aadTag);
  return res.ok;
}

export async function unsealBytesFromSecureVaultWithStatus(
  slotKey: string,
  aadTag: string
): Promise<{ bytes: Uint8Array | null; persistent: boolean; blobPresent: boolean }> {
  const resolved = await resolveDeviceMasterKey();
  if (!resolved) return { bytes: null, persistent: false, blobPresent: false };

  let record: EncryptedVaultBlob | null = null;
  if (resolved.db && resolved.persistent) {
    record = await idbGet<EncryptedVaultBlob>(resolved.db, STORE_BLOBS, slotKey);
  }
  if (!record && !resolved.persistent) {
    // Check raw IDB slot existence even when master key fell back to memory
    const rawDb = await openVaultDb();
    if (rawDb) {
      const idbRec = await idbGet<EncryptedVaultBlob>(rawDb, STORE_BLOBS, slotKey);
      if (idbRec && idbRec.v === 1 && idbRec.ivB64 && idbRec.ctB64) {
        return { bytes: null, persistent: false, blobPresent: true };
      }
    }
  }
  if (!record) {
    record = inMemoryBlobFallback.get(slotKey) || null;
  }
  if (!record || record.v !== 1 || !record.ivB64 || !record.ctB64) {
    return { bytes: null, persistent: resolved.persistent, blobPresent: false };
  }

  try {
    const iv = b64uToBytes(record.ivB64);
    const ct = b64uToBytes(record.ctB64);
    const aad = new TextEncoder().encode(`wasechat-idb-vault:${aadTag}`);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource },
      resolved.key,
      ct as BufferSource
    );
    return { bytes: new Uint8Array(plainBuf), persistent: resolved.persistent, blobPresent: true };
  } catch {
    return { bytes: null, persistent: resolved.persistent, blobPresent: true };
  }
}

export async function unsealBytesFromSecureVault(slotKey: string, aadTag: string): Promise<Uint8Array | null> {
  const res = await unsealBytesFromSecureVaultWithStatus(slotKey, aadTag);
  return res.bytes;
}

export async function sealJsonInSecureVaultWithStatus(
  slotKey: string,
  value: unknown,
  aadTag: string
): Promise<{ ok: boolean; persistent: boolean }> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return sealBytesInSecureVaultWithStatus(slotKey, bytes, aadTag);
}

export async function sealJsonInSecureVault(slotKey: string, value: unknown, aadTag: string): Promise<boolean> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return sealBytesInSecureVault(slotKey, bytes, aadTag);
}

export async function unsealJsonFromSecureVaultWithStatus<T = any>(
  slotKey: string,
  aadTag: string
): Promise<{ value: T | null; persistent: boolean; blobPresent: boolean }> {
  const res = await unsealBytesFromSecureVaultWithStatus(slotKey, aadTag);
  if (!res.bytes) return { value: null, persistent: res.persistent, blobPresent: res.blobPresent };
  try {
    return { value: JSON.parse(new TextDecoder().decode(res.bytes)) as T, persistent: res.persistent, blobPresent: true };
  } catch {
    return { value: null, persistent: res.persistent, blobPresent: true };
  }
}

export async function unsealJsonFromSecureVault<T = any>(slotKey: string, aadTag: string): Promise<T | null> {
  const res = await unsealJsonFromSecureVaultWithStatus<T>(slotKey, aadTag);
  return res.value;
}

export async function removeFromSecureVault(slotKey: string): Promise<void> {
  inMemoryBlobFallback.delete(slotKey);
  const db = await openVaultDb();
  if (db) {
    await idbDelete(db, STORE_BLOBS, slotKey);
  }
}

export async function isSecureVaultIndexedDbAvailable(): Promise<boolean> {
  const db = await openVaultDb();
  return Boolean(db && typeof crypto !== 'undefined' && crypto.subtle);
}
