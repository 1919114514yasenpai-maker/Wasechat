
export interface EconomyServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

export interface EconomyDeps {
  appId: string;
  sa: EconomyServiceAccount;
  getAccessToken: (sa: EconomyServiceAccount) => Promise<string>;
}

export interface EconomyHttpResult {
  status: number;
  body: Record<string, any>;
}

const COOLDOWN_MS = 20 * 60 * 60 * 1000;
const MAX_MISSION_ACTIVITY_AGE_MS = 24 * 60 * 60 * 1000;
const NEWS_BONUS_COINS = 10;
const SHARE_BONUS_COINS = 100;
const MAX_COMMIT_RETRIES = 3;

const SAFE_ID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;
const SAFE_USER_ID_RE = /^[a-zA-Z0-9_\-]{1,48}$/;
const PROTECTED_ADMIN_USERS = new Set(['Mutsu_0120', 'Mutsu_0120sub', 'wasechat_develop']);

export const MISSION_SPEC: Record<
  string,
  { reward: number; timestampField: 'lastTweetMissionAt' | 'lastBlogMissionAt' | 'lastReactMissionAt'; activityCol?: 'timeline' | 'blogs' }
> = {
  tweet_daily: { reward: 15, timestampField: 'lastTweetMissionAt', activityCol: 'timeline' },
  blog_daily: { reward: 30, timestampField: 'lastBlogMissionAt', activityCol: 'blogs' },
  react_daily: { reward: 10, timestampField: 'lastReactMissionAt' },
};

export const TEMPLATE_PRICES: Record<string, number> = {
  tpl_frames_1: 100,
  tpl_comic_1: 80,
  tpl_word_1: 50,
};

export const SPOTLIGHT_PRICES: Record<string, { price: number; durationMs: number }> = {
  short: { price: 20, durationMs: 6 * 60 * 60 * 1000 },
  standard: { price: 60, durationMs: 24 * 60 * 60 * 1000 },
  featured: { price: 110, durationMs: 48 * 60 * 60 * 1000 },
};

const SHOP_COLLECTION_MAP: Record<'sticker' | 'theme' | 'frame', { col: string; unlockedField: string }> = {
  sticker: { col: 'shop_stickers', unlockedField: 'unlockedStickers' },
  theme: { col: 'shop_themes', unlockedField: 'unlockedThemes' },
  frame: { col: 'shop_frames', unlockedField: 'unlockedFrames' },
};

export const DEFAULT_SHOP_FALLBACK: Record<'sticker' | 'theme' | 'frame', Record<string, Record<string, any>>> = {
  sticker: {
    wase_special: { id: 'wase_special', name: 'ワセ・スペシャル', price: 90, icon: '🎨', items: ['✨', '💎', '👑', '🎉', '🌟', '🍿', '💡', '🔥', '🐾', '🎀', '🎈', '🎵'] },
    gamers: { id: 'gamers', name: 'ゲーマーセット', price: 120, items: ['🎮', '👾', '🕹️', '🏆', '💯', '💥', '⚔️', '🛡️', '⚡', '🤖', '💀', '👽'] },
    animals: { id: 'animals', name: 'どうぶつセット', price: 100, items: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮'] },
    food: { id: 'food', name: '食べ物セット', price: 100, items: ['🍎', '🍓', '🍉', '🍔', '🍟', '🍕', '🌭', '🥪', '🌮', '🍣', '🍙', '🍰'] },
    words: { id: 'words', name: 'テキストスタンプ', price: 150, items: ['おはよう', 'こんにちは', 'こんばんは', 'ありがとう', 'ごめん', 'おやすみ', '了解！', '草', '神', 'それな', '？', '！'] },
  },
  theme: {
    neon_cyber: { id: 'neon_cyber', name: 'サイバーネオン', price: 100, icon: '🔋', themeConfig: { primary: '#10b981', primaryHover: '#059669', bgDark: '#090d16', bgLight: '#f8fafc', headerDark: '#121b2d', headerLight: '#ffffff', textDark: '#10b981', textLight: '#0f172a' } },
    cozy_wood: { id: 'cozy_wood', name: 'ウッド＆モカ', price: 50, icon: '☕', themeConfig: { primary: '#b45309', primaryHover: '#92400e', bgDark: '#1c1917', bgLight: '#fdfbf7', headerDark: '#292524', headerLight: '#fffcf9', textDark: '#f5f5f4', textLight: '#44403c' } },
    sakura: { id: 'sakura', name: 'さくらピンク', price: 80, icon: '🌸', themeConfig: { primary: '#ec4899', primaryHover: '#db2777', bgDark: '#1d121c', bgLight: '#fff7ed', headerDark: '#2a1a27', headerLight: '#fff0f3', textDark: '#fdf2f8', textLight: '#500724' } },
    deep_ocean: { id: 'deep_ocean', name: 'ディープオーシャン', price: 70, icon: '🐳', themeConfig: { primary: '#0ea5e9', primaryHover: '#0284c7', bgDark: '#07111e', bgLight: '#f0f9ff', headerDark: '#0b1e33', headerLight: '#ffffff', textDark: '#f0f9ff', textLight: '#0369a1' } },
  },
  frame: {
    frame_editorial_iris: {
      id: 'frame_editorial_iris',
      name: 'エディトリアル・アイリス',
      price: 0,
      icon: '🖋️',
      frameConfig: {
        accent: '#7c3aed',
        bgLight: 'linear-gradient(135deg, rgba(124,58,237,0.16) 0%, rgba(245,243,255,0.96) 52%, rgba(167,139,250,0.14) 100%)',
        bgDark: 'linear-gradient(135deg, rgba(124,58,237,0.34) 0%, rgba(15,23,42,0.95) 55%, rgba(91,33,182,0.24) 100%)',
        borderLight: 'rgba(124,58,237,0.62)',
        borderDark: 'rgba(167,139,250,0.72)',
        badgeLabel: 'Starter',
        pattern: 'editorial',
      },
    },
    frame_amber_journal: {
      id: 'frame_amber_journal',
      name: 'アンバー・ジャーナル',
      price: 45,
      icon: '📜',
      frameConfig: {
        accent: '#d97706',
        bgLight: 'linear-gradient(135deg, rgba(245,158,11,0.22) 0%, rgba(255,251,235,0.96) 52%, rgba(217,119,6,0.16) 100%)',
        bgDark: 'linear-gradient(135deg, rgba(217,119,6,0.36) 0%, rgba(28,25,23,0.96) 55%, rgba(180,83,9,0.24) 100%)',
        borderLight: 'rgba(217,119,6,0.68)',
        borderDark: 'rgba(251,191,36,0.75)',
        badgeLabel: 'Journal',
        pattern: 'double',
      },
    },
    frame_sakura_foil: {
      id: 'frame_sakura_foil',
      name: 'さくらフォイル',
      price: 60,
      icon: '🌸',
      frameConfig: {
        accent: '#db2777',
        bgLight: 'linear-gradient(135deg, rgba(244,114,182,0.24) 0%, rgba(255,241,242,0.96) 50%, rgba(251,146,60,0.16) 100%)',
        bgDark: 'linear-gradient(135deg, rgba(219,39,119,0.38) 0%, rgba(29,18,28,0.96) 55%, rgba(190,24,93,0.26) 100%)',
        borderLight: 'rgba(236,72,153,0.66)',
        borderDark: 'rgba(244,114,182,0.78)',
        badgeLabel: 'Sakura',
        pattern: 'soft',
      },
    },
    frame_cyber_mint: {
      id: 'frame_cyber_mint',
      name: 'サイバー・ミント',
      price: 80,
      icon: '💠',
      frameConfig: {
        accent: '#059669',
        bgLight: 'linear-gradient(135deg, rgba(16,185,129,0.22) 0%, rgba(236,253,245,0.96) 50%, rgba(6,182,212,0.18) 100%)',
        bgDark: 'linear-gradient(135deg, rgba(16,185,129,0.36) 0%, rgba(7,17,30,0.96) 55%, rgba(6,182,212,0.24) 100%)',
        borderLight: 'rgba(16,185,129,0.7)',
        borderDark: 'rgba(52,211,153,0.82)',
        badgeLabel: 'Neon',
        pattern: 'tech',
      },
    },
    frame_ocean_slate: {
      id: 'frame_ocean_slate',
      name: 'ディープ・オーシャン',
      price: 70,
      icon: '🌊',
      frameConfig: {
        accent: '#0284c7',
        bgLight: 'linear-gradient(135deg, rgba(14,165,233,0.22) 0%, rgba(240,249,255,0.96) 52%, rgba(56,189,248,0.18) 100%)',
        bgDark: 'linear-gradient(135deg, rgba(14,165,233,0.36) 0%, rgba(11,30,51,0.96) 55%, rgba(3,105,161,0.28) 100%)',
        borderLight: 'rgba(14,165,233,0.68)',
        borderDark: 'rgba(56,189,248,0.78)',
        badgeLabel: 'Ocean',
        pattern: 'wave',
      },
    },
    frame_royal_velvet: {
      id: 'frame_royal_velvet',
      name: 'ロイヤル・ベルベット',
      price: 120,
      icon: '👑',
      frameConfig: {
        accent: '#eab308',
        bgLight: 'linear-gradient(135deg, rgba(99,102,241,0.22) 0%, rgba(238,242,255,0.96) 52%, rgba(234,179,8,0.2) 100%)',
        bgDark: 'linear-gradient(135deg, rgba(79,70,229,0.42) 0%, rgba(15,23,42,0.96) 55%, rgba(202,138,4,0.26) 100%)',
        borderLight: 'rgba(99,102,241,0.72)',
        borderDark: 'rgba(250,204,21,0.75)',
        badgeLabel: 'Royal',
        pattern: 'royal',
      },
    },
  },
};

function base64UrlToBytes(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...(init || {}), signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let cachedJwks: { keys: any[]; expMs: number } | null = null;

async function getFirebaseJwks(force = false): Promise<any[]> {
  const now = Date.now();
  if (!force && cachedJwks && cachedJwks.expMs > now && cachedJwks.keys.length > 0) {
    return cachedJwks.keys;
  }
  const resp = await fetchWithTimeout(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) throw new Error(`Firebase公開鍵取得エラー (${resp.status})`);
  const cc = resp.headers.get('cache-control') || '';
  const m = cc.match(/max-age=(\d+)/i);
  const ttlMs = m ? Math.max(60_000, Number(m[1]) * 1000) : 3600_000;
  const data = (await resp.json()) as { keys?: any[] };
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  cachedJwks = { keys, expMs: now + ttlMs };
  return keys;
}

export async function verifyIdTokenForEconomy(
  idToken: string,
  expectedProjectId: string
): Promise<{ uid: string; signInProvider?: string }> {
  if (!idToken || idToken.length > 16384) throw new Error('認証トークンがありません');
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('認証トークン形式が不正です');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
  if (header?.alg !== 'RS256' || !header?.kid) throw new Error('非対応の署名方式です');
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload?.aud !== expectedProjectId) throw new Error('プロジェクト不一致');
  if (payload?.iss !== `https://securetoken.google.com/${expectedProjectId}`) throw new Error('発行者不一致');
  if (typeof payload?.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw new Error('UID不正');
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) throw new Error('トークン期限切れ');
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) throw new Error('トークン発行時刻不正');

  let jwks = await getFirebaseJwks(false);
  let jwk = jwks.find((k: any) => k?.kid === header.kid);
  if (!jwk) {
    jwks = await getFirebaseJwks(true);
    jwk = jwks.find((k: any) => k?.kid === header.kid);
  }
  if (!jwk) throw new Error('一致する公開鍵がありません');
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
    base64UrlToBytes(sigB64) as BufferSource,
    new TextEncoder().encode(`${headerB64}.${payloadB64}`) as BufferSource
  );
  if (!ok) throw new Error('トークン署名検証失敗');
  return {
    uid: payload.sub,
    signInProvider: typeof payload?.firebase?.sign_in_provider === 'string' ? payload.firebase.sign_in_provider : undefined,
  };
}

export function decodeFirestoreVal(val: any): any {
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

export function encodeFirestoreVal(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(encodeFirestoreVal) } };
  if (typeof val === 'object') {
    if (typeof val.__firestoreTimestamp === 'string') {
      return { timestampValue: val.__firestoreTimestamp };
    }
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = encodeFirestoreVal(v);
    }
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function encodeFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = encodeFirestoreVal(v);
  }
  return fields;
}

function docPath(sa: EconomyServiceAccount, appId: string, col: string, id: string): string {
  return `projects/${sa.projectId}/databases/(default)/documents/artifacts/${appId}/public/data/${col}/${id}`;
}

function docUrl(sa: EconomyServiceAccount, appId: string, col: string, id: string): string {
  return `https://firestore.googleapis.com/v1/${docPath(sa, appId, col, id)}`;
}

interface FirestoreDocMeta {
  exists: boolean;
  name: string;
  updateTime?: string;
  data: Record<string, any>;
}

async function getDocMeta(
  deps: EconomyDeps,
  token: string,
  col: string,
  id: string
): Promise<FirestoreDocMeta> {
  const resp = await fetchWithTimeout(docUrl(deps.sa, deps.appId, col, id), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.status === 404) {
    return { exists: false, name: docPath(deps.sa, deps.appId, col, id), data: {} };
  }
  if (!resp.ok) {
    throw new Error(`Firestore読み取りエラー (${resp.status})`);
  }
  const json = (await resp.json()) as any;
  const data: Record<string, any> = {};
  for (const [k, v] of Object.entries(json?.fields || {})) {
    data[k] = decodeFirestoreVal(v);
  }
  return { exists: true, name: json.name, updateTime: json.updateTime, data };
}

async function commitWrites(
  deps: EconomyDeps,
  token: string,
  writes: any[]
): Promise<{ ok: true; conflict?: false; message?: undefined } | { ok: false; conflict: boolean; message: string }> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(deps.sa.projectId)}/databases/(default)/documents:commit`;
  const resp = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes }),
  });
  if (resp.ok) return { ok: true };
  const errBody = await resp.text().catch(() => '');
  const conflict =
    resp.status === 409 ||
    resp.status === 412 ||
    errBody.includes('FAILED_PRECONDITION') ||
    errBody.includes('ABORTED');
  return { ok: false, conflict, message: `Firestore書き込みエラー (${resp.status})` };
}

function buildUpdateWrite(
  name: string,
  updateTime: string | undefined,
  patch: Record<string, any>
): any {
  return {
    update: {
      name,
      fields: encodeFields(patch),
    },
    updateMask: {
      fieldPaths: Object.keys(patch),
    },
    ...(updateTime ? { currentDocument: { updateTime } } : {}),
  };
}

function buildCreateWrite(name: string, doc: Record<string, any>): any {
  return {
    update: {
      name,
      fields: encodeFields(doc),
    },
    currentDocument: { exists: false },
  };
}

function generateSecureId(prefix: string): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return `${prefix}_${Date.now()}_${hex}`;
}

function getJstDateString(nowMs: number): string {
  const jst = new Date(nowMs + 9 * 60 * 60 * 1000);
  return `${jst.getUTCFullYear()}/${jst.getUTCMonth() + 1}/${jst.getUTCDate()}`;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function isSafeCssColor(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.length <= 48 &&
    /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla)\([0-9.,%\s/+-]+\))$/.test(val.trim())
  );
}

function isSafeFrameBg(val: unknown): val is string {
  if (typeof val !== 'string' || val.length > 260) return false;
  const trimmed = val.trim();
  if (/url\(|expression|javascript|;|@import|\\/i.test(trimmed)) return false;
  return /^(linear-gradient|radial-gradient)\([a-zA-Z0-9#.,%\s/()+-]+\)$/.test(trimmed) || isSafeCssColor(trimmed);
}

export type RecentPostCheckResult = 'found' | 'not_found' | 'error';

export async function hasRecentUserPost(
  deps: EconomyDeps,
  token: string,
  collectionId: 'timeline' | 'blogs',
  userId: string,
  nowMs: number
): Promise<RecentPostCheckResult> {
  const parent = `projects/${deps.sa.projectId}/databases/(default)/documents/artifacts/${deps.appId}/public/data`;
  const url = `https://firestore.googleapis.com/v1/${parent}:runQuery`;
  const sinceMs = nowMs - MAX_MISSION_ACTIVITY_AGE_MS;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  let primaryOk = false;
  try {
    const resp = await fetchWithTimeout(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                { fieldFilter: { field: { fieldPath: 'u' }, op: 'EQUAL', value: { stringValue: userId } } },
                { fieldFilter: { field: { fieldPath: 'time' }, op: 'GREATER_THAN_OR_EQUAL', value: { integerValue: String(sinceMs) } } },
              ],
            },
          },
          orderBy: [{ field: { fieldPath: 'time' }, direction: 'DESCENDING' }],
          limit: 1,
        },
      }),
    });
    if (resp.ok) {
      primaryOk = true;
      const rows = (await resp.json().catch(() => [])) as any[];
      if (Array.isArray(rows) && rows.some((r) => Boolean(r?.document))) {
        return 'found';
      }
    } else {
      const errText = (await resp.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
      console.warn(`[ECONOMY] hasRecentUserPost primary query failed (${collectionId}, ${resp.status}):`, errText);
    }
  } catch (err: any) {
    console.warn(`[ECONOMY] hasRecentUserPost primary query error (${collectionId}):`, err?.message || err);
  }

  const fallbackLimit = primaryOk ? 100 : 200;
  try {
    const fallbackResp = await fetchWithTimeout(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          select: {
            fields: [{ fieldPath: 'u' }, { fieldPath: 'time' }],
          },
          orderBy: [{ field: { fieldPath: 'time' }, direction: 'DESCENDING' }],
          limit: fallbackLimit,
        },
      }),
    });
    if (!fallbackResp.ok) {
      const errText = (await fallbackResp.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
      console.warn(`[ECONOMY] hasRecentUserPost fallback query failed (${collectionId}, ${fallbackResp.status}):`, errText);
      return primaryOk ? 'not_found' : 'error';
    }
    const rows = (await fallbackResp.json().catch(() => [])) as any[];
    const docs = Array.isArray(rows) ? rows.filter((r) => Boolean(r?.document)) : [];
    let oldestTimeMs = Number.POSITIVE_INFINITY;
    for (const row of docs) {
      const fields = row.document?.fields || {};
      const author = decodeFirestoreVal(fields.u);
      const rawTime = decodeFirestoreVal(fields.time);
      const timeMs = typeof rawTime === 'number' && Number.isFinite(rawTime) ? rawTime : NaN;
      if (Number.isFinite(timeMs) && timeMs < oldestTimeMs) {
        oldestTimeMs = timeMs;
      }
      if (author === userId && Number.isFinite(timeMs) && timeMs >= sinceMs) {
        return 'found';
      }
    }
    if (!primaryOk && docs.length >= fallbackLimit && oldestTimeMs >= sinceMs) {
      return 'error';
    }
    return 'not_found';
  } catch (err: any) {
    console.warn(`[ECONOMY] hasRecentUserPost fallback query error (${collectionId}):`, err?.message || err);
    return primaryOk ? 'not_found' : 'error';
  }
}

function ownsUserDoc(userData: Record<string, any>, uid: string): boolean {
  if (userData.authUid === uid) return true;
  if (Array.isArray(userData.authUids) && userData.authUids.includes(uid)) return true;
  return false;
}

function isCooldownReady(lastTsMs: unknown, nowMs: number): { ready: boolean; remainingMs: number } {
  const prev = typeof lastTsMs === 'number' && Number.isFinite(lastTsMs) ? lastTsMs : 0;
  if (!prev) return { ready: true, remainingMs: 0 };
  const elapsed = nowMs - prev;
  if (elapsed >= COOLDOWN_MS) return { ready: true, remainingMs: 0 };
  return { ready: false, remainingMs: COOLDOWN_MS - elapsed };
}

async function resolveCallerUser(
  deps: EconomyDeps,
  token: string,
  uid: string,
  requestedUserId: string
): Promise<{ ok: true; userMeta: FirestoreDocMeta } | EconomyHttpResult> {
  if (!SAFE_USER_ID_RE.test(requestedUserId)) {
    return { status: 400, body: { error: 'ユーザーIDの形式が不正です。' } };
  }
  const [uidBan, userBan, userMeta] = await Promise.all([
    getDocMeta(deps, token, 'bans_uid', uid),
    getDocMeta(deps, token, 'bans', requestedUserId),
    getDocMeta(deps, token, 'users', requestedUserId),
  ]);
  if (uidBan.exists && uidBan.data.banned === true) {
    return { status: 403, body: { error: 'このアカウントは現在利用制限されています。' } };
  }
  if (userBan.exists && userBan.data.banned === true) {
    return { status: 403, body: { error: 'このアカウントは現在利用制限されています。' } };
  }
  if (!userMeta.exists) {
    return { status: 404, body: { error: 'ユーザー情報が見つかりません。' } };
  }
  if (!ownsUserDoc(userMeta.data, uid)) {
    return { status: 403, body: { error: 'このアカウントを操作する権限がありません。' } };
  }
  return { ok: true, userMeta };
}

async function requireActiveAdmin(
  deps: EconomyDeps,
  token: string,
  uid: string
): Promise<{ ok: true; adminMeta: FirestoreDocMeta } | EconomyHttpResult> {
  const adminMeta = await getDocMeta(deps, token, 'admins', uid);
  if (!adminMeta.exists || adminMeta.data.role !== 'admin' || adminMeta.data.active !== true) {
    return { status: 403, body: { error: '管理者権限が必要です。' } };
  }
  return { ok: true, adminMeta };
}

export async function handleEconomyAction(
  deps: EconomyDeps,
  action: string,
  authHeader: string | null,
  body: Record<string, any>
): Promise<EconomyHttpResult> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { status: 401, body: { error: 'ログイン認証トークンが必要です。' } };
  }
  let verified: { uid: string; signInProvider?: string };
  try {
    verified = await verifyIdTokenForEconomy(authHeader.slice(7).trim(), deps.sa.projectId);
  } catch (err: any) {
    console.warn('[ECONOMY] Auth failed:', err?.message);
    return { status: 401, body: { error: '認証トークンが無効です。' } };
  }
  if (verified.signInProvider === 'anonymous') {
    return { status: 403, body: { error: '匿名セッションではこの操作を実行できません。' } };
  }

  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  const token = await deps.getAccessToken(deps.sa);
  const nowMs = Date.now();
  const isoNow = new Date(nowMs).toISOString();

  if (action === 'bonus/news') {
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const { userMeta } = caller;
      const cd = isCooldownReady(userMeta.data.lastNewsBonusAt, nowMs);
      if (!cd.ready) {
        return { status: 429, body: { error: '本日のニュースボーナスは受け取り済みです。', remainingMs: cd.remainingMs } };
      }
      const nextCoins = Math.max(0, Number(userMeta.data.coins || 0)) + NEWS_BONUS_COINS;
      const today = getJstDateString(nowMs);
      const res = await commitWrites(deps, token, [
        buildUpdateWrite(userMeta.name, userMeta.updateTime, {
          coins: nextCoins,
          lastNewsBonusTime: today,
          lastNewsBonusAt: { __firestoreTimestamp: isoNow },
        }),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, coins: nextCoins, reward: NEWS_BONUS_COINS, lastNewsBonusTime: today, lastNewsBonusAtMs: nowMs } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'bonus/share') {
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const { userMeta } = caller;
      const cd = isCooldownReady(userMeta.data.lastShareBonusAt, nowMs);
      if (!cd.ready) {
        return { status: 429, body: { error: '本日のシェアボーナスは受け取り済みです。', remainingMs: cd.remainingMs } };
      }
      const nextCoins = Math.max(0, Number(userMeta.data.coins || 0)) + SHARE_BONUS_COINS;
      const today = getJstDateString(nowMs);
      const res = await commitWrites(deps, token, [
        buildUpdateWrite(userMeta.name, userMeta.updateTime, {
          coins: nextCoins,
          lastShareBonusTime: today,
          lastShareBonusAt: { __firestoreTimestamp: isoNow },
        }),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, coins: nextCoins, reward: SHARE_BONUS_COINS, lastShareBonusTime: today, lastShareBonusAtMs: nowMs } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'mission/claim') {
    const missionKey = typeof body?.missionKey === 'string' ? body.missionKey.trim() : '';
    const spec = MISSION_SPEC[missionKey];
    if (!spec) {
      return { status: 400, body: { error: '無効なミッションキーです。' } };
    }
    const initialCaller = await resolveCallerUser(deps, token, verified.uid, userId);
    if (!('ok' in initialCaller)) return initialCaller;
    if (spec.activityCol) {
      const checkResult = await hasRecentUserPost(deps, token, spec.activityCol, userId, nowMs);
      if (checkResult === 'error') {
        return {
          status: 503,
          body: {
            error: '投稿履歴の確認中に一時的なエラーが発生しました。少し時間をおいて再試行してください。',
          },
        };
      }
      if (checkResult === 'not_found') {
        return {
          status: 400,
          body: {
            error: spec.activityCol === 'timeline'
              ? '直近24時間以内のタイムライン投稿が確認できませんでした。投稿後に受け取ってください。'
              : '直近24時間以内のブログ投稿が確認できませんでした。投稿後に受け取ってください。',
          },
        };
      }
    }
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = attempt === 0 ? initialCaller : await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const { userMeta } = caller;
      const cd = isCooldownReady(userMeta.data[spec.timestampField], nowMs);
      if (!cd.ready) {
        return { status: 429, body: { error: 'このミッションはクールダウン中です。', remainingMs: cd.remainingMs } };
      }
      const nextCoins = Math.max(0, Number(userMeta.data.coins || 0)) + spec.reward;
      const res = await commitWrites(deps, token, [
        buildUpdateWrite(userMeta.name, userMeta.updateTime, {
          coins: nextCoins,
          lastMissionKey: missionKey,
          [spec.timestampField]: { __firestoreTimestamp: isoNow },
        }),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, coins: nextCoins, reward: spec.reward, missionKey, timestampField: spec.timestampField, timestampMs: nowMs } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'shop/buy') {
    const type = typeof body?.type === 'string' ? body.type.trim() : '';
    const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
    if (!SAFE_ID_RE.test(itemId)) {
      return { status: 400, body: { error: '不正な商品IDです。' } };
    }
    if (type === 'template') {
      const price = TEMPLATE_PRICES[itemId];
      if (typeof price !== 'number') {
        return { status: 404, body: { error: 'テンプレートが見つかりません。' } };
      }
      for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
        const caller = await resolveCallerUser(deps, token, verified.uid, userId);
        if (!('ok' in caller)) return caller;
        const { userMeta } = caller;
        const curUnlocked = userMeta.data.unlockedTemplates && typeof userMeta.data.unlockedTemplates === 'object'
          ? userMeta.data.unlockedTemplates
          : {};
        const liveCoins = Math.max(0, Number(userMeta.data.coins || 0));
        if (curUnlocked[itemId]) {
          return { status: 200, body: { ok: true, alreadyOwned: true, coins: liveCoins, unlocked: curUnlocked } };
        }
        if (liveCoins < price) {
          return { status: 400, body: { error: `コインが足りません（残高 ${liveCoins}コイン）` } };
        }
        const nextUnlocked = { ...curUnlocked, [itemId]: true };
        const nextCoins = liveCoins - price;
        const res = await commitWrites(deps, token, [
          buildUpdateWrite(userMeta.name, userMeta.updateTime, {
            coins: nextCoins,
            unlockedTemplates: nextUnlocked,
            lastPurchaseItemId: itemId,
          }),
        ]);
        if (res.ok) {
          return { status: 200, body: { ok: true, alreadyOwned: false, coins: nextCoins, unlocked: nextUnlocked, price } };
        }
        if (!res.conflict) return { status: 500, body: { error: res.message } };
      }
      return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
    }

    const mapping = SHOP_COLLECTION_MAP[type as 'sticker' | 'theme' | 'frame'];
    if (!mapping) {
      return { status: 400, body: { error: '無効な商品種別です。' } };
    }
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const { userMeta } = caller;
      const shopMeta = await getDocMeta(deps, token, mapping.col, itemId);
      const fallbackItem = !shopMeta.exists
        ? DEFAULT_SHOP_FALLBACK[type as 'sticker' | 'theme' | 'frame']?.[itemId]
        : undefined;
      if (!shopMeta.exists && !fallbackItem) {
        return { status: 404, body: { error: 'この商品はショップに未登録のため購入できません。' } };
      }
      const curUnlocked = userMeta.data[mapping.unlockedField] && typeof userMeta.data[mapping.unlockedField] === 'object'
        ? userMeta.data[mapping.unlockedField]
        : {};
      const liveCoins = Math.max(0, Number(userMeta.data.coins || 0));
      if (curUnlocked[itemId]) {
        return { status: 200, body: { ok: true, alreadyOwned: true, coins: liveCoins, unlocked: curUnlocked } };
      }
      const itemSource = shopMeta.exists ? shopMeta.data : fallbackItem!;
      const price = Math.max(0, Math.floor(Number(itemSource.price || 0)));
      if (liveCoins < price) {
        return { status: 400, body: { error: `コインが足りません（残高 ${liveCoins}コイン）` } };
      }
      const nextUnlocked = { ...curUnlocked, [itemId]: true };
      const nextCoins = liveCoins - price;
      const nextSales = Math.max(0, Number(itemSource.salesCount || 0)) + 1;
      const userPatch: Record<string, any> = {
        coins: nextCoins,
        [mapping.unlockedField]: nextUnlocked,
        lastPurchaseItemId: itemId,
      };
      if (type === 'frame') userPatch.appliedTweetFrameId = itemId;
      const shopWrite = shopMeta.exists
        ? buildUpdateWrite(shopMeta.name, shopMeta.updateTime, {
            salesCount: nextSales,
            lastBuyerId: userId,
          })
        : buildCreateWrite(shopMeta.name, {
            ...fallbackItem!,
            salesCount: 1,
            lastBuyerId: userId,
          });
      const res = await commitWrites(deps, token, [
        buildUpdateWrite(userMeta.name, userMeta.updateTime, userPatch),
        shopWrite,
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, alreadyOwned: false, coins: nextCoins, unlocked: nextUnlocked, price } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'frame/create') {
    const name = sanitizeText(body?.name, 48);
    const icon = sanitizeText(body?.icon || '🎨', 8) || '🎨';
    const price = Math.max(0, Math.min(1000, Math.floor(Number(body?.price) || 0)));
    const rawCfg = body?.frameConfig && typeof body.frameConfig === 'object' ? body.frameConfig : null;
    if (!name || !rawCfg) {
      return { status: 400, body: { error: 'フレーム名とデザイン設定が必要です。' } };
    }
    if (
      !isSafeCssColor(rawCfg.accent) ||
      !isSafeFrameBg(rawCfg.bgLight) ||
      !isSafeFrameBg(rawCfg.bgDark) ||
      !isSafeCssColor(rawCfg.borderLight) ||
      !isSafeCssColor(rawCfg.borderDark)
    ) {
      return { status: 400, body: { error: 'フレームの色・背景設定が不正です。' } };
    }
    const frameConfig = {
      accent: String(rawCfg.accent).trim(),
      bgLight: String(rawCfg.bgLight).trim(),
      bgDark: String(rawCfg.bgDark).trim(),
      borderLight: String(rawCfg.borderLight).trim(),
      borderDark: String(rawCfg.borderDark).trim(),
      ...(rawCfg.badgeLabel ? { badgeLabel: sanitizeText(rawCfg.badgeLabel, 24) } : {}),
      ...(rawCfg.pattern ? { pattern: sanitizeText(rawCfg.pattern, 24) } : {}),
    };
    const rawCoCreators = Array.isArray(body?.coCreators) ? body.coCreators : [];
    const coCreatorSet = new Set<string>();
    const coCreators: string[] = [];
    for (const rawCo of rawCoCreators) {
      if (typeof rawCo !== 'string') continue;
      const coId = rawCo.trim();
      if (!coId || coId === userId || coCreatorSet.has(coId) || !SAFE_USER_ID_RE.test(coId)) continue;
      coCreatorSet.add(coId);
      coCreators.push(coId);
      if (coCreators.length >= 5) break;
    }
    if (coCreators.length > 0) {
      const checks = await Promise.all(coCreators.map((coId) => getDocMeta(deps, token, 'users', coId)));
      const missingIdx = checks.findIndex((m) => !m.exists);
      if (missingIdx >= 0) {
        return { status: 404, body: { error: `共同出品者 @${coCreators[missingIdx]} が見つかりません。` } };
      }
    }
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const { userMeta } = caller;
      const frameId = generateSecureId('frame');
      const frameDoc: Record<string, any> = {
        id: frameId,
        name,
        icon,
        price,
        creator: userId,
        ...(coCreators.length > 0 ? { coCreators } : {}),
        frameConfig,
        time: nowMs,
        salesCount: 0,
      };
      const curUnlocked = userMeta.data.unlockedFrames && typeof userMeta.data.unlockedFrames === 'object'
        ? userMeta.data.unlockedFrames
        : {};
      const nextUnlocked = { ...curUnlocked, [frameId]: true };
      const res = await commitWrites(deps, token, [
        buildCreateWrite(docPath(deps.sa, deps.appId, 'shop_frames', frameId), frameDoc),
        buildUpdateWrite(userMeta.name, userMeta.updateTime, {
          unlockedFrames: nextUnlocked,
          lastPurchaseItemId: frameId,
        }),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, frame: frameDoc, unlocked: nextUnlocked } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'gift/send') {
    const toUser = typeof body?.toUser === 'string' ? body.toUser.trim() : '';
    const roomId = typeof body?.roomId === 'string' ? body.roomId.trim() : '';
    const amount = Number(body?.amount);
    const message = sanitizeText(body?.message || '', 200);
    if (!SAFE_USER_ID_RE.test(toUser) || toUser === userId) {
      return { status: 400, body: { error: '有効な送り先を指定してください。' } };
    }
    if (!SAFE_ID_RE.test(roomId) || (!roomId.startsWith('dm_') && !roomId.startsWith('pri_'))) {
      return { status: 400, body: { error: 'コインギフトはDMまたはプライベートルーム内でのみ送信できます。' } };
    }
    if (!Number.isInteger(amount) || amount < 1 || amount > 5000) {
      return { status: 400, body: { error: '送金額は1〜5,000コインで指定してください。' } };
    }
    if (roomId.startsWith('dm_')) {
      const expectedDmRoomId = `dm_${[userId, toUser].sort().join('_')}`;
      if (roomId !== expectedDmRoomId) {
        return { status: 403, body: { error: '指定されたDMルームIDが送受信者と一致しません。' } };
      }
    }
    if (roomId.startsWith('pri_')) {
      const roomMeta = await getDocMeta(deps, token, 'rooms', roomId);
      const members = Array.isArray(roomMeta.data?.memberUids) ? roomMeta.data.memberUids : [];
      if (!roomMeta.exists || !members.includes(verified.uid)) {
        return { status: 403, body: { error: 'このプライベートルームでギフトを送る権限がありません。' } };
      }
    }
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const recipientMeta = await getDocMeta(deps, token, 'users', toUser);
      if (!recipientMeta.exists) {
        return { status: 404, body: { error: `ユーザー @${toUser} が見つかりません。` } };
      }
      const { userMeta } = caller;
      const liveCoins = Number(userMeta.data.coins || 0);
      if (liveCoins < amount) {
        return { status: 400, body: { error: `所持コイン（${liveCoins.toLocaleString()}枚）が不足しています。` } };
      }
      const recipientUids = Array.from(
        new Set(
          [
            ...(typeof recipientMeta.data.authUid === 'string' ? [recipientMeta.data.authUid] : []),
            ...(Array.isArray(recipientMeta.data.authUids) ? recipientMeta.data.authUids : []),
          ].filter((u): u is string => typeof u === 'string' && u.length > 0)
        )
      ).slice(0, 20);
      const giftId = generateSecureId('gift');
      const giftDoc = {
        id: giftId,
        fromUser: userId,
        fromUid: verified.uid,
        toUser,
        ...(recipientUids.length > 0 ? { recipientUids } : {}),
        amount,
        message,
        roomId,
        status: 'pending',
        createdAt: nowMs,
      };
      const nextCoins = liveCoins - amount;
      const res = await commitWrites(deps, token, [
        buildUpdateWrite(userMeta.name, userMeta.updateTime, { coins: nextCoins }),
        buildCreateWrite(docPath(deps.sa, deps.appId, 'coin_gifts', giftId), giftDoc),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, coins: nextCoins, gift: giftDoc } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'gift/claim' || action === 'gift/cancel') {
    const giftId = typeof body?.giftId === 'string' ? body.giftId.trim() : '';
    if (!SAFE_ID_RE.test(giftId)) {
      return { status: 400, body: { error: '不正なギフトIDです。' } };
    }
    const isClaim = action === 'gift/claim';
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const giftMeta = await getDocMeta(deps, token, 'coin_gifts', giftId);
      if (!giftMeta.exists) return { status: 404, body: { error: 'ギフトが見つかりません。' } };
      if (giftMeta.data.status !== 'pending') return { status: 409, body: { error: 'このギフトは既に処理済みです。' } };
      if (isClaim && giftMeta.data.toUser !== userId) return { status: 403, body: { error: 'このギフトを受け取る権限がありません。' } };
      if (!isClaim && giftMeta.data.fromUser !== userId) return { status: 403, body: { error: 'このギフトを取り消す権限がありません。' } };
      const amount = Math.max(0, Math.floor(Number(giftMeta.data.amount || 0)));
      const { userMeta } = caller;
      const nextCoins = Math.max(0, Number(userMeta.data.coins || 0)) + amount;
      const res = await commitWrites(deps, token, [
        buildUpdateWrite(giftMeta.name, giftMeta.updateTime, {
          status: isClaim ? 'claimed' : 'cancelled',
          claimedAt: nowMs,
          claimedByUid: verified.uid,
        }),
        buildUpdateWrite(userMeta.name, userMeta.updateTime, {
          coins: nextCoins,
          lastGiftTxId: giftId,
        }),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, coins: nextCoins, amount, status: isClaim ? 'claimed' : 'cancelled', claimedAt: nowMs } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'cheer/send') {
    const targetType = body?.targetType === 'blog' ? 'blog' : body?.targetType === 'tweet' ? 'tweet' : '';
    const targetId = typeof body?.targetId === 'string' ? body.targetId.trim() : '';
    const amount = Number(body?.amount);
    const message = sanitizeText(body?.message || '', 140);
    if (!targetType || !SAFE_ID_RE.test(targetId)) {
      return { status: 400, body: { error: '応援対象の指定が不正です。' } };
    }
    if (!Number.isInteger(amount) || amount < 1 || amount > 5000) {
      return { status: 400, body: { error: '応援コインは1〜5,000の範囲で指定してください。' } };
    }
    const targetCol = targetType === 'blog' ? 'blogs' : 'timeline';
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const targetMeta = await getDocMeta(deps, token, targetCol, targetId);
      if (!targetMeta.exists) {
        return { status: 404, body: { error: '対象の投稿が見つかりませんでした。' } };
      }
      const authorId = typeof targetMeta.data.u === 'string' ? targetMeta.data.u : '';
      if (!authorId || authorId === userId) {
        return { status: 400, body: { error: '自分の投稿にはエールを送れません。' } };
      }
      const { userMeta } = caller;
      const liveCoins = Math.max(0, Number(userMeta.data.coins || 0));
      if (liveCoins < amount) {
        return { status: 400, body: { error: `コインが不足しています（残高 ${liveCoins}コイン）` } };
      }
      const cheerId = generateSecureId('cheer');
      const cheerDoc = {
        id: cheerId,
        fromUser: userId,
        fromUid: verified.uid,
        toUser: authorId,
        targetType,
        targetId,
        amount,
        message,
        status: 'pending',
        createdAt: nowMs,
      };
      const nextCoins = liveCoins - amount;
      const nextCheerTotal = Math.max(0, Number(targetMeta.data.cheerTotal || 0)) + amount;
      const res = await commitWrites(deps, token, [
        buildCreateWrite(docPath(deps.sa, deps.appId, 'public_cheers', cheerId), cheerDoc),
        buildUpdateWrite(userMeta.name, userMeta.updateTime, { coins: nextCoins }),
        buildUpdateWrite(targetMeta.name, targetMeta.updateTime, { cheerTotal: nextCheerTotal, lastCheerTxId: cheerId }),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, coins: nextCoins, cheerTotal: nextCheerTotal, cheer: cheerDoc } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'cheer/claim' || action === 'cheer/cancel') {
    const cheerId = typeof body?.cheerId === 'string' ? body.cheerId.trim() : '';
    if (!SAFE_ID_RE.test(cheerId)) {
      return { status: 400, body: { error: '不正なエールIDです。' } };
    }
    const isClaim = action === 'cheer/claim';
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const cheerMeta = await getDocMeta(deps, token, 'public_cheers', cheerId);
      if (!cheerMeta.exists) return { status: 404, body: { error: 'エールが見つかりません。' } };
      if (cheerMeta.data.status !== 'pending') return { status: 409, body: { error: 'このエールは既に処理済みです。' } };
      if (isClaim && cheerMeta.data.toUser !== userId) return { status: 403, body: { error: 'このエールを受け取る権限がありません。' } };
      if (!isClaim && cheerMeta.data.fromUser !== userId) return { status: 403, body: { error: 'このエールを取り消す権限がありません。' } };
      const amount = Math.max(0, Math.floor(Number(cheerMeta.data.amount || 0)));
      const { userMeta } = caller;
      const nextCoins = Math.max(0, Number(userMeta.data.coins || 0)) + amount;
      const res = await commitWrites(deps, token, [
        buildUpdateWrite(cheerMeta.name, cheerMeta.updateTime, {
          status: isClaim ? 'claimed' : 'cancelled',
          claimedAt: nowMs,
          claimedByUid: verified.uid,
        }),
        buildUpdateWrite(userMeta.name, userMeta.updateTime, {
          coins: nextCoins,
          lastCheerTxId: cheerId,
        }),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, coins: nextCoins, amount, status: isClaim ? 'claimed' : 'cancelled', claimedAt: nowMs } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'spotlight/boost') {
    const tier = typeof body?.tier === 'string' ? body.tier.trim() : '';
    const targetType = body?.targetType === 'blog' ? 'blog' : body?.targetType === 'tweet' ? 'tweet' : '';
    const targetId = typeof body?.targetId === 'string' ? body.targetId.trim() : '';
    const spec = SPOTLIGHT_PRICES[tier];
    if (!spec || !targetType || !SAFE_ID_RE.test(targetId)) {
      return { status: 400, body: { error: 'ブースト指定が不正です。' } };
    }
    const targetCol = targetType === 'blog' ? 'blogs' : 'timeline';
    for (let attempt = 0; attempt < MAX_COMMIT_RETRIES; attempt++) {
      const caller = await resolveCallerUser(deps, token, verified.uid, userId);
      if (!('ok' in caller)) return caller;
      const targetMeta = await getDocMeta(deps, token, targetCol, targetId);
      if (!targetMeta.exists) {
        return { status: 404, body: { error: '対象の投稿が見つかりませんでした。' } };
      }
      const { userMeta } = caller;
      const liveCoins = Math.max(0, Number(userMeta.data.coins || 0));
      if (liveCoins < spec.price) {
        return { status: 400, body: { error: `コインが不足しています（残高 ${liveCoins}コイン）` } };
      }
      const spotId = generateSecureId('spot');
      const authorId = typeof targetMeta.data.u === 'string' && SAFE_USER_ID_RE.test(targetMeta.data.u.trim())
        ? targetMeta.data.u.trim()
        : '';
      const spotDoc = {
        id: spotId,
        targetType,
        targetId,
        ...(authorId ? { authorId } : {}),
        sponsorId: userId,
        sponsorUid: verified.uid,
        amount: spec.price,
        createdAt: nowMs,
        expiresAt: nowMs + spec.durationMs,
      };
      const nextCoins = liveCoins - spec.price;
      const res = await commitWrites(deps, token, [
        buildUpdateWrite(userMeta.name, userMeta.updateTime, { coins: nextCoins }),
        buildCreateWrite(docPath(deps.sa, deps.appId, 'spotlight_boosts', spotId), spotDoc),
      ]);
      if (res.ok) {
        return { status: 200, body: { ok: true, coins: nextCoins, boost: spotDoc } };
      }
      if (!res.conflict) return { status: 500, body: { error: res.message } };
    }
    return { status: 409, body: { error: '競合が発生しました。もう一度お試しください。' } };
  }

  if (action === 'admin/coins/set') {
    const adminCheck = await requireActiveAdmin(deps, token, verified.uid);
    if (!('ok' in adminCheck)) return adminCheck;
    const targetUserId = typeof body?.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const coins = Number(body?.coins);
    if (!SAFE_USER_ID_RE.test(targetUserId) || !Number.isInteger(coins) || coins < 0 || coins > 100000000) {
      return { status: 400, body: { error: '対象IDまたはコイン数が不正です。' } };
    }
    const targetMeta = await getDocMeta(deps, token, 'users', targetUserId);
    if (!targetMeta.exists) return { status: 404, body: { error: '対象ユーザーが見つかりません。' } };
    const res = await commitWrites(deps, token, [
      buildUpdateWrite(targetMeta.name, targetMeta.updateTime, { coins }),
    ]);
    if (!res.ok) return { status: 500, body: { error: res.message } };
    return { status: 200, body: { ok: true, targetUserId, coins } };
  }

  if (action === 'admin/ban') {
    const adminCheck = await requireActiveAdmin(deps, token, verified.uid);
    if (!('ok' in adminCheck)) return adminCheck;
    const targetUserId = typeof body?.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const banned = Boolean(body?.banned);
    const reason = sanitizeText(body?.reason || '', 300);
    if (!SAFE_USER_ID_RE.test(targetUserId)) {
      return { status: 400, body: { error: 'ユーザーIDの形式が不正です。' } };
    }
    if (banned && PROTECTED_ADMIN_USERS.has(targetUserId)) {
      return { status: 403, body: { error: '絶対管理者をBANすることはできません。' } };
    }
    const targetMeta = await getDocMeta(deps, token, 'users', targetUserId);
    const authUids = Array.from(
      new Set(
        [
          ...(typeof targetMeta.data?.authUid === 'string' ? [targetMeta.data.authUid] : []),
          ...(Array.isArray(targetMeta.data?.authUids) ? targetMeta.data.authUids : []),
        ].filter((u): u is string => typeof u === 'string' && SAFE_ID_RE.test(u))
      )
    );
    const payload = {
      banned,
      time: nowMs,
      adminId: typeof adminCheck.adminMeta.data.userId === 'string' ? adminCheck.adminMeta.data.userId : verified.uid,
      ...(reason ? { reason } : {}),
    };
    const writes: any[] = [
      {
        update: {
          name: docPath(deps.sa, deps.appId, 'bans', targetUserId),
          fields: encodeFields(payload),
        },
      },
      ...authUids.map((uid) => ({
        update: {
          name: docPath(deps.sa, deps.appId, 'bans_uid', uid),
          fields: encodeFields(payload),
        },
      })),
    ];
    const res = await commitWrites(deps, token, writes);
    if (!res.ok) return { status: 500, body: { error: res.message } };
    return { status: 200, body: { ok: true, targetUserId, banned, uidCount: authUids.length } };
  }

  return { status: 404, body: { error: '未知のエコノミーAPIアクションです。' } };
}
