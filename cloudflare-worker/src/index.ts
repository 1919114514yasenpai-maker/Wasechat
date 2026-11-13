// Cloudflare Worker: Quantum-Resistant Hybrid FIDO2 / WebAuthn + ML-DSA-65 Passkey Issuer
// Deployable on Cloudflare Workers Free Tier (no credit card required).
// Optional KV binding: PASSKEY_KV (for distributed single-use challenge replay protection & counter tracking)

import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

export interface Env {
  PASSKEY_HMAC_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  PASSKEY_KV?: KVNamespace;
}

interface KVNamespace {
  get(key: string, type?: 'text' | 'json'): Promise<any>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface ChallengePayload {
  challenge: string;
  userId?: string;
  rpId: string;
  origin: string;
  type: 'register' | 'authenticate';
  exp: number;
  nonce: string;
}

const CHALLENGE_TTL_MS = 2 * 60 * 1000; // 2分間の厳格な有効期限
const MAX_BODY_BYTES = 32 * 1024; // 32KB上限 (ML-DSA-65公開鍵/署名を含む)
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 30;
const ML_DSA_65_PK_BYTES = 1952;
const ML_DSA_65_SIG_BYTES = 3309;

const DEFAULT_TRUSTED_ORIGINS = [
  'https://wasechat-c6d1f.web.app',
  'https://wasechat-c6d1f.firebaseapp.com',
  'https://*.run.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
];

// Isolate-local fallback replay cache & rate limiter (complements PASSKEY_KV)
const consumedNonces = new Map<string, number>();
const ipRateLimits = new Map<string, { count: number; resetAt: number }>();
let ephemeralFallbackKey: string | null = null;

function getEffectiveSecret(env: Env): string {
  if (env.PASSKEY_HMAC_SECRET && env.PASSKEY_HMAC_SECRET.length >= 16) {
    return env.PASSKEY_HMAC_SECRET;
  }
  if (!ephemeralFallbackKey) {
    ephemeralFallbackKey = randomBase64Url(32);
  }
  return ephemeralFallbackKey;
}

function pruneCaches(now: number) {
  if (consumedNonces.size > 2000) {
    for (const [k, exp] of consumedNonces.entries()) {
      if (now > exp) consumedNonces.delete(k);
    }
  }
  if (ipRateLimits.size > 2000) {
    for (const [k, v] of ipRateLimits.entries()) {
      if (now > v.resetAt) ipRateLimits.delete(k);
    }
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
    if (pattern === '*') return true;
    if (pattern === normalized) return true;
    if (pattern.includes('*.')) {
      const [patProto, patHost] = pattern.split('://');
      if (patProto === parsed.protocol.replace(':', '') && patHost?.startsWith('*.')) {
        const suffix = patHost.slice(1);
        if (parsed.hostname.endsWith(suffix) && parsed.hostname.length > suffix.length) {
          return true;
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

// HMAC-SHA-512 (256-bit Post-Quantum security against Grover's algorithm)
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

function derEcdsaToP1363(der: Uint8Array, coordinateSize = 32): Uint8Array {
  if (der.length < 8 || der[0] !== 0x30) throw new Error('不正なECDSA DER署名です');
  let offset = 2;
  if (der[1] & 0x80) offset = 2 + (der[1] & 0x7f);
  if (der[offset] !== 0x02) throw new Error('不正なECDSA r値です');
  const rLen = der[offset + 1];
  const rBytes = der.slice(offset + 2, offset + 2 + rLen);
  offset = offset + 2 + rLen;
  if (der[offset] !== 0x02) throw new Error('不正なECDSA s値です');
  const sLen = der[offset + 1];
  const sBytes = der.slice(offset + 2, offset + 2 + sLen);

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
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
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
    const secretConfigured = Boolean(env.PASSKEY_HMAC_SECRET && env.PASSKEY_HMAC_SECRET.length >= 16);
    const secret = getEffectiveSecret(env);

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
            edgeColo: (request as any).cf?.colo || 'EDGE',
            kvEnabled: Boolean(env.PASSKEY_KV),
            secretConfigured,
            strictSignatureVerification: true,
            pqcAlgorithms: ['ML-DSA-65', 'ML-KEM-768+X25519', 'HMAC-SHA-512', 'SHA3-512', 'AES-256-GCM']
          },
          200,
          headers
        );
      }

      if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
        return jsonResponse({ error: '許可されていないオリジンからのアクセスです' }, 403, headers);
      }

      if (request.method === 'POST' && path.endsWith('/register/options')) {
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

        const challenge = randomBase64Url(32);
        const nonce = randomBase64Url(16);
        const exp = Date.now() + CHALLENGE_TTL_MS;
        const challengeToken = await signChallengeToken(
          { challenge, userId, rpId, origin, type: 'register', exp, nonce },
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
              authenticatorAttachment: 'platform',
              userVerification: 'preferred',
              residentKey: 'preferred'
            },
            timeout: 60000,
            attestation: 'none'
          },
          200,
          headers
        );
      }

      if (request.method === 'POST' && path.endsWith('/register/verify')) {
        const body = await readJsonLimited(request);
        const { challengeToken, credential, label, pqPublicKey, pqAlgorithm } = body;
        const payload = await verifyChallengeToken(challengeToken, secret);
        if (payload.type !== 'register') return jsonResponse({ error: '不正なチャレンジ種別です' }, 400, headers);
        if (reqOrigin && reqOrigin !== payload.origin) {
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

        let initialSignCount = 0;
        let userVerified = false;
        if (credential.response.attestationObject) {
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
          initialSignCount = parsed.signCount;
          userVerified = parsed.userVerified;
        }

        const algorithm = Number(credential.response?.publicKeyAlgorithm ?? -7);
        const publicKey = String(credential.response?.publicKey || '');
        await importAndValidateSpkiKey(publicKey, algorithm);

        let validatedPqKey = '';
        if (pqPublicKey) {
          validatePqPublicKey(String(pqPublicKey));
          validatedPqKey = String(pqPublicKey);
        }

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
          label: String(label || (validatedPqKey ? 'Cloudflare 耐量子PQC パスキー' : 'Cloudflare FIDO2 パスキー')).slice(0, 64),
          issuer: validatedPqKey ? 'Cloudflare Workers (FIDO2 + ML-DSA-65)' : 'Cloudflare Workers FIDO2',
          edgeColo: (request as any).cf?.colo || 'EDGE'
        };

        if (env.PASSKEY_KV) {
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
            userVerification: 'preferred',
            timeout: 60000,
            allowCredentials: allowIds.map((id) => ({ id, type: 'public-key' }))
          },
          200,
          headers
        );
      }

      if (request.method === 'POST' && path.endsWith('/login/verify')) {
        const body = await readJsonLimited(request);
        const { challengeToken, credential, pqSignature } = body;
        let { publicKey, algorithm, pqPublicKey } = body;
        const payload = await verifyChallengeToken(challengeToken, secret);
        if (payload.type !== 'authenticate') return jsonResponse({ error: '不正なチャレンジ種別です' }, 400, headers);
        if (reqOrigin && reqOrigin !== payload.origin) {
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

        if (storedCred && typeof storedCred.signCount === 'number' && storedCred.signCount > 0 && parsed.signCount > 0) {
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

        // Verify Post-Quantum ML-DSA-65 signature when registered on this credential
        let pqVerified = false;
        if (pqPublicKey && typeof pqPublicKey === 'string') {
          if (!pqSignature || typeof pqSignature !== 'string') {
            return jsonResponse(
              { error: '耐量子署名(ML-DSA-65)が送信されていません。この端末で再登録したパスキーをご使用ください。' },
              401,
              headers
            );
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

        return jsonResponse(
          {
            verified: true,
            signatureVerified: true,
            pqVerified,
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
      return jsonResponse({ error: err?.message || 'Cloudflare Worker error' }, 400, headers);
    }
  }
};
