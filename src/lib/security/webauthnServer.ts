import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const ML_DSA_65_PK_BYTES = 1952;
const ML_DSA_65_SIG_BYTES = 3309;

export interface ChallengePayload {
  challenge: string;
  userId?: string;
  callerUid?: string;
  rpId: string;
  origin: string;
  type: 'register' | 'authenticate';
  exp: number;
  nonce: string;
}

const WEAK_SECRET_PLACEHOLDER_REGEX =
  /change_me|changeme|placeholder|example|dummy|your[_-]?secret|test[_-]?secret|my_.*_secret/i;

export function isStrongHmacSecret(secret: unknown): secret is string {
  if (typeof secret !== 'string') return false;
  const trimmed = secret.trim();
  if (trimmed.length < 16 || trimmed.length > 512) return false;
  if (WEAK_SECRET_PLACEHOLDER_REGEX.test(trimmed)) return false;
  return new Set(trimmed).size >= 8;
}

export function stripControlChars(input: unknown, maxLen = 256): string {
  return String(input ?? '')
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function isValidBase64Url(str: unknown, maxLen = 8192): str is string {
  return typeof str === 'string' && str.length > 0 && str.length <= maxLen && /^[A-Za-z0-9\-_]+$/.test(str);
}

const TRUSTED_RUN_APP_HOST_REGEX =
  /^ais-(dev|pre)-6ojzjvjuc57edlq5kzxhjo-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i;

export function isAllowedWebAuthnOrigin(origin: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'https:') {
      return (
        parsed.hostname === 'wasechat-c6d1f.web.app' ||
        parsed.hostname === 'wasechat-c6d1f.firebaseapp.com' ||
        parsed.hostname === 'wasechat.abrdns.com' ||
        TRUSTED_RUN_APP_HOST_REGEX.test(parsed.hostname)
      );
    }
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function base64UrlToBytes(base64url: string): Uint8Array {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const material = new Uint8Array(
    await crypto.subtle.digest('SHA-512', enc.encode(`wasechat-pqc-hmac512-v3:${secret}`) as BufferSource)
  );
  return crypto.subtle.importKey(
    'raw',
    material as BufferSource,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign', 'verify']
  );
}

export async function signChallengeToken(payload: ChallengePayload, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const body = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await getHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body) as BufferSource));
  return `${body}.${bytesToBase64Url(sig)}`;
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

export async function verifyChallengeToken(token: string, secret: string): Promise<ChallengePayload> {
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
  const sigBytes = base64UrlToBytes(sigB64);
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes as BufferSource,
    enc.encode(body) as BufferSource
  );
  if (!ok) {
    throw new Error('チャレンジトークンの署名検証に失敗しました');
  }
  let payload: ChallengePayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body))) as ChallengePayload;
  } catch {
    throw new Error('チャレンジトークンの解析に失敗しました');
  }
  if (!payload.exp || Date.now() > payload.exp) {
    throw new Error('パスキーの認証有効期限（2分）が切れました。もう一度お試しください');
  }
  if (!isValidBase64Url(payload.nonce, 64)) {
    throw new Error('無効なチャレンジNonceです');
  }
  return payload;
}

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return new Uint8Array(digest);
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function derEcdsaToP1363(der: Uint8Array, coordinateSize = 32): Uint8Array {
  if (der.length < 8 || der[0] !== 0x30) {
    throw new Error('不正なECDSA署名形式です');
  }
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
  if (offset + seqLen !== der.length) {
    throw new Error('ECDSA署名のデータ長が一致しません');
  }
  if (offset + 2 > der.length || der[offset] !== 0x02) {
    throw new Error('ECDSA署名(r)の解析に失敗しました');
  }
  const rLen = der[offset + 1];
  const rStart = offset + 2;
  if (rLen === 0 || rLen > coordinateSize + 1 || rStart + rLen > der.length) {
    throw new Error('ECDSA署名(r)の長さが不正です');
  }
  const rBytes = der.slice(rStart, rStart + rLen);
  if (rBytes.length > coordinateSize && rBytes[0] !== 0x00) {
    throw new Error('ECDSA署名(r)の形式が不正です');
  }
  offset = rStart + rLen;

  if (offset + 2 > der.length || der[offset] !== 0x02) {
    throw new Error('ECDSA署名(s)の解析に失敗しました');
  }
  const sLen = der[offset + 1];
  const sStart = offset + 2;
  if (sLen === 0 || sLen > coordinateSize + 1 || sStart + sLen > der.length || sStart + sLen !== der.length) {
    throw new Error('ECDSA署名(s)の長さが不正です');
  }
  const sBytes = der.slice(sStart, sStart + sLen);
  if (sBytes.length > coordinateSize && sBytes[0] !== 0x00) {
    throw new Error('ECDSA署名(s)の形式が不正です');
  }

  const out = new Uint8Array(coordinateSize * 2);
  const rTrim = rBytes.length > coordinateSize ? rBytes.slice(rBytes.length - coordinateSize) : rBytes;
  const sTrim = sBytes.length > coordinateSize ? sBytes.slice(sBytes.length - coordinateSize) : sBytes;
  out.set(rTrim, coordinateSize - rTrim.length);
  out.set(sTrim, coordinateSize * 2 - sTrim.length);
  return out;
}

export function parseAuthData(authData: Uint8Array): {
  rpIdHash: Uint8Array;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  signCount: number;
} {
  if (authData.length < 37) {
    throw new Error('authenticatorDataが不正です');
  }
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

export function extractAuthDataFromAttestation(attestationObjectB64: string): Uint8Array | null {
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
      if (info < 24) {
        len = info;
      } else if (info === 24) {
        len = bytes[pos + 1];
        dataStart = pos + 2;
      } else if (info === 25) {
        len = (bytes[pos + 1] << 8) | bytes[pos + 2];
        dataStart = pos + 3;
      } else {
        continue;
      }
      if (dataStart + len <= bytes.length && len >= 37) {
        return bytes.slice(dataStart, dataStart + len);
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function verifyClientDataAndRp(
  clientDataJSONB64: string,
  expectedType: 'webauthn.create' | 'webauthn.get',
  expectedChallenge: string,
  expectedOrigin: string
) {
  const clientDataRaw = base64UrlToBytes(clientDataJSONB64);
  const clientData = JSON.parse(new TextDecoder().decode(clientDataRaw));
  if (clientData.type !== expectedType) {
    throw new Error(`WebAuthn type mismatch: ${clientData.type}`);
  }
  if (clientData.challenge !== expectedChallenge) {
    throw new Error('チャレンジ値が一致しません');
  }
  if (!expectedOrigin || clientData.origin !== expectedOrigin) {
    throw new Error('オリジンが一致しません');
  }
  if (clientData.crossOrigin === true) {
    throw new Error('クロスオリジン認証は禁止されています');
  }
  return { clientData, clientDataRaw };
}

export async function validateSpkiPublicKey(publicKeySpkiB64: string, algorithm: number): Promise<void> {
  if (!isValidBase64Url(publicKeySpkiB64, 2048)) {
    throw new Error('公開鍵データ形式が不正です');
  }
  const spkiBytes = base64UrlToBytes(publicKeySpkiB64);
  if (algorithm === -7) {
    await crypto.subtle.importKey(
      'spki',
      spkiBytes as BufferSource,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    return;
  }
  if (algorithm === -257) {
    await crypto.subtle.importKey(
      'spki',
      spkiBytes as BufferSource,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    return;
  }
  throw new Error(`未対応の公開鍵アルゴリズムです: ${algorithm}`);
}

export async function verifyWebAuthnAssertionSignature(params: {
  publicKeySpkiB64: string;
  algorithm: number;
  authenticatorDataB64: string;
  clientDataJSONB64: string;
  signatureB64: string;
  rpId: string;
}): Promise<boolean> {
  const { publicKeySpkiB64, algorithm, authenticatorDataB64, clientDataJSONB64, signatureB64, rpId } = params;
  const authData = base64UrlToBytes(authenticatorDataB64);
  const parsed = parseAuthData(authData);
  const expectedRpHash = await sha256(new TextEncoder().encode(rpId));
  if (!constantTimeEqual(parsed.rpIdHash, expectedRpHash)) {
    throw new Error('RP IDハッシュが一致しません');
  }
  if (!parsed.userPresent) {
    throw new Error('ユーザー確認フラグ(UP)が無効です');
  }

  const clientDataHash = await sha256(base64UrlToBytes(clientDataJSONB64));
  const signedData = new Uint8Array(authData.length + clientDataHash.length);
  signedData.set(authData, 0);
  signedData.set(clientDataHash, authData.length);

  const spkiBytes = base64UrlToBytes(publicKeySpkiB64);
  const sigBytes = base64UrlToBytes(signatureB64);

  if (algorithm === -7) {
    const key = await crypto.subtle.importKey(
      'spki',
      spkiBytes as BufferSource,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const p1363Sig = derEcdsaToP1363(sigBytes, 32);
    return crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      p1363Sig as BufferSource,
      signedData as BufferSource
    );
  }

  if (algorithm === -257) {
    const key = await crypto.subtle.importKey(
      'spki',
      spkiBytes as BufferSource,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    return crypto.subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      key,
      sigBytes as BufferSource,
      signedData as BufferSource
    );
  }

  throw new Error(`未対応の公開鍵アルゴリズムです: ${algorithm}`);
}

export function validatePqPublicKey(pqPublicKeyB64: string): Uint8Array {
  if (!isValidBase64Url(pqPublicKeyB64, 4096)) {
    throw new Error('耐量子公開鍵(ML-DSA-65)形式が不正です');
  }
  const bytes = base64UrlToBytes(pqPublicKeyB64);
  if (bytes.byteLength !== ML_DSA_65_PK_BYTES) {
    throw new Error(`耐量子公開鍵長が不正です (${bytes.byteLength}B)`);
  }
  return bytes;
}

export function verifyPqSignature(pqPublicKeyB64: string, pqSignatureB64: string, message: string): boolean {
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

export interface FirebaseServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

const FIREBASE_APP_ID = 'c_68da442d1d346823_migration_html-842';
let cachedGoogleToken: { token: string; expMs: number; clientEmail: string } | null = null;

export function parseFirebaseServiceAccount(env: {
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
}): FirebaseServiceAccount | null {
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

async function signRs256Jwt(
  payload: Record<string, unknown>,
  privateKeyPem: string
): Promise<string> {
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

export async function getGoogleDatastoreAccessToken(sa: FirebaseServiceAccount): Promise<string> {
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
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(decodeFirestoreValue)
      : [];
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

export async function fetchFirestorePublicDocWithToken(
  projectId: string,
  bearerToken: string,
  collectionName: string,
  docId: string,
  appCheckToken?: string
): Promise<Record<string, any> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/artifacts/${FIREBASE_APP_ID}/public/data/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const headers: Record<string, string> = { Authorization: `Bearer ${bearerToken}` };
  if (appCheckToken) {
    headers['X-Firebase-AppCheck'] = appCheckToken;
  }
  const resp = await fetchWithTimeout(url, { headers });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    throw new Error(`Firestore検証読み取りエラー (${resp.status})`);
  }
  const docJson = (await resp.json()) as any;
  const out: Record<string, any> = {};
  const fields = docJson?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

export function encodeFirestoreValue(val: any): Record<string, any> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val) && Number.isSafeInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: Number.isFinite(val) ? val : 0 };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeFirestoreValue(item))
      }
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeFirestoreDocument(docJson: any): { id: string; data: Record<string, any> } {
  const fullName = String(docJson?.name || '');
  const id = fullName.split('/').pop() || '';
  const data: Record<string, any> = {};
  const fields = docJson?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    data[k] = decodeFirestoreValue(v);
  }
  return { id, data };
}

export async function fetchFirestorePublicDoc(
  sa: FirebaseServiceAccount,
  collectionName: string,
  docId: string
): Promise<Record<string, any> | null> {
  const token = await getGoogleDatastoreAccessToken(sa);
  return fetchFirestorePublicDocWithToken(sa.projectId, token, collectionName, docId);
}

export async function patchFirestorePublicDoc(params: {
  sa: FirebaseServiceAccount;
  collectionName: string;
  docId: string;
  fields: Record<string, any>;
  deleteFieldPaths?: string[];
  replaceWholeDoc?: boolean;
}): Promise<void> {
  const { sa, collectionName, docId, fields, deleteFieldPaths = [], replaceWholeDoc = false } = params;
  const token = await getGoogleDatastoreAccessToken(sa);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/databases/(default)/documents/artifacts/${FIREBASE_APP_ID}/public/data/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;

  const encodedFields: Record<string, any> = {};
  const maskPaths = new Set<string>(deleteFieldPaths);
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      encodedFields[k] = encodeFirestoreValue(v);
      maskPaths.add(k);
    }
  }

  let url = baseUrl;
  if (!replaceWholeDoc) {
    const qs = Array.from(maskPaths)
      .map((fp) => `updateMask.fieldPaths=${encodeURIComponent(fp)}`)
      .join('&');
    if (qs) url = `${baseUrl}?${qs}`;
  }

  const resp = await fetchWithTimeout(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ fields: encodedFields })
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore書き込みエラー (${resp.status}): ${stripControlChars(errText, 120)}`);
  }
}

export async function queryFirestorePublicCollection(params: {
  sa: FirebaseServiceAccount;
  collectionName: string;
  fieldPath: string;
  op: 'EQUAL' | 'ARRAY_CONTAINS';
  value: string;
  limit?: number;
}): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { sa, collectionName, fieldPath, op, value, limit = 10 } = params;
  const token = await getGoogleDatastoreAccessToken(sa);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/databases/(default)/documents/artifacts/${FIREBASE_APP_ID}/public/data:runQuery`;
  const resp = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collectionName }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op,
            value: { stringValue: value }
          }
        },
        limit
      }
    })
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestoreクエリエラー (${resp.status}): ${stripControlChars(errText, 120)}`);
  }
  const rows = (await resp.json()) as any[];
  if (!Array.isArray(rows)) return [];
  const results: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (row?.document?.name) {
      results.push(decodeFirestoreDocument(row.document));
    }
  }
  return results;
}

export async function listFirestorePublicCollectionPage(params: {
  sa: FirebaseServiceAccount;
  collectionName: string;
  pageSize?: number;
  pageToken?: string;
}): Promise<{ docs: Array<{ id: string; data: Record<string, any> }>; nextPageToken: string }> {
  const { sa, collectionName, pageSize = 100, pageToken = '' } = params;
  const boundedSize = Math.max(1, Math.min(300, Math.floor(pageSize)));
  const token = await getGoogleDatastoreAccessToken(sa);
  const qs = new URLSearchParams({ pageSize: String(boundedSize) });
  if (pageToken) qs.set('pageToken', pageToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/databases/(default)/documents/artifacts/${FIREBASE_APP_ID}/public/data/${encodeURIComponent(collectionName)}?${qs.toString()}`;
  const resp = await fetchWithTimeout(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore一覧取得エラー (${resp.status}): ${stripControlChars(errText, 120)}`);
  }
  const json = (await resp.json()) as any;
  const rawDocs = Array.isArray(json?.documents) ? json.documents : [];
  const docs = rawDocs
    .filter((d: any) => d?.name)
    .map((d: any) => decodeFirestoreDocument(d));
  return {
    docs,
    nextPageToken: typeof json?.nextPageToken === 'string' ? json.nextPageToken : ''
  };
}

export async function verifyPasskeyAgainstFirestoreWithBearerToken(params: {
  projectId?: string;
  idToken: string;
  userId: string;
  credentialId: string;
}): Promise<{
  authoritativePasskey: any;
}> {
  const { projectId = 'wasechat-c6d1f', idToken, userId, credentialId } = params;
  if (!/^[a-zA-Z0-9_\-]{1,48}$/.test(userId)) {
    throw new Error('不正なWasechat IDです');
  }
  const banDoc = await fetchFirestorePublicDocWithToken(projectId, idToken, 'bans', userId).catch(() => null);
  if (banDoc?.banned === true) {
    throw new Error('このアカウントは現在利用制限されています');
  }
  const [userDoc, privateDoc] = await Promise.all([
    fetchFirestorePublicDocWithToken(projectId, idToken, 'users', userId),
    fetchFirestorePublicDocWithToken(projectId, idToken, 'users_private', userId).catch(() => null)
  ]);
  if (!userDoc) {
    throw new Error('対象ユーザーがFirestoreに見つかりません');
  }
  const privatePasskeys = Array.isArray(privateDoc?.passkeys) ? privateDoc.passkeys : [];
  const legacyPasskeys = Array.isArray(userDoc.passkeys) ? userDoc.passkeys : [];
  const authoritativePasskey =
    privatePasskeys.find((p: any) => p && p.id === credentialId) ||
    legacyPasskeys.find((p: any) => p && p.id === credentialId);
  if (!authoritativePasskey || !authoritativePasskey.publicKey) {
    throw new Error('Firestore上の登録済みパスキーが見つかりません');
  }
  return { authoritativePasskey };
}

export async function verifyPasskeyAgainstFirestoreAndMintToken(params: {
  sa: FirebaseServiceAccount;
  userId: string;
  credentialId: string;
  pqVerified: boolean;
}): Promise<{
  authoritativePasskey: any;
  targetUid: string;
}> {
  const { sa, userId, credentialId } = params;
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
  if (!userDoc) {
    throw new Error('対象ユーザーがFirestoreに見つかりません');
  }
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
  if (!targetUid) {
    throw new Error('ユーザーにFirebase UIDが未割り当てです');
  }
  return { authoritativePasskey, targetUid };
}

export async function createFirebaseCustomToken(params: {
  sa: FirebaseServiceAccount;
  uid: string;
  claims?: Record<string, unknown>;
}): Promise<string> {
  const { sa, uid, claims } = params;
  const iat = Math.floor(Date.now() / 1000);
  return signRs256Jwt(
    {
      iss: sa.clientEmail,
      sub: sa.clientEmail,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat,
      exp: iat + 300,
      uid,
      ...(claims ? { claims } : {})
    },
    sa.privateKeyPem
  );
}

let cachedFirebaseJwks: { keys: any[]; expMs: number } | null = null;

async function getFirebasePublicJwks(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedFirebaseJwks && cachedFirebaseJwks.expMs > now && cachedFirebaseJwks.keys.length > 0) {
    return cachedFirebaseJwks.keys;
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
  cachedFirebaseJwks = { keys, expMs: now + ttlMs };
  return keys;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId = 'wasechat-c6d1f'
): Promise<{ uid: string; email?: string; emailVerified?: boolean; signInProvider?: string }> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 16384) {
    throw new Error('Firebase認証トークンが指定されていません');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Firebase認証トークン形式が不正です');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: any;
  let payload: any;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(headerB64)));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
  } catch {
    throw new Error('Firebase認証トークンの解析に失敗しました');
  }
  if (header?.alg !== 'RS256' || !header?.kid) {
    throw new Error('サポートされていないトークン署名方式です');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload?.aud !== expectedProjectId) {
    throw new Error('トークンの対象プロジェクト(aud)が一致しません');
  }
  if (payload?.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error('トークンの発行者(iss)が一致しません');
  }
  if (typeof payload?.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    throw new Error('トークンのユーザーID(sub)が不正です');
  }
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase認証トークンの有効期限が切れています');
  }
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase認証トークンの発行時刻が不正です');
  }

  let jwks = await getFirebasePublicJwks(false);
  let jwk = jwks.find((k: any) => k?.kid === header.kid);
  if (!jwk) {
    jwks = await getFirebasePublicJwks(true);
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
  const sigBytes = base64UrlToBytes(sigB64);
  const signedBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const ok = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    cryptoKey,
    sigBytes as BufferSource,
    signedBytes as BufferSource
  );
  if (!ok) {
    throw new Error('Firebase認証トークンの署名検証に失敗しました');
  }
  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: Boolean(payload.email_verified),
    signInProvider: typeof payload?.firebase?.sign_in_provider === 'string' ? payload.firebase.sign_in_provider : undefined
  };
}


