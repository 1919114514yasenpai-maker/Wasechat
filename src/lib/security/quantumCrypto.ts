// Post-Quantum & Defense-in-Depth Cryptography Module for Wasechat
// Standards:
// - NIST FIPS 204: ML-DSA-65 (192-bit Post-Quantum Digital Signatures)
// - NIST FIPS 203 + X25519 Hybrid: ML-KEM-768 + X25519 (Harvest-Now-Decrypt-Later resistant)
// - NIST FIPS 202: SHA3-512 (256-bit Post-Quantum Grover resistance, 4096-round stretched hashing)
// - AES-256-GCM (256-bit symmetric encryption = 128-bit PQ security)

import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ml_kem768_x25519 } from '@noble/post-quantum/hybrid.js';
import { sha3_512 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { safeStorage } from '../storage/storage';
import {
  sealBytesInSecureVault,
  unsealBytesFromSecureVault,
  sealJsonInSecureVault,
  unsealJsonFromSecureVault,
  removeFromSecureVault
} from './localKeyVault';

const PQ_PASSKEY_VAULT_PREFIX = 'wase_pq_sk_v1_';
const DEVICE_SEAL_KEY = 'wase_device_seal_v1';
const HYBRID_KEM_KEY = 'wase_pq_kem_v1';
const IDB_PQ_PASSKEY_PREFIX = 'pq_sk:';
const IDB_HYBRID_KEM_SLOT = 'pq_kem:default';

let ephemeralFallbackSealKey: Uint8Array | null = null;
const cachedPqPasskeyIds = new Set<string>();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64u: string): Uint8Array {
  let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomBytes(len = 32): Uint8Array {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function generateSecureId(prefix: string): string {
  const rand = toBase64Url(randomBytes(12)).replace(/[^a-zA-Z0-9_\-]/g, '');
  return `${prefix}_${Date.now()}_${rand}`;
}

// ---------------------------------------------------------------------------
// 1. Quantum-Resistant Stretched Password & Secret Hashing (SHA3-512 x 4096)
// Output: 128 hex characters (512-bit -> 256-bit Post-Quantum security)
// Fits directly inside Firestore rule limit (64..128 chars)
// ---------------------------------------------------------------------------
export function pqHashSecret(input: string, domain = 'wasechat_pqc_v3'): string {
  if (!input) return '';
  const enc = new TextEncoder();
  let digest = sha3_512(enc.encode(`${domain}:${input.trim()}`));
  const domainBytes = enc.encode(domain);
  for (let i = 0; i < 4095; i++) {
    const buf = new Uint8Array(digest.length + domainBytes.length + 2);
    buf.set(digest, 0);
    buf.set(domainBytes, digest.length);
    buf[digest.length + domainBytes.length] = i & 0xff;
    buf[digest.length + domainBytes.length + 1] = (i >> 8) & 0xff;
    digest = sha3_512(buf);
  }
  return bytesToHex(digest);
}

export function isPqStretchedHash(str: unknown): boolean {
  return typeof str === 'string' && /^[0-9a-f]{128}$/i.test(str);
}

export function isSecureHashFormat(str: unknown): boolean {
  return typeof str === 'string' && (/^[0-9a-f]{64}$/i.test(str) || /^[0-9a-f]{128}$/i.test(str));
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

// ---------------------------------------------------------------------------
// 2. Anti-Tampering Session Seal (SHA3-512 Keyed MAC for localStorage)
// Prevents casual DevTools tampering of `wase_login_user`
// ---------------------------------------------------------------------------
function getOrCreateDeviceSealKey(): Uint8Array {
  try {
    const existing = safeStorage.getItem(DEVICE_SEAL_KEY);
    if (existing && /^[0-9a-f]{64,}$/i.test(existing)) {
      return hexToBytes(existing);
    }
    const fresh = randomBytes(32);
    safeStorage.setItem(DEVICE_SEAL_KEY, bytesToHex(fresh));
    return fresh;
  } catch {
    if (!ephemeralFallbackSealKey) {
      ephemeralFallbackSealKey = randomBytes(32);
    }
    return ephemeralFallbackSealKey;
  }
}

export function sealLocalJson(data: unknown): string {
  const payloadStr = JSON.stringify(data);
  const key = getOrCreateDeviceSealKey();
  const payloadBytes = new TextEncoder().encode(payloadStr);
  const macInput = new Uint8Array(key.length + payloadBytes.length);
  macInput.set(key, 0);
  macInput.set(payloadBytes, key.length);
  const mac = bytesToHex(sha3_512(macInput));
  return JSON.stringify({ v: 3, pqc: 'SHA3-512', d: data, m: mac });
}

export function unsealLocalJson<T = any>(raw: string | null): { valid: boolean; data: T | null; tampered: boolean } {
  if (!raw) return { valid: false, data: null, tampered: false };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.v === 3 && 'd' in parsed && typeof parsed.m === 'string') {
      const key = getOrCreateDeviceSealKey();
      const payloadBytes = new TextEncoder().encode(JSON.stringify(parsed.d));
      const macInput = new Uint8Array(key.length + payloadBytes.length);
      macInput.set(key, 0);
      macInput.set(payloadBytes, key.length);
      const expectedMac = bytesToHex(sha3_512(macInput));
      if (!constantTimeStringEqual(parsed.m, expectedMac)) {
        return { valid: false, data: null, tampered: true };
      }
      return { valid: true, data: parsed.d as T, tampered: false };
    }
    // Reject unsealed or unsigned JSON to prevent DevTools privilege/identity forgery
    return { valid: false, data: null, tampered: true };
  } catch {
    return { valid: false, data: null, tampered: true };
  }
}

// ---------------------------------------------------------------------------
// 3. NIST FIPS 204 ML-DSA-65 Device Keypair & Non-Extractable IndexedDB Vault
// Used for Hybrid Post-Quantum Passkeys (WebAuthn FIDO2 + ML-DSA-65)
// ---------------------------------------------------------------------------
async function getLegacyVaultAesKey(): Promise<CryptoKey> {
  const sealKey = getOrCreateDeviceSealKey();
  const keyMaterial = sha3_512(new Uint8Array([...sealKey, ...new TextEncoder().encode('wase_pq_vault_aes256')])).slice(0, 32);
  return crypto.subtle.importKey('raw', keyMaterial as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function generateAndStorePqPasskeyIdentity(credentialId: string): Promise<{
  pqPublicKey: string;
  pqAlgorithm: 'ML-DSA-65';
}> {
  const { publicKey, secretKey } = ml_dsa65.keygen();
  try {
    await sealBytesInSecureVault(`${IDB_PQ_PASSKEY_PREFIX}${credentialId}`, secretKey, `pq-sk:${credentialId}`);
    cachedPqPasskeyIds.add(credentialId);
    safeStorage.removeItem(`${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`);
  } finally {
    secretKey.fill(0);
  }

  return {
    pqPublicKey: toBase64Url(publicKey),
    pqAlgorithm: 'ML-DSA-65'
  };
}

export async function signWithPqPasskeyIdentity(credentialId: string, message: string): Promise<string | null> {
  try {
    let secretKey = await unsealBytesFromSecureVault(`${IDB_PQ_PASSKEY_PREFIX}${credentialId}`, `pq-sk:${credentialId}`);
    if (!secretKey) {
      // One-time transparent migration from legacy localStorage entry
      const legacyRaw = safeStorage.getItem(`${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`);
      if (!legacyRaw) return null;
      const parsed = JSON.parse(legacyRaw);
      const legacyAes = await getLegacyVaultAesKey();
      const iv = fromBase64Url(parsed.iv);
      const ct = fromBase64Url(parsed.ct);
      const aad = new TextEncoder().encode(`wase-pq-sk:${credentialId}`);
      secretKey = new Uint8Array(
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource }, legacyAes, ct as BufferSource)
      );
      await sealBytesInSecureVault(`${IDB_PQ_PASSKEY_PREFIX}${credentialId}`, secretKey, `pq-sk:${credentialId}`);
      safeStorage.removeItem(`${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`);
    }
    cachedPqPasskeyIds.add(credentialId);
    try {
      const sig = ml_dsa65.sign(new TextEncoder().encode(message), secretKey);
      return toBase64Url(sig);
    } finally {
      secretKey.fill(0);
    }
  } catch (e) {
    console.warn('PQ passkey signing error:', e);
    return null;
  }
}

export function removePqPasskeyIdentity(credentialId: string): void {
  cachedPqPasskeyIds.delete(credentialId);
  safeStorage.removeItem(`${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`);
  void removeFromSecureVault(`${IDB_PQ_PASSKEY_PREFIX}${credentialId}`);
}

export function hasLocalPqPasskeyIdentity(credentialId: string): boolean {
  return cachedPqPasskeyIds.has(credentialId) || Boolean(safeStorage.getItem(`${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`));
}

// ---------------------------------------------------------------------------
// 4. Hybrid Post-Quantum KEM (ML-KEM-768 + X25519) + AES-256-GCM Envelope
// Harvest-Now-Decrypt-Later resistant encryption for local/E2EE secrets
// ---------------------------------------------------------------------------
export async function getOrCreateHybridKemKeypair(): Promise<{ publicKey: string; algorithm: 'ML-KEM-768+X25519' }> {
  const existingSecure = await unsealJsonFromSecureVault<{ pk: string; skB64: string }>(IDB_HYBRID_KEM_SLOT, 'hybrid-kem');
  if (existingSecure?.pk && existingSecure?.skB64) {
    return { publicKey: existingSecure.pk, algorithm: 'ML-KEM-768+X25519' };
  }

  const legacyRaw = safeStorage.getItem(HYBRID_KEM_KEY);
  if (legacyRaw) {
    try {
      const parsed = JSON.parse(legacyRaw);
      if (parsed.pk && parsed.iv && parsed.ct) {
        const legacyAes = await getLegacyVaultAesKey();
        const skBytes = new Uint8Array(
          await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: fromBase64Url(parsed.iv) as BufferSource },
            legacyAes,
            fromBase64Url(parsed.ct) as BufferSource
          )
        );
        try {
          await sealJsonInSecureVault(IDB_HYBRID_KEM_SLOT, { pk: parsed.pk, skB64: toBase64Url(skBytes) }, 'hybrid-kem');
          safeStorage.removeItem(HYBRID_KEM_KEY);
          return { publicKey: parsed.pk, algorithm: 'ML-KEM-768+X25519' };
        } finally {
          skBytes.fill(0);
        }
      }
    } catch {}
  }

  const { publicKey, secretKey } = ml_kem768_x25519.keygen();
  const pkB64 = toBase64Url(publicKey);
  try {
    await sealJsonInSecureVault(IDB_HYBRID_KEM_SLOT, { pk: pkB64, skB64: toBase64Url(secretKey) }, 'hybrid-kem');
    safeStorage.removeItem(HYBRID_KEM_KEY);
  } finally {
    secretKey.fill(0);
  }
  return { publicKey: pkB64, algorithm: 'ML-KEM-768+X25519' };
}

export async function pqHybridEncrypt(recipientPublicKeyB64: string, plaintext: string): Promise<string> {
  const pk = fromBase64Url(recipientPublicKeyB64);
  const { cipherText: kemCipherText, sharedSecret } = ml_kem768_x25519.encapsulate(pk);
  const aesRaw = sha3_512(new Uint8Array([...sharedSecret, ...new TextEncoder().encode('wase-hybrid-e2ee-v1')])).slice(0, 32);
  sharedSecret.fill(0);

  const aesKey = await crypto.subtle.importKey('raw', aesRaw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = randomBytes(12);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, aesKey, new TextEncoder().encode(plaintext) as BufferSource)
  );

  return JSON.stringify({
    v: 'pqc-hybrid-v1',
    alg: 'ML-KEM-768+X25519+AES-256-GCM',
    kemCt: toBase64Url(kemCipherText),
    iv: toBase64Url(iv),
    ct: toBase64Url(encrypted)
  });
}

export async function pqHybridDecrypt(envelopeJson: string): Promise<string> {
  const env = JSON.parse(envelopeJson);
  if (env?.v !== 'pqc-hybrid-v1') throw new Error('未対応の暗号化フォーマットです');

  let sk: Uint8Array | null = null;
  const secureEntry = await unsealJsonFromSecureVault<{ pk: string; skB64: string }>(IDB_HYBRID_KEM_SLOT, 'hybrid-kem');
  if (secureEntry?.skB64) {
    sk = fromBase64Url(secureEntry.skB64);
  } else {
    const legacyStored = safeStorage.getItem(HYBRID_KEM_KEY);
    if (!legacyStored) throw new Error('復号用の耐量子秘密鍵が見つかりません');
    const parsedKey = JSON.parse(legacyStored);
    const legacyAes = await getLegacyVaultAesKey();
    sk = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64Url(parsedKey.iv) as BufferSource },
        legacyAes,
        fromBase64Url(parsedKey.ct) as BufferSource
      )
    );
    await sealJsonInSecureVault(IDB_HYBRID_KEM_SLOT, { pk: parsedKey.pk, skB64: toBase64Url(sk) }, 'hybrid-kem');
    safeStorage.removeItem(HYBRID_KEM_KEY);
  }

  try {
    const sharedSecret = ml_kem768_x25519.decapsulate(fromBase64Url(env.kemCt), sk);
    const aesRaw = sha3_512(new Uint8Array([...sharedSecret, ...new TextEncoder().encode('wase-hybrid-e2ee-v1')])).slice(0, 32);
    sharedSecret.fill(0);
    const aesKey = await crypto.subtle.importKey('raw', aesRaw as BufferSource, { name: 'AES-GCM' }, false, ['decrypt']);
    const plainBytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64Url(env.iv) as BufferSource },
      aesKey,
      fromBase64Url(env.ct) as BufferSource
    );
    return new TextDecoder().decode(plainBytes);
  } finally {
    sk.fill(0);
  }
}

// ---------------------------------------------------------------------------
// 5. XSS, URL Spoofing & Safe Media Validation Helpers
// ---------------------------------------------------------------------------
export function sanitizeMessageText(text: unknown): string {
  if (typeof text !== 'string') return '';
  // Strip dangerous BiDi override chars (RLO/LRO spoofing) & null bytes
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '');
}

export function sanitizeSafeUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const cleaned = url.trim().replace(/[\u0000-\u0020\u007F]/g, '');
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeImageSrc(src: unknown): string | null {
  if (typeof src !== 'string') return null;
  const cleaned = src.trim();
  if (!cleaned) return null;
  // Allow safe local relative assets
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) {
    return cleaned;
  }
  // Strictly allow raster data URIs only — explicitly blocks data:image/svg+xml XSS!
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(cleaned)) {
    return cleaned;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeCssColor(color: unknown, fallback = '#7c3aed'): string {
  if (typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}
