// End-to-End Encryption (E2EE) Module for Wasechat
// Standards:
// - ECDH P-256 (Web Crypto API) for zero-round-trip DM shared secret derivation
// - HKDF-SHA-256 for per-room DM key derivation
// - PBKDF2-SHA-256 (100,000 iterations) for Private Room shared passphrase E2EE
// - AES-256-GCM authenticated encryption for message text & images

import { safeStorage } from '../storage/storage';
import {
  sealJsonInSecureVault,
  sealJsonInSecureVaultWithStatus,
  unsealJsonFromSecureVault,
  unsealJsonFromSecureVaultWithStatus,
} from './localKeyVault';

export const E2EE_TEXT_PREFIX = 'e2ee:v1:';
export const E2EE_IMAGE_PREFIX = 'e2eeimg:v1:';
const USER_KEYPAIR_STORAGE_PREFIX = 'wase_e2ee_kp_v1_';
const ROOM_KEYS_STORAGE_PREFIX = 'wase_e2ee_room_keys_v1_';
const PEER_PUB_HISTORY_PREFIX = 'wase_e2ee_peer_pub_hist_v1_';
const IDB_USER_KEYPAIR_PREFIX = 'e2ee_kp:';
const IDB_KEYPAIR_HISTORY_PREFIX = 'e2ee_kp_hist:';
const IDB_ROOM_KEYS_PREFIX = 'e2ee_rooms:';

const memoryKeyPairCache = new Map<string, StoredE2eeKeyPair>();
const memoryKeyPairHistoryCache = new Map<string, StoredE2eeKeyPair[]>();
const memoryRoomKeysCache = new Map<string, Record<string, string>>();

export interface StoredE2eeKeyPair {
  v: 1;
  userId: string;
  pubB64: string;
  pubJwk: JsonWebKey;
  privJwk: JsonWebKey;
  createdAt: number;
  ephemeral?: boolean;
  vaultUnsealFailed?: boolean;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isE2eeSupported(): boolean {
  return typeof crypto !== 'undefined' && Boolean(crypto.subtle) && typeof crypto.getRandomValues === 'function';
}

export function isE2eeText(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(E2EE_TEXT_PREFIX);
}

export function isE2eeImage(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(E2EE_IMAGE_PREFIX);
}

function normalizeValidPubKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  // Raw uncompressed P-256 public key is 65 bytes => 87 base64url chars
  if (!/^[A-Za-z0-9_\-]{60,120}$/.test(trimmed)) return '';
  return trimmed;
}

export function extractUserE2eePubKey(userRecord: any): string {
  return (
    normalizeValidPubKey(userRecord?.pushSubscription?.e2eePubKey) ||
    normalizeValidPubKey(userRecord?.e2eePubKey) ||
    ''
  );
}

export function extractUserE2eePubKeyList(userRecord: any): string[] {
  const candidates: unknown[] = [
    userRecord?.pushSubscription?.e2eePubKey,
    userRecord?.e2eePubKey,
    ...(Array.isArray(userRecord?.pushSubscription?.e2eePubHistory)
      ? userRecord.pushSubscription.e2eePubHistory
      : []),
    ...(Array.isArray(userRecord?.e2eePubHistory) ? userRecord.e2eePubHistory : []),
  ];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const valid = normalizeValidPubKey(item);
    if (valid && !seen.has(valid)) {
      seen.add(valid);
      result.push(valid);
    }
  }
  return result.slice(0, 8);
}

export function loadPeerObservedPubKeys(myUserId: string, peerId: string): string[] {
  if (!myUserId || !peerId) return [];
  try {
    const raw = safeStorage.getItem(`${PEER_PUB_HISTORY_PREFIX}${myUserId}:${peerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      const valid = normalizeValidPubKey(item);
      if (valid && !seen.has(valid)) {
        seen.add(valid);
        out.push(valid);
      }
    }
    return out.slice(0, 8);
  } catch {
    return [];
  }
}

export function recordPeerObservedPubKey(
  myUserId: string,
  peerId: string,
  pubKeys: string | string[]
): string[] {
  if (!myUserId || !peerId) return [];
  const incoming = Array.isArray(pubKeys) ? pubKeys : [pubKeys];
  const validIncoming = incoming.map(normalizeValidPubKey).filter(Boolean);
  const existing = loadPeerObservedPubKeys(myUserId, peerId);
  if (validIncoming.length === 0) return existing;

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const k of [...validIncoming, ...existing]) {
    if (k && !seen.has(k)) {
      seen.add(k);
      merged.push(k);
    }
  }
  const capped = merged.slice(0, 8);
  const unchanged =
    capped.length === existing.length && capped.every((val, idx) => val === existing[idx]);
  if (!unchanged) {
    try {
      safeStorage.setItem(`${PEER_PUB_HISTORY_PREFIX}${myUserId}:${peerId}`, JSON.stringify(capped));
    } catch {}
  }
  return capped;
}

export async function recordUserE2eeKeyPairHistory(
  userId: string,
  kp: StoredE2eeKeyPair | null | undefined
): Promise<StoredE2eeKeyPair[]> {
  if (!userId || !kp?.pubB64 || !kp?.privJwk || !kp?.pubJwk) {
    return memoryKeyPairHistoryCache.get(userId) || [];
  }
  const cleanKp: StoredE2eeKeyPair = {
    v: 1,
    userId: kp.userId || userId,
    pubB64: kp.pubB64,
    pubJwk: kp.pubJwk,
    privJwk: kp.privJwk,
    createdAt: kp.createdAt || Date.now(),
  };
  const idbSlot = `${IDB_KEYPAIR_HISTORY_PREFIX}${userId}`;
  let list = memoryKeyPairHistoryCache.get(userId);
  if (!list) {
    try {
      const sealed = await unsealJsonFromSecureVaultWithStatus<StoredE2eeKeyPair[]>(idbSlot, `kp_hist:${userId}`);
      list = Array.isArray(sealed.value) ? sealed.value : [];
    } catch {
      list = [];
    }
  }
  const deduped = [
    cleanKp,
    ...list.filter((item) => item && item.pubB64 && item.pubB64 !== cleanKp.pubB64 && item.privJwk && item.pubJwk),
  ].slice(0, 8);
  memoryKeyPairHistoryCache.set(userId, deduped);
  if (!kp.ephemeral) {
    void sealJsonInSecureVaultWithStatus(idbSlot, deduped, `kp_hist:${userId}`);
  }
  return deduped;
}

export async function getUserE2eeKeyPairHistory(userId: string): Promise<StoredE2eeKeyPair[]> {
  if (!userId) return [];
  let list = memoryKeyPairHistoryCache.get(userId);
  let idbPersistent = true;
  if (!list) {
    try {
      const sealed = await unsealJsonFromSecureVaultWithStatus<StoredE2eeKeyPair[]>(
        `${IDB_KEYPAIR_HISTORY_PREFIX}${userId}`,
        `kp_hist:${userId}`
      );
      idbPersistent = sealed.persistent;
      list = Array.isArray(sealed.value)
        ? sealed.value.filter((item) => item && item.pubB64 && item.privJwk && item.pubJwk)
        : [];
    } catch {
      idbPersistent = false;
      list = [];
    }
    if (idbPersistent || list.length > 0) {
      memoryKeyPairHistoryCache.set(userId, list);
    }
  }
  const active = memoryKeyPairCache.get(userId);
  if (active && active.pubB64 && !list.some((x) => x.pubB64 === active.pubB64)) {
    const cleanActive: StoredE2eeKeyPair = {
      v: 1,
      userId: active.userId || userId,
      pubB64: active.pubB64,
      pubJwk: active.pubJwk,
      privJwk: active.privJwk,
      createdAt: active.createdAt || Date.now(),
    };
    list = [cleanActive, ...list].slice(0, 8);
    if (idbPersistent) {
      memoryKeyPairHistoryCache.set(userId, list);
    }
  }
  return list;
}

export async function getOrCreateUserE2eeKeyPair(userId: string): Promise<StoredE2eeKeyPair | null> {
  if (!userId || !isE2eeSupported()) return null;
  const memCached = memoryKeyPairCache.get(userId);
  if (memCached?.pubB64 && memCached?.privJwk && memCached?.pubJwk && !memCached.ephemeral) {
    return memCached;
  }

  const idbSlot = `${IDB_USER_KEYPAIR_PREFIX}${userId}`;
  const storageKey = USER_KEYPAIR_STORAGE_PREFIX + userId;
  let idbAvailable = false;
  let blobExistsUnsealed = false;

  // 1. Check encrypted IndexedDB vault first (retry once if blob exists but failed transiently)
  try {
    let sealedRes = await unsealJsonFromSecureVaultWithStatus<StoredE2eeKeyPair>(idbSlot, userId);
    if (sealedRes.blobPresent && !sealedRes.value) {
      await new Promise((r) => setTimeout(r, 200));
      sealedRes = await unsealJsonFromSecureVaultWithStatus<StoredE2eeKeyPair>(idbSlot, userId);
    }
    idbAvailable = sealedRes.persistent;
    blobExistsUnsealed = sealedRes.blobPresent && !sealedRes.value;
    const sealed = sealedRes.value;
    if (sealed && sealed.v === 1 && sealed.pubB64 && sealed.privJwk && sealed.pubJwk) {
      const cleanSealed: StoredE2eeKeyPair = {
        v: 1,
        userId: sealed.userId || userId,
        pubB64: sealed.pubB64,
        pubJwk: sealed.pubJwk,
        privJwk: sealed.privJwk,
        createdAt: sealed.createdAt || Date.now(),
      };
      memoryKeyPairCache.set(userId, cleanSealed);
      void recordUserE2eeKeyPairHistory(userId, cleanSealed);
      if (idbAvailable) {
        safeStorage.removeItem(storageKey);
      }
      return cleanSealed;
    }
  } catch {}

  // 2. Migrate any legacy plaintext localStorage keypair into encrypted IndexedDB vault and scrub localStorage once persisted
  try {
    const saved = safeStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved) as StoredE2eeKeyPair;
      if (parsed && parsed.v === 1 && parsed.pubB64 && parsed.privJwk && parsed.pubJwk) {
        const sealRes = blobExistsUnsealed
          ? { ok: false, persistent: false }
          : await sealJsonInSecureVaultWithStatus(idbSlot, parsed, userId);
        const migrated: StoredE2eeKeyPair = {
          ...parsed,
          ...(sealRes.persistent ? {} : { ephemeral: false }),
        };
        memoryKeyPairCache.set(userId, migrated);
        await recordUserE2eeKeyPairHistory(userId, migrated);
        if (sealRes.persistent) {
          safeStorage.removeItem(storageKey);
        }
        return migrated;
      }
    }
  } catch {}

  // If we already created an ephemeral in-memory keypair earlier while IDB was still unreachable,
  // either promote it cleanly now that IDB is open (only if no unsealed blob exists), or reuse it.
  if (memCached?.pubB64 && memCached?.privJwk && memCached?.pubJwk && memCached.ephemeral) {
    if (idbAvailable && !blobExistsUnsealed) {
      const promoted: StoredE2eeKeyPair = {
        v: 1,
        userId: memCached.userId || userId,
        pubB64: memCached.pubB64,
        pubJwk: memCached.pubJwk,
        privJwk: memCached.privJwk,
        createdAt: memCached.createdAt || Date.now(),
      };
      const sealRes = await sealJsonInSecureVaultWithStatus(idbSlot, promoted, userId);
      if (sealRes.persistent) {
        memoryKeyPairCache.set(userId, promoted);
        await recordUserE2eeKeyPairHistory(userId, promoted);
        return promoted;
      }
    }
    return memCached;
  }

  // 3. Generate fresh ECDH P-256 keypair; if an unsealed blob exists in IDB, keep in memory only so disk is not clobbered
  try {
    const kp = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    );
    const [rawPub, pubJwk, privJwk] = await Promise.all([
      crypto.subtle.exportKey('raw', kp.publicKey),
      crypto.subtle.exportKey('jwk', kp.publicKey),
      crypto.subtle.exportKey('jwk', kp.privateKey),
    ]);
    const baseRecord: StoredE2eeKeyPair = {
      v: 1,
      userId,
      pubB64: bytesToBase64Url(new Uint8Array(rawPub)),
      pubJwk,
      privJwk,
      createdAt: Date.now(),
    };
    if (blobExistsUnsealed) {
      const ephemeralRecord: StoredE2eeKeyPair = {
        ...baseRecord,
        ephemeral: true,
        vaultUnsealFailed: true,
      };
      memoryKeyPairCache.set(userId, ephemeralRecord);
      return ephemeralRecord;
    }
    const sealRes = await sealJsonInSecureVaultWithStatus(idbSlot, baseRecord, userId);
    const record: StoredE2eeKeyPair = sealRes.persistent
      ? baseRecord
      : { ...baseRecord, ephemeral: true };
    memoryKeyPairCache.set(userId, record);
    if (sealRes.persistent) {
      await recordUserE2eeKeyPairHistory(userId, record);
      safeStorage.removeItem(storageKey);
    }
    return record;
  } catch (err) {
    console.warn('Failed to generate E2EE keypair:', err);
    return null;
  }
}

export function exportUserE2eeBackup(userId: string): string | null {
  if (!userId) return null;
  try {
    let parsed: StoredE2eeKeyPair | null = memoryKeyPairCache.get(userId) || null;
    if (!parsed) {
      const saved = safeStorage.getItem(USER_KEYPAIR_STORAGE_PREFIX + userId);
      if (saved) parsed = JSON.parse(saved) as StoredE2eeKeyPair;
    }
    if (!parsed?.privJwk || !parsed?.pubB64) return null;
    const payload = JSON.stringify({
      v: 1,
      u: userId,
      pubB64: parsed.pubB64,
      pubJwk: parsed.pubJwk,
      privJwk: parsed.privJwk,
    });
    return 'WASEE2EE1:' + bytesToBase64Url(new TextEncoder().encode(payload));
  } catch {
    return null;
  }
}

export async function importUserE2eeBackup(
  userId: string,
  backupCode: string
): Promise<{ ok: boolean; pubB64?: string; error?: string }> {
  if (!userId || !isE2eeSupported()) {
    return { ok: false, error: 'このブラウザはE2EEに対応していません' };
  }
  const trimmed = (backupCode || '').trim();
  if (!trimmed.startsWith('WASEE2EE1:')) {
    return { ok: false, error: 'バックアップコードの形式が正しくありません' };
  }
  try {
    const jsonStr = new TextDecoder().decode(base64UrlToBytes(trimmed.slice('WASEE2EE1:'.length)));
    const parsed = JSON.parse(jsonStr);
    if (!parsed || parsed.v !== 1 || !parsed.privJwk || !parsed.pubJwk || !parsed.pubB64) {
      return { ok: false, error: 'バックアップデータが破損しています' };
    }
    // Verify private key can be imported cleanly
    await crypto.subtle.importKey(
      'jwk',
      parsed.privJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
    const record: StoredE2eeKeyPair = {
      v: 1,
      userId,
      pubB64: String(parsed.pubB64),
      pubJwk: parsed.pubJwk,
      privJwk: parsed.privJwk,
      createdAt: Date.now(),
    };
    memoryKeyPairCache.set(userId, record);
    await sealJsonInSecureVault(`${IDB_USER_KEYPAIR_PREFIX}${userId}`, record, userId);
    await recordUserE2eeKeyPairHistory(userId, record);
    safeStorage.removeItem(USER_KEYPAIR_STORAGE_PREFIX + userId);
    derivedKeyCache.clear();
    decryptResultCache.clear();
    return { ok: true, pubB64: record.pubB64 };
  } catch {
    return { ok: false, error: 'バックアップコードの読み込みに失敗しました' };
  }
}

// Per-room private E2EE passphrases protected in IndexedDB encrypted vault + memory cache
export async function hydratePrivateRoomE2eeKeys(userId: string): Promise<Record<string, string>> {
  if (!userId) return {};
  const idbSlot = `${IDB_ROOM_KEYS_PREFIX}${userId}`;
  const legacyKey = ROOM_KEYS_STORAGE_PREFIX + userId;
  let merged: Record<string, string> = {};

  try {
    const sealed = await unsealJsonFromSecureVault<Record<string, string>>(idbSlot, `rooms:${userId}`);
    if (sealed && typeof sealed === 'object') {
      merged = { ...sealed };
    }
  } catch {}

  try {
    const legacyRaw = safeStorage.getItem(legacyKey);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (legacyParsed && typeof legacyParsed === 'object') {
        merged = { ...legacyParsed, ...merged };
        await sealJsonInSecureVault(idbSlot, merged, `rooms:${userId}`);
      }
      safeStorage.removeItem(legacyKey);
    }
  } catch {}

  memoryRoomKeysCache.set(userId, merged);
  return { ...merged };
}

export function loadPrivateRoomE2eeKeys(userId: string): Record<string, string> {
  if (!userId) return {};
  const cached = memoryRoomKeysCache.get(userId);
  if (cached) return { ...cached };
  try {
    const raw = safeStorage.getItem(ROOM_KEYS_STORAGE_PREFIX + userId);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      memoryRoomKeysCache.set(userId, parsed);
      return { ...parsed };
    }
    return {};
  } catch {
    return {};
  }
}

export function savePrivateRoomE2eeKey(userId: string, roomId: string, secret: string | null): Record<string, string> {
  const current = loadPrivateRoomE2eeKeys(userId);
  if (!secret || !secret.trim()) {
    delete current[roomId];
  } else {
    current[roomId] = secret.trim();
  }
  memoryRoomKeysCache.set(userId, current);
  safeStorage.removeItem(ROOM_KEYS_STORAGE_PREFIX + userId);
  void sealJsonInSecureVault(`${IDB_ROOM_KEYS_PREFIX}${userId}`, current, `rooms:${userId}`);
  return { ...current };
}

export function generateRandomRoomPassphrase(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const raw = bytesToBase64Url(bytes).replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

// In-memory cache of derived CryptoKeys so message decrypt is instantaneous
const derivedKeyCache = new Map<string, CryptoKey>();

export async function deriveDmAesKey(
  myKeyPair: StoredE2eeKeyPair,
  peerPubB64: string,
  roomId: string
): Promise<CryptoKey | null> {
  if (!myKeyPair?.privJwk || !peerPubB64 || !roomId || !isE2eeSupported()) return null;
  const cacheKey = `dm:${myKeyPair.pubB64}:${peerPubB64}:${roomId}`;
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  try {
    const [privKey, peerPubKey] = await Promise.all([
      crypto.subtle.importKey(
        'jwk',
        myKeyPair.privJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveBits']
      ),
      crypto.subtle.importKey(
        'raw',
        base64UrlToBytes(peerPubB64) as BufferSource,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        []
      ),
    ]);

    const sharedBits = await crypto.subtle.deriveBits(
      { name: 'ECDH', public: peerPubKey },
      privKey,
      256
    );
    const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new TextEncoder().encode(`wasechat-dm-salt:${roomId}`) as BufferSource,
        info: new TextEncoder().encode('wasechat-e2ee-dm-v1') as BufferSource,
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    derivedKeyCache.set(cacheKey, aesKey);
    return aesKey;
  } catch (err) {
    console.warn('DM E2EE key derivation failed:', err);
    return null;
  }
}

export async function derivePrivateRoomAesKey(roomId: string, passphrase: string): Promise<CryptoKey | null> {
  if (!roomId || !passphrase?.trim() || !isE2eeSupported()) return null;
  const cleanPass = passphrase.trim();
  const cacheKey = `pri:${roomId}:${cleanPass}`;
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  try {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(cleanPass) as BufferSource,
      'PBKDF2',
      false,
      ['deriveKey']
    );
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: new TextEncoder().encode(`wasechat-pri-e2ee-v1:${roomId}`) as BufferSource,
        iterations: 100000,
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    derivedKeyCache.set(cacheKey, aesKey);
    return aesKey;
  } catch (err) {
    console.warn('Private room E2EE key derivation failed:', err);
    return null;
  }
}

export async function encryptE2eeText(aesKey: CryptoKey, plaintext: string, roomId: string): Promise<string> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const aad = new TextEncoder().encode(roomId);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource },
    aesKey,
    new TextEncoder().encode(plaintext) as BufferSource
  );
  return `${E2EE_TEXT_PREFIX}${bytesToBase64Url(iv)}:${bytesToBase64Url(new Uint8Array(cipherBuf))}`;
}

export async function decryptE2eeText(aesKey: CryptoKey, payload: string, roomId: string): Promise<string | null> {
  if (!isE2eeText(payload)) return payload;
  try {
    const rest = payload.slice(E2EE_TEXT_PREFIX.length);
    const sep = rest.indexOf(':');
    if (sep <= 0) return null;
    const iv = base64UrlToBytes(rest.slice(0, sep));
    const ct = base64UrlToBytes(rest.slice(sep + 1));
    const aad = new TextEncoder().encode(roomId);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource },
      aesKey,
      ct as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

export async function encryptE2eeImage(aesKey: CryptoKey, dataUrl: string, roomId: string): Promise<string> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const aad = new TextEncoder().encode(`img:${roomId}`);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource },
    aesKey,
    new TextEncoder().encode(dataUrl) as BufferSource
  );
  return `${E2EE_IMAGE_PREFIX}${bytesToBase64Url(iv)}:${bytesToBase64Url(new Uint8Array(cipherBuf))}`;
}

export async function decryptE2eeImage(aesKey: CryptoKey, payload: string, roomId: string): Promise<string | null> {
  if (!isE2eeImage(payload)) return payload;
  try {
    const rest = payload.slice(E2EE_IMAGE_PREFIX.length);
    const sep = rest.indexOf(':');
    if (sep <= 0) return null;
    const iv = base64UrlToBytes(rest.slice(0, sep));
    const ct = base64UrlToBytes(rest.slice(sep + 1));
    const aad = new TextEncoder().encode(`img:${roomId}`);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource },
      aesKey,
      ct as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

// 12-digit Safety Number (fingerprint) for verifying identity out-of-band
export async function computeSafetyFingerprint(
  pubKeyA: string,
  pubKeyB: string,
  roomId: string
): Promise<string> {
  if (!pubKeyA || !pubKeyB || !isE2eeSupported()) return '';
  try {
    const sorted = [pubKeyA, pubKeyB].sort().join('|');
    const digest = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${roomId}|${sorted}`) as BufferSource)
    );
    let digits = '';
    for (let i = 0; i < 6; i++) {
      const val = ((digest[i * 2] << 8) | digest[i * 2 + 1]) % 100;
      digits += String(val).padStart(2, '0');
    }
    return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`;
  } catch {
    return '';
  }
}

// Personal zero-knowledge AES-256-GCM key derived from user's own private key (for Bookmarks & private notes)
export async function derivePersonalAesKey(myKeyPair: StoredE2eeKeyPair | null): Promise<CryptoKey | null> {
  if (!myKeyPair?.privJwk?.d || !isE2eeSupported()) return null;
  const cacheKey = `personal:${myKeyPair.pubB64}`;
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  try {
    const ikm = new TextEncoder().encode(`wasechat-personal-e2ee:${myKeyPair.privJwk.d}:${myKeyPair.userId}`);
    const hkdfKey = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveKey']);
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new TextEncoder().encode(`wasechat-personal-salt:${myKeyPair.userId}`) as BufferSource,
        info: new TextEncoder().encode('wasechat-personal-vault-v1') as BufferSource,
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    derivedKeyCache.set(cacheKey, aesKey);
    return aesKey;
  } catch (err) {
    console.warn('Personal E2EE key derivation failed:', err);
    return null;
  }
}

// Scope-isolated AES-256-GCM key for shared/public collections (public rooms, timeline, replies, stories, blogs)
export async function deriveSharedScopeAesKey(scope: string): Promise<CryptoKey | null> {
  if (!scope || !isE2eeSupported()) return null;
  const cacheKey = `scope:${scope}`;
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  try {
    const ikm = new TextEncoder().encode(`wasechat-e2ee-scope-v1:${scope}:c_68da442d1d346823_migration_html-842`);
    const hkdfKey = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveKey']);
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new TextEncoder().encode(`wasechat-scope-salt:${scope}`) as BufferSource,
        info: new TextEncoder().encode('wasechat-scope-aes256gcm-v1') as BufferSource,
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    derivedKeyCache.set(cacheKey, aesKey);
    return aesKey;
  } catch (err) {
    console.warn('Shared scope E2EE key derivation failed:', err);
    return null;
  }
}

// Encrypt text while strictly respecting Firestore maxLength rules
export async function encryptTextWithinLimit(
  aesKey: CryptoKey | null,
  plaintext: string,
  aad: string,
  maxLen: number,
  opts?: { failClosed?: boolean }
): Promise<{ value: string; encrypted: boolean }> {
  const alreadyEncrypted = plaintext.startsWith(E2EE_TEXT_PREFIX);
  if (!plaintext) {
    return { value: '', encrypted: false };
  }
  if (alreadyEncrypted) {
    return { value: plaintext, encrypted: true };
  }
  if (!aesKey) {
    if (opts?.failClosed) {
      throw new Error('E2EE暗号鍵が準備されていないため送信を中止しました');
    }
    return { value: plaintext.slice(0, maxLen), encrypted: false };
  }
  try {
    let candidate = plaintext;
    let enc = await encryptE2eeText(aesKey, candidate, aad);
    if (opts?.failClosed) {
      while (enc.length > maxLen && candidate.length > 10) {
        candidate = candidate.slice(0, Math.floor(candidate.length * 0.8));
        enc = await encryptE2eeText(aesKey, candidate, aad);
      }
      if (enc.length > maxLen) {
        throw new Error('暗号文が文字数上限を超えたため送信を中止しました');
      }
      return { value: enc, encrypted: true };
    }
    if (enc.length <= maxLen) {
      return { value: enc, encrypted: true };
    }
    return { value: plaintext.slice(0, maxLen), encrypted: false };
  } catch (err) {
    if (opts?.failClosed) {
      throw err instanceof Error ? err : new Error('E2EE暗号化に失敗しました');
    }
    return { value: plaintext.slice(0, maxLen), encrypted: false };
  }
}

export async function encryptImageWithinLimit(
  aesKey: CryptoKey | null,
  dataUrl: string | null | undefined,
  aad: string,
  maxLen: number,
  opts?: { failClosed?: boolean }
): Promise<{ value: string | null; encrypted: boolean }> {
  if (!dataUrl) return { value: null, encrypted: false };
  const alreadyEncrypted = dataUrl.startsWith(E2EE_IMAGE_PREFIX);
  if (alreadyEncrypted) {
    return { value: dataUrl, encrypted: true };
  }
  if (!aesKey) {
    if (opts?.failClosed) {
      throw new Error('E2EE暗号鍵が準備されていないため画像の暗号化を中止しました');
    }
    return { value: dataUrl.length <= maxLen ? dataUrl : null, encrypted: false };
  }
  try {
    const enc = await encryptE2eeImage(aesKey, dataUrl, aad);
    if (enc.length <= maxLen) {
      return { value: enc, encrypted: true };
    }
    if (opts?.failClosed) {
      return { value: null, encrypted: false };
    }
    return { value: dataUrl.length <= maxLen ? dataUrl : null, encrypted: false };
  } catch (err) {
    if (opts?.failClosed) {
      throw err instanceof Error ? err : new Error('E2EE画像暗号化に失敗しました');
    }
    return { value: dataUrl.length <= maxLen ? dataUrl : null, encrypted: false };
  }
}

const decryptResultCache = new Map<string, Record<string, any>>();

export function clearE2eeRuntimeCaches(): void {
  derivedKeyCache.clear();
  decryptResultCache.clear();
}

export async function decryptRecordFields<T extends Record<string, any>>(
  aesKey: CryptoKey | null,
  item: T,
  textFields: string[],
  imgFields: string[],
  aad: string
): Promise<T> {
  if (!item || !aesKey) return item;
  const textSig = textFields
    .map((f) => `${f}:${typeof item[f] === 'string' ? `${item[f].slice(0, 48)}:${item[f].length}` : ''}`)
    .join('|');
  const imgSig = imgFields
    .map((f) => `${f}:${typeof item[f] === 'string' ? `${item[f].slice(0, 48)}:${item[f].length}` : ''}`)
    .join('|');
  const cacheKey = `${aad}|${item.id || ''}|${textSig}|${imgSig}`;
  const cached = decryptResultCache.get(cacheKey);
  if (cached) {
    return { ...item, ...cached };
  }

  let changed = false;
  const patch: Record<string, any> = {};
  const copy: any = { ...item };

  for (const field of textFields) {
    const val = copy[field];
    if (isE2eeText(val)) {
      const dec = await decryptE2eeText(aesKey, val, aad);
      if (dec !== null) {
        copy[field] = dec;
        patch[field] = dec;
        changed = true;
      }
    }
  }
  for (const field of imgFields) {
    const val = copy[field];
    if (isE2eeImage(val)) {
      const dec = await decryptE2eeImage(aesKey, val, aad);
      if (dec !== null) {
        copy[field] = dec;
        patch[field] = dec;
        changed = true;
      }
    }
  }
  if (changed) {
    if (decryptResultCache.size > 400) {
      const firstKey = decryptResultCache.keys().next().value;
      if (firstKey !== undefined) decryptResultCache.delete(firstKey);
    }
    decryptResultCache.set(cacheKey, patch);
  }
  return changed ? (copy as T) : item;
}

// ============================================================================
// Zero-Knowledge Encrypted Cloud Key Vault (Multi-Device E2EE Key Sharing)
// ============================================================================
// The user's private ECDH P-256 keypair and private room passphrases are
// wrapped client-side using PBKDF2-SHA-256 (250,000 iterations) + random salt
// + AES-256-GCM before being stored in Firestore under an owner-only rule.
// The recovery passphrase is NEVER transmitted to Firestore or any server.

export interface E2eeKeyVaultRecord {
  v: 1;
  userId: string;
  ownerUid: string;
  pubB64: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  updatedAt: number;
}

const VAULT_KDF_ITERATIONS = 250000;

export function generateRecoveryPassphrase(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let chars = '';
  for (let i = 0; i < bytes.length; i++) {
    chars += alphabet[bytes[i] % alphabet.length];
  }
  return chars.match(/.{1,4}/g)?.join('-') || chars;
}

// [LEGACY ONLY - DO NOT USE FOR ENCRYPTION]
// Previously used deterministic secret; kept solely to detect & migrate/purge legacy vaults.
export async function deriveLegacyAutoVaultPassphrase(userId: string): Promise<string> {
  const data = new TextEncoder().encode(`wasechat-auto-e2ee-vault-secret-v1:${userId}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToBase64Url(new Uint8Array(digest));
}

async function deriveVaultWrappingKey(
  userId: string,
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`wasechat-e2ee-vault-v1:${userId}:${passphrase.trim()}`),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: salt as BufferSource,
      iterations,
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptKeyVaultForCloud(params: {
  userId: string;
  ownerUid: string;
  keyPair: StoredE2eeKeyPair;
  roomKeys?: Record<string, string>;
  keyPairHistory?: StoredE2eeKeyPair[];
  passphrase: string;
}): Promise<{ ok: boolean; record?: E2eeKeyVaultRecord; error?: string }> {
  const { userId, ownerUid, keyPair, roomKeys, keyPairHistory, passphrase } = params;
  if (!isE2eeSupported()) {
    return { ok: false, error: 'このブラウザはE2EE暗号化に対応していません' };
  }
  const cleanPass = (passphrase || '').trim();
  if (cleanPass.length < 8) {
    return { ok: false, error: 'バックアップ用パスフレーズは8文字以上で設定してください' };
  }
  // Enforce true zero-knowledge: strictly forbid using any code-derived deterministic passphrase
  const legacyPass = await deriveLegacyAutoVaultPassphrase(userId);
  if (cleanPass === legacyPass) {
    return { ok: false, error: '推測可能な自動パスフレーズでの暗号化は禁止されています' };
  }
  if (!userId || !ownerUid || !keyPair?.privJwk || !keyPair?.pubJwk || !keyPair?.pubB64) {
    return { ok: false, error: '暗号化する秘密鍵が見つかりません' };
  }
  try {
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    crypto.getRandomValues(salt);
    crypto.getRandomValues(iv);

    const wrappingKey = await deriveVaultWrappingKey(userId, cleanPass, salt, VAULT_KDF_ITERATIONS);
    const extraHist = Array.isArray(keyPairHistory)
      ? keyPairHistory
          .filter((h) => h && h.pubB64 && h.pubB64 !== keyPair.pubB64 && h.privJwk && h.pubJwk)
          .slice(0, 6)
      : [];

    const encryptPayload = async (withHistory: boolean) => {
      const payload = JSON.stringify({
        v: 1,
        userId,
        pubB64: keyPair.pubB64,
        pubJwk: keyPair.pubJwk,
        privJwk: keyPair.privJwk,
        roomKeys: roomKeys && typeof roomKeys === 'object' ? roomKeys : {},
        ...(withHistory && extraHist.length > 0 ? { keyPairHistory: extraHist } : {}),
      });
      const cipherBuf = await crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: iv as BufferSource,
          additionalData: new TextEncoder().encode(`e2ee-vault:${userId}`) as BufferSource,
        },
        wrappingKey,
        new TextEncoder().encode(payload)
      );
      return bytesToBase64Url(new Uint8Array(cipherBuf));
    };

    let ciphertextB64 = await encryptPayload(true);
    if (ciphertextB64.length > 11500 && extraHist.length > 0) {
      ciphertextB64 = await encryptPayload(false);
    }
    if (ciphertextB64.length > 12000) {
      return { ok: false, error: '鍵データのサイズ上限を超えました' };
    }
    const record: E2eeKeyVaultRecord = {
      v: 1,
      userId,
      ownerUid,
      pubB64: keyPair.pubB64,
      kdf: 'PBKDF2-SHA256',
      iterations: VAULT_KDF_ITERATIONS,
      saltB64: bytesToBase64Url(salt),
      ivB64: bytesToBase64Url(iv),
      ciphertextB64,
      updatedAt: Date.now(),
    };
    return { ok: true, record };
  } catch (err) {
    console.warn('Cloud key vault encryption failed:', err);
    return { ok: false, error: '秘密鍵の暗号化に失敗しました' };
  }
}

export async function decryptKeyVaultFromCloud(params: {
  userId: string;
  vault: Partial<E2eeKeyVaultRecord>;
  passphrase: string;
}): Promise<{ ok: boolean; keyPair?: StoredE2eeKeyPair; roomKeys?: Record<string, string>; error?: string }> {
  const { userId, vault, passphrase } = params;
  if (!isE2eeSupported()) {
    return { ok: false, error: 'このブラウザはE2EE暗号化に対応していません' };
  }
  const cleanPass = (passphrase || '').trim();
  if (!cleanPass) {
    return { ok: false, error: 'バックアップ用パスフレーズを入力してください' };
  }
  if (!vault || vault.v !== 1 || !vault.saltB64 || !vault.ivB64 || !vault.ciphertextB64) {
    return { ok: false, error: 'クラウド上の鍵データが不正です' };
  }
  const iterations = Number(vault.iterations || VAULT_KDF_ITERATIONS);
  if (!Number.isFinite(iterations) || iterations < 100000 || iterations > 1000000) {
    return { ok: false, error: '鍵導出パラメータが不正です' };
  }
  try {
    const salt = base64UrlToBytes(vault.saltB64);
    const iv = base64UrlToBytes(vault.ivB64);
    const ciphertext = base64UrlToBytes(vault.ciphertextB64);
    const wrappingKey = await deriveVaultWrappingKey(userId, cleanPass, salt, iterations);
    const plainBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: new TextEncoder().encode(`e2ee-vault:${userId}`) as BufferSource,
      },
      wrappingKey,
      ciphertext as BufferSource
    );
    const parsed = JSON.parse(new TextDecoder().decode(plainBuf));
    if (!parsed || parsed.v !== 1 || !parsed.privJwk || !parsed.pubJwk || !parsed.pubB64) {
      return { ok: false, error: '復号された鍵データが破損しています' };
    }
    await crypto.subtle.importKey(
      'jwk',
      parsed.privJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
    const keyPair: StoredE2eeKeyPair = {
      v: 1,
      userId,
      pubB64: String(parsed.pubB64),
      pubJwk: parsed.pubJwk,
      privJwk: parsed.privJwk,
      createdAt: Date.now(),
    };
    memoryKeyPairCache.set(userId, keyPair);
    await sealJsonInSecureVault(`${IDB_USER_KEYPAIR_PREFIX}${userId}`, keyPair, userId);
    await recordUserE2eeKeyPairHistory(userId, keyPair);

    if (Array.isArray(parsed.keyPairHistory)) {
      for (const histItem of parsed.keyPairHistory) {
        if (histItem && histItem.pubB64 && histItem.privJwk && histItem.pubJwk) {
          await recordUserE2eeKeyPairHistory(userId, histItem);
        }
      }
    }
    safeStorage.removeItem(USER_KEYPAIR_STORAGE_PREFIX + userId);

    const existingRooms = await hydratePrivateRoomE2eeKeys(userId);
    const mergedRoomKeys: Record<string, string> = {
      ...existingRooms,
      ...(parsed.roomKeys && typeof parsed.roomKeys === 'object' ? parsed.roomKeys : {}),
    };
    memoryRoomKeysCache.set(userId, mergedRoomKeys);
    await sealJsonInSecureVault(`${IDB_ROOM_KEYS_PREFIX}${userId}`, mergedRoomKeys, `rooms:${userId}`);
    safeStorage.removeItem(ROOM_KEYS_STORAGE_PREFIX + userId);

    derivedKeyCache.clear();
    decryptResultCache.clear();
    return { ok: true, keyPair, roomKeys: mergedRoomKeys };
  } catch {
    return { ok: false, error: 'パスフレーズが違うため復号できませんでした' };
  }
}
