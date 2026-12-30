import { handleMcpHttpRequest, type McpServiceAccount } from './mcp';

export interface Env {
  ALLOWED_ORIGINS?: string;
  FIREBASE_APP_ID?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  MCP_ACCESS_TOKEN?: string;
  MCP_SERVICE_USER_ID?: string;
  MCP_REQUIRE_AUTH?: string;
}

const DEFAULT_APP_ID = 'c_68da442d1d346823_migration_html-842';
const DEFAULT_PROJECT_ID = 'wasechat-c6d1f';
const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 60;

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
let cachedToken: { token: string; expMs: number; clientEmail: string } | null = null;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  if (ipRateLimits.size > 2000) {
    for (const [k, v] of Array.from(ipRateLimits.entries())) {
      if (now > v.resetAt) ipRateLimits.delete(k);
    }
  }
  if (ipRateLimits.size >= 5000) {
    const excess = ipRateLimits.size - 4500;
    let removed = 0;
    for (const k of ipRateLimits.keys()) {
      ipRateLimits.delete(k);
      if (++removed >= excess) break;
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

function buildSecurityHeaders(origin: string, env: Env): Record<string, string> {
  const allowed = origin && isOriginAllowed(origin, env);
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Firebase-AppCheck, Mcp-Session-Id, Mcp-Protocol-Version',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
    ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}),
  };
}

function parseServiceAccount(env: Env): McpServiceAccount | null {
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

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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

async function getAccessToken(sa: McpServiceAccount): Promise<string> {
  const nowMs = Date.now();
  if (cachedToken && cachedToken.clientEmail === sa.clientEmail && cachedToken.expMs - 60000 > nowMs) {
    return cachedToken.token;
  }
  const iat = Math.floor(nowMs / 1000);
  const enc = new TextEncoder();
  const headerB64 = bytesToBase64Url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const payloadB64 = bytesToBase64Url(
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
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned) as BufferSource));
  const jwt = `${unsigned}.${bytesToBase64Url(sig)}`;
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
    signal: AbortSignal.timeout(8000),
  });
  const data = (await resp.json().catch(() => null)) as any;
  if (!resp.ok || !data?.access_token) {
    throw new Error('Firebase Service Account トークン取得に失敗しました');
  }
  cachedToken = {
    token: data.access_token,
    expMs: nowMs + Number(data.expires_in || 3600) * 1000,
    clientEmail: sa.clientEmail,
  };
  return data.access_token;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const reqOrigin = request.headers.get('Origin') || '';
    const baseHeaders = buildSecurityHeaders(reqOrigin, env);

    if (request.method === 'OPTIONS') {
      if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
        return new Response(JSON.stringify({ error: '許可されていないオリジンです' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...baseHeaders },
        });
      }
      return new Response(null, { status: 204, headers: baseHeaders });
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRateLimit(clientIp)) {
      return new Response(
        JSON.stringify({ error: 'リクエスト回数が上限に達しました。1分後に再試行してください。' }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...baseHeaders, 'Retry-After': '60' },
        }
      );
    }

    if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
      return new Response(JSON.stringify({ error: '許可されていないオリジンからのアクセスです' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...baseHeaders },
      });
    }

    const url = new URL(request.url);
    let rawBody = '';
    if (request.method === 'POST') {
      const lenHeader = request.headers.get('Content-Length');
      if (lenHeader && Number(lenHeader) > MAX_BODY_BYTES) {
        return new Response(
          JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'リクエストサイズが大きすぎます' } }),
          { status: 413, headers: { 'Content-Type': 'application/json; charset=utf-8', ...baseHeaders } }
        );
      }
      rawBody = await request.text();
      if (rawBody.length > MAX_BODY_BYTES) {
        return new Response(
          JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'リクエストサイズが大きすぎます' } }),
          { status: 413, headers: { 'Content-Type': 'application/json; charset=utf-8', ...baseHeaders } }
        );
      }
    }

    const sa = parseServiceAccount(env);
    const result = await handleMcpHttpRequest({
      method: request.method,
      path: url.pathname,
      headers: {
        authorization: request.headers.get('Authorization'),
        appCheck: request.headers.get('X-Firebase-AppCheck'),
        sessionId: request.headers.get('Mcp-Session-Id'),
      },
      rawBody,
      config: {
        appId: (env.FIREBASE_APP_ID || DEFAULT_APP_ID).trim(),
        projectId: (env.FIREBASE_PROJECT_ID || sa?.projectId || DEFAULT_PROJECT_ID).trim(),
        sa,
        getAccessToken,
        mcpAccessToken: env.MCP_ACCESS_TOKEN,
        mcpServiceUserId: env.MCP_SERVICE_USER_ID,
        requireAuthForAll: String(env.MCP_REQUIRE_AUTH || '').toLowerCase() === 'true',
      },
    });

    const outHeaders = { ...baseHeaders, ...result.headers };
    if (result.body === null) {
      return new Response(null, { status: result.status, headers: outHeaders });
    }
    return new Response(JSON.stringify(result.body), { status: result.status, headers: outHeaders });
  },
};
