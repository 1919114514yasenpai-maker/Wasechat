export interface McpServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

export interface McpRuntimeConfig {
  appId: string;
  projectId: string;
  sa: McpServiceAccount | null;
  getAccessToken?: (sa: McpServiceAccount) => Promise<string>;
  mcpAccessToken?: string;
  mcpServiceUserId?: string;
  requireAuthForAll?: boolean;
  serverName?: string;
  serverVersion?: string;
}

export interface McpCallerAuth {
  authenticated: boolean;
  mode: 'firebase' | 'service_token' | 'anonymous';
  uid: string;
  isAnonymous: boolean;
  signInProvider?: string;
  bearerToken?: string;
  appCheckToken?: string;
  presetUserId?: string;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, any>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: JsonRpcResponse | JsonRpcResponse[] | Record<string, any> | null;
}

export const MCP_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'] as const;
export const DEFAULT_MCP_SERVER_NAME = 'wasechat-mcp-server';
export const DEFAULT_MCP_SERVER_VERSION = '1.0.0';

const SAFE_WASE_ID_RE = /^[a-zA-Z0-9_\-]{1,48}$/;
const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;
const WEAK_TOKEN_RE = /change_me|changeme|placeholder|example|dummy|your[_-]?token|test[_-]?token/i;

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments?: Array<{
    name: string;
    description: string;
    required?: boolean;
  }>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'get_server_status',
    description: 'Wasechat MCP サーバーの稼働状態、対応プロトコルバージョン、現在の認証状態を取得します。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'get_my_profile',
    description: '現在の認証ユーザーが所有する Wasechat プロフィール情報（公開用安全項目のみ）を取得します。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_rooms',
    description: 'アクセス可能な公開ルーム・スレッド・参加中のプライベートルーム一覧を取得します。',
    inputSchema: {
      type: 'object',
      properties: {
        includePrivate: {
          type: 'boolean',
          description: '参加中のプライベートルームを含める場合は true（デフォルト: true）',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 30,
          description: '取得件数上限（1〜30、デフォルト: 20）',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_room_messages',
    description: '指定したルームまたは DM の最新メッセージを取得します。E2EE 暗号化メッセージは暗号化ラベルとして返却します。',
    inputSchema: {
      type: 'object',
      properties: {
        roomId: {
          type: 'string',
          description: '対象ルームID（例: public, public_24h, pri_..., dm_...）',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: '取得件数上限（1〜50、デフォルト: 20）',
        },
      },
      required: ['roomId'],
      additionalProperties: false,
    },
  },
  {
    name: 'send_room_message',
    description: 'アクセス権限のあるチャットルームまたは DM にテキストメッセージを送信します。',
    inputSchema: {
      type: 'object',
      properties: {
        roomId: {
          type: 'string',
          description: '送信先ルームID（例: public, pri_..., dm_...）',
        },
        text: {
          type: 'string',
          description: '送信するメッセージ本文（1〜1000文字）',
        },
        replyToId: {
          type: 'string',
          description: '返信先メッセージID（任意）',
        },
      },
      required: ['roomId', 'text'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_timeline',
    description: '公開タイムラインの最新投稿を取得します。',
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 30,
          description: '取得件数上限（1〜30、デフォルト: 15）',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'post_timeline',
    description: 'Wasechat のタイムラインへ新規投稿を行います（200文字以内）。',
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: '投稿本文（1〜200文字）',
        },
        visibility: {
          type: 'string',
          enum: ['public', 'mutual', 'followers', 'following'],
          description: '公開範囲（デフォルト: public）',
        },
        challengeTag: {
          type: 'string',
          description: 'チャレンジタグ（任意、先頭 # なし・48文字以内）',
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_blogs',
    description: '公開されている Wasechat ブログ記事一覧を取得します。',
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
          description: '取得件数上限（1〜20、デフォルト: 10）',
        },
      },
      additionalProperties: false,
    },
  },
];

export const MCP_RESOURCES: McpResourceDefinition[] = [
  {
    uri: 'wasechat://about',
    name: 'Wasechat MCP サーバー概要',
    description: 'Wasechat MCP サーバーの機能・認証方式・セキュリティ境界の説明書',
    mimeType: 'text/markdown',
  },
  {
    uri: 'wasechat://rooms/public',
    name: '公開チャットルーム一覧',
    description: 'Wasechat の公開チャットルームとスレッドの JSON 一覧（要認証）',
    mimeType: 'application/json',
  },
  {
    uri: 'wasechat://timeline/recent',
    name: '最新タイムライン投稿',
    description: 'Wasechat 公開タイムラインの最新投稿 JSON 一覧（要認証）',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS: McpPromptDefinition[] = [
  {
    name: 'summarize-room',
    description: '指定した Wasechat ルームの会話履歴を読み取り、要点を整理するプロンプトを生成します。',
    arguments: [
      { name: 'roomId', description: '要約対象のルームID（例: public）', required: true },
      { name: 'focus', description: '特に注目したい観点（任意）', required: false },
    ],
  },
  {
    name: 'draft-timeline-post',
    description: 'Wasechat のタイムライン制限（200文字以内）に合わせた投稿文案を作成するプロンプトを生成します。',
    arguments: [
      { name: 'topic', description: '投稿テーマ', required: true },
      { name: 'tone', description: 'トーン（例: カジュアル、丁寧、簡潔）', required: false },
    ],
  },
];

function stripControlChars(input: unknown, maxLen: number): string {
  return String(input ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim()
    .slice(0, maxLen);
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function randomId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `${prefix}_${Date.now()}_${hex}`;
}

function base64UrlToBytes(base64url: string): Uint8Array {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) base64 += '=';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function constantTimeEqualStrings(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a) as BufferSource),
    crypto.subtle.digest('SHA-256', enc.encode(b) as BufferSource),
  ]);
  return constantTimeEqualBytes(new Uint8Array(da), new Uint8Array(db));
}

function isStrongStaticToken(token: unknown): token is string {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (trimmed.length < 16 || trimmed.length > 512) return false;
  if (WEAK_TOKEN_RE.test(trimmed)) return false;
  return new Set(trimmed).size >= 8;
}

let cachedJwks: { keys: any[]; expMs: number } | null = null;

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...(init || {}), signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getFirebasePublicJwks(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expMs > now && cachedJwks.keys.length > 0) {
    return cachedJwks.keys;
  }
  const resp = await fetchWithTimeout(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Firebase公開鍵の取得に失敗しました (${resp.status})`);
  }
  const cacheHeader = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60_000, Number(maxAgeMatch[1]) * 1000) : 3600_000;
  const data = (await resp.json()) as { keys?: any[] };
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  cachedJwks = { keys, expMs: now + ttlMs };
  return keys;
}

async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string
): Promise<{ uid: string; signInProvider?: string }> {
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
  if (
    payload?.aud !== expectedProjectId ||
    payload?.iss !== `https://securetoken.google.com/${expectedProjectId}`
  ) {
    throw new Error('トークンの対象プロジェクト(aud/iss)が一致しません');
  }
  if (typeof payload?.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    throw new Error('トークンのユーザーID(sub)が不正です');
  }
  if (
    typeof payload?.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload?.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    throw new Error('Firebase認証トークンの有効期限または時刻が不正です');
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
    signInProvider:
      typeof payload?.firebase?.sign_in_provider === 'string'
        ? payload.firebase.sign_in_provider
        : undefined,
  };
}

export async function verifyMcpAuthHeader(
  authHeader: string | null | undefined,
  cfg: McpRuntimeConfig,
  appCheckToken?: string
): Promise<McpCallerAuth> {
  const raw = String(authHeader || '').trim();
  if (!raw) {
    return {
      authenticated: false,
      mode: 'anonymous',
      uid: '',
      isAnonymous: true,
    };
  }
  if (!raw.toLowerCase().startsWith('bearer ')) {
    throw new Error('Authorization ヘッダーは Bearer 形式である必要があります');
  }
  const token = raw.slice(7).trim();
  if (!token) {
    throw new Error('Bearer トークンが空です');
  }

  if (isStrongStaticToken(cfg.mcpAccessToken)) {
    const matchedStatic = await constantTimeEqualStrings(token, cfg.mcpAccessToken.trim());
    if (matchedStatic) {
      if (!cfg.sa || !cfg.getAccessToken) {
        throw new Error('MCP_ACCESS_TOKEN 利用時は FIREBASE_SERVICE_ACCOUNT_JSON の設定が必要です');
      }
      const presetUserId =
        typeof cfg.mcpServiceUserId === 'string' && SAFE_WASE_ID_RE.test(cfg.mcpServiceUserId.trim())
          ? cfg.mcpServiceUserId.trim()
          : undefined;
      return {
        authenticated: true,
        mode: 'service_token',
        uid: presetUserId ? `mcp_service:${presetUserId}` : 'mcp_service',
        isAnonymous: false,
        presetUserId,
      };
    }
  }

  const decoded = await verifyFirebaseIdToken(token, cfg.projectId);
  const isAnonymous = decoded.signInProvider === 'anonymous';
  return {
    authenticated: true,
    mode: 'firebase',
    uid: decoded.uid,
    isAnonymous,
    signInProvider: decoded.signInProvider,
    bearerToken: token,
    ...(appCheckToken ? { appCheckToken: appCheckToken.trim() } : {}),
  };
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

function encodeFirestoreValue(val: any): Record<string, any> {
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
    return { arrayValue: { values: val.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function resolveFirestoreBearer(
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth
): Promise<{ bearer: string; appCheck?: string; usingServiceAccount: boolean }> {
  if (cfg.sa && cfg.getAccessToken) {
    const token = await cfg.getAccessToken(cfg.sa);
    return { bearer: token, usingServiceAccount: true };
  }
  if (auth.bearerToken) {
    return { bearer: auth.bearerToken, appCheck: auth.appCheckToken, usingServiceAccount: false };
  }
  throw new Error('データベース接続用の認証トークンが不足しています');
}

async function firestoreGetDoc(
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth,
  collectionName: string,
  docId: string
): Promise<Record<string, any> | null> {
  const cred = await resolveFirestoreBearer(cfg, auth);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/artifacts/${encodeURIComponent(cfg.appId)}/public/data/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const headers: Record<string, string> = { Authorization: `Bearer ${cred.bearer}` };
  if (cred.appCheck) headers['X-Firebase-AppCheck'] = cred.appCheck;
  const resp = await fetchWithTimeout(url, { headers });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    throw new Error(`Firestore 読み取りエラー (${resp.status})`);
  }
  const docJson = (await resp.json()) as any;
  return decodeFirestoreDocument(docJson).data;
}

async function firestoreRunQuery(
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth,
  structuredQuery: Record<string, any>
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const cred = await resolveFirestoreBearer(cfg, auth);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/artifacts/${encodeURIComponent(cfg.appId)}/public/data:runQuery`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${cred.bearer}`,
    'Content-Type': 'application/json',
  };
  if (cred.appCheck) headers['X-Firebase-AppCheck'] = cred.appCheck;
  const resp = await fetchWithTimeout(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ structuredQuery }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore クエリエラー (${resp.status}): ${stripControlChars(errText, 120)}`);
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

async function firestoreCreateDoc(
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth,
  collectionName: string,
  docId: string,
  data: Record<string, any>
): Promise<void> {
  const cred = await resolveFirestoreBearer(cfg, auth);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/artifacts/${encodeURIComponent(cfg.appId)}/public/data/${encodeURIComponent(collectionName)}?documentId=${encodeURIComponent(docId)}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${cred.bearer}`,
    'Content-Type': 'application/json',
  };
  if (cred.appCheck) headers['X-Firebase-AppCheck'] = cred.appCheck;
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = encodeFirestoreValue(v);
  }
  const resp = await fetchWithTimeout(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fields }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore 書き込みエラー (${resp.status}): ${stripControlChars(errText, 120)}`);
  }
}

async function resolveCallerUserDoc(
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth
): Promise<{ userId: string; data: Record<string, any> } | null> {
  if (auth.presetUserId) {
    const data = await firestoreGetDoc(cfg, auth, 'users', auth.presetUserId).catch(() => null);
    if (data) return { userId: auth.presetUserId, data };
    return null;
  }
  if (!auth.uid) return null;
  const byAuthUid = await firestoreRunQuery(cfg, auth, {
    from: [{ collectionId: 'users' }],
    where: {
      fieldFilter: { field: { fieldPath: 'authUid' }, op: 'EQUAL', value: { stringValue: auth.uid } },
    },
    limit: 1,
  }).catch(() => []);
  if (byAuthUid.length > 0) return { userId: byAuthUid[0].id, data: byAuthUid[0].data };

  const byAuthUids = await firestoreRunQuery(cfg, auth, {
    from: [{ collectionId: 'users' }],
    where: {
      fieldFilter: { field: { fieldPath: 'authUids' }, op: 'ARRAY_CONTAINS', value: { stringValue: auth.uid } },
    },
    limit: 1,
  }).catch(() => []);
  if (byAuthUids.length > 0) return { userId: byAuthUids[0].id, data: byAuthUids[0].data };
  return null;
}

function collectUserUids(userDoc: Record<string, any> | null): string[] {
  if (!userDoc) return [];
  const uids: string[] = [];
  if (typeof userDoc.authUid === 'string' && userDoc.authUid) uids.push(userDoc.authUid);
  if (Array.isArray(userDoc.authUids)) {
    for (const u of userDoc.authUids) {
      if (typeof u === 'string' && u) uids.push(u);
    }
  }
  return Array.from(new Set(uids));
}

function userOwnsDoc(auth: McpCallerAuth, callerUser: { userId: string } | null, userDoc: Record<string, any>): boolean {
  if (auth.mode === 'service_token') {
    return Boolean(callerUser && userDoc);
  }
  if (typeof userDoc.authUid === 'string' && userDoc.authUid === auth.uid) return true;
  if (Array.isArray(userDoc.authUids) && userDoc.authUids.includes(auth.uid)) return true;
  return false;
}

function maskMessageText(msg: Record<string, any>): string {
  if (msg.viewOnce === true) {
    return '[一度きり表示メッセージ]';
  }
  const raw = typeof msg.t === 'string' ? msg.t : '';
  if (raw.startsWith('e2ee:')) {
    return '[暗号化済み E2EE メッセージ]';
  }
  if (msg.isSticker) {
    return raw ? `[スタンプ: ${stripControlChars(raw, 60)}]` : '[スタンプ]';
  }
  return stripControlChars(raw, 1000);
}

function requireAuth(auth: McpCallerAuth, requireNonAnonymous = false): void {
  if (!auth.authenticated) {
    const err = new Error('この操作には認証が必要です（Authorization: Bearer <token>）');
    (err as any).mcpCode = -32001;
    throw err;
  }
  if (requireNonAnonymous && auth.isAnonymous) {
    const err = new Error('匿名セッションではこの操作を実行できません。ログイン済みのトークンをご利用ください。');
    (err as any).mcpCode = -32001;
    throw err;
  }
}

async function authorizeRoomAccess(
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth,
  roomId: string,
  forWrite: boolean
): Promise<{
  callerUser: { userId: string; data: Record<string, any> } | null;
  roomType: 'public' | 'pri' | 'dm' | 'thread';
  dmParticipants?: [string, string];
  participantUids?: string[];
}> {
  if (!SAFE_DOC_ID_RE.test(roomId)) {
    throw new Error('不正な roomId 形式です');
  }

  const callerUser = await resolveCallerUserDoc(cfg, auth);
  if (forWrite) {
    if (!callerUser) {
      throw new Error('アカウント連携済みの Wasechat ユーザープロフィールが見つかりません');
    }
    const banDoc = await firestoreGetDoc(cfg, auth, 'bans', callerUser.userId).catch(() => null);
    if (banDoc?.banned === true) {
      throw new Error('このアカウントは現在利用制限されています');
    }
  }

  if (roomId === 'public' || roomId === 'public_24h') {
    return { callerUser, roomType: 'public' };
  }

  if (roomId.startsWith('dm_')) {
    requireAuth(auth, true);
    if (!callerUser) {
      throw new Error('DM へのアクセスには Wasechat ユーザー登録が必要です');
    }
    const parts = roomId.slice(3).split('_').filter(Boolean);
    const msgsOrParticipants =
      parts.length === 2 && SAFE_WASE_ID_RE.test(parts[0]) && SAFE_WASE_ID_RE.test(parts[1])
        ? ([parts[0], parts[1]] as [string, string])
        : null;
    if (!msgsOrParticipants) {
      throw new Error('DM ルームID形式が不正です');
    }
    const [u1, u2] = msgsOrParticipants;
    if (u1 !== callerUser.userId && u2 !== callerUser.userId) {
      throw new Error('この DM ルームへのアクセス権限がありません');
    }
    const peerId = u1 === callerUser.userId ? u2 : u1;
    const peerDoc = await firestoreGetDoc(cfg, auth, 'users', peerId);
    if (!peerDoc) {
      throw new Error('DM 相手のユーザーが見つかりません');
    }
    const participantUids = Array.from(
      new Set([
        ...collectUserUids(callerUser.data),
        ...collectUserUids(peerDoc),
        ...(auth.mode === 'firebase' ? [auth.uid] : []),
      ])
    ).slice(0, 40);
    return { callerUser, roomType: 'dm', dmParticipants: [u1, u2], participantUids };
  }

  const roomDoc = await firestoreGetDoc(cfg, auth, 'rooms', roomId);
  if (!roomDoc) {
    throw new Error('指定されたルームが見つかりません');
  }

  if (roomDoc.isPrivate === true || roomId.startsWith('pri_')) {
    requireAuth(auth, true);
    if (!callerUser) {
      throw new Error('プライベートルームへのアクセスには Wasechat ユーザー登録が必要です');
    }
    const members = Array.isArray(roomDoc.members) ? roomDoc.members : [];
    const memberUids = Array.isArray(roomDoc.memberUids) ? roomDoc.memberUids : [];
    const isMember =
      members.includes(callerUser.userId) ||
      roomDoc.creator === callerUser.userId ||
      (auth.mode === 'firebase' && memberUids.includes(auth.uid));
    if (!isMember) {
      throw new Error('このプライベートルームのメンバーではありません');
    }
    if (forWrite) {
      const readOnlyUids = Array.isArray(roomDoc.readOnlyUids) ? roomDoc.readOnlyUids : [];
      const roomBans = roomDoc.roomBans && typeof roomDoc.roomBans === 'object' ? roomDoc.roomBans : {};
      if (roomBans[callerUser.userId]) {
        throw new Error('このルームでの発言は制限されています');
      }
      if (auth.mode === 'firebase' && readOnlyUids.includes(auth.uid)) {
        throw new Error('このルームでは閲覧のみ許可されています');
      }
    }
    const participantUids = Array.from(
      new Set([
        ...memberUids.filter((x: any) => typeof x === 'string' && x),
        ...collectUserUids(callerUser.data),
        ...(auth.mode === 'firebase' ? [auth.uid] : []),
      ])
    ).slice(0, 200);
    return { callerUser, roomType: 'pri', participantUids };
  }

  return {
    callerUser,
    roomType: roomDoc.isThread === true || roomId.startsWith('thread_') ? 'thread' : 'public',
  };
}

function toolTextResult(data: unknown, isError = false) {
  return {
    content: [
      {
        type: 'text',
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
      },
    ],
    ...(isError ? { isError: true } : {}),
  };
}

async function executeTool(
  name: string,
  args: Record<string, any>,
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth
) {
  switch (name) {
    case 'get_server_status': {
      return toolTextResult({
        ok: true,
        service: cfg.serverName || DEFAULT_MCP_SERVER_NAME,
        version: cfg.serverVersion || DEFAULT_MCP_SERVER_VERSION,
        protocolVersions: MCP_PROTOCOL_VERSIONS,
        firebaseProjectId: cfg.projectId,
        auth: {
          authenticated: auth.authenticated,
          mode: auth.mode,
          isAnonymous: auth.isAnonymous,
          ...(auth.authenticated && auth.uid ? { uid: auth.uid } : {}),
        },
        capabilities: ['tools', 'resources', 'prompts'],
      });
    }

    case 'get_my_profile': {
      requireAuth(auth, true);
      const caller = await resolveCallerUserDoc(cfg, auth);
      if (!caller || !userOwnsDoc(auth, caller, caller.data)) {
        return toolTextResult({ error: '連携済みの Wasechat ユーザープロフィールが見つかりません' }, true);
      }
      return toolTextResult({
        id: caller.userId,
        name: typeof caller.data.name === 'string' ? caller.data.name : caller.userId,
        statusMsg: typeof caller.data.statusMsg === 'string' ? caller.data.statusMsg : '',
        coins: typeof caller.data.coins === 'number' ? caller.data.coins : 0,
        badges: Array.isArray(caller.data.badges) ? caller.data.badges.slice(0, 12) : [],
        createdAt: typeof caller.data.createdAt === 'number' ? caller.data.createdAt : undefined,
      });
    }

    case 'list_rooms': {
      requireAuth(auth, false);
      const limit = clampInt(args?.limit, 1, 30, 20);
      const includePrivate = args?.includePrivate !== false && !auth.isAnonymous;
      const caller = includePrivate ? await resolveCallerUserDoc(cfg, auth) : null;

      const publicDocs = await firestoreRunQuery(cfg, auth, {
        from: [{ collectionId: 'rooms' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'isPrivate' },
            op: 'EQUAL',
            value: { booleanValue: false },
          },
        },
        limit,
      });

      let privateDocs: Array<{ id: string; data: Record<string, any> }> = [];
      if (includePrivate && caller) {
        if (auth.mode === 'firebase') {
          privateDocs = await firestoreRunQuery(cfg, auth, {
            from: [{ collectionId: 'rooms' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'memberUids' },
                op: 'ARRAY_CONTAINS',
                value: { stringValue: auth.uid },
              },
            },
            limit,
          }).catch(() => []);
        } else {
          privateDocs = await firestoreRunQuery(cfg, auth, {
            from: [{ collectionId: 'rooms' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'members' },
                op: 'ARRAY_CONTAINS',
                value: { stringValue: caller.userId },
              },
            },
            limit,
          }).catch(() => []);
        }
      }

      const builtIn = [
        { id: 'public', name: 'パブリックチャット', isPrivate: false, isThread: false },
        { id: 'public_24h', name: '24時間パブリック', isPrivate: false, isThread: false },
      ];
      const merged = new Map<string, any>();
      for (const b of builtIn) merged.set(b.id, b);
      for (const item of [...publicDocs, ...privateDocs]) {
        if (!merged.has(item.id)) {
          merged.set(item.id, {
            id: item.id,
            name: stripControlChars(item.data.name || item.id, 64),
            isPrivate: Boolean(item.data.isPrivate),
            isThread: Boolean(item.data.isThread),
            creator: typeof item.data.creator === 'string' ? item.data.creator : undefined,
            memberCount: Array.isArray(item.data.members) ? item.data.members.length : undefined,
          });
        }
      }

      return toolTextResult({
        rooms: Array.from(merged.values()).slice(0, limit + 2),
      });
    }

    case 'list_room_messages': {
      requireAuth(auth, false);
      const roomId = typeof args?.roomId === 'string' ? args.roomId.trim() : '';
      const limit = clampInt(args?.limit, 1, 50, 20);
      const roomCtx = await authorizeRoomAccess(cfg, auth, roomId, false);

      let whereClause: Record<string, any> = {
        fieldFilter: {
          field: { fieldPath: 'roomId' },
          op: 'EQUAL',
          value: { stringValue: roomId },
        },
      };
      if ((roomCtx.roomType === 'dm' || roomCtx.roomType === 'pri') && auth.mode === 'firebase') {
        whereClause = {
          compositeFilter: {
            op: 'AND',
            filters: [
              whereClause,
              {
                fieldFilter: {
                  field: { fieldPath: 'participantUids' },
                  op: 'ARRAY_CONTAINS',
                  value: { stringValue: auth.uid },
                },
              },
            ],
          },
        };
      }

      const docs = await firestoreRunQuery(cfg, auth, {
        from: [{ collectionId: 'messages' }],
        where: whereClause,
        orderBy: [{ field: { fieldPath: 'time' }, direction: 'DESCENDING' }],
        limit,
      });

      return toolTextResult({
        roomId,
        count: docs.length,
        messages: docs
          .map((d) => ({
            id: d.id,
            u: typeof d.data.u === 'string' ? d.data.u : 'unknown',
            text: maskMessageText(d.data),
            time: typeof d.data.time === 'number' ? d.data.time : 0,
            isEncrypted: typeof d.data.t === 'string' && d.data.t.startsWith('e2ee:'),
            isPinned: d.data.isPinned === true,
          }))
          .reverse(),
      });
    }

    case 'send_room_message': {
      requireAuth(auth, true);
      const roomId = typeof args?.roomId === 'string' ? args.roomId.trim() : '';
      const text = stripControlChars(args?.text, 1000);
      const replyToId = typeof args?.replyToId === 'string' && SAFE_DOC_ID_RE.test(args.replyToId.trim())
        ? args.replyToId.trim()
        : undefined;
      if (!text || text.length > 1000) {
        return toolTextResult({ error: 'メッセージ本文は1〜1000文字で指定してください' }, true);
      }

      const roomCtx = await authorizeRoomAccess(cfg, auth, roomId, true);
      const senderId = roomCtx.callerUser!.userId;
      const msgId = randomId('msg');
      const now = Date.now();
      const docData: Record<string, any> = {
        id: msgId,
        u: senderId,
        t: text,
        roomId,
        time: now,
        ...(replyToId ? { replyToId } : {}),
        ...(roomCtx.roomType === 'dm' && roomCtx.dmParticipants
          ? { participants: roomCtx.dmParticipants, participantUids: roomCtx.participantUids || [] }
          : {}),
        ...(roomCtx.roomType === 'pri'
          ? { participantUids: roomCtx.participantUids || [] }
          : {}),
      };

      await firestoreCreateDoc(cfg, auth, 'messages', msgId, docData);
      return toolTextResult({
        sent: true,
        id: msgId,
        roomId,
        sender: senderId,
        time: now,
      });
    }

    case 'list_timeline': {
      requireAuth(auth, false);
      const limit = clampInt(args?.limit, 1, 30, 15);
      const docs = await firestoreRunQuery(cfg, auth, {
        from: [{ collectionId: 'timeline' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'visibility' },
            op: 'EQUAL',
            value: { stringValue: 'public' },
          },
        },
        orderBy: [{ field: { fieldPath: 'time' }, direction: 'DESCENDING' }],
        limit,
      });

      return toolTextResult({
        posts: docs.map((d) => ({
          id: d.id,
          u: d.data.isAnonymous ? '匿名' : String(d.data.u || ''),
          t: stripControlChars(d.data.t || '', 200),
          time: typeof d.data.time === 'number' ? d.data.time : 0,
          challengeTag: typeof d.data.challengeTag === 'string' ? d.data.challengeTag : undefined,
          likesCount:
            d.data.likes && typeof d.data.likes === 'object' ? Object.keys(d.data.likes).length : 0,
        })),
      });
    }

    case 'post_timeline': {
      requireAuth(auth, true);
      const text = stripControlChars(args?.text, 200);
      if (!text || text.length > 200) {
        return toolTextResult({ error: 'タイムライン投稿は1〜200文字で指定してください' }, true);
      }
      const allowedVisibility = new Set(['public', 'mutual', 'followers', 'following']);
      const visibility =
        typeof args?.visibility === 'string' && allowedVisibility.has(args.visibility)
          ? args.visibility
          : 'public';
      const rawTag = stripControlChars(String(args?.challengeTag || '').replace(/^#+/, ''), 48);
      const caller = await resolveCallerUserDoc(cfg, auth);
      if (!caller) {
        return toolTextResult({ error: 'アカウント連携済みの Wasechat ユーザーが見つかりません' }, true);
      }
      const banDoc = await firestoreGetDoc(cfg, auth, 'bans', caller.userId).catch(() => null);
      if (banDoc?.banned === true) {
        return toolTextResult({ error: 'このアカウントは現在利用制限されています' }, true);
      }

      const tweetId = randomId('tweet');
      const now = Date.now();
      await firestoreCreateDoc(cfg, auth, 'timeline', tweetId, {
        id: tweetId,
        u: caller.userId,
        t: text,
        time: now,
        visibility,
        ...(rawTag ? { challengeTag: rawTag } : {}),
      });

      return toolTextResult({
        posted: true,
        id: tweetId,
        u: caller.userId,
        visibility,
        time: now,
      });
    }

    case 'list_blogs': {
      requireAuth(auth, false);
      const limit = clampInt(args?.limit, 1, 20, 10);
      const docs = await firestoreRunQuery(cfg, auth, {
        from: [{ collectionId: 'blogs' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'visibility' },
            op: 'EQUAL',
            value: { stringValue: 'public' },
          },
        },
        limit,
      });
      const sorted = docs.sort((a, b) => Number(b.data.time || 0) - Number(a.data.time || 0));
      return toolTextResult({
        blogs: sorted.map((d) => ({
          id: d.id,
          title: stripControlChars(d.data.title || '', 120),
          u: String(d.data.u || ''),
          excerpt: stripControlChars(d.data.content || '', 280),
          time: typeof d.data.time === 'number' ? d.data.time : 0,
        })),
      });
    }

    default: {
      const err = new Error(`未知のツールです: ${name}`);
      (err as any).mcpCode = -32601;
      throw err;
    }
  }
}

async function readResource(
  uri: string,
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth
): Promise<{ contents: Array<{ uri: string; mimeType: string; text: string }> }> {
  if (uri === 'wasechat://about') {
    const markdown = [
      '# Wasechat MCP Server',
      '',
      `- サーバー名: \`${cfg.serverName || DEFAULT_MCP_SERVER_NAME}\``,
      `- 対応プロトコル: \`${MCP_PROTOCOL_VERSIONS.join(', ')}\` (Streamable HTTP / JSON-RPC 2.0)`,
      `- 対象プロジェクト: \`${cfg.projectId}\``,
      '',
      '## 主なツール',
      ...MCP_TOOLS.map((t) => `- \`${t.name}\`: ${t.description}`),
      '',
      '## セキュリティ仕様',
      '- ユーザーデータ・ルーム・タイムラインの参照および送信には認証済み Bearer トークンが必要です。',
      '- E2EE メッセージの復号鍵や非公開アカウント機密はサーバー側へ一切出力しません。',
    ].join('\n');
    return {
      contents: [{ uri, mimeType: 'text/markdown', text: markdown }],
    };
  }

  if (uri === 'wasechat://rooms/public') {
    const res = await executeTool('list_rooms', { includePrivate: false, limit: 25 }, cfg, auth);
    return {
      contents: [{ uri, mimeType: 'application/json', text: res.content[0]?.text || '{}' }],
    };
  }

  if (uri === 'wasechat://timeline/recent') {
    const res = await executeTool('list_timeline', { limit: 15 }, cfg, auth);
    return {
      contents: [{ uri, mimeType: 'application/json', text: res.content[0]?.text || '{}' }],
    };
  }

  const err = new Error(`リソースが見つかりません: ${uri}`);
  (err as any).mcpCode = -32002;
  throw err;
}

function getPrompt(name: string, args: Record<string, any>) {
  if (name === 'summarize-room') {
    const roomId = stripControlChars(args?.roomId || 'public', 128) || 'public';
    const focus = stripControlChars(args?.focus || '', 160);
    return {
      description: `Wasechat ルーム「${roomId}」の会話要約プロンプト`,
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Wasechat の list_room_messages ツールで roomId="${roomId}" の最新メッセージを取得し、重要な決定事項・質問・次のアクションを日本語で簡潔に要約してください。${
              focus ? `\n特に次の観点に注目してください: ${focus}` : ''
            }`,
          },
        },
      ],
    };
  }

  if (name === 'draft-timeline-post') {
    const topic = stripControlChars(args?.topic || '', 160);
    if (!topic) {
      const err = new Error('topic 引数が必要です');
      (err as any).mcpCode = -32602;
      throw err;
    }
    const tone = stripControlChars(args?.tone || '親しみやすく簡潔', 60);
    return {
      description: '200文字以内の Wasechat タイムライン投稿作成プロンプト',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `テーマ「${topic}」について、トーンは「${tone}」で、Wasechat のタイムライン上限（200文字以内）に収まる投稿案を3パターン作成してください。`,
          },
        },
      ],
    };
  }

  const err = new Error(`プロンプトが見つかりません: ${name}`);
  (err as any).mcpCode = -32601;
  throw err;
}

async function handleSingleRpc(
  req: any,
  cfg: McpRuntimeConfig,
  auth: McpCallerAuth
): Promise<{ response: JsonRpcResponse | null; sessionId?: string }> {
  if (!req || typeof req !== 'object' || req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    return {
      response: {
        jsonrpc: '2.0',
        id: req?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
      },
    };
  }

  const hasId = req.id !== undefined && req.id !== null;
  const id = hasId ? req.id : null;
  const method = req.method;
  const params = req.params && typeof req.params === 'object' ? req.params : {};

  try {
    if (cfg.requireAuthForAll && !auth.authenticated && method !== 'initialize' && method !== 'ping') {
      return {
        response: hasId
          ? { jsonrpc: '2.0', id, error: { code: -32001, message: '認証トークンが必要です' } }
          : null,
      };
    }

    if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
      return { response: null };
    }

    if (method === 'initialize') {
      const requestedVersion =
        typeof params.protocolVersion === 'string' ? params.protocolVersion.trim() : '';
      const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requestedVersion)
        ? requestedVersion
        : MCP_PROTOCOL_VERSIONS[0];
      const sessionId = randomId('mcp');
      return {
        sessionId,
        response: {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: {
              name: cfg.serverName || DEFAULT_MCP_SERVER_NAME,
              version: cfg.serverVersion || DEFAULT_MCP_SERVER_VERSION,
            },
            instructions:
              'Wasechat MCP サーバーです。ユーザーデータ・ルーム・投稿機能を利用する場合は Authorization: Bearer <Firebase ID Token または MCP_ACCESS_TOKEN> を指定してください。',
          },
        },
      };
    }

    if (method === 'ping') {
      return { response: hasId ? { jsonrpc: '2.0', id, result: {} } : null };
    }

    if (method === 'tools/list') {
      return { response: { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } } };
    }

    if (method === 'tools/call') {
      const toolName = typeof params.name === 'string' ? params.name.trim() : '';
      const toolArgs = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      if (!toolName) {
        return {
          response: {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'tools/call には name が必要です' },
          },
        };
      }
      const result = await executeTool(toolName, toolArgs, cfg, auth);
      return { response: { jsonrpc: '2.0', id, result } };
    }

    if (method === 'resources/list') {
      return { response: { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } } };
    }

    if (method === 'resources/read') {
      const uri = typeof params.uri === 'string' ? params.uri.trim() : '';
      if (!uri) {
        return {
          response: {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'resources/read には uri が必要です' },
          },
        };
      }
      const result = await readResource(uri, cfg, auth);
      return { response: { jsonrpc: '2.0', id, result } };
    }

    if (method === 'prompts/list') {
      return { response: { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } } };
    }

    if (method === 'prompts/get') {
      const promptName = typeof params.name === 'string' ? params.name.trim() : '';
      const promptArgs = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      const result = getPrompt(promptName, promptArgs);
      return { response: { jsonrpc: '2.0', id, result } };
    }

    return {
      response: hasId
        ? { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }
        : null,
    };
  } catch (err: any) {
    const code = typeof err?.mcpCode === 'number' ? err.mcpCode : -32603;
    const message = stripControlChars(err?.message || 'MCP 処理エラー', 240) || 'MCP 処理エラー';
    return {
      response: hasId
        ? {
            jsonrpc: '2.0',
            id,
            error: { code, message },
          }
        : null,
    };
  }
}

export async function handleMcpHttpRequest(opts: {
  method: string;
  path: string;
  headers: {
    authorization?: string | null;
    appCheck?: string | null;
    sessionId?: string | null;
  };
  rawBody: string;
  config: McpRuntimeConfig;
}): Promise<McpHttpResponse> {
  const { method, path, headers, rawBody, config } = opts;
  const normalizedPath = (path || '/').replace(/\/+$/, '') || '/';

  if (method === 'GET' && (normalizedPath === '/health' || normalizedPath === '/api/mcp/health')) {
    return {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: {
        ok: true,
        service: config.serverName || DEFAULT_MCP_SERVER_NAME,
        version: config.serverVersion || DEFAULT_MCP_SERVER_VERSION,
        protocol: 'mcp',
        protocolVersions: MCP_PROTOCOL_VERSIONS,
        toolsCount: MCP_TOOLS.length,
        resourcesCount: MCP_RESOURCES.length,
        promptsCount: MCP_PROMPTS.length,
      },
    };
  }

  if (method === 'GET' && normalizedPath === '/') {
    return {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: {
        ok: true,
        service: config.serverName || DEFAULT_MCP_SERVER_NAME,
        version: config.serverVersion || DEFAULT_MCP_SERVER_VERSION,
        mcpEndpoint: '/mcp',
        protocolVersions: MCP_PROTOCOL_VERSIONS,
        tools: MCP_TOOLS.map((t) => t.name),
      },
    };
  }

  if (method === 'GET') {
    return {
      status: 405,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'POST, OPTIONS',
      },
      body: { error: 'SSE stream on GET is not enabled; use POST for Streamable HTTP MCP requests.' },
    };
  }

  if (method !== 'POST') {
    return {
      status: 405,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'GET, POST, OPTIONS',
      },
      body: { error: 'Method not allowed' },
    };
  }

  let payload: any;
  try {
    payload = rawBody.trim() ? JSON.parse(rawBody) : null;
  } catch {
    return {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON' },
      },
    };
  }

  if (!payload || (typeof payload !== 'object')) {
    return {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid JSON-RPC request' },
      },
    };
  }

  let auth: McpCallerAuth;
  try {
    auth = await verifyMcpAuthHeader(headers.authorization, config, headers.appCheck || undefined);
  } catch (authErr: any) {
    return {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: {
        jsonrpc: '2.0',
        id: Array.isArray(payload) ? null : (payload.id ?? null),
        error: {
          code: -32001,
          message: stripControlChars(authErr?.message || '認証に失敗しました', 200),
        },
      },
    };
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.length > 20) {
      return {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32600, message: 'JSON-RPC batch must contain 1 to 20 requests' },
        },
      };
    }
    const responses: JsonRpcResponse[] = [];
    let sessionId = headers.sessionId || undefined;
    for (const item of payload) {
      const res = await handleSingleRpc(item, config, auth);
      if (res.sessionId) sessionId = res.sessionId;
      if (res.response) responses.push(res.response);
    }
    if (responses.length === 0) {
      return {
        status: 202,
        headers: sessionId ? { 'Mcp-Session-Id': sessionId } : {},
        body: null,
      };
    }
    return {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
      },
      body: responses,
    };
  }

  const single = await handleSingleRpc(payload, config, auth);
  const resHeaders: Record<string, string> = {};
  if (single.sessionId) {
    resHeaders['Mcp-Session-Id'] = single.sessionId;
  } else if (headers.sessionId && /^[a-zA-Z0-9_\-]{6,96}$/.test(headers.sessionId)) {
    resHeaders['Mcp-Session-Id'] = headers.sessionId;
  }

  if (!single.response) {
    return {
      status: 202,
      headers: resHeaders,
      body: null,
    };
  }

  return {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...resHeaders,
    },
    body: single.response,
  };
}
