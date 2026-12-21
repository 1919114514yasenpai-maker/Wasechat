// Cloudflare Worker: Wasechat Web Push Sender (Pure Web Crypto RFC 8291 aes128gcm + VAPID ES256)
// Deployable on Cloudflare Workers Free Tier with zero runtime dependencies.
// IMPORTANT: If you already have custom code running in the Cloudflare Dashboard for `wasechat-push`,
// paste/merge it here before enabling Git Integration so live notifications keep your exact behavior.

export interface Env {
  ALLOWED_ORIGINS?: string;
  FIREBASE_PROJECT_ID?: string;
  VAPID_SUBJECT?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
}

const DEFAULT_FIREBASE_PROJECT_ID = 'wasechat-c6d1f';

const MAX_BODY_BYTES = 16 * 1024;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 30;
const SAFE_PUSH_URL_REGEX = /^\/(?:\?(?:room|inviteRoom)=[a-zA-Z0-9_\-]{1,128})?$/;

const DEFAULT_TRUSTED_ORIGINS = [
  'https://wasechat-c6d1f.web.app',
  'https://wasechat-c6d1f.firebaseapp.com',
  'https://ais-dev-6ojzjvjuc57edlq5kzxhjo-*.run.app',
  'https://ais-pre-6ojzjvjuc57edlq5kzxhjo-*.run.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const ipRateLimits = new Map<string, { count: number; resetAt: number }>();
let cachedJwks: { keys: JsonWebKey[]; expMs: number } | null = null;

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

function stripControlChars(input: unknown, maxLen: number): string {
  return String(input ?? '')
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim()
    .slice(0, maxLen);
}

async function getFirebaseJwks(force = false): Promise<JsonWebKey[]> {
  const now = Date.now();
  if (!force && cachedJwks && cachedJwks.expMs > now && cachedJwks.keys.length > 0) {
    return cachedJwks.keys;
  }
  const resp = await fetchWithTimeout(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    undefined,
    8000
  );
  if (!resp.ok) throw new Error(`Firebase JWKS fetch failed (${resp.status})`);
  const cc = resp.headers.get('cache-control') || '';
  const m = cc.match(/max-age=(\d+)/i);
  const ttlMs = m ? Math.max(60_000, Number(m[1]) * 1000) : 3600_000;
  const data = (await resp.json()) as { keys?: JsonWebKey[] };
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  cachedJwks = { keys, expMs: now + ttlMs };
  return keys;
}

async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string
): Promise<{ uid: string; signInProvider?: string }> {
  if (!idToken || idToken.length > 16384) throw new Error('Missing token');
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Invalid token format');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(new TextDecoder().decode(b64UrlToBytes(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(b64UrlToBytes(payloadB64)));
  if (header?.alg !== 'RS256' || !header?.kid) throw new Error('Unsupported algorithm');
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload?.aud !== expectedProjectId) throw new Error('Audience mismatch');
  if (payload?.iss !== `https://securetoken.google.com/${expectedProjectId}`) throw new Error('Issuer mismatch');
  if (typeof payload?.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw new Error('Invalid subject');
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) throw new Error('Token expired');
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) throw new Error('Invalid issued-at');

  let jwks = await getFirebaseJwks(false);
  let jwk = jwks.find((k: any) => k?.kid === header.kid);
  if (!jwk) {
    jwks = await getFirebaseJwks(true);
    jwk = jwks.find((k: any) => k?.kid === header.kid);
  }
  if (!jwk) throw new Error('Signing key not found');

  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    b64UrlToBytes(sigB64) as BufferSource,
    new TextEncoder().encode(`${headerB64}.${payloadB64}`) as BufferSource
  );
  if (!ok) throw new Error('Invalid signature');
  return {
    uid: payload.sub,
    signInProvider: typeof payload?.firebase?.sign_in_provider === 'string'
      ? payload.firebase.sign_in_provider
      : undefined,
  };
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  if (ipRateLimits.size > 2000) {
    for (const [k, v] of Array.from(ipRateLimits.entries())) {
      if (now > v.resetAt) ipRateLimits.delete(k);
    }
  }
  const cur = ipRateLimits.get(ip);
  if (!cur || now > cur.resetAt) {
    ipRateLimits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (cur.count >= RATE_LIMIT_MAX_REQ) return false;
  cur.count += 1;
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
  const raw = (env.ALLOWED_ORIGINS || '').trim();
  const patterns = raw && raw !== '*' ? raw.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_TRUSTED_ORIGINS;
  const normalized = `${parsed.protocol}//${parsed.host}`;
  for (const pattern of patterns) {
    if (pattern === '*') continue;
    if (pattern === normalized) return true;
    if (pattern.includes('*')) {
      const [patProto, patHost] = pattern.split('://');
      if (!patProto || !patHost || patProto !== parsed.protocol.replace(':', '')) continue;
      if (patHost.startsWith('*.')) {
        const suffix = patHost.slice(1);
        if (parsed.hostname.endsWith(suffix) && parsed.hostname.length > suffix.length) return true;
      } else {
        const idx = patHost.indexOf('*');
        if (idx !== -1 && patHost.indexOf('*', idx + 1) === -1) {
          const prefix = patHost.slice(0, idx);
          const suffix = patHost.slice(idx + 1);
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

function isSafePushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length < 12 || endpoint.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':')
  ) {
    return false;
  }
  return (
    host === 'fcm.googleapis.com' ||
    host === 'updates.push.services.mozilla.com' ||
    host === 'push.api.opera.com' ||
    host.endsWith('.push.apple.com') ||
    host.endsWith('.notify.windows.com') ||
    host.endsWith('.push.samsungosp.com')
  );
}

function sanitizePushUrl(url: unknown): string {
  if (typeof url !== 'string') return '/';
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return '/';
  return SAFE_PUSH_URL_REGEX.test(trimmed) ? trimmed : '/';
}

function buildHeaders(origin: string, env: Env): Record<string, string> {
  const allowed = origin && isOriginAllowed(origin, env);
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}),
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function b64UrlToBytes(input: string): Uint8Array {
  const norm = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.byteLength;
  }
  return out;
}

async function hkdfExtractAndExpand(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array> {
  const prkKey = await crypto.subtle.importKey('raw', salt as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const prk = new Uint8Array(await crypto.subtle.sign('HMAC', prkKey, ikm as BufferSource));
  const expandKey = await crypto.subtle.importKey('raw', prk as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const t1 = new Uint8Array(await crypto.subtle.sign('HMAC', expandKey, concatBytes(info, new Uint8Array([1])) as BufferSource));
  return t1.slice(0, length);
}

async function createVapidAuthorizationHeader(endpoint: string, subject: string, publicKeyB64: string, privateKeyB64: string): Promise<string> {
  const parsed = new URL(endpoint);
  const aud = `${parsed.protocol}//${parsed.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const enc = new TextEncoder();
  const header = bytesToB64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = bytesToB64Url(enc.encode(JSON.stringify({ aud, exp, sub: subject || 'mailto:admin@wasechat.example' })));
  const unsigned = `${header}.${claims}`;

  const pubBytes = b64UrlToBytes(publicKeyB64);
  if (pubBytes.byteLength !== 65 || pubBytes[0] !== 4) {
    throw new Error('Invalid VAPID_PUBLIC_KEY format');
  }
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: bytesToB64Url(pubBytes.slice(1, 33)),
    y: bytesToB64Url(pubBytes.slice(33, 65)),
    d: privateKeyB64.trim(),
    ext: true,
  };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned) as BufferSource)
  );
  return `vapid t=${unsigned}.${bytesToB64Url(sig)}, k=${publicKeyB64.trim()}`;
}

async function encryptWebPushPayload(
  plaintextBytes: Uint8Array,
  uaPublicKeyB64: string,
  authSecretB64: string
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const uaPublicBytes = b64UrlToBytes(uaPublicKeyB64);
  const authSecret = b64UrlToBytes(authSecretB64);
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes as BufferSource,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const asKeyPair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const asPublicBytes = new Uint8Array((await crypto.subtle.exportKey('raw', asKeyPair.publicKey)) as ArrayBuffer);
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPublicKey }, asKeyPair.privateKey, 256)
  );

  const keyInfo = concatBytes(enc.encode('WebPush: info\0'), uaPublicBytes, asPublicBytes);
  const ikm = await hkdfExtractAndExpand(authSecret, sharedSecret, keyInfo, 32);
  const cek = await hkdfExtractAndExpand(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExtractAndExpand(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cek as BufferSource, { name: 'AES-GCM' }, false, ['encrypt']);
  const padded = concatBytes(plaintextBytes, new Uint8Array([2]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, aesKey, padded as BufferSource)
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, recordSize, new Uint8Array([asPublicBytes.byteLength]), asPublicBytes);
  return concatBytes(header, ciphertext);
}

async function deliverPush(
  env: Env,
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payloadJson: string
): Promise<{ status: number; ok: boolean; gone?: boolean; errorDetail?: string }> {
  const plaintext = new TextEncoder().encode(payloadJson);
  const encrypted = await encryptWebPushPayload(plaintext, subscription.keys.p256dh, subscription.keys.auth);
  const authorization = await createVapidAuthorizationHeader(
    subscription.endpoint,
    env.VAPID_SUBJECT || 'mailto:admin@wasechat.example',
    env.VAPID_PUBLIC_KEY!,
    env.VAPID_PRIVATE_KEY!
  );
  const resp = await fetchWithTimeout(
    subscription.endpoint,
    {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
      },
      body: encrypted as BufferSource,
    },
    10000
  );
  if (resp.status === 404 || resp.status === 410) {
    return { status: 410, ok: false, gone: true };
  }
  if (!resp.ok) {
    return { status: resp.status, ok: false };
  }
  return { status: resp.status, ok: true };
}

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const reqOrigin = request.headers.get('Origin') || '';
    const headers = buildHeaders(reqOrigin, env);

    if (request.method === 'OPTIONS') {
      if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
        return jsonResponse({ error: '許可されていないオリジンです' }, 403, headers);
      }
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    if (request.method === 'GET' && (path === '' || path === '/health')) {
      return jsonResponse(
        {
          ok: true,
          service: 'wasechat-push',
          vapidConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
        },
        200,
        headers
      );
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRateLimit(clientIp)) {
      return jsonResponse(
        { error: 'リクエスト回数が上限に達しました。1分後に再試行してください。' },
        429,
        { ...headers, 'Retry-After': '60' }
      );
    }

    if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
      return jsonResponse({ error: '許可されていないオリジンからのアクセスです' }, 403, headers);
    }

    if (request.method !== 'POST' || path !== '/send-push') {
      return jsonResponse({ error: 'Not found' }, 404, headers);
    }

    const authHeader = String(request.headers.get('Authorization') || '').trim();
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse({ error: 'Push送信には認証トークンが必要です' }, 401, headers);
    }
    const projectId = String(env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
    try {
      await verifyFirebaseIdToken(authHeader.slice(7).trim(), projectId);
    } catch {
      return jsonResponse({ error: '認証トークンが無効です' }, 401, headers);
    }

    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
      return jsonResponse(
        { error: 'サーバー設定エラー: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY が未設定です' },
        503,
        headers
      );
    }

    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) {
        return jsonResponse({ error: 'リクエストサイズが大きすぎます' }, 413, headers);
      }
      const body = JSON.parse(raw || '{}') as Record<string, any>;
      const sub = body?.subscription;
      if (!sub || !isSafePushEndpoint(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) {
        return jsonResponse({ error: '不正なPushサブスクリプションです' }, 400, headers);
      }

      const rawRoomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
      const safeRoomId = /^[a-zA-Z0-9_\-]{1,128}$/.test(rawRoomId) ? rawRoomId : undefined;
      const safeTag = typeof body.tag === 'string' ? stripControlChars(body.tag, 80) : '';
      const notificationPayload = JSON.stringify({
        title: stripControlChars(body.title || 'Wasechat', 120) || 'Wasechat',
        body: stripControlChars(body.body || '', 300),
        ...(safeTag ? { tag: safeTag } : {}),
        url: sanitizePushUrl(body.url),
        ...(safeRoomId ? { roomId: safeRoomId } : {}),
      });

      const delayMs = Math.max(0, Math.min(10000, Math.floor(Number(body.delay) || 0)));
      if (delayMs > 0) {
        ctx.waitUntil(
          new Promise((resolve) => setTimeout(resolve, delayMs))
            .then(() => deliverPush(env, sub, notificationPayload))
            .catch((err) => console.warn('[PUSH WORKER] delayed send failed:', err?.message))
        );
        return jsonResponse({ ok: true, scheduled: true, delayMs }, 202, headers);
      }

      const result = await deliverPush(env, sub, notificationPayload);
      if (result.gone) {
        return jsonResponse({ ok: false, gone: true }, 410, headers);
      }
      if (!result.ok) {
        return jsonResponse(
          { ok: false, error: `Push service returned ${result.status}` },
          502,
          headers
        );
      }
      return jsonResponse({ ok: true }, 200, headers);
    } catch (err: any) {
      console.warn('[PUSH WORKER] send failed:', err?.message);
      return jsonResponse({ ok: false, error: 'Push送信に失敗しました' }, 400, headers);
    }
  },
};
