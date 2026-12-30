export interface SealedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

export interface SealedRelayDeps {
  appId: string;
  sa: SealedServiceAccount;
  getAccessToken: (sa: SealedServiceAccount) => Promise<string>;
}

export interface SealedHttpResult {
  status: number;
  body: Record<string, any>;
}

const SEALED_ENVELOPE_PREFIX = 'sealed:v1:';
const MAX_ENVELOPE_LEN = 130000;
const TIME_BUCKET_MS = 5 * 60 * 1000;
const SAFE_UID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;

let cachedJwks: { keys: JsonWebKey[]; fetchedAt: number } | null = null;
const senderRateLimits = new Map<string, { count: number; resetAt: number }>();

function base64UrlToBytes(b64u: string): Uint8Array {
  let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function fetchGoogleJwks(forceRefresh = false): Promise<JsonWebKey[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now - cachedJwks.fetchedAt < 3600 * 1000) {
    return cachedJwks.keys;
  }
  const resp = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(8000) }
  );
  if (!resp.ok) throw new Error('公開鍵の取得に失敗しました');
  const data = (await resp.json()) as { keys?: JsonWebKey[] };
  if (!Array.isArray(data?.keys)) throw new Error('公開鍵形式が不正です');
  cachedJwks = { keys: data.keys, fetchedAt: now };
  return data.keys;
}

export async function verifySenderIdTokenInMemory(
  authHeader: string | null | undefined,
  expectedProjectId: string
): Promise<string> {
  const raw = String(authHeader || '').trim();
  if (!raw.startsWith('Bearer ')) throw new Error('認証トークンが必要です');
  const token = raw.slice(7).trim();
  if (!token || token.length > 16384) throw new Error('トークン長が不正です');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('トークン形式が不正です');

  const dec = new TextDecoder();
  const header = JSON.parse(dec.decode(base64UrlToBytes(parts[0]))) as any;
  const payload = JSON.parse(dec.decode(base64UrlToBytes(parts[1]))) as any;
  const sig = base64UrlToBytes(parts[2]);

  if (header?.alg !== 'RS256' || !header?.kid) throw new Error('トークンアルゴリズムが不正です');
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) throw new Error('トークン期限切れ');
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) throw new Error('トークン発行時刻が不正です');
  if (payload?.aud !== expectedProjectId) throw new Error('トークン対象プロジェクト不一致');
  if (payload?.iss !== `https://securetoken.google.com/${expectedProjectId}`) throw new Error('トークン発行者不一致');
  if (typeof payload?.sub !== 'string' || !SAFE_UID_RE.test(payload.sub)) throw new Error('ユーザーIDが不正です');

  let jwks = await fetchGoogleJwks(false);
  let jwk = jwks.find((k: any) => k?.kid === header.kid);
  if (!jwk) {
    jwks = await fetchGoogleJwks(true);
    jwk = jwks.find((k: any) => k?.kid === header.kid);
  }
  if (!jwk) throw new Error('署名鍵が見つかりません');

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
    sig as BufferSource,
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`) as BufferSource
  );
  if (!ok) throw new Error('トークン署名検証に失敗しました');
  return payload.sub;
}

async function hashRateLimitKey(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw) as BufferSource);
  return bytesToBase64Url(new Uint8Array(digest)).slice(0, 24);
}

function allowSenderRate(hashedKey: string, maxPerMin = 30): boolean {
  const now = Date.now();
  if (senderRateLimits.size > 4000) {
    for (const [k, v] of Array.from(senderRateLimits.entries())) {
      if (now > v.resetAt) senderRateLimits.delete(k);
    }
  }
  if (senderRateLimits.size >= 8000) {
    const excess = senderRateLimits.size - 7000;
    let removed = 0;
    for (const k of senderRateLimits.keys()) {
      senderRateLimits.delete(k);
      if (++removed >= excess) break;
    }
  }
  const cur = senderRateLimits.get(hashedKey);
  if (!cur || now > cur.resetAt) {
    senderRateLimits.set(hashedKey, { count: 1, resetAt: now + 60 * 1000 });
    return true;
  }
  if (cur.count >= maxPerMin) return false;
  cur.count += 1;
  return true;
}

function generateRandomEnvelopeId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `seal_${bytesToBase64Url(bytes)}`;
}

export async function handleSealedSend(
  deps: SealedRelayDeps,
  authHeader: string | null | undefined,
  body: Record<string, any>
): Promise<SealedHttpResult> {
  let callerUid: string;
  try {
    // Authenticate purely in memory for abuse/spam control; never forwarded or stored
    callerUid = await verifySenderIdTokenInMemory(authHeader, deps.sa.projectId);
  } catch {
    return { status: 401, body: { error: '認証に失敗しました。再ログインしてからお試しください。' } };
  }

  const rlKey = await hashRateLimitKey(`sealed_rl:${callerUid}`);
  if (!allowSenderRate(rlKey)) {
    return { status: 429, body: { error: '送信回数が上限に達しました。1分後に再試行してください。' } };
  }

  const recipientUid = typeof body?.recipientUid === 'string' ? body.recipientUid.trim() : '';
  const envelope = typeof body?.envelope === 'string' ? body.envelope.trim() : '';

  if (!SAFE_UID_RE.test(recipientUid)) {
    return { status: 400, body: { error: '宛先UIDが不正です' } };
  }
  if (!envelope.startsWith(SEALED_ENVELOPE_PREFIX) || envelope.length > MAX_ENVELOPE_LEN) {
    return { status: 400, body: { error: '暗号化封筒の形式またはサイズが不正です' } };
  }
  const parts = envelope.slice(SEALED_ENVELOPE_PREFIX.length).split(':');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { status: 400, body: { error: '暗号化封筒の構造が不正です' } };
  }

  const id = generateRandomEnvelopeId();
  const createdBucket = Math.floor(Date.now() / TIME_BUCKET_MS) * TIME_BUCKET_MS;
  const accessToken = await deps.getAccessToken(deps.sa);
  const docUrl =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(deps.sa.projectId)}` +
    `/databases/(default)/documents/artifacts/${encodeURIComponent(deps.appId)}` +
    `/public/data/sealed_inbox?documentId=${encodeURIComponent(id)}`;

  const firestoreResp = await fetch(docUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        id: { stringValue: id },
        recipientUid: { stringValue: recipientUid },
        envelope: { stringValue: envelope },
        createdBucket: { integerValue: String(createdBucket) },
      },
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!firestoreResp.ok) {
    return { status: 502, body: { error: '匿名ポストへの投函に失敗しました' } };
  }

  return {
    status: 200,
    body: { ok: true, id, createdBucket },
  };
}
