export interface Env {
  ALLOWED_ORIGINS?: string;
  FIREBASE_APP_ID?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
}

interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

interface PushSubscriptionData {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceId?: string;
}

const DEFAULT_FIREBASE_PROJECT_ID = 'wasechat-c6d1f';
const DEFAULT_APP_ID = 'c_68da442d1d346823_migration_html-842';
const DEFAULT_VAPID_SUBJECT = 'https://wasechat-c6d1f.web.app';

const MAX_BODY_BYTES = 16 * 1024;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 30;
const MAX_PUSH_MESSAGE_AGE_MS = 5 * 60 * 1000;
const SAFE_PUSH_URL_REGEX = /^\/(?:\?(?:room|inviteRoom)=[a-zA-Z0-9_\-]{1,128})?$/;
const SAFE_ROOM_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const SAFE_WASE_ID_REGEX = /^[a-zA-Z0-9_\-]{1,48}$/;
const SAFE_MESSAGE_ID_REGEX = /^msg_[a-zA-Z0-9_\-]{1,120}$/;

const DEFAULT_TRUSTED_ORIGINS = [
  'https://wasechat-c6d1f.web.app',
  'https://wasechat-c6d1f.firebaseapp.com',
  'https://wasechat.abrdns.com',
  'https://ais-dev-6ojzjvjuc57edlq5kzxhjo-*.run.app',
  'https://ais-pre-6ojzjvjuc57edlq5kzxhjo-*.run.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const ipRateLimits = new Map<string, { count: number; resetAt: number }>();
let cachedJwks: { keys: JsonWebKey[]; expMs: number } | null = null;
let cachedAccessToken: { token: string; expMs: number; clientEmail: string } | null = null;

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

function parseServiceAccount(env: Env): ServiceAccount | null {
  try {
    if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
      if (parsed?.project_id && parsed?.client_email && parsed?.private_key) {
        return {
          projectId: String(parsed.project_id),
          clientEmail: String(parsed.client_email),
          privateKeyPem: String(parsed.private_key).replace(/\\n/g, '\n'),
        };
      }
    }
    if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
      return {
        projectId: String(env.FIREBASE_PROJECT_ID),
        clientEmail: String(env.FIREBASE_CLIENT_EMAIL),
        privateKeyPem: String(env.FIREBASE_PRIVATE_KEY).replace(/\\n/g, '\n'),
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

async function getServiceAccountAccessToken(sa: ServiceAccount): Promise<string> {
  const nowMs = Date.now();
  if (
    cachedAccessToken &&
    cachedAccessToken.clientEmail === sa.clientEmail &&
    cachedAccessToken.expMs - 60000 > nowMs
  ) {
    return cachedAccessToken.token;
  }
  const iat = Math.floor(nowMs / 1000);
  const enc = new TextEncoder();
  const headerB64 = bytesToB64Url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const payloadB64 = bytesToB64Url(
    enc.encode(
      JSON.stringify({
        iss: sa.clientEmail,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: 'https://oauth2.googleapis.com/token',
        iat,
        exp: iat + 3600,
      })
    )
  );
  const unsigned = `${headerB64}.${payloadB64}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8Bytes(sa.privateKeyPem) as BufferSource,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned) as BufferSource)
  );
  const jwt = `${unsigned}.${bytesToB64Url(sig)}`;
  const resp = await fetchWithTimeout(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
    },
    8000
  );
  const data = (await resp.json().catch(() => null)) as any;
  if (!resp.ok || !data?.access_token) {
    throw new Error('Firebase Service Account token fetch failed');
  }
  cachedAccessToken = {
    token: data.access_token,
    expMs: nowMs + Number(data.expires_in || 3600) * 1000,
    clientEmail: sa.clientEmail,
  };
  return data.access_token;
}

function decodeFirestoreVal(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) {
    const ms = Date.parse(String(val.timestampValue));
    return Number.isFinite(ms) ? ms : 0;
  }
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values) ? val.arrayValue.values.map(decodeFirestoreVal) : [];
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreVal(v);
    }
    return out;
  }
  return undefined;
}

function encodeFirestoreVal(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(encodeFirestoreVal) } };
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = encodeFirestoreVal(v);
    }
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function decodeFirestoreFields(docJson: any): Record<string, any> | null {
  if (!docJson || typeof docJson !== 'object' || !docJson.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(docJson.fields)) {
    out[k] = decodeFirestoreVal(v);
  }
  return out;
}

async function fetchFirestoreDoc(
  sa: ServiceAccount,
  appId: string,
  collectionName: string,
  docId: string
): Promise<Record<string, any> | null> {
  const token = await getServiceAccountAccessToken(sa);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    sa.projectId
  )}/databases/(default)/documents/artifacts/${encodeURIComponent(
    appId
  )}/public/data/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const resp = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${token}` } }, 8000);
  if (resp.status === 404) return null;
  if (!resp.ok) {
    throw new Error(`Firestore read failed (${collectionName}/${docId}: ${resp.status})`);
  }
  const data = await resp.json().catch(() => null);
  return decodeFirestoreFields(data);
}

async function patchUserPushSubscription(
  sa: ServiceAccount,
  appId: string,
  userId: string,
  nextPushSub: Record<string, any> | null
): Promise<void> {
  const token = await getServiceAccountAccessToken(sa);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    sa.projectId
  )}/databases/(default)/documents/artifacts/${encodeURIComponent(
    appId
  )}/public/data/users_private/${encodeURIComponent(
    userId
  )}?updateMask.fieldPaths=pushSubscription&updateMask.fieldPaths=updatedAt`;
  await fetchWithTimeout(
    url,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          pushSubscription: encodeFirestoreVal(nextPushSub),
          updatedAt: encodeFirestoreVal(Date.now()),
        },
      }),
    },
    8000
  ).catch(() => {});
}

function userDocMatchesUid(userDoc: Record<string, any> | null, uid: string): boolean {
  if (!userDoc || !uid) return false;
  if (userDoc.authUid === uid) return true;
  if (Array.isArray(userDoc.authUids) && userDoc.authUids.includes(uid)) return true;
  return false;
}

function mergePublicAndPrivateUserDoc(
  publicDoc: Record<string, any> | null,
  privateDoc: Record<string, any> | null
): Record<string, any> | null {
  if (!publicDoc && !privateDoc) return null;
  const merged: Record<string, any> = {
    ...(publicDoc || {}),
    ...(privateDoc || {}),
  };
  if (merged.pushSubscription && typeof merged.pushSubscription === 'object') {
    const cleanPushSub = { ...merged.pushSubscription };
    delete cleanPushSub.e2eePubKey;
    delete cleanPushSub.e2eePubHistory;
    delete cleanPushSub.e2eeUpdatedAt;
    merged.pushSubscription = cleanPushSub;
  }
  return merged;
}

function isTargetMutedForRoom(userDoc: Record<string, any> | null, roomId: string): boolean {
  if (!userDoc || !roomId) return false;
  const muted = userDoc.mutedRooms;
  if (!muted || typeof muted !== 'object') return false;
  const val = muted[roomId];
  if (val === true) return true;
  if (typeof val === 'number' && Number.isFinite(val) && val > Date.now()) return true;
  return false;
}

function extractValidPushSubscriptions(pushSubData: any): PushSubscriptionData[] {
  if (!pushSubData || typeof pushSubData !== 'object') return [];
  const rawList: any[] = [];
  if (pushSubData.endpoint && pushSubData.keys?.p256dh && pushSubData.keys?.auth) {
    rawList.push(pushSubData);
  }
  if (Array.isArray(pushSubData.devices)) {
    rawList.push(...pushSubData.devices);
  }
  const seenEndpoints = new Set<string>();
  const seenKeys = new Set<string>();
  const out: PushSubscriptionData[] = [];
  for (const item of rawList) {
    if (
      item &&
      typeof item.endpoint === 'string' &&
      isSafePushEndpoint(item.endpoint) &&
      item.keys &&
      typeof item.keys.p256dh === 'string' &&
      item.keys.p256dh.length > 0 &&
      typeof item.keys.auth === 'string' &&
      item.keys.auth.length > 0 &&
      !seenEndpoints.has(item.endpoint) &&
      !seenKeys.has(item.keys.p256dh)
    ) {
      seenEndpoints.add(item.endpoint);
      seenKeys.add(item.keys.p256dh);
      const devId = typeof item.deviceId === 'string' && item.deviceId.trim() ? item.deviceId.trim() : '';
      out.push({
        endpoint: item.endpoint,
        keys: {
          p256dh: item.keys.p256dh,
          auth: item.keys.auth,
        },
        ...(devId ? { deviceId: devId } : {}),
      });
    }
  }
  return out.slice(0, 3);
}

function removeExpiredEndpointsFromPushSub(
  existingData: any,
  expiredEndpoints: Set<string>
): Record<string, any> | null {
  const remaining = extractValidPushSubscriptions(existingData).filter(
    (s) => !expiredEndpoints.has(s.endpoint)
  );
  if (remaining.length === 0) return null;
  return {
    endpoint: remaining[0].endpoint,
    keys: remaining[0].keys,
    ...(remaining[0].deviceId ? { deviceId: remaining[0].deviceId } : {}),
    devices: remaining,
    updatedAt: Date.now(),
  };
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
    signInProvider:
      typeof payload?.firebase?.sign_in_provider === 'string'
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
  const patterns =
    raw && raw !== '*' ? raw.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_TRUSTED_ORIGINS;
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

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>
): Response {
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
  const prkKey = await crypto.subtle.importKey(
    'raw',
    salt as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const prk = new Uint8Array(await crypto.subtle.sign('HMAC', prkKey, ikm as BufferSource));
  const expandKey = await crypto.subtle.importKey(
    'raw',
    prk as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const t1 = new Uint8Array(
    await crypto.subtle.sign('HMAC', expandKey, concatBytes(info, new Uint8Array([1])) as BufferSource)
  );
  return t1.slice(0, length);
}

function normalizeVapidKey(raw?: string): string {
  return String(raw || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/\s+/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function normalizeVapidSubject(raw?: string): string {
  const clean = String(raw || '').trim().replace(/^['"]+|['"]+$/g, '');
  if (!clean) return DEFAULT_VAPID_SUBJECT;
  if (clean.startsWith('mailto:') || clean.startsWith('https://')) {
    if (/\.example$/i.test(clean)) return DEFAULT_VAPID_SUBJECT;
    return clean;
  }
  return DEFAULT_VAPID_SUBJECT;
}

async function importVapidPrivateKey(publicKeyB64: string, privateKeyB64: string): Promise<CryptoKey> {
  const cleanPub = normalizeVapidKey(publicKeyB64);
  const cleanPriv = normalizeVapidKey(privateKeyB64);
  if (!cleanPub || !cleanPriv) {
    throw new Error('VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing');
  }
  const pubBytes = b64UrlToBytes(cleanPub);
  if (pubBytes.byteLength !== 65 || pubBytes[0] !== 4) {
    throw new Error('Invalid VAPID_PUBLIC_KEY format (expected 65-byte uncompressed P-256 key)');
  }
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: bytesToB64Url(pubBytes.slice(1, 33)),
    y: bytesToB64Url(pubBytes.slice(33, 65)),
    d: cleanPriv,
    ext: true,
  };
  return await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

async function validateVapidKeypair(
  publicKeyB64: string,
  privateKeyB64: string
): Promise<{ valid: boolean; error?: string; publicKey?: string }> {
  const cleanPub = normalizeVapidKey(publicKeyB64);
  const cleanPriv = normalizeVapidKey(privateKeyB64);
  if (!cleanPub || !cleanPriv) {
    return { valid: false, error: 'VAPID keys not configured' };
  }
  try {
    const key = await importVapidPrivateKey(cleanPub, cleanPriv);
    const msg = new TextEncoder().encode('wasechat-vapid-check');
    const sig = new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, msg as BufferSource)
    );
    const pubBytes = b64UrlToBytes(cleanPub);
    const verifyKey = await crypto.subtle.importKey(
      'raw',
      pubBytes as BufferSource,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      verifyKey,
      sig as BufferSource,
      msg as BufferSource
    );
    if (!verified) {
      return { valid: false, error: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY do not match', publicKey: cleanPub };
    }
    return { valid: true, publicKey: cleanPub };
  } catch (err: any) {
    return {
      valid: false,
      error: stripControlChars(err?.message || 'Invalid VAPID keypair', 140),
      publicKey: cleanPub,
    };
  }
}

async function createVapidAuthorizationHeader(
  endpoint: string,
  subject: string,
  publicKeyB64: string,
  privateKeyB64: string
): Promise<string> {
  const cleanPub = normalizeVapidKey(publicKeyB64);
  const cleanPriv = normalizeVapidKey(privateKeyB64);
  const parsed = new URL(endpoint);
  const aud = `${parsed.protocol}//${parsed.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const enc = new TextEncoder();
  const header = bytesToB64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = bytesToB64Url(
    enc.encode(JSON.stringify({ aud, exp, sub: normalizeVapidSubject(subject) }))
  );
  const unsigned = `${header}.${claims}`;

  const key = await importVapidPrivateKey(cleanPub, cleanPriv);
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned) as BufferSource)
  );
  return `vapid t=${unsigned}.${bytesToB64Url(sig)}, k=${cleanPub}`;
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
  const asKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;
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

async function prepareEncryptedPushRequest(
  env: Env,
  subscription: PushSubscriptionData,
  payloadJson: string
): Promise<{ endpoint: string; authorization: string; encrypted: Uint8Array }> {
  const plaintext = new TextEncoder().encode(payloadJson);
  const encrypted = await encryptWebPushPayload(plaintext, subscription.keys.p256dh, subscription.keys.auth);
  const authorization = await createVapidAuthorizationHeader(
    subscription.endpoint,
    env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT,
    env.VAPID_PUBLIC_KEY!,
    env.VAPID_PRIVATE_KEY!
  );
  return { endpoint: subscription.endpoint, authorization, encrypted };
}

async function sendPreparedPush(prepared: {
  endpoint: string;
  authorization: string;
  encrypted: Uint8Array;
}): Promise<{ status: number; ok: boolean; gone?: boolean; reason?: string }> {
  const resp = await fetchWithTimeout(
    prepared.endpoint,
    {
      method: 'POST',
      headers: {
        Authorization: prepared.authorization,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'high',
      },
      body: prepared.encrypted as BufferSource,
    },
    10000
  );
  if (resp.status === 404 || resp.status === 410) {
    return { status: resp.status, ok: false, gone: true, reason: 'subscription_expired' };
  }
  if (!resp.ok) {
    const rawErr = await resp.text().catch(() => '');
    const reason = stripControlChars(rawErr, 180) || resp.statusText || '';
    return { status: resp.status, ok: false, reason };
  }
  return { status: resp.status, ok: true };
}

async function deliverPush(
  env: Env,
  subscription: PushSubscriptionData,
  payloadJson: string
): Promise<{ status: number; ok: boolean; gone?: boolean; reason?: string }> {
  const prepared = await prepareEncryptedPushRequest(env, subscription, payloadJson);
  return await sendPreparedPush(prepared);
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
    const sa = parseServiceAccount(env);

    if (request.method === 'GET' && (path === '' || path === '/health')) {
      const vapidConfigured = Boolean(
        normalizeVapidKey(env.VAPID_PUBLIC_KEY) && normalizeVapidKey(env.VAPID_PRIVATE_KEY)
      );
      const wantDeepCheck = url.searchParams.get('check') === '1';
      if (wantDeepCheck) {
        const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
        if (!checkRateLimit(clientIp)) {
          return jsonResponse({ error: 'Rate limit exceeded' }, 429, headers);
        }
        const keyCheck = await validateVapidKeypair(env.VAPID_PUBLIC_KEY || '', env.VAPID_PRIVATE_KEY || '');
        let saTokenOk = false;
        let saError = '';
        if (sa) {
          try {
            await getServiceAccountAccessToken(sa);
            saTokenOk = true;
          } catch (e: any) {
            saError = stripControlChars(e?.message || 'Service account token failed', 120);
          }
        }
        return jsonResponse(
          {
            ok: true,
            service: 'wasechat-push',
            vapidConfigured,
            vapidKeyValid: keyCheck.valid,
            ...(keyCheck.publicKey ? { vapidPublicKey: keyCheck.publicKey } : {}),
            ...(keyCheck.error ? { vapidKeyError: keyCheck.error } : {}),
            vapidSubject: normalizeVapidSubject(env.VAPID_SUBJECT),
            saConfigured: Boolean(sa),
            saTokenOk,
            ...(saError ? { saError } : {}),
          },
          200,
          headers
        );
      }
      return jsonResponse(
        {
          ok: true,
          service: 'wasechat-push',
          vapidConfigured,
          vapidPublicKey: normalizeVapidKey(env.VAPID_PUBLIC_KEY) || undefined,
          saConfigured: Boolean(sa),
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
    const appId = String(env.FIREBASE_APP_ID || DEFAULT_APP_ID).trim();
    let decodedToken: { uid: string; signInProvider?: string };
    try {
      decodedToken = await verifyFirebaseIdToken(authHeader.slice(7).trim(), projectId);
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
      const hasExplicitSub = body?.subscription !== undefined && body?.subscription !== null;
      const rawRoomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
      const safeRoomId = rawRoomId ? (SAFE_ROOM_ID_REGEX.test(rawRoomId) ? rawRoomId : null) : '';
      if (safeRoomId === null) {
        return jsonResponse({ error: '不正なroomId形式です' }, 400, headers);
      }
      const safeTag = typeof body.tag === 'string' ? stripControlChars(body.tag, 80) : '';
      let notificationPayload = JSON.stringify({
        title: stripControlChars(body.title || 'Wasechat', 120) || 'Wasechat',
        body: stripControlChars(body.body || '', 300),
        ...(safeTag ? { tag: safeTag } : {}),
        url: sanitizePushUrl(body.url),
        ...(safeRoomId ? { roomId: safeRoomId } : {}),
      });
      const delayMs = Math.max(0, Math.min(10000, Math.floor(Number(body.delay) || 0)));

      if (hasExplicitSub) {
        const sub = body.subscription;
        if (!sub || !isSafePushEndpoint(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) {
          return jsonResponse({ error: '不正なPushサブスクリプションです' }, 400, headers);
        }
        const cleanTargetId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
        if (!SAFE_WASE_ID_REGEX.test(cleanTargetId)) {
          return jsonResponse({ error: 'Push送信には有効なtargetUserIdが必要です' }, 400, headers);
        }
        if (sa) {
          const targetPublicDoc = await fetchFirestoreDoc(sa, appId, 'users', cleanTargetId).catch(() => null);
          if (!userDocMatchesUid(targetPublicDoc, decodedToken.uid)) {
            return jsonResponse({ error: '他ユーザー宛てPushでは購読先のサーバー検証が必要です' }, 403, headers);
          }
        } else {
          const idTok = authHeader.slice(7).trim();
          const userDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/artifacts/${encodeURIComponent(appId)}/public/data/users/${encodeURIComponent(cleanTargetId)}`;
          const userResp = await fetch(userDocUrl, { headers: { Authorization: `Bearer ${idTok}` } }).catch(() => null);
          if (!userResp || !userResp.ok) {
            return jsonResponse({ error: '購読先アカウントの所有権を検証できませんでした' }, 403, headers);
          }
          const userJson = (await userResp.json().catch(() => null)) as any;
          const rawAuthUid = userJson?.fields?.authUid?.stringValue || '';
          const rawAuthUids = Array.isArray(userJson?.fields?.authUids?.arrayValue?.values)
            ? userJson.fields.authUids.arrayValue.values.map((v: any) => String(v?.stringValue || ''))
            : [];
          const ownsTarget = rawAuthUid === decodedToken.uid || rawAuthUids.includes(decodedToken.uid);
          if (!ownsTarget) {
            return jsonResponse({ error: '他ユーザー宛てPushでは購読先のサーバー検証が必要です' }, 403, headers);
          }
        }
        if (delayMs > 0) {
          const prepared = await prepareEncryptedPushRequest(env, sub, notificationPayload);
          ctx.waitUntil(
            new Promise((resolve) => setTimeout(resolve, delayMs))
              .then(() => sendPreparedPush(prepared))
              .then((res) => {
                if (!res.ok) {
                  console.warn('[PUSH WORKER] delayed push rejected:', res.status, res.reason || '');
                }
              })
              .catch((err) => console.warn('[PUSH WORKER] delayed send failed:', err?.message))
          );
          return jsonResponse({ ok: true, scheduled: true, delayMs }, 202, headers);
        }
        const result = await deliverPush(env, sub, notificationPayload);
        if (result.gone) {
          return jsonResponse({ ok: false, gone: true, status: result.status }, 410, headers);
        }
        if (!result.ok) {
          console.warn('[PUSH WORKER] push rejected:', result.status, result.reason || '');
          return jsonResponse(
            {
              ok: false,
              pushStatus: result.status,
              error: `Push service returned ${result.status}${result.reason ? `: ${result.reason}` : ''}`,
            },
            502,
            headers
          );
        }
        return jsonResponse({ ok: true, pushStatus: result.status }, 200, headers);
      }

      if (!sa) {
        return jsonResponse(
          {
            error: '他ユーザー宛てPush配信のサーバー側参照設定 (FIREBASE_SERVICE_ACCOUNT_JSON) が未設定です',
            saMissing: true,
          },
          503,
          headers
        );
      }

      const cleanTargetId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
      if (!SAFE_WASE_ID_REGEX.test(cleanTargetId)) {
        return jsonResponse({ error: 'Push送信には有効なtargetUserIdが必要です' }, 400, headers);
      }

      let targetPublicDoc: Record<string, any> | null = null;
      let targetPrivateDoc: Record<string, any> | null = null;
      try {
        [targetPublicDoc, targetPrivateDoc] = await Promise.all([
          fetchFirestoreDoc(sa, appId, 'users', cleanTargetId),
          fetchFirestoreDoc(sa, appId, 'users_private', cleanTargetId).catch(() => null),
        ]);
      } catch (dbErr: any) {
        console.warn('[PUSH WORKER] firestore lookup failed:', dbErr?.message);
        return jsonResponse(
          { ok: false, error: 'サーバー側の宛先情報参照に失敗しました (サービスアカウント権限をご確認ください)' },
          502,
          headers
        );
      }
      if (!targetPublicDoc) {
        return jsonResponse({ error: '宛先ユーザーが見つかりません' }, 404, headers);
      }

      const mergedTargetDoc = mergePublicAndPrivateUserDoc(targetPublicDoc, targetPrivateDoc) || targetPublicDoc;
      if (safeRoomId && isTargetMutedForRoom(mergedTargetDoc, safeRoomId)) {
        return jsonResponse({ ok: true, skipped: true, reason: 'muted' }, 200, headers);
      }

      const isSelfPush = userDocMatchesUid(targetPublicDoc, decodedToken.uid);
      if (!isSelfPush) {
        const cleanSenderId = typeof body.senderUserId === 'string' ? body.senderUserId.trim() : '';
        const cleanMessageId = typeof body.messageId === 'string' ? body.messageId.trim() : '';
        if (
          !SAFE_WASE_ID_REGEX.test(cleanSenderId) ||
          !safeRoomId ||
          !SAFE_MESSAGE_ID_REGEX.test(cleanMessageId)
        ) {
          return jsonResponse(
            { error: '他ユーザー宛てPushには有効な送信者・ルーム・メッセージIDの検証が必要です' },
            403,
            headers
          );
        }

        const [senderDoc, senderBanDoc, msgDoc] = await Promise.all([
          fetchFirestoreDoc(sa, appId, 'users', cleanSenderId).catch(() => null),
          fetchFirestoreDoc(sa, appId, 'bans', cleanSenderId).catch(() => null),
          fetchFirestoreDoc(sa, appId, 'messages', cleanMessageId).catch(() => null),
        ]);
        if (!senderDoc || !userDocMatchesUid(senderDoc, decodedToken.uid)) {
          return jsonResponse({ error: '送信者ユーザーIDの所有権を検証できませんでした' }, 403, headers);
        }
        if (senderBanDoc?.banned === true) {
          return jsonResponse({ error: '利用制限中のアカウントからはPush送信できません' }, 403, headers);
        }
        if (!msgDoc || msgDoc.u !== cleanSenderId || msgDoc.roomId !== safeRoomId) {
          return jsonResponse(
            { error: 'メッセージの存在・送信者・ルーム整合性を検証できませんでした' },
            403,
            headers
          );
        }
        if (typeof msgDoc.time !== 'number' || Math.abs(Date.now() - msgDoc.time) > MAX_PUSH_MESSAGE_AGE_MS) {
          return jsonResponse({ error: '古いメッセージに対するPush送信は許可されていません' }, 403, headers);
        }

        let resolvedRoomName = 'プライベートルーム';
        if (safeRoomId.startsWith('dm_')) {
          const expectedDmA = `dm_${cleanSenderId}_${cleanTargetId}`;
          const expectedDmB = `dm_${cleanTargetId}_${cleanSenderId}`;
          const dmParticipants = Array.isArray(msgDoc.participants) ? msgDoc.participants.map((p: any) => String(p || '')) : [];
          const dmParticipantUids = Array.isArray(msgDoc.participantUids) ? msgDoc.participantUids : [];
          const senderLinked = dmParticipantUids.some((uid: any) => typeof uid === 'string' && userDocMatchesUid(senderDoc, uid));
          const targetLinked = dmParticipantUids.some((uid: any) => typeof uid === 'string' && userDocMatchesUid(targetPublicDoc, uid));
          const isDmMatch =
            cleanSenderId !== cleanTargetId &&
            (safeRoomId === expectedDmA || safeRoomId === expectedDmB) &&
            dmParticipants.length === 2 &&
            dmParticipants.includes(cleanSenderId) &&
            dmParticipants.includes(cleanTargetId) &&
            senderLinked &&
            targetLinked;
          if (!isDmMatch) {
            return jsonResponse({ error: '対象ユーザーはこのDMの参加者ではありません' }, 403, headers);
          }
        } else if (safeRoomId.startsWith('pri_')) {
          const priRoomDoc = await fetchFirestoreDoc(sa, appId, 'rooms', safeRoomId).catch(() => null);
          const members = Array.isArray(priRoomDoc?.members) ? priRoomDoc.members : [];
          const memberUids = Array.isArray(priRoomDoc?.memberUids) ? priRoomDoc.memberUids : [];
          const creator = typeof priRoomDoc?.creator === 'string' ? priRoomDoc.creator : '';
          const senderAuthorized =
            members.includes(cleanSenderId) ||
            creator === cleanSenderId ||
            memberUids.some((uid: any) => typeof uid === 'string' && userDocMatchesUid(senderDoc, uid));
          const targetAuthorized =
            members.includes(cleanTargetId) ||
            creator === cleanTargetId ||
            memberUids.some((uid: any) => typeof uid === 'string' && userDocMatchesUid(targetPublicDoc, uid));
          if (!priRoomDoc || !senderAuthorized || !targetAuthorized) {
            return jsonResponse(
              { error: '送信者または受信者がプライベートルームのメンバーではありません' },
              403,
              headers
            );
          }
          if (typeof priRoomDoc?.name === 'string' && priRoomDoc.name.trim()) {
            resolvedRoomName = stripControlChars(priRoomDoc.name, 60) || 'プライベートルーム';
          }
        } else {
          const rawMsgText = typeof msgDoc.t === 'string' ? msgDoc.t : '';
          if (rawMsgText.startsWith('e2ee:v1:')) {
            return jsonResponse({ error: '公開ルームの暗号化メッセージからのメンション通知は許可されていません' }, 403, headers);
          }
          const mentionRegex = /@([a-zA-Z0-9_\-]{1,48})/g;
          const mentioned = new Set<string>();
          let match: RegExpExecArray | null;
          while ((match = mentionRegex.exec(rawMsgText)) !== null) {
            if (match[1]) mentioned.add(match[1]);
            if (mentioned.size >= 30) break;
          }
          if (!mentioned.has(cleanTargetId)) {
            return jsonResponse({ error: '公開ルームの通知はメンション対象ユーザーのみ許可されています' }, 403, headers);
          }
        }

        const isDmRoom = safeRoomId.startsWith('dm_');
        const isPriRoom = safeRoomId.startsWith('pri_');
        const rawText = typeof msgDoc.t === 'string' ? msgDoc.t : '';
        const rawImg = typeof msgDoc.img === 'string' ? msgDoc.img : '';
        const isEncrypted = rawText.startsWith('e2ee:v1:') || rawImg.startsWith('e2ee:v1:');
        const isSticker = msgDoc.isSticker === true;
        const senderLabel = msgDoc.isAnonymous === true ? '匿名' : `@${cleanSenderId}`;

        const serverTitle = isDmRoom
          ? `💬 ${senderLabel} (DM)`
          : isPriRoom
            ? `🔒 ${resolvedRoomName}`
            : `🔔 ${senderLabel} からのメンション`;

        let serverBody = '新着メッセージがあります';
        if (isDmRoom || isPriRoom || isEncrypted) {
          serverBody = isSticker
            ? '🔒 スタンプが届きました'
            : isDmRoom
              ? '🔒 新着のダイレクトメッセージが届きました'
              : '🔒 新着メッセージが届きました';
          if (isPriRoom) {
            serverBody = `${senderLabel}: ${serverBody}`;
          }
        } else if (isSticker) {
          serverBody = 'スタンプを送信しました';
        } else if (rawText.trim()) {
          serverBody = stripControlChars(rawText, 180) || '新着メッセージがあります';
        } else if (rawImg) {
          serverBody = '画像を送信しました';
        }

        const canAttachCipher =
          (isDmRoom || isPriRoom) &&
          rawText.startsWith('e2ee:v1:') &&
          rawText.length <= 1600;

        notificationPayload = JSON.stringify({
          title: stripControlChars(serverTitle, 100) || 'Wasechat',
          body: stripControlChars(serverBody, 300) || '新着メッセージがあります',
          tag: `msg_${cleanMessageId}`,
          url: `/?room=${encodeURIComponent(safeRoomId)}`,
          roomId: safeRoomId,
          ...(canAttachCipher
            ? {
                cipherText: rawText,
                senderLabel,
                isEncrypted: true,
                isSticker,
                isPrivateRoom: isPriRoom,
              }
            : {}),
        });
      }

      const rawPushSub = mergedTargetDoc.pushSubscription;
      const deliverySubs = extractValidPushSubscriptions(rawPushSub);
      if (deliverySubs.length === 0) {
        return jsonResponse(
          { ok: false, noSubscription: true, error: '対象ユーザーのPush購読先が登録されていません' },
          404,
          headers
        );
      }

      const expiredEndpoints = new Set<string>();
      const results = await Promise.allSettled(
        deliverySubs.map(async (sub) => {
          const res = await deliverPush(env, sub, notificationPayload);
          if (res.gone) expiredEndpoints.add(sub.endpoint);
          return res;
        })
      );

      if (expiredEndpoints.size > 0) {
        const nextPushSub = removeExpiredEndpointsFromPushSub(rawPushSub, expiredEndpoints);
        ctx.waitUntil(patchUserPushSubscription(sa, appId, cleanTargetId, nextPushSub));
      }

      let deliveredCount = 0;
      let failedCount = 0;
      const failureDetails: string[] = [];
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value.ok) {
          deliveredCount += 1;
        } else {
          failedCount += 1;
          if (r.status === 'fulfilled') {
            failureDetails.push(`${r.value.status}${r.value.reason ? `:${r.value.reason}` : ''}`);
          } else {
            failureDetails.push(stripControlChars(r.reason?.message || 'error', 120));
          }
        }
      }

      if (deliveredCount === 0 && expiredEndpoints.size === deliverySubs.length) {
        return jsonResponse({ ok: false, gone: true, expiredCount: expiredEndpoints.size }, 410, headers);
      }
      if (deliveredCount === 0) {
        console.warn('[PUSH WORKER] all deliveries failed:', failureDetails.join(' | '));
        return jsonResponse(
          {
            ok: false,
            deliveredCount: 0,
            failedCount,
            expiredCount: expiredEndpoints.size,
            error: failureDetails[0] || 'Push delivery failed',
          },
          502,
          headers
        );
      }
      return jsonResponse(
        { ok: true, deliveredCount, failedCount, expiredCount: expiredEndpoints.size },
        200,
        headers
      );
    } catch (err: any) {
      console.warn('[PUSH WORKER] send failed:', err?.message);
      return jsonResponse(
        { ok: false, error: stripControlChars(err?.message || 'Push送信に失敗しました', 180) },
        400,
        headers
      );
    }
  },
};
