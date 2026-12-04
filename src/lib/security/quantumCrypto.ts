// Post-Quantum & Defense-in-Depth Cryptography Module for Wasechat
// Standards:
// - NIST FIPS 204: ML-DSA-65 (192-bit Post-Quantum Digital Signatures)
// - NIST FIPS 203 + X25519 Hybrid: ML-KEM-768 + X25519 (Harvest-Now-Decrypt-Later resistant)
// - NIST FIPS 202: SHA3-512 (256-bit Post-Quantum Grover resistance, 4096-round stretched hashing)
// - AES-256-GCM (256-bit symmetric encryption = 128-bit PQ security)

import { sha3_512 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { safeStorage } from '../storage/storage';

let mlDsaPromise: Promise<typeof import('@noble/post-quantum/ml-dsa.js')> | null = null;
let hybridKemPromise: Promise<typeof import('@noble/post-quantum/hybrid.js')> | null = null;

function getMlDsa65() {
  if (!mlDsaPromise) mlDsaPromise = import('@noble/post-quantum/ml-dsa.js');
  return mlDsaPromise.then((m) => m.ml_dsa65);
}

function getHybridKem() {
  if (!hybridKemPromise) hybridKemPromise = import('@noble/post-quantum/hybrid.js');
  return hybridKemPromise.then((m) => m.ml_kem768_x25519);
}

const PQ_PASSKEY_VAULT_PREFIX = 'wase_pq_sk_v1_';
const DEVICE_SEAL_KEY = 'wase_device_seal_v1';
const HYBRID_KEM_KEY = 'wase_pq_kem_v1';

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

export function pqSaltedHashSecret(input: string, existingSaltB64?: string): string {
  if (!input) return '';
  const saltBytes = existingSaltB64 ? fromBase64Url(existingSaltB64) : randomBytes(16);
  const saltB64 = existingSaltB64 || toBase64Url(saltBytes);
  const enc = new TextEncoder();
  const domain = 'wasechat_pqc_v4';
  const inputBytes = enc.encode(`${domain}:${saltB64}:${input.trim()}`);
  let digest = sha3_512(inputBytes);
  const domainBytes = enc.encode(domain);
  for (let i = 0; i < 4095; i++) {
    const buf = new Uint8Array(digest.length + saltBytes.length + domainBytes.length + 2);
    buf.set(digest, 0);
    buf.set(saltBytes, digest.length);
    buf.set(domainBytes, digest.length + saltBytes.length);
    buf[digest.length + saltBytes.length + domainBytes.length] = i & 0xff;
    buf[digest.length + saltBytes.length + domainBytes.length + 1] = (i >> 8) & 0xff;
    digest = sha3_512(buf);
  }
  return `v4:${saltB64}:${toBase64Url(digest)}`;
}

export function verifyPqSaltedSecret(input: string, stored: string): boolean {
  if (!input || !stored || !stored.startsWith('v4:')) return false;
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const [, saltB64, hashB64] = parts;
  if (!saltB64 || !hashB64 || saltB64.length < 16 || saltB64.length > 32) return false;
  try {
    const expected = pqSaltedHashSecret(input, saltB64);
    return constantTimeStringEqual(expected, stored);
  } catch {
    return false;
  }
}

export function isPqStretchedHash(str: unknown): boolean {
  return typeof str === 'string' && (/^v4:[A-Za-z0-9\-_]{16,32}:[A-Za-z0-9\-_]{64,96}$/.test(str) || /^[0-9a-f]{128}$/i.test(str));
}

export function isSecureHashFormat(str: unknown): boolean {
  return (
    typeof str === 'string' &&
    (/^v4:[A-Za-z0-9\-_]{16,32}:[A-Za-z0-9\-_]{64,96}$/.test(str) ||
      /^[0-9a-f]{64}$/i.test(str) ||
      /^[0-9a-f]{128}$/i.test(str))
  );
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
// Prevents DevTools tampering of `wase_login_user` (isAdmin/role/coins/id)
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
    return sha3_512(new TextEncoder().encode('wasechat-ephemeral-seal-fallback'));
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
// 3. NIST FIPS 204 ML-DSA-65 Device Keypair & AES-256-GCM Encrypted Vault
// Used for Hybrid Post-Quantum Passkeys (WebAuthn FIDO2 + ML-DSA-65)
// ---------------------------------------------------------------------------
async function getVaultAesKey(): Promise<CryptoKey> {
  const sealKey = getOrCreateDeviceSealKey();
  const keyMaterial = sha3_512(new Uint8Array([...sealKey, ...new TextEncoder().encode('wase_pq_vault_aes256')])).slice(0, 32);
  return crypto.subtle.importKey('raw', keyMaterial as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function generateAndStorePqPasskeyIdentity(credentialId: string): Promise<{
  pqPublicKey: string;
  pqAlgorithm: 'ML-DSA-65';
}> {
  const ml_dsa65 = await getMlDsa65();
  const { publicKey, secretKey } = ml_dsa65.keygen();
  const aesKey = await getVaultAesKey();
  const iv = randomBytes(12);
  const aad = new TextEncoder().encode(`wase-pq-sk:${credentialId}`);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource }, aesKey, secretKey as BufferSource)
  );
  // Zero out raw secretKey in memory
  secretKey.fill(0);

  safeStorage.setItem(
    `${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`,
    JSON.stringify({
      alg: 'ML-DSA-65',
      iv: toBase64Url(iv),
      ct: toBase64Url(ciphertext)
    })
  );

  return {
    pqPublicKey: toBase64Url(publicKey),
    pqAlgorithm: 'ML-DSA-65'
  };
}

export async function signWithPqPasskeyIdentity(credentialId: string, message: string): Promise<string | null> {
  const raw = safeStorage.getItem(`${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const aesKey = await getVaultAesKey();
    const iv = fromBase64Url(parsed.iv);
    const ct = fromBase64Url(parsed.ct);
    const aad = new TextEncoder().encode(`wase-pq-sk:${credentialId}`);
    const secretKey = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource }, aesKey, ct as BufferSource)
    );
    try {
      const ml_dsa65 = await getMlDsa65();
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
  safeStorage.removeItem(`${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`);
}

export function hasLocalPqPasskeyIdentity(credentialId: string): boolean {
  return Boolean(safeStorage.getItem(`${PQ_PASSKEY_VAULT_PREFIX}${credentialId}`));
}

// ---------------------------------------------------------------------------
// 4. Hybrid Post-Quantum KEM (ML-KEM-768 + X25519) + AES-256-GCM Envelope
// Harvest-Now-Decrypt-Later resistant encryption for local/E2EE secrets
// ---------------------------------------------------------------------------
export async function getOrCreateHybridKemKeypair(): Promise<{ publicKey: string; algorithm: 'ML-KEM-768+X25519' }> {
  const existing = safeStorage.getItem(HYBRID_KEM_KEY);
  if (existing) {
    try {
      const parsed = JSON.parse(existing);
      if (parsed.pk && parsed.iv && parsed.ct) {
        return { publicKey: parsed.pk, algorithm: 'ML-KEM-768+X25519' };
      }
    } catch {}
  }

  const ml_kem768_x25519 = await getHybridKem();
  const { publicKey, secretKey } = ml_kem768_x25519.keygen();
  const aesKey = await getVaultAesKey();
  const iv = randomBytes(12);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, aesKey, secretKey as BufferSource)
  );
  secretKey.fill(0);

  const pkB64 = toBase64Url(publicKey);
  safeStorage.setItem(
    HYBRID_KEM_KEY,
    JSON.stringify({
      alg: 'ML-KEM-768+X25519',
      pk: pkB64,
      iv: toBase64Url(iv),
      ct: toBase64Url(ciphertext)
    })
  );
  return { publicKey: pkB64, algorithm: 'ML-KEM-768+X25519' };
}

export async function pqHybridEncrypt(recipientPublicKeyB64: string, plaintext: string): Promise<string> {
  const ml_kem768_x25519 = await getHybridKem();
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
  const stored = safeStorage.getItem(HYBRID_KEM_KEY);
  if (!stored) throw new Error('復号用の耐量子秘密鍵が見つかりません');
  const parsedKey = JSON.parse(stored);
  const vaultAes = await getVaultAesKey();
  const sk = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64Url(parsedKey.iv) as BufferSource },
      vaultAes,
      fromBase64Url(parsedKey.ct) as BufferSource
    )
  );
  try {
    const ml_kem768_x25519 = await getHybridKem();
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
