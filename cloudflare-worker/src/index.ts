
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { handleSealedSend } from './sealed';

export interface Env {
  PASSKEY_HMAC_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  PASSKEY_KV?: KVNamespace;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
}

interface KVNamespace {
  get(key: string, type?: 'text' | 'json'): Promise<any>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface ChallengePayload {
  challenge: string;
  userId?: string;
  callerUid?: string;
  rpId: string;
  origin: string;
  type: 'register' | 'authenticate';
  exp: number;
  nonce: string;
}

const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const MAX_BODY_BYTES = 32 * 1024;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 30;
const ML_DSA_65_PK_BYTES = 1952;
const ML_DSA_65_SIG_BYTES = 3309;
const WEAK_SECRET_PLACEHOLDER_REGEX =
  /change_me|changeme|placeholder|example|dummy|your[_-]?secret|test[_-]?secret|my_.*_secret/i;

const DEFAULT_TRUSTED_ORIGINS = [
  'https://wasechat-c6d1f.web.app',
  'https://wasechat-c6d1f.firebaseapp.com',
  'https://wasechat.abrdns.com',
  'https://ais-dev-6ojzjvjuc57edlq5kzxhjo-*.run.app',
  'https://ais-pre-6ojzjvjuc57edlq5kzxhjo-*.run.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
];

const consumedNonces = new Map<string, number>();
const ipRateLimits = new Map<string, { count: number; resetAt: number }>();

function getEffectiveSecret(env: Env): string | null {
  const secret = typeof env.PASSKEY_HMAC_SECRET === 'string' ? env.PASSKEY_HMAC_SECRET.trim() : '';
  if (
    secret.length >= 16 &&
    secret.length <= 512 &&
    !WEAK_SECRET_PLACEHOLDER_REGEX.test(secret) &&
    new Set(secret).size >= 8
  ) {
    return secret;
  }
  return null;
}

function pruneCaches(now: number) {
  if (consumedNonces.size > 2000) {
    for (const [k, exp] of Array.from(consumedNonces.entries())) {
      if (now > exp) consumedNonces.delete(k);
    }
    if (consumedNonces.size > 5000) {
      let toDrop = consumedNonces.size - 5000;
      for (const k of Array.from(consumedNonces.keys())) {
        if (toDrop-- <= 0) break;
        consumedNonces.delete(k);
      }
    }
  }
  if (ipRateLimits.size > 2000) {
    for (const [k, v] of Array.from(ipRateLimits.entries())) {
      if (now > v.resetAt) ipRateLimits.delete(k);
    }
    if (ipRateLimits.size > 5000) {
      let toDrop = ipRateLimits.size - 5000;
      for (const k of Array.from(ipRateLimits.keys())) {
        if (toDrop-- <= 0) break;
        ipRateLimits.delete(k);
      }
    }
  }
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...(init || {}), signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  pruneCaches(now);
  const current = ipRateLimits.get(ip);
  if (!current || now > current.resetAt) {
    ipRateLimits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (current.count >= RATE_LIMIT_MAX_REQ) {
    return false;
  }
  current.count += 1;
  return true;
}

function isOriginAllowed(origin: string, env: Env): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    return false;
  }

  const rawList = (env.ALLOWED_ORIGINS || '').trim();
  const patterns = rawList && rawList !== '*'
    ? rawList.split(',').map((s) => s.trim()).filter(Boolean)
    : DEFAULT_TRUSTED_ORIGINS;

  const normalized = `${parsed.protocol}//${parsed.host}`;
  for (const pattern of patterns) {
    if (pattern === '*') continue;
    if (pattern === normalized) return true;
    if (pattern.includes('*')) {
      const [patProto, patHost] = pattern.split('://');
      if (!patProto || !patHost || patProto !== parsed.protocol.replace(':', '')) continue;
      if (patHost.startsWith('*.')) {
        const suffix = patHost.slice(1);
        if (parsed.hostname.endsWith(suffix) && parsed.hostname.length > suffix.length) {
          return true;
        }
      } else {
        const starIdx = patHost.indexOf('*');
        if (starIdx !== -1 && patHost.indexOf('*', starIdx + 1) === -1) {
          const prefix = patHost.slice(0, starIdx);
          const suffix = patHost.slice(starIdx + 1);
          if (
            parsed.hostname.startsWith(prefix) &&
            parsed.hostname.endsWith(suffix) &&
            parsed.hostname.length > prefix.length + suffix.length
          ) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

function isValidBase64Url(str: unknown, maxLen = 8192): str is string {
  return typeof str === 'string' && str.length > 0 && str.length <= maxLen && /^[A-Za-z0-9\-_]+$/.test(str);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(base64url: string): Uint8Array {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) base64 += '=';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
}

async function sha512(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-512', data as BufferSource));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

interface FirebaseServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

const FIREBASE_APP_ID = 'c_68da442d1d346823_migration_html-842';
let cachedGoogleToken: { token: string; expMs: number; clientEmail: string } | null = null;

function parseFirebaseServiceAccount(env: Env): FirebaseServiceAccount | null {
  try {
    if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
      if (parsed?.project_id && parsed?.client_email && parsed?.private_key) {
        return {
          projectId: String(parsed.project_id),
          clientEmail: String(parsed.client_email),
          privateKeyPem: String(parsed.private_key).replace(/\\n/g, '\n')
        };
      }
    }
    if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
      return {
        projectId: String(env.FIREBASE_PROJECT_ID),
        clientEmail: String(env.FIREBASE_CLIENT_EMAIL),
        privateKeyPem: String(env.FIREBASE_PRIVATE_KEY).replace(/\\n/g, '\n')
      };
    }
  } catch {
    return null;
  }
  return null;
}

function pemToPkcs8Bytes(pem: string): Uint8Array {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signRs256Jwt(payload: Record<string, unknown>, privateKeyPem: string): Promise<string> {
  const enc = new TextEncoder();
  const headerB64 = bytesToBase64Url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const unsigned = `${headerB64}.${payloadB64}`;
  const pkcs8 = pemToPkcs8Bytes(privateKeyPem);
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pkcs8 as BufferSource,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned) as BufferSource)
  );
  return `${unsigned}.${bytesToBase64Url(sig)}`;
}

async function getGoogleDatastoreAccessToken(sa: FirebaseServiceAccount): Promise<string> {
  const nowMs = Date.now();
  if (
    cachedGoogleToken &&
    cachedGoogleToken.clientEmail === sa.clientEmail &&
    cachedGoogleToken.expMs - 60000 > nowMs
  ) {
    return cachedGoogleToken.token;
  }
  const iat = Math.floor(nowMs / 1000);
  const jwt = await signRs256Jwt(
    {
      iss: sa.clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp: iat + 3600
    },
    sa.privateKeyPem
  );
  const resp = await fetchWithTimeout('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`
  });
  const data = (await resp.json().catch(() => null)) as any;
  if (!resp.ok || !data?.access_token) {
    throw new Error('Firebase Service Account トークン取得に失敗しました');
  }
  cachedGoogleToken = {
    token: data.access_token,
    expMs: nowMs + Number(data.expires_in || 3600) * 1000,
    clientEmail: sa.clientEmail
  };
  return data.access_token;
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values) ? val.arrayValue.values.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

async function fetchFirestorePublicDoc(
  sa: FirebaseServiceAccount,
  collectionName: string,
  docId: string
): Promise<Record<string, any> | null> {
  const token = await getGoogleDatastoreAccessToken(sa);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/databases/(default)/documents/artifacts/${FIREBASE_APP_ID}/public/data/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const resp = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${token}` } });
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error(`Firestore検証読み取りエラー (${resp.status})`);
  const docJson = (await resp.json()) as any;
  const out: Record<string, any> = {};
  const fields = docJson?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

async function lookupAuthoritativePasskeyInFirestore(
  sa: FirebaseServiceAccount,
  userId: string,
  credentialId: string
): Promise<{ authoritativePasskey: any; targetUid: string }> {
  if (!/^[a-zA-Z0-9_\-]{1,48}$/.test(userId)) {
    throw new Error('不正なWasechat IDです');
  }
  const banDoc = await fetchFirestorePublicDoc(sa, 'bans', userId).catch(() => null);
  if (banDoc?.banned === true) {
    throw new Error('このアカウントは現在利用制限されています');
  }
  const [userDoc, privateDoc] = await Promise.all([
    fetchFirestorePublicDoc(sa, 'users', userId),
    fetchFirestorePublicDoc(sa, 'users_private', userId).catch(() => null)
  ]);
  if (!userDoc) throw new Error('対象ユーザーがFirestoreに見つかりません');
  const privatePasskeys = Array.isArray(privateDoc?.passkeys) ? privateDoc.passkeys : [];
  const legacyPasskeys = Array.isArray(userDoc.passkeys) ? userDoc.passkeys : [];
  const authoritativePasskey =
    privatePasskeys.find((p: any) => p && p.id === credentialId) ||
    legacyPasskeys.find((p: any) => p && p.id === credentialId);
  if (!authoritativePasskey || !authoritativePasskey.publicKey) {
    throw new Error('Firestore上の登録済みパスキーが見つかりません');
  }
  const targetUid =
    typeof userDoc.authUid === 'string' && userDoc.authUid
      ? userDoc.authUid
      : Array.isArray(userDoc.authUids) && typeof userDoc.authUids[0] === 'string'
        ? userDoc.authUids[0]
        : '';
  if (!targetUid) throw new Error('ユーザーにFirebase UIDが未割り当てです');
  return { authoritativePasskey, targetUid };
}

let cachedWorkerFirebaseJwks: { keys: any[]; expMs: number } | null = null;

async function getWorkerFirebasePublicJwks(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedWorkerFirebaseJwks && cachedWorkerFirebaseJwks.expMs > now && cachedWorkerFirebaseJwks.keys.length > 0) {
    return cachedWorkerFirebaseJwks.keys;
  }
  const resp = await fetchWithTimeout('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  if (!resp.ok) {
    throw new Error(`Firebase公開鍵の取得に失敗しました (${resp.status})`);
  }
  const cacheHeader = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60_000, Number(maxAgeMatch[1]) * 1000) : 3600_000;
  const data = (await resp.json()) as { keys?: any[] };
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  cachedWorkerFirebaseJwks = { keys, expMs: now + ttlMs };
  return keys;
}

async function verifyWorkerFirebaseIdToken(
  idToken: string,
  expectedProjectId = 'wasechat-c6d1f'
): Promise<{ uid: string; signInProvider?: string }> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 16384) {
    throw new Error('Firebase認証トークンが指定されていません');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Firebase認証トークン形式が不正です');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
  if (header?.alg !== 'RS256' || !header?.kid) {
    throw new Error('サポートされていないトークン署名方式です');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload?.aud !== expectedProjectId || payload?.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error('トークンの対象プロジェクト(aud/iss)が一致しません');
  }
  if (typeof payload?.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    throw new Error('トークンのユーザーID(sub)が不正です');
  }
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec || typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase認証トークンの有効期限または時刻が不正です');
  }
  let jwks = await getWorkerFirebasePublicJwks(false);
  let jwk = jwks.find((k: any) => k?.kid === header.kid);
  if (!jwk) {
    jwks = await getWorkerFirebasePublicJwks(true);
    jwk = jwks.find((k: any) => k?.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('一致するFirebase公開鍵が見つかりません');
  }
  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const ok = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    cryptoKey,
    base64UrlToBytes(sigB64) as BufferSource,
    new TextEncoder().encode(`${headerB64}.${payloadB64}`) as BufferSource
  );
  if (!ok) {
    throw new Error('Firebase認証トークンの署名検証に失敗しました');
  }
  return {
    uid: payload.sub,
    signInProvider: typeof payload?.firebase?.sign_in_provider === 'string' ? payload.firebase.sign_in_provider : undefined
  };
}

async function verifyWorkerUserOwnership(
  env: Env,
  idToken: string,
  userId: string,
  callerUid: string
): Promise<'ok' | 'not_found' | 'forbidden'> {
  const sa = parseFirebaseServiceAccount(env);
  let userDoc: Record<string, any> | null = null;
  if (sa) {
    userDoc = await fetchFirestorePublicDoc(sa, 'users', userId).catch(() => null);
  } else {
    const projectId = (env.FIREBASE_PROJECT_ID || 'wasechat-c6d1f').trim();
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/artifacts/${FIREBASE_APP_ID}/public/data/users/${encodeURIComponent(userId)}`;
    const resp = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${idToken}` } }).catch(() => null);
    if (resp && resp.ok) {
      const docJson = (await resp.json().catch(() => null)) as any;
      if (docJson?.fields) {
        userDoc = {};
        for (const [k, v] of Object.entries(docJson.fields)) {
          userDoc[k] = decodeFirestoreValue(v);
        }
      }
    }
  }
  if (!userDoc) return 'not_found';
  const matches =
    userDoc.authUid === callerUid ||
    (Array.isArray(userDoc.authUids) && userDoc.authUids.includes(callerUid));
  return matches ? 'ok' : 'forbidden';
}

async function createFirebaseCustomToken(
  sa: FirebaseServiceAccount,
  uid: string,
  claims: Record<string, unknown>
): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  return signRs256Jwt(
    {
      iss: sa.clientEmail,
      sub: sa.clientEmail,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat,
      exp: iat + 300,
      uid,
      claims
    },
    sa.privateKeyPem
  );
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  const material = await sha512(new TextEncoder().encode(`wasechat-pqc-hmac512-v3:${secret}`));
  return crypto.subtle.importKey(
    'raw',
    material as BufferSource,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign', 'verify']
  );
}

async function signChallengeToken(payload: ChallengePayload, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const body = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await getHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body) as BufferSource));
  return `${body}.${bytesToBase64Url(sig)}`;
}

async function verifyChallengeToken(token: string, secret: string): Promise<ChallengePayload> {
  if (!token || typeof token !== 'string' || !token.includes('.') || token.length > 2048) {
    throw new Error('無効なチャレンジトークンです');
  }
  const parts = token.split('.');
  if (parts.length !== 2) throw new Error('チャレンジトークン形式が不正です');
  const [body, sigB64] = parts;
  if (!isValidBase64Url(body, 1536) || !isValidBase64Url(sigB64, 256)) {
    throw new Error('チャレンジトークン文字種が不正です');
  }

  const enc = new TextEncoder();
  const key = await getHmacKey(secret);
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    base64UrlToBytes(sigB64) as BufferSource,
    enc.encode(body) as BufferSource
  );
  if (!ok) throw new Error('チャレンジトークンの署名検証に失敗しました');
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body))) as ChallengePayload;
  if (!payload.exp || Date.now() > payload.exp) throw new Error('認証の有効期限（2分）が切れました');
  if (!isValidBase64Url(payload.nonce, 64)) throw new Error('チャレンジNonceが不正です');
  return payload;
}

function stripControlChars(input: unknown, maxLen: number): string {
  return String(input ?? '')
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim()
    .slice(0, maxLen);
}

function derEcdsaToP1363(der: Uint8Array, coordinateSize = 32): Uint8Array {
  if (der.length < 8 || der[0] !== 0x30) throw new Error('不正なECDSA DER署名です');
  let offset = 2;
  let seqLen = der[1];
  if (der[1] & 0x80) {
    const lenBytes = der[1] & 0x7f;
    if (lenBytes === 0 || lenBytes > 2 || 2 + lenBytes > der.length) {
      throw new Error('不正なECDSA署名長です');
    }
    seqLen = 0;
    for (let i = 0; i < lenBytes; i++) {
      seqLen = (seqLen << 8) | der[2 + i];
    }
    offset = 2 + lenBytes;
  }
  if (offset + seqLen !== der.length) throw new Error('ECDSA署名のデータ長が一致しません');
  if (offset + 2 > der.length || der[offset] !== 0x02) throw new Error('不正なECDSA r値です');
  const rLen = der[offset + 1];
  const rStart = offset + 2;
  if (rLen === 0 || rLen > coordinateSize + 1 || rStart + rLen > der.length) {
    throw new Error('不正なECDSA r値長です');
  }
  const rBytes = der.slice(rStart, rStart + rLen);
  if (rBytes.length > coordinateSize && rBytes[0] !== 0x00) {
    throw new Error('不正なECDSA r値形式です');
  }
  offset = rStart + rLen;
  if (offset + 2 > der.length || der[offset] !== 0x02) throw new Error('不正なECDSA s値です');
  const sLen = der[offset + 1];
  const sStart = offset + 2;
  if (sLen === 0 || sLen > coordinateSize + 1 || sStart + sLen > der.length || sStart + sLen !== der.length) {
    throw new Error('不正なECDSA s値長です');
  }
  const sBytes = der.slice(sStart, sStart + sLen);
  if (sBytes.length > coordinateSize && sBytes[0] !== 0x00) {
    throw new Error('不正なECDSA s値形式です');
  }

  const out = new Uint8Array(coordinateSize * 2);
  const rTrim = rBytes.length > coordinateSize ? rBytes.slice(rBytes.length - coordinateSize) : rBytes;
  const sTrim = sBytes.length > coordinateSize ? sBytes.slice(sBytes.length - coordinateSize) : sBytes;
  out.set(rTrim, coordinateSize - rTrim.length);
  out.set(sTrim, coordinateSize * 2 - sTrim.length);
  return out;
}

async function importAndValidateSpkiKey(publicKeyB64: string, algorithm: number): Promise<CryptoKey> {
  if (!isValidBase64Url(publicKeyB64, 2048)) {
    throw new Error('公開鍵形式が不正です');
  }
  const spki = base64UrlToBytes(publicKeyB64);
  if (algorithm === -7) {
    return crypto.subtle.importKey(
      'spki',
      spki as BufferSource,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
  }
  if (algorithm === -257) {
    return crypto.subtle.importKey(
      'spki',
      spki as BufferSource,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
  }
  throw new Error(`未対応の暗号アルゴリズムです: ${algorithm}`);
}

function validatePqPublicKey(pqPublicKeyB64: string): Uint8Array {
  if (!isValidBase64Url(pqPublicKeyB64, 4096)) {
    throw new Error('耐量子公開鍵(ML-DSA-65)形式が不正です');
  }
  const bytes = base64UrlToBytes(pqPublicKeyB64);
  if (bytes.byteLength !== ML_DSA_65_PK_BYTES) {
    throw new Error(`耐量子公開鍵長が不正です (${bytes.byteLength}B)`);
  }
  return bytes;
}

function verifyPqSignature(pqPublicKeyB64: string, pqSignatureB64: string, message: string): boolean {
  const pk = validatePqPublicKey(pqPublicKeyB64);
  if (!isValidBase64Url(pqSignatureB64, 8192)) {
    throw new Error('耐量子署名(ML-DSA-65)形式が不正です');
  }
  const sig = base64UrlToBytes(pqSignatureB64);
  if (sig.byteLength !== ML_DSA_65_SIG_BYTES) {
    throw new Error(`耐量子署名長が不正です (${sig.byteLength}B)`);
  }
  return ml_dsa65.verify(sig, new TextEncoder().encode(message), pk);
}

function parseAuthData(authData: Uint8Array) {
  if (authData.length < 37) throw new Error('authenticatorDataが短すぎます');
  const rpIdHash = authData.slice(0, 32);
  const flags = authData[32];
  const signCount =
    ((authData[33] << 24) | (authData[34] << 16) | (authData[35] << 8) | authData[36]) >>> 0;
  return {
    rpIdHash,
    flags,
    userPresent: (flags & 0x01) !== 0,
    userVerified: (flags & 0x04) !== 0,
    signCount
  };
}

function extractAuthDataFromAttestation(attestationObjectB64: string): Uint8Array | null {
  try {
    const bytes = base64UrlToBytes(attestationObjectB64);
    const target = [0x68, 0x61, 0x75, 0x74, 0x68, 0x44, 0x61, 0x74, 0x61];
    for (let i = 0; i <= bytes.length - target.length - 3; i++) {
      let match = true;
      for (let j = 0; j < target.length; j++) {
        if (bytes[i + j] !== target[j]) {
          match = false;
          break;
        }
      }
      if (!match) continue;
      const pos = i + target.length;
      const major = bytes[pos] >> 5;
      const info = bytes[pos] & 0x1f;
      if (major !== 2) continue;
      let len = 0;
      let dataStart = pos + 1;
      if (info < 24) len = info;
      else if (info === 24) {
        len = bytes[pos + 1];
        dataStart = pos + 2;
      } else if (info === 25) {
        len = (bytes[pos + 1] << 8) | bytes[pos + 2];
        dataStart = pos + 3;
      } else continue;
      if (dataStart + len <= bytes.length && len >= 37) {
        return bytes.slice(dataStart, dataStart + len);
      }
    }
    return null;
  } catch {
    return null;
  }
}

function securityHeaders(origin: string | null, env: Env): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Permissions-Policy': 'interest-cohort=()',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Vary': 'Origin'
  };
  if (origin && isOriginAllowed(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    headers['Access-Control-Max-Age'] = '600';
  }
  return headers;
}

function jsonResponse(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

async function readJsonLimited(request: Request): Promise<any> {
  const lenHeader = request.headers.get('Content-Length');
  if (lenHeader && Number(lenHeader) > MAX_BODY_BYTES) {
    throw new Error('リクエストサイズが大きすぎます');
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new Error('リクエストサイズが大きすぎます');
  }
  return JSON.parse(text || '{}');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const reqOrigin = request.headers.get('Origin');
    const headers = securityHeaders(reqOrigin, env);

    if (request.method === 'OPTIONS') {
      if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
        return jsonResponse({ error: '許可されていないオリジンです' }, 403, headers);
      }
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const secret = getEffectiveSecret(env);
    const secretConfigured = secret !== null;

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRateLimit(clientIp)) {
      return jsonResponse(
        { error: 'リクエスト回数が上限に達しました。1分後に再試行してください。' },
        429,
        { ...headers, 'Retry-After': '60' }
      );
    }

    try {
      if (request.method === 'GET' && (path === '' || path === '/health' || path === '/api/passkey/health')) {
        return jsonResponse(
          {
            ok: true,
            provider: 'cloudflare-workers-pqc-hybrid',
            strictSignatureVerification: true
          },
          200,
          headers
        );
      }

      if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
        return jsonResponse({ error: '許可されていないオリジンからのアクセスです' }, 403, headers);
      }

      if (request.method === 'POST' && (path === '/sealed/send' || path === '/api/sealed/send')) {
        const sa = parseFirebaseServiceAccount(env);
        if (!sa) {
          return jsonResponse(
            { error: 'サーバー設定エラー: FIREBASE_SERVICE_ACCOUNT_JSON が未設定です' },
            503,
            headers
          );
        }
        const raw = await request.text();
        if (raw.length > 180 * 1024) {
          return jsonResponse({ error: 'リクエストサイズが大きすぎます' }, 413, headers);
        }
        const body = raw.trim() ? JSON.parse(raw) : {};
        const result = await handleSealedSend(
          {
            appId: FIREBASE_APP_ID,
            sa,
            getAccessToken: getGoogleDatastoreAccessToken,
          },
          request.headers.get('Authorization'),
          body && typeof body === 'object' ? body : {}
        );
        return jsonResponse(result.body, result.status, headers);
      }

      if (!secret) {
        console.error('PASSKEY_HMAC_SECRET is missing or shorter than 16 characters; passkey endpoints are disabled');
        return jsonResponse(
          { error: 'サーバー設定エラー: PASSKEY_HMAC_SECRET が未設定です' },
          503,
          headers
        );
      }

      if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
        return jsonResponse({ error: '許可されていないオリジンからのアクセスです' }, 403, headers);
      }

      if (request.method === 'POST' && path.endsWith('/register/options')) {
        const authHeader = String(request.headers.get('Authorization') || '').trim();
        if (!authHeader.toLowerCase().startsWith('bearer ')) {
          return jsonResponse({ error: 'パスキーの登録にはFirebase認証トークンが必要です' }, 401, headers);
        }
        const idToken = authHeader.slice(7).trim();
        const projectId = (env.FIREBASE_PROJECT_ID || 'wasechat-c6d1f').trim();
        let caller: { uid: string; signInProvider?: string };
        try {
          caller = await verifyWorkerFirebaseIdToken(idToken, projectId);
        } catch {
          return jsonResponse({ error: '認証トークンが無効です' }, 401, headers);
        }
        if (!caller.uid || caller.signInProvider === 'anonymous') {
          return jsonResponse({ error: '匿名セッションからはパスキーを登録できません' }, 403, headers);
        }

        const body = await readJsonLimited(request);
        const userId = String(body.userId || '').trim();
        const userName = String(body.userName || userId).trim().slice(0, 64);
        const origin = String(reqOrigin || body.origin || '').trim();

        if (!/^[a-zA-Z0-9_\-]{1,32}$/.test(userId)) {
          return jsonResponse({ error: '不正なユーザーID形式です' }, 400, headers);
        }
        if (!isOriginAllowed(origin, env)) {
          return jsonResponse({ error: '許可されていないオリジンです' }, 403, headers);
        }
        const rpId = new URL(origin).hostname;
        if (body.rpId && String(body.rpId) !== rpId) {
          return jsonResponse({ error: 'RP ID がオリジンと一致しません' }, 400, headers);
        }

        const ownership = await verifyWorkerUserOwnership(env, idToken, userId, caller.uid);
        if (ownership === 'not_found') {
          return jsonResponse({ error: '対象ユーザーが見つかりません' }, 404, headers);
        }
        if (ownership === 'forbidden') {
          return jsonResponse({ error: '対象アカウントの所有権を確認できませんでした' }, 403, headers);
        }

        const rawAttachment = body.authenticatorAttachment;
        const authenticatorAttachment =
          rawAttachment === 'platform' || rawAttachment === 'cross-platform'
            ? rawAttachment
            : undefined;

        const challenge = randomBase64Url(32);
        const nonce = randomBase64Url(16);
        const exp = Date.now() + CHALLENGE_TTL_MS;
        const challengeToken = await signChallengeToken(
          { challenge, userId, callerUid: caller.uid, rpId, origin, type: 'register', exp, nonce },
          secret
        );

        if (env.PASSKEY_KV) {
          await env.PASSKEY_KV.put(`chal:${nonce}`, '1', { expirationTtl: 120 });
        }

        return jsonResponse(
          {
            provider: 'cloudflare-workers-pqc-hybrid',
            edgeColo: (request as any).cf?.colo || 'EDGE',
            pqcMode: 'ML-DSA-65+WebAuthn',
            challenge,
            challengeToken,
            rp: { name: 'Wasechat', id: rpId },
            user: {
              id: bytesToBase64Url(new TextEncoder().encode(userId)),
              name: userId,
              displayName: userName
            },
            pubKeyCredParams: [
              { alg: -7, type: 'public-key' },
              { alg: -257, type: 'public-key' }
            ],
            authenticatorSelection: {
              ...(authenticatorAttachment ? { authenticatorAttachment } : {}),
              userVerification: 'required',
              residentKey: 'required',
              requireResidentKey: true
            },
            timeout: 90000,
            attestation: 'none'
          },
          200,
          headers
        );
      }

      if (request.method === 'POST' && path.endsWith('/register/verify')) {
        const authHeader = String(request.headers.get('Authorization') || '').trim();
        if (!authHeader.toLowerCase().startsWith('bearer ')) {
          return jsonResponse({ error: 'パスキーの登録検証にはFirebase認証トークンが必要です' }, 401, headers);
        }
        const projectId = (env.FIREBASE_PROJECT_ID || 'wasechat-c6d1f').trim();
        let caller: { uid: string; signInProvider?: string };
        try {
          caller = await verifyWorkerFirebaseIdToken(authHeader.slice(7).trim(), projectId);
        } catch {
          return jsonResponse({ error: '認証トークンが無効です' }, 401, headers);
        }
        if (!caller.uid || caller.signInProvider === 'anonymous') {
          return jsonResponse({ error: '匿名セッションからはパスキーを登録できません' }, 403, headers);
        }

        const body = await readJsonLimited(request);
        const { challengeToken, credential, label, pqPublicKey, pqAlgorithm } = body;
        const payload = await verifyChallengeToken(challengeToken, secret);
        if (payload.type !== 'register') return jsonResponse({ error: '不正なチャレンジ種別です' }, 400, headers);
        if (!payload.callerUid || payload.callerUid !== caller.uid) {
          return jsonResponse({ error: 'チャレンジトークンの認証アカウントが一致しません' }, 403, headers);
        }
        if (!payload.origin || !isOriginAllowed(payload.origin, env)) {
          return jsonResponse({ error: '許可されていないオリジンです' }, 403, headers);
        }
        const bodyOrigin = String(body.origin || '').trim();
        const effectiveOrigin = reqOrigin || bodyOrigin;
        if (!effectiveOrigin || (reqOrigin && reqOrigin !== payload.origin) || (bodyOrigin && bodyOrigin !== payload.origin)) {
          return jsonResponse({ error: 'オリジン不一致のため拒否されました' }, 403, headers);
        }

        if (consumedNonces.has(payload.nonce)) {
          return jsonResponse({ error: '使用済みのチャレンジトークンです' }, 400, headers);
        }
        consumedNonces.set(payload.nonce, payload.exp);

        if (env.PASSKEY_KV) {
          const exists = await env.PASSKEY_KV.get(`chal:${payload.nonce}`);
          if (!exists) return jsonResponse({ error: 'チャレンジが無効または使用済みです' }, 400, headers);
          await env.PASSKEY_KV.delete(`chal:${payload.nonce}`);
        }

        if (!credential || !isValidBase64Url(credential.id, 512)) {
          return jsonResponse({ error: 'クレデンシャルIDが不正です' }, 400, headers);
        }
        if (credential.rawId && credential.rawId !== credential.id) {
          return jsonResponse({ error: 'クレデンシャルIDの整合性チェックに失敗しました' }, 400, headers);
        }

        const clientData = JSON.parse(new TextDecoder().decode(base64UrlToBytes(credential.response.clientDataJSON)));
        if (clientData.type !== 'webauthn.create') return jsonResponse({ error: 'WebAuthn種別が一致しません' }, 400, headers);
        if (clientData.challenge !== payload.challenge) return jsonResponse({ error: 'チャレンジ値が一致しません' }, 400, headers);
        if (clientData.origin !== payload.origin) return jsonResponse({ error: 'オリジンが一致しません' }, 403, headers);
        if (clientData.crossOrigin === true) return jsonResponse({ error: 'クロスオリジン登録は禁止されています' }, 403, headers);

        if (!credential.response?.attestationObject) {
          return jsonResponse({ error: 'Attestationデータが必要です' }, 400, headers);
        }
        const authData = extractAuthDataFromAttestation(credential.response.attestationObject);
        if (!authData) {
          return jsonResponse({ error: 'Attestationデータの検証に失敗しました' }, 400, headers);
        }
        const parsed = parseAuthData(authData);
        const expectedRpHash = await sha256(new TextEncoder().encode(payload.rpId));
        if (!constantTimeEqual(parsed.rpIdHash, expectedRpHash)) {
          return jsonResponse({ error: 'RP ID ハッシュが一致しません' }, 400, headers);
        }
        if (!parsed.userPresent) {
          return jsonResponse({ error: 'ユーザー存在フラグ(UP)が無効です' }, 400, headers);
        }
        if (!parsed.userVerified) {
          return jsonResponse({ error: '本人確認フラグ(UV)が必要です' }, 401, headers);
        }
        const initialSignCount = parsed.signCount;
        const userVerified = parsed.userVerified;

        const algorithm = Number(credential.response?.publicKeyAlgorithm ?? -7);
        const publicKey = String(credential.response?.publicKey || '');
        await importAndValidateSpkiKey(publicKey, algorithm);

        let validatedPqKey = '';
        if (pqPublicKey) {
          validatePqPublicKey(String(pqPublicKey));
          validatedPqKey = String(pqPublicKey);
        }

        const safeLabel =
          stripControlChars(
            label || (validatedPqKey ? 'Cloudflare 耐量子PQC パスキー' : 'Cloudflare FIDO2 パスキー'),
            64
          ) || 'Cloudflare FIDO2 パスキー';

        const passkeyRecord = {
          id: credential.id,
          userId: payload.userId,
          publicKey,
          algorithm,
          pqPublicKey: validatedPqKey || undefined,
          pqAlgorithm: validatedPqKey ? (pqAlgorithm || 'ML-DSA-65') : undefined,
          signCount: initialSignCount,
          userVerified,
          createdAt: Date.now(),
          label: safeLabel,
          issuer: validatedPqKey ? 'Cloudflare Workers (FIDO2 + ML-DSA-65)' : 'Cloudflare Workers FIDO2',
          edgeColo: (request as any).cf?.colo || 'EDGE'
        };

        if (env.PASSKEY_KV) {
          const existingCred = await env.PASSKEY_KV.get(`cred:${credential.id}`);
          if (existingCred) {
            return jsonResponse({ error: 'このパスキーIDは既に登録されています' }, 409, headers);
          }
          await env.PASSKEY_KV.put(`cred:${credential.id}`, JSON.stringify(passkeyRecord));
        }

        return jsonResponse(
          {
            verified: true,
            pqProtected: Boolean(validatedPqKey),
            provider: 'cloudflare-workers',
            passkey: passkeyRecord
          },
          200,
          headers
        );
      }

      if (request.method === 'POST' && path.endsWith('/login/options')) {
        const body = await readJsonLimited(request);
        const origin = String(reqOrigin || body.origin || '').trim();
        if (!isOriginAllowed(origin, env)) {
          return jsonResponse({ error: '許可されていないオリジンです' }, 403, headers);
        }
        const rpId = new URL(origin).hostname;
        if (body.rpId && String(body.rpId) !== rpId) {
          return jsonResponse({ error: 'RP ID がオリジンと一致しません' }, 400, headers);
        }
        const allowIds: string[] = Array.isArray(body.allowIds)
          ? body.allowIds.filter((id: unknown) => isValidBase64Url(id, 512)).slice(0, 20)
          : [];

        const challenge = randomBase64Url(32);
        const nonce = randomBase64Url(16);
        const exp = Date.now() + CHALLENGE_TTL_MS;
        const challengeToken = await signChallengeToken(
          { challenge, rpId, origin, type: 'authenticate', exp, nonce },
          secret
        );

        if (env.PASSKEY_KV) {
          await env.PASSKEY_KV.put(`chal:${nonce}`, '1', { expirationTtl: 120 });
        }

        return jsonResponse(
          {
            provider: 'cloudflare-workers-pqc-hybrid',
            edgeColo: (request as any).cf?.colo || 'EDGE',
            pqcMode: 'ML-DSA-65+WebAuthn',
            challenge,
            challengeToken,
            rpId,
            userVerification: 'required',
            timeout: 90000,
            allowCredentials: allowIds.map((id) => ({ id, type: 'public-key' }))
          },
          200,
          headers
        );
      }

      if (request.method === 'POST' && path.endsWith('/login/verify')) {
        const body = await readJsonLimited(request);
        const { challengeToken, credential, userId, pqSignature } = body;
        let { publicKey, algorithm, pqPublicKey } = body;
        const payload = await verifyChallengeToken(challengeToken, secret);
        if (payload.type !== 'authenticate') return jsonResponse({ error: '不正なチャレンジ種別です' }, 400, headers);
        if (!payload.origin || !isOriginAllowed(payload.origin, env)) {
          return jsonResponse({ error: '許可されていないオリジンです' }, 403, headers);
        }
        const bodyOrigin = String(body.origin || '').trim();
        const effectiveOrigin = reqOrigin || bodyOrigin;
        if (!effectiveOrigin || (reqOrigin && reqOrigin !== payload.origin) || (bodyOrigin && bodyOrigin !== payload.origin)) {
          return jsonResponse({ error: 'オリジン不一致のため拒否されました' }, 403, headers);
        }

        if (consumedNonces.has(payload.nonce)) {
          return jsonResponse({ error: '使用済みのチャレンジトークンです' }, 400, headers);
        }
        consumedNonces.set(payload.nonce, payload.exp);

        if (env.PASSKEY_KV) {
          const exists = await env.PASSKEY_KV.get(`chal:${payload.nonce}`);
          if (!exists) return jsonResponse({ error: 'チャレンジが無効または使用済みです' }, 400, headers);
          await env.PASSKEY_KV.delete(`chal:${payload.nonce}`);
        }

        if (!credential || !isValidBase64Url(credential.id, 512)) {
          return jsonResponse({ error: 'クレデンシャルIDが不正です' }, 400, headers);
        }
        if (credential.rawId && credential.rawId !== credential.id) {
          return jsonResponse({ error: 'クレデンシャルIDの整合性チェックに失敗しました' }, 400, headers);
        }

        let storedCred: any = null;
        if (env.PASSKEY_KV) {
          storedCred = await env.PASSKEY_KV.get(`cred:${credential.id}`, 'json');
          if (storedCred?.publicKey) {
            publicKey = storedCred.publicKey;
            algorithm = storedCred.algorithm;
            if (storedCred.pqPublicKey) pqPublicKey = storedCred.pqPublicKey;
          }
        }

        const sa = parseFirebaseServiceAccount(env);
        let customTokenTargetUid = '';
        if (sa) {
          if (typeof userId !== 'string' || !userId.trim()) {
            return jsonResponse({ error: 'パスキーの本人検証にはユーザーIDが必要です' }, 401, headers);
          }
          const authz = await lookupAuthoritativePasskeyInFirestore(sa, userId.trim(), credential.id);
          publicKey = authz.authoritativePasskey.publicKey;
          algorithm = authz.authoritativePasskey.algorithm ?? algorithm;
          pqPublicKey = authz.authoritativePasskey.pqPublicKey || undefined;
          customTokenTargetUid = authz.targetUid;
        } else if (!env.PASSKEY_KV) {
          return jsonResponse(
            { error: 'パスキー検証基盤が未設定のためログインできません。' },
            503,
            headers
          );
        } else if (!storedCred) {
          return jsonResponse(
            { error: '登録済みパスキーを検証できないためログインを中止しました。' },
            401,
            headers
          );
        } else {
          const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
          if (!cleanUserId || !storedCred.userId || storedCred.userId !== cleanUserId) {
            return jsonResponse(
              { error: 'パスキーの所有者情報が一致しないためログインを中止しました。' },
              401,
              headers
            );
          }
        }

        if (!publicKey || typeof publicKey !== 'string') {
          return jsonResponse(
            { error: '公開鍵が未登録のため署名検証できません。ログイン後パスキーを再登録してください。' },
            401,
            headers
          );
        }

        const clientDataBytes = base64UrlToBytes(credential.response.clientDataJSON);
        const clientData = JSON.parse(new TextDecoder().decode(clientDataBytes));
        if (clientData.type !== 'webauthn.get') return jsonResponse({ error: 'WebAuthn種別が一致しません' }, 400, headers);
        if (clientData.challenge !== payload.challenge) return jsonResponse({ error: 'チャレンジ値が一致しません' }, 400, headers);
        if (clientData.origin !== payload.origin) return jsonResponse({ error: 'オリジンが一致しません' }, 403, headers);
        if (clientData.crossOrigin === true) return jsonResponse({ error: 'クロスオリジン認証は禁止されています' }, 403, headers);

        const authData = base64UrlToBytes(credential.response.authenticatorData);
        const parsed = parseAuthData(authData);
        const expectedRpHash = await sha256(new TextEncoder().encode(payload.rpId));
        if (!constantTimeEqual(parsed.rpIdHash, expectedRpHash)) {
          return jsonResponse({ error: 'RP ID ハッシュが一致しません' }, 400, headers);
        }
        if (!parsed.userPresent) {
          return jsonResponse({ error: 'ユーザー存在フラグ(UP)が無効です' }, 400, headers);
        }
        if (!parsed.userVerified) {
          return jsonResponse({ error: '本人確認フラグ(UV)が必要です' }, 401, headers);
        }

        if (storedCred && typeof storedCred.signCount === 'number' && storedCred.signCount > 0) {
          if (parsed.signCount <= storedCred.signCount) {
            return jsonResponse({ error: '不正な署名カウンタ（複製された鍵の可能性）を検知しました' }, 401, headers);
          }
        }

        const alg = Number(algorithm ?? -7);
        const key = await importAndValidateSpkiKey(publicKey, alg);
        const clientDataHash = await sha256(clientDataBytes);
        const signedData = new Uint8Array(authData.length + clientDataHash.length);
        signedData.set(authData, 0);
        signedData.set(clientDataHash, authData.length);
        const sigBytes = base64UrlToBytes(credential.response.signature);

        let signatureVerified = false;
        if (alg === -7) {
          signatureVerified = await crypto.subtle.verify(
            { name: 'ECDSA', hash: 'SHA-256' },
            key,
            derEcdsaToP1363(sigBytes, 32) as BufferSource,
            signedData as BufferSource
          );
        } else if (alg === -257) {
          signatureVerified = await crypto.subtle.verify(
            { name: 'RSASSA-PKCS1-v1_5' },
            key,
            sigBytes as BufferSource,
            signedData as BufferSource
          );
        }

        if (!signatureVerified) {
          return jsonResponse({ error: 'パスキーの署名検証に失敗しました' }, 401, headers);
        }

        let pqVerified = false;
        if (pqPublicKey && typeof pqPublicKey === 'string') {
          if (typeof pqSignature !== 'string' || pqSignature.length === 0) {
            return jsonResponse({ error: '耐量子署名(ML-DSA-65)が必要です' }, 401, headers);
          }
          const pqMessage = `${payload.challenge}:${payload.origin}:${credential.id}`;
          pqVerified = verifyPqSignature(pqPublicKey, pqSignature, pqMessage);
          if (!pqVerified) {
            return jsonResponse({ error: '耐量子署名(ML-DSA-65)の検証に失敗しました' }, 401, headers);
          }
        }

        if (env.PASSKEY_KV && storedCred) {
          await env.PASSKEY_KV.put(
            `cred:${credential.id}`,
            JSON.stringify({ ...storedCred, signCount: parsed.signCount, lastUsedAt: Date.now() })
          );
        }

        let firebaseCustomToken: string | undefined;
        if (sa && customTokenTargetUid) {
          firebaseCustomToken = await createFirebaseCustomToken(sa, customTokenTargetUid, {
            passkeyAuth: true,
            waseId: String(userId).trim(),
            pqVerified
          });
        }

        return jsonResponse(
          {
            verified: true,
            signatureVerified: true,
            pqVerified,
            ...(firebaseCustomToken ? { firebaseCustomToken } : {}),
            userVerified: parsed.userVerified,
            provider: 'cloudflare-workers',
            edgeColo: (request as any).cf?.colo || 'EDGE',
            credentialId: credential.id
          },
          200,
          headers
        );
      }

      return jsonResponse({ error: 'Not found' }, 404, headers);
    } catch (err: any) {
      console.warn('[PASSKEY WORKER] Request failed:', err?.message);
      return jsonResponse({ error: 'パスキー処理に失敗しました' }, 400, headers);
    }
  }
};
