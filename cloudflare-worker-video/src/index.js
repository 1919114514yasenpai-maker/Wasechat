// Cloudflare Worker: Wasechat Video Upload & Range-Streaming Proxy for Backblaze B2 (Private Bucket)
// Deployable on Cloudflare Workers Free Tier (no credit card required).
// Required Worker Secrets (Variables and Secrets):
//   B2_KEY_ID          = your Backblaze B2 Application Key ID
//   B2_APPLICATION_KEY = your Backblaze B2 Application Key secret
// Optional Variables (configured in wrangler.toml):
//   B2_BUCKET_NAME     = "Wasechatmovie" (default)
//   B2_ENDPOINT        = "https://s3.us-east-005.backblazeb2.com" (default)
//   B2_REGION          = "us-east-005" (default)
//   FIREBASE_PROJECT_ID = "wasechat-c6d1f" (default)

const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
]);

const DEFAULT_ALLOWED_ORIGINS = [
  "https://wasechat-c6d1f.web.app",
  "https://wasechat-c6d1f.firebaseapp.com",
  "https://ais-dev-6ojzjvjuc57edlq5kzxhjo-*.run.app",
  "https://ais-pre-6ojzjvjuc57edlq5kzxhjo-*.run.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

let cachedJwks = null;
let cachedJwksExp = 0;
const issueIpLimits = new Map();
const issueUidLimits = new Map();

function checkSlidingLimit(map, key, maxReq, windowMs) {
  const now = Date.now();
  if (map.size > 2000) {
    for (const [k, v] of map.entries()) {
      if (now > v.resetAt) map.delete(k);
    }
    if (map.size > 5000) {
      let toDrop = map.size - 5000;
      for (const k of map.keys()) {
        if (toDrop-- <= 0) break;
        map.delete(k);
      }
    }
  }
  const cur = map.get(key);
  if (!cur || now > cur.resetAt) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= maxReq) return false;
  cur.count += 1;
  return true;
}

async function fetchWithTimeout(url, init, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...(init || {}), signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function stripControlChars(input, maxLen = 256) {
  return String(input ?? "")
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim()
    .slice(0, maxLen);
}

function isOriginAllowed(origin, env) {
  if (!origin) return false;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    return false;
  }
  const rawList = String(env.ALLOWED_ORIGINS || "").trim();
  const patterns = rawList
    ? rawList.split(",").map((s) => s.trim()).filter(Boolean)
    : DEFAULT_ALLOWED_ORIGINS;
  const normalized = `${parsed.protocol}//${parsed.host}`;
  for (const pat of patterns) {
    if (pat === "*") continue;
    if (pat === normalized) return true;
    if (pat.includes("*")) {
      const [patProto, patHost] = pat.split("://");
      if (!patProto || !patHost || patProto !== parsed.protocol.replace(":", "")) continue;
      if (patHost.startsWith("*.")) {
        const suffix = patHost.slice(1);
        if (parsed.hostname.endsWith(suffix) && parsed.hostname.length > suffix.length) {
          return true;
        }
      } else {
        const starIdx = patHost.indexOf("*");
        if (starIdx !== -1 && patHost.indexOf("*", starIdx + 1) === -1) {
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

function buildCorsHeaders(request, env) {
  const origin = String(request.headers.get("Origin") || "").trim();
  const headers = {
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
  };
  if (origin && isOriginAllowed(origin, env)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, HEAD, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] =
      "Content-Type, Authorization, X-Firebase-AppCheck, X-Video-Filename, X-Video-Visibility, X-Video-Room-Id, X-Video-Peer-Id, X-Video-Participant-Uids, Range";
    headers["Access-Control-Expose-Headers"] = "Content-Length, Content-Range, Accept-Ranges";
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}

function jsonResponse(body, status, corsHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function normalizeVideoMime(raw) {
  const clean = String(raw || "").split(";")[0].trim().toLowerCase();
  return ALLOWED_VIDEO_MIMES.has(clean) ? clean : null;
}

function base64UrlToUint8Array(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function getFirebaseJwks(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now < cachedJwksExp) return cachedJwks;
  const res = await fetchWithTimeout(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
  );
  if (!res.ok) throw new Error("Failed to load Google JWKs");
  const data = await res.json();
  cachedJwks = Array.isArray(data.keys) ? data.keys : [];
  cachedJwksExp = now + 5 * 60 * 1000;
  return cachedJwks;
}

async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) throw new Error("Invalid ID token format");
  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerB64)));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadB64)));
  } catch {
    throw new Error("Invalid ID token payload");
  }
  const nowSec = Math.floor(Date.now() / 1000);

  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported token algorithm");
  if (payload.aud !== projectId) throw new Error("Token audience mismatch");
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw new Error("Token issuer mismatch");
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("Missing subject");
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) throw new Error("Token expired");
  if (typeof payload.iat === "number" && payload.iat > nowSec + 300) throw new Error("Invalid token issue time");

  let keys = await getFirebaseJwks(false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await getFirebaseJwks(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw new Error("Signing key not found");

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const signedData = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sigBytes = base64UrlToUint8Array(sigB64);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, sigBytes, signedData);
  if (!valid) throw new Error("Invalid Firebase token signature");
  return payload;
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(digest);
}

async function hmacSha256(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    typeof keyBytes === "string" ? new TextEncoder().encode(keyBytes) : keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message))
  );
}

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

async function signB2S3Request({ method, endpoint, region, bucket, key, keyId, appKey, payloadHash, extraHeaders = {} }) {
  const parsedEndpoint = new URL(endpoint);
  const host = parsedEndpoint.host;
  const canonicalUri = `/${encodeRfc3986(bucket)}/${key.split("/").map(encodeRfc3986).join("/")}`;
  const targetUrl = `${parsedEndpoint.origin}${canonicalUri}`;

  const now = new Date();
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const amzDate = iso.slice(0, 15) + "Z";
  const dateStamp = iso.slice(0, 8);

  const baseHeaders = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (v !== undefined && v !== null && String(v) !== "") {
      baseHeaders[k.toLowerCase()] = String(v).trim();
    }
  }

  const sortedKeys = Object.keys(baseHeaders).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${baseHeaders[k]}\n`).join("");
  const signedHeaders = sortedKeys.join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = await hmacSha256(`AWS4${appKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, "s3");
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${keyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const fetchHeaders = new Headers();
  for (const k of sortedKeys) {
    if (k !== "host") fetchHeaders.set(k, baseHeaders[k]);
  }
  fetchHeaders.set("Authorization", authorization);

  return { targetUrl, fetchHeaders };
}

const PUBLIC_VIDEO_KEY_REGEX = /^videos\/[a-zA-Z0-9_.\-]{1,200}$/;
const PRIVATE_VIDEO_KEY_REGEX = /^private_videos\/[a-zA-Z0-9_\-]{1,128}\/[a-zA-Z0-9_.-]{1,200}$/;
const SAFE_VIDEO_ROOM_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const SAFE_WASE_ID_REGEX = /^[a-zA-Z0-9_\-]{1,48}$/;
const FIREBASE_APP_ID = "c_68da442d1d346823_migration_html-842";
const VIDEO_TICKET_TTL_MS = 5 * 60 * 1000;
const videoProxyIpLimits = new Map();
const videoTicketIpLimits = new Map();
const videoUploadIpLimits = new Map();

function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function isValidBase64Url(str, maxLen = 1024) {
  return typeof str === "string" && str.length > 0 && str.length <= maxLen && /^[A-Za-z0-9\-_]+$/.test(str);
}

function getTicketSecret(env) {
  const candidate = String(
    env.VIDEO_TICKET_SECRET || env.PASSKEY_HMAC_SECRET || env.B2_APPLICATION_KEY || ""
  ).trim();
  return candidate.length >= 16 ? candidate : "";
}

async function getTicketHmacKey(secret) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`wasechat-video-ticket-v1:${secret}`)
  );
  return crypto.subtle.importKey(
    "raw",
    digest,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function signVideoTicket(payload, secret) {
  const enc = new TextEncoder();
  const body = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await getTicketHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
  return `${body}.${bytesToBase64Url(sig)}`;
}

async function verifyVideoTicket(ticket, expectedFileKey, secret) {
  if (!secret) throw new Error("動画チケット検証シークレットが未設定です");
  if (!ticket || typeof ticket !== "string" || ticket.length > 1024 || !ticket.includes(".")) {
    throw new Error("動画再生チケット形式が不正です");
  }
  const parts = ticket.split(".");
  if (parts.length !== 2 || !isValidBase64Url(parts[0], 768) || !isValidBase64Url(parts[1], 128)) {
    throw new Error("動画再生チケット形式が不正です");
  }
  const key = await getTicketHmacKey(secret);
  const sigBytes = base64UrlToUint8Array(parts[1]);
  const ok = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    new TextEncoder().encode(parts[0])
  );
  if (!ok) throw new Error("動画再生チケットの署名が無効です");
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0])));
  } catch {
    throw new Error("動画再生チケットの解析に失敗しました");
  }
  const expectedPrivate = expectedFileKey.startsWith("private_videos/") ? 1 : 0;
  if (
    !payload ||
    payload.k !== expectedFileKey ||
    typeof payload.u !== "string" ||
    !payload.u ||
    payload.p !== expectedPrivate ||
    typeof payload.e !== "number" ||
    Date.now() > payload.e
  ) {
    throw new Error("動画再生チケットが無効または期限切れです");
  }
  return payload;
}

function extractVideoFileKeyFromInput(keyOrUrl) {
  if (typeof keyOrUrl !== "string") return null;
  const trimmed = keyOrUrl.trim();
  if (!trimmed || trimmed.length > 1024 || trimmed.includes("..") || trimmed.includes("\\")) return null;
  let candidateKey = trimmed;
  let routeRequiresPrivate = null;
  if (trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed, "https://wasechat.local");
      if (/private-video-proxy$/i.test(parsed.pathname)) {
        routeRequiresPrivate = true;
      } else if (/video-proxy$/i.test(parsed.pathname)) {
        routeRequiresPrivate = false;
      } else {
        return null;
      }
      candidateKey = String(parsed.searchParams.get("key") || "").trim();
    } catch {
      return null;
    }
  }
  if (!candidateKey || candidateKey.includes("..") || candidateKey.startsWith("/")) return null;
  if (PRIVATE_VIDEO_KEY_REGEX.test(candidateKey)) {
    if (routeRequiresPrivate === false) return null;
    return { fileKey: candidateKey, isPrivate: true, scopeId: candidateKey.split("/")[1] || "" };
  }
  if (PUBLIC_VIDEO_KEY_REGEX.test(candidateKey)) {
    if (routeRequiresPrivate === true) return null;
    return { fileKey: candidateKey, isPrivate: false, scopeId: "" };
  }
  return null;
}

function sanitizeVideoParticipantUids(raw) {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const clean = String(item || "").trim();
    if (!clean || clean.length > 128 || !/^[a-zA-Z0-9_:-]{1,128}$/.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 32) break;
  }
  return out;
}

function decodeFirestoreValue(val) {
  if (!val || typeof val !== "object") return undefined;
  if ("stringValue" in val) return String(val.stringValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map(decodeFirestoreValue);
  }
  if ("mapValue" in val) {
    const out = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) out[k] = decodeFirestoreValue(v);
    return out;
  }
  return undefined;
}

async function fetchFirestorePublicDocWithToken(projectId, idToken, col, docId, appCheckHeader = "") {
  const cleanCol = encodeURIComponent(col);
  const cleanDoc = encodeURIComponent(docId);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/artifacts/${FIREBASE_APP_ID}/public/data/${cleanCol}/${cleanDoc}`;
  const headers = { Authorization: `Bearer ${idToken}` };
  if (appCheckHeader) headers["X-Firebase-AppCheck"] = appCheckHeader;
  const resp = await fetchWithTimeout(url, { headers });
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error(`Firestore read denied (${resp.status})`);
  const json = await resp.json();
  const out = {};
  for (const [k, v] of Object.entries(json.fields || {})) out[k] = decodeFirestoreValue(v);
  return out;
}

function docAllowsVideoKeyOrEncrypted(doc, fileKey) {
  if (!doc || typeof doc.img !== "string" || !fileKey) return false;
  if (doc.img.startsWith("e2ee:v1:")) return true;
  const parsed = extractVideoFileKeyFromInput(doc.img);
  return Boolean(parsed && parsed.fileKey === fileKey);
}

async function authorizeWorkerVideoAccess({
  decodedPayload,
  idToken,
  appCheckHeader,
  projectId,
  bucket,
  endpoint,
  region,
  keyId,
  appKey,
  fileKey,
  isPrivate,
  scopeId,
  roomId,
  messageId,
  tweetId,
}) {
  const uid = String(decodedPayload?.sub || "");
  const signInProvider = String(decodedPayload?.firebase?.sign_in_provider || "");
  const emptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

  const { targetUrl, fetchHeaders } = await signB2S3Request({
    method: "HEAD",
    endpoint,
    region,
    bucket,
    key: fileKey,
    keyId,
    appKey,
    payloadHash: emptyHash,
  });
  const headRes = await fetchWithTimeout(targetUrl, { method: "HEAD", headers: fetchHeaders }, 8000);
  if (headRes.status === 404) {
    return { ok: false, status: 404, error: "動画が見つかりません" };
  }
  if (!headRes.ok) {
    return { ok: false, status: 502, error: "動画メタデータの検証に失敗しました" };
  }

  const adminDoc = await fetchFirestorePublicDocWithToken(projectId, idToken, "admins", uid, appCheckHeader).catch(() => null);
  if (adminDoc?.role === "admin" && adminDoc?.active === true) {
    return { ok: true };
  }

  const metaUploaderUid = String(headRes.headers.get("x-amz-meta-uploader-uid") || "").trim();
  const metaRoomId = String(headRes.headers.get("x-amz-meta-room-id") || "").trim();
  const metaParticipants = sanitizeVideoParticipantUids(headRes.headers.get("x-amz-meta-participant-uids") || "");
  const requestedRoomId = typeof roomId === "string" && SAFE_VIDEO_ROOM_ID_REGEX.test(roomId.trim()) ? roomId.trim() : "";
  const requestedMessageId = typeof messageId === "string" && /^[a-zA-Z0-9_\-]{1,128}$/.test(messageId.trim()) ? messageId.trim() : "";
  const requestedTweetId = typeof tweetId === "string" && /^[a-zA-Z0-9_\-]{1,128}$/.test(tweetId.trim()) ? tweetId.trim() : "";
  const effectiveRoomId = isPrivate ? scopeId || metaRoomId : requestedRoomId || metaRoomId;

  if (isPrivate && signInProvider === "anonymous") {
    return { ok: false, status: 403, error: "匿名セッションでは非公開動画を再生できません" };
  }
  if (metaUploaderUid && metaUploaderUid === uid) {
    return { ok: true };
  }

  if (requestedMessageId) {
    let msgDoc = null;
    try {
      msgDoc = await fetchFirestorePublicDocWithToken(projectId, idToken, "messages", requestedMessageId, appCheckHeader);
    } catch {
      return { ok: false, status: 403, error: "このメッセージの動画へのアクセス権限がありません" };
    }
    if (!msgDoc) return { ok: false, status: 404, error: "対象メッセージが見つかりません" };
    if (isPrivate && (!effectiveRoomId || msgDoc.roomId !== effectiveRoomId)) {
      return { ok: false, status: 403, error: "動画のルーム参照が一致しません" };
    }
    if (!isPrivate && effectiveRoomId && msgDoc.roomId !== effectiveRoomId) {
      return { ok: false, status: 403, error: "動画のルーム参照が一致しません" };
    }
    if (isPrivate) {
      const isDmMember =
        effectiveRoomId.startsWith("dm_") &&
        (metaParticipants.includes(uid) ||
          (Array.isArray(msgDoc.participantUids) && msgDoc.participantUids.includes(uid)));
      let isPriMember = false;
      if (effectiveRoomId.startsWith("pri_")) {
        if (Array.isArray(msgDoc.participantUids) && msgDoc.participantUids.includes(uid)) {
          isPriMember = true;
        } else {
          const priRoomDoc = await fetchFirestorePublicDocWithToken(projectId, idToken, "rooms", effectiveRoomId, appCheckHeader).catch(() => null);
          isPriMember = Array.isArray(priRoomDoc?.memberUids) && priRoomDoc.memberUids.includes(uid);
        }
      }
      if (!isDmMember && !isPriMember && !metaParticipants.includes(uid)) {
        return { ok: false, status: 403, error: "非公開動画へのアクセス権限がありません" };
      }
    }
    if (!docAllowsVideoKeyOrEncrypted(msgDoc, fileKey)) {
      return { ok: false, status: 403, error: "指定されたメッセージにこの動画は含まれていません" };
    }
    return { ok: true };
  }

  if (requestedTweetId) {
    if (isPrivate && !metaParticipants.includes(uid)) {
      return { ok: false, status: 403, error: "非公開動画へのアクセス権限がありません" };
    }
    let tweetDoc = null;
    try {
      tweetDoc = await fetchFirestorePublicDocWithToken(projectId, idToken, "timeline", requestedTweetId, appCheckHeader);
    } catch {
      return { ok: false, status: 403, error: "この投稿の動画へのアクセス権限がありません" };
    }
    if (!tweetDoc) return { ok: false, status: 404, error: "対象投稿が見つかりません" };
    if (!docAllowsVideoKeyOrEncrypted(tweetDoc, fileKey)) {
      return { ok: false, status: 403, error: "指定された投稿にこの動画は含まれていません" };
    }
    return { ok: true };
  }

  if (isPrivate) {
    if (effectiveRoomId.startsWith("pri_")) {
      try {
        const priRoomDoc = await fetchFirestorePublicDocWithToken(projectId, idToken, "rooms", effectiveRoomId, appCheckHeader);
        if (Array.isArray(priRoomDoc?.memberUids) && priRoomDoc.memberUids.includes(uid)) {
          return { ok: true };
        }
        return { ok: false, status: 403, error: "このプライベートルームの動画への参加権限がありません" };
      } catch {
        return { ok: false, status: 403, error: "このプライベートルームの動画への参加権限がありません" };
      }
    }
    if (effectiveRoomId.startsWith("dm_") && metaParticipants.includes(uid)) {
      return { ok: true };
    }
    return { ok: false, status: 403, error: "非公開動画へのアクセス権限がありません" };
  }

  return { ok: false, status: 403, error: "動画の再生権限を確認できませんでした（投稿またはメッセージ情報が必要です）" };
}

export default {
  async fetch(request, env) {
    const corsHeaders = buildCorsHeaders(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const reqUrl = new URL(request.url);
    if ((request.method === "GET" || request.method === "HEAD") && (reqUrl.pathname === "/" || reqUrl.pathname === "/health")) {
      return jsonResponse({ status: "ok", service: "wasechat-video-worker" }, 200, corsHeaders);
    }

    const bucket = String(env.B2_BUCKET_NAME || "Wasechatmovie").trim();
    const endpoint = String(env.B2_ENDPOINT || "https://s3.us-east-005.backblazeb2.com").trim();
    const region = String(env.B2_REGION || "us-east-005").trim();
    const keyId = String(env.B2_KEY_ID || "").trim();
    const appKey = String(env.B2_APPLICATION_KEY || "").trim();
    const projectId = String(env.FIREBASE_PROJECT_ID || FIREBASE_APP_ID).trim();
    const clientIp = String(request.headers.get("CF-Connecting-IP") || "unknown").trim();

    if (reqUrl.pathname === "/upload-video" || reqUrl.pathname === "/api/upload-video") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
      }

      const origin = String(request.headers.get("Origin") || "").trim();
      if (origin && !isOriginAllowed(origin, env)) {
        return jsonResponse({ error: "許可されていないオリジンです" }, 403, corsHeaders);
      }
      if (!checkSlidingLimit(videoUploadIpLimits, clientIp, 10, 60_000)) {
        return jsonResponse({ error: "アップロード回数が上限に達しました。しばらく待ってから再試行してください。" }, 429, corsHeaders);
      }

      const authHeader = String(request.headers.get("Authorization") || "").trim();
      if (!authHeader.toLowerCase().startsWith("bearer ")) {
        return jsonResponse({ error: "認証が必要です" }, 401, corsHeaders);
      }
      const idToken = authHeader.slice(7).trim();
      let decodedPayload;
      try {
        decodedPayload = await verifyFirebaseIdToken(idToken, projectId);
      } catch {
        return jsonResponse({ error: "認証トークンが無効です" }, 401, corsHeaders);
      }

      if (!keyId || !appKey) {
        return jsonResponse(
          { error: "Workerのシークレット(B2_KEY_ID, B2_APPLICATION_KEY)が未設定です" },
          503,
          corsHeaders
        );
      }

      const contentType = normalizeVideoMime(request.headers.get("Content-Type")) || "video/mp4";
      const bodyBuffer = await request.arrayBuffer();
      if (!bodyBuffer || bodyBuffer.byteLength === 0) {
        return jsonResponse({ error: "動画データが見つかりません" }, 400, corsHeaders);
      }
      if (bodyBuffer.byteLength > 50 * 1024 * 1024) {
        return jsonResponse({ error: "ファイルサイズが大きすぎます (最大50MB)" }, 400, corsHeaders);
      }

      const appCheckHeader = String(request.headers.get("X-Firebase-AppCheck") || "").trim();
      const rawVisibility = String(request.headers.get("X-Video-Visibility") || "").trim().toLowerCase();
      const rawRoomId = String(request.headers.get("X-Video-Room-Id") || "").trim();
      const safeRoomId = SAFE_VIDEO_ROOM_ID_REGEX.test(rawRoomId) ? rawRoomId : "";
      const rawPeerId = String(request.headers.get("X-Video-Peer-Id") || "").trim();
      const safePeerId = SAFE_WASE_ID_REGEX.test(rawPeerId) ? rawPeerId : "";
      const requestedParticipants = sanitizeVideoParticipantUids(request.headers.get("X-Video-Participant-Uids") || "");

      const isConfidentialRoom =
        safeRoomId.startsWith("dm_") || (safeRoomId.startsWith("pri_") && safeRoomId !== "private_rooms");
      const isPrivate = rawVisibility === "private" || isConfidentialRoom;
      const signInProvider = String(decodedPayload?.firebase?.sign_in_provider || "");

      if (isPrivate && signInProvider === "anonymous") {
        return jsonResponse({ error: "匿名セッションでは非公開動画をアップロードできません" }, 403, corsHeaders);
      }

      const participantUidSet = new Set([decodedPayload.sub]);
      if (safeRoomId.startsWith("pri_") && safeRoomId !== "private_rooms") {
        let priRoomDoc = null;
        try {
          priRoomDoc = await fetchFirestorePublicDocWithToken(projectId, idToken, "rooms", safeRoomId, appCheckHeader);
        } catch {
          return jsonResponse({ error: "このプライベートルームへの動画アップロード権限がありません" }, 403, corsHeaders);
        }
        if (!priRoomDoc) {
          return jsonResponse({ error: "プライベートルームが見つかりません" }, 404, corsHeaders);
        }
        if (!Array.isArray(priRoomDoc.memberUids) || !priRoomDoc.memberUids.includes(decodedPayload.sub)) {
          return jsonResponse({ error: "このプライベートルームのメンバーではないためアップロードできません" }, 403, corsHeaders);
        }
        for (const mUid of priRoomDoc.memberUids) {
          if (typeof mUid === "string" && mUid) participantUidSet.add(mUid);
        }
      } else if (safeRoomId.startsWith("dm_")) {
        if (!safePeerId) {
          return jsonResponse({ error: "DM動画の送信先ユーザー指定が必要です" }, 400, corsHeaders);
        }
        const peerDoc = await fetchFirestorePublicDocWithToken(projectId, idToken, "users", safePeerId, appCheckHeader).catch(() => null);
        if (!peerDoc) {
          return jsonResponse({ error: "送信先ユーザーが見つかりません" }, 404, corsHeaders);
        }
        if (typeof peerDoc.authUid === "string" && peerDoc.authUid) participantUidSet.add(peerDoc.authUid);
        if (Array.isArray(peerDoc.authUids)) {
          for (const u of peerDoc.authUids) {
            if (typeof u === "string" && u) participantUidSet.add(u);
          }
        }
      } else {
        // Non-room private uploads stay restricted to the authenticated uploader.
        void requestedParticipants;
      }

      const ext = contentType === "video/webm" ? "webm" : contentType === "video/quicktime" ? "mov" : "mp4";
      const rawName = String(request.headers.get("X-Video-Filename") || "").trim();
      const baseName = (rawName || `video_${Date.now()}.${ext}`)
        .replace(/[^a-zA-Z0-9_.-]/g, "_")
        .slice(-80);
      const safeName = /\.(mp4|webm|mov|m4v)$/i.test(baseName) ? baseName : `${baseName}.${ext}`;
      const privateScopeId = isConfidentialRoom
        ? safeRoomId
        : `tl_${String(decodedPayload.sub || "user").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)}`;
      const fileSuffix = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
      const fileKey = isPrivate
        ? `private_videos/${privateScopeId}/${Date.now()}_${fileSuffix}_${safeName}`
        : `videos/${Date.now()}_${fileSuffix}_${safeName}`;
      const participantCsv = Array.from(participantUidSet).slice(0, 20).join(",").slice(0, 512);

      const payloadHash = await sha256Hex(bodyBuffer);
      const { targetUrl, fetchHeaders } = await signB2S3Request({
        method: "PUT",
        endpoint,
        region,
        bucket,
        key: fileKey,
        keyId,
        appKey,
        payloadHash,
        extraHeaders: {
          "content-type": contentType,
          "cache-control": "private, no-store, max-age=0",
          "x-amz-meta-visibility": isPrivate ? "private" : "public",
          "x-amz-meta-room-id": isPrivate ? privateScopeId : safeRoomId || "public",
          "x-amz-meta-uploader-uid": decodedPayload.sub,
          ...(isPrivate && participantCsv ? { "x-amz-meta-participant-uids": participantCsv } : {}),
        },
      });

      const b2Res = await fetchWithTimeout(
        targetUrl,
        {
          method: "PUT",
          headers: fetchHeaders,
          body: bodyBuffer,
        },
        30000
      );
      if (!b2Res.ok) {
        const errText = await b2Res.text().catch(() => "");
        console.error("[VIDEO WORKER] B2 upload failed:", b2Res.status, errText.slice(0, 200));
        return jsonResponse(
          { error: `Backblaze B2 保存エラー (${b2Res.status})` },
          502,
          corsHeaders
        );
      }

      const proxyPath = isPrivate ? "private-video-proxy" : "video-proxy";
      const videoUrl = `${reqUrl.origin}/${proxyPath}?key=${encodeURIComponent(fileKey)}`;
      return jsonResponse({ success: true, url: videoUrl, fileKey, isPrivate, bytes: bodyBuffer.byteLength }, 200, corsHeaders);
    }

    if (reqUrl.pathname === "/video-ticket" || reqUrl.pathname === "/api/video-ticket") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
      }
      const origin = String(request.headers.get("Origin") || "").trim();
      if (origin && !isOriginAllowed(origin, env)) {
        return jsonResponse({ error: "許可されていないオリジンです" }, 403, corsHeaders);
      }
      if (!checkSlidingLimit(videoTicketIpLimits, clientIp, 60, 60_000)) {
        return jsonResponse({ error: "動画再生チケットの発行回数が上限に達しました" }, 429, corsHeaders);
      }
      const authHeader = String(request.headers.get("Authorization") || "").trim();
      if (!authHeader.toLowerCase().startsWith("bearer ")) {
        return jsonResponse({ error: "動画の再生には認証が必要です" }, 401, corsHeaders);
      }
      const idToken = authHeader.slice(7).trim();
      let decodedPayload;
      try {
        decodedPayload = await verifyFirebaseIdToken(idToken, projectId);
      } catch {
        return jsonResponse({ error: "認証トークンが無効です" }, 401, corsHeaders);
      }
      if (!keyId || !appKey) {
        return jsonResponse({ error: "Backblaze B2が未設定です" }, 503, corsHeaders);
      }
      const ticketSecret = getTicketSecret(env);
      if (!ticketSecret) {
        return jsonResponse({ error: "動画チケット署名シークレットが未設定です" }, 503, corsHeaders);
      }

      let body = {};
      try {
        const rawText = await request.text();
        body = rawText ? JSON.parse(rawText) : {};
      } catch {
        return jsonResponse({ error: "JSON形式が不正です" }, 400, corsHeaders);
      }

      const parsedInput = extractVideoFileKeyFromInput(body?.key || body?.url);
      if (!parsedInput) {
        return jsonResponse({ error: "不正な動画キーです" }, 400, corsHeaders);
      }

      const appCheckHeader = String(request.headers.get("X-Firebase-AppCheck") || "").trim();
      const authz = await authorizeWorkerVideoAccess({
        decodedPayload,
        idToken,
        appCheckHeader,
        projectId,
        bucket,
        endpoint,
        region,
        keyId,
        appKey,
        fileKey: parsedInput.fileKey,
        isPrivate: parsedInput.isPrivate,
        scopeId: parsedInput.scopeId,
        roomId: body?.roomId,
        messageId: body?.messageId,
        tweetId: body?.tweetId,
      });
      if (!authz.ok) {
        return jsonResponse({ error: authz.error }, authz.status, corsHeaders);
      }

      const ticket = await signVideoTicket(
        {
          k: parsedInput.fileKey,
          u: decodedPayload.sub,
          p: parsedInput.isPrivate ? 1 : 0,
          e: Date.now() + VIDEO_TICKET_TTL_MS,
        },
        ticketSecret
      );
      const proxyPath = parsedInput.isPrivate ? "private-video-proxy" : "video-proxy";
      return jsonResponse(
        {
          ticket,
          fileKey: parsedInput.fileKey,
          isPrivate: parsedInput.isPrivate,
          expiresInSec: Math.floor(VIDEO_TICKET_TTL_MS / 1000),
          authorizedUrl: `${reqUrl.origin}/${proxyPath}?key=${encodeURIComponent(parsedInput.fileKey)}&ticket=${encodeURIComponent(ticket)}`,
        },
        200,
        corsHeaders
      );
    }

    if (
      reqUrl.pathname === "/private-video-proxy" ||
      reqUrl.pathname === "/api/private-video-proxy" ||
      reqUrl.pathname === "/video-proxy" ||
      reqUrl.pathname === "/api/video-proxy"
    ) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
      }
      if (!checkSlidingLimit(videoProxyIpLimits, clientIp, 120, 60_000)) {
        return jsonResponse({ error: "動画の再生リクエスト回数が上限に達しました" }, 429, corsHeaders);
      }
      const isPrivateRoute = reqUrl.pathname.endsWith("/private-video-proxy");
      const fileKey = String(reqUrl.searchParams.get("key") || "").trim();
      const keyValid = isPrivateRoute
        ? PRIVATE_VIDEO_KEY_REGEX.test(fileKey)
        : PUBLIC_VIDEO_KEY_REGEX.test(fileKey);
      if (!fileKey || fileKey.includes("..") || fileKey.startsWith("/") || !keyValid) {
        return jsonResponse({ error: "不正なファイルキーです" }, 400, corsHeaders);
      }
      if (!keyId || !appKey) {
        return jsonResponse({ error: "Backblaze B2が未設定です" }, 503, corsHeaders);
      }

      const rawTicket = String(reqUrl.searchParams.get("ticket") || "").trim();
      if (rawTicket) {
        const ticketSecret = getTicketSecret(env);
        try {
          await verifyVideoTicket(rawTicket, fileKey, ticketSecret);
        } catch (err) {
          console.warn("[VIDEO WORKER] Ticket verification failed:", err?.message);
          return jsonResponse({ error: "動画再生チケットが無効または期限切れです" }, 401, corsHeaders);
        }
      } else {
        const authHeader = String(request.headers.get("Authorization") || "").trim();
        if (!authHeader.toLowerCase().startsWith("bearer ")) {
          return jsonResponse({ error: "動画の視聴には認証または有効な再生チケットが必要です" }, 401, corsHeaders);
        }
        const idToken = authHeader.slice(7).trim();
        let decodedPayload;
        try {
          decodedPayload = await verifyFirebaseIdToken(idToken, projectId);
        } catch {
          return jsonResponse({ error: "認証トークンが無効です" }, 401, corsHeaders);
        }
        const parsedKey = extractVideoFileKeyFromInput(fileKey);
        if (!parsedKey) {
          return jsonResponse({ error: "不正なファイルキーです" }, 400, corsHeaders);
        }
        const appCheckHeader = String(request.headers.get("X-Firebase-AppCheck") || "").trim();
        const authz = await authorizeWorkerVideoAccess({
          decodedPayload,
          idToken,
          appCheckHeader,
          projectId,
          bucket,
          endpoint,
          region,
          keyId,
          appKey,
          fileKey: parsedKey.fileKey,
          isPrivate: parsedKey.isPrivate,
          scopeId: parsedKey.scopeId,
          roomId: reqUrl.searchParams.get("roomId") || undefined,
          messageId: reqUrl.searchParams.get("messageId") || undefined,
          tweetId: reqUrl.searchParams.get("tweetId") || undefined,
        });
        if (!authz.ok) {
          return jsonResponse({ error: authz.error }, authz.status, corsHeaders);
        }
      }

      const rawRange = String(request.headers.get("Range") || "").trim();
      const validRange = /^bytes=\d*-\d*$/i.test(rawRange) ? rawRange : undefined;
      const emptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

      const { targetUrl, fetchHeaders } = await signB2S3Request({
        method: request.method,
        endpoint,
        region,
        bucket,
        key: fileKey,
        keyId,
        appKey,
        payloadHash: emptyHash,
        extraHeaders: validRange ? { range: validRange } : {},
      });

      const b2Res = await fetchWithTimeout(
        targetUrl,
        {
          method: request.method,
          headers: fetchHeaders,
        },
        15000
      );

      if (!b2Res.ok && b2Res.status !== 206) {
        return jsonResponse({ error: "動画が見つかりません" }, b2Res.status === 416 ? 416 : 404, corsHeaders);
      }

      const outHeaders = new Headers(corsHeaders);
      const safeMime = normalizeVideoMime(b2Res.headers.get("Content-Type")) || "video/mp4";
      outHeaders.set("Content-Type", safeMime);
      outHeaders.set("Accept-Ranges", "bytes");
      outHeaders.set("Cache-Control", "private, no-store, max-age=0");
      outHeaders.set("Pragma", "no-cache");
      outHeaders.set("Vary", "Origin, Authorization");
      const contentLen = b2Res.headers.get("Content-Length");
      if (contentLen) outHeaders.set("Content-Length", contentLen);
      const contentRange = b2Res.headers.get("Content-Range");
      if (contentRange) outHeaders.set("Content-Range", contentRange);

      return new Response(request.method === "HEAD" ? null : b2Res.body, {
        status: b2Res.status,
        headers: outHeaders,
      });
    }

    if (reqUrl.pathname === "/github-bug-issue" || reqUrl.pathname === "/api/github-bug-issue") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
      }

      const origin = String(request.headers.get("Origin") || "").trim();
      if (origin && !isOriginAllowed(origin, env)) {
        return jsonResponse({ error: "許可されていないオリジンです" }, 403, corsHeaders);
      }

      const clientIp = String(request.headers.get("CF-Connecting-IP") || "unknown").trim();
      if (!checkSlidingLimit(issueIpLimits, clientIp, 10, 60_000)) {
        return jsonResponse(
          { error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" },
          429,
          corsHeaders
        );
      }

      const authHeader = String(request.headers.get("Authorization") || "").trim();
      if (!authHeader.toLowerCase().startsWith("bearer ")) {
        return jsonResponse({ error: "認証トークンが必要です" }, 401, corsHeaders);
      }
      let decodedPayload;
      try {
        decodedPayload = await verifyFirebaseIdToken(authHeader.slice(7).trim(), projectId);
      } catch {
        return jsonResponse({ error: "認証トークンが無効です" }, 401, corsHeaders);
      }

      const issueSignInProvider = String(decodedPayload?.firebase?.sign_in_provider || "");
      if (issueSignInProvider === "anonymous") {
        return jsonResponse(
          { error: "GitHub Issue の自動作成にはアカウント連携（Google/メール）が必要です。" },
          403,
          corsHeaders
        );
      }
      if (!checkSlidingLimit(issueUidLimits, decodedPayload.sub, 10, 5 * 60_000)) {
        return jsonResponse(
          { error: "短時間に多くのIssueは作成できません。数分後に再試行してください。" },
          429,
          corsHeaders
        );
      }

      const rawToken = String(env.GITHUB_TOKEN || env.GH_ISSUE_TOKEN || env.GITHUB_PAT || "")
        .trim()
        .replace(/^["']|["']$/g, "")
        .trim();
      const githubToken = rawToken.replace(/^Bearer\s+/i, "").trim();
      const githubRepoClean = String(env.GITHUB_REPO || env.GH_ISSUE_REPO || "")
        .trim()
        .replace(/^["']|["']$/g, "")
        .trim()
        .replace(/^https?:\/\/github\.com\//i, "")
        .replace(/^github\.com\//i, "")
        .replace(/\.git$/i, "")
        .replace(/^\/+|\/+$/g, "");

      if (!githubToken || !githubRepoClean) {
        return jsonResponse(
          {
            created: false,
            configured: false,
            worker: "wasechat-video",
            missingToken: !githubToken,
            missingRepo: !githubRepoClean,
          },
          200,
          corsHeaders
        );
      }

      const repoMatch = githubRepoClean.match(/^([a-zA-Z0-9_.-]{1,100})\/([a-zA-Z0-9_.-]{1,100})$/);
      if (!repoMatch) {
        return jsonResponse(
          { created: false, error: "GITHUB_REPO の形式が不正です（例: owner/repo）" },
          503,
          corsHeaders
        );
      }
      const [, repoOwner, repoName] = repoMatch;

      let body = {};
      try {
        const rawText = await request.text();
        if (rawText.length > 64 * 1024) {
          return jsonResponse({ error: "リクエストサイズが大きすぎます" }, 413, corsHeaders);
        }
        body = rawText ? JSON.parse(rawText) : {};
      } catch {
        return jsonResponse({ error: "JSON形式が不正です" }, 400, corsHeaders);
      }

      const rawDescription = typeof body.description === "string" ? body.description.trim() : "";
      if (!rawDescription || rawDescription.length > 2000) {
        return jsonResponse({ error: "バグ報告の内容は1〜2000文字で入力してください" }, 400, corsHeaders);
      }

      const rawBugId = typeof body.bugId === "string" ? body.bugId.trim() : "";
      const safeBugId = /^[a-zA-Z0-9_-]{1,80}$/.test(rawBugId) ? rawBugId : `bug_${Date.now()}`;
      const rawReporter = typeof body.reporter === "string" ? body.reporter.trim() : "anon";
      const safeReporter = stripControlChars(rawReporter, 48).replace(/[^a-zA-Z0-9_.-]/g, "") || "anon";
      const hasImage = body.hasImage === true;
      const createdAtMs =
        typeof body.createdAt === "number" && Number.isFinite(body.createdAt) && body.createdAt > 0
          ? body.createdAt
          : Date.now();

      const cleanSummaryLine = stripControlChars(rawDescription.replace(/\s+/g, " "), 72) || "バグ報告";
      const issueTitle = `[Bug] ${cleanSummaryLine}`;
      const safeDescBlock = stripControlChars(rawDescription, 2000).replace(/```/g, "'''");
      const timestampJst = new Date(createdAtMs).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });

      const issueBody = [
        "### バグ報告内容",
        "```text",
        safeDescBlock,
        "```",
        "",
        "| 項目 | 内容 |",
        "|---|---|",
        `| Report ID | \`${safeBugId}\` |`,
        `| 報告者 | \`@${safeReporter}\` |`,
        `| 報告日時 (JST) | ${timestampJst} |`,
        `| スクリーンショット | ${hasImage ? "添付あり（管理者パネルのバグ管理画面で確認可能）" : "なし"} |`,
        "",
        "_Auto-generated from Wasechat Bug Report Modal_",
      ].join("\n");

      const ghHeaders = {
        Authorization: `Bearer ${githubToken}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Wasechat-BugReporter",
      };
      const ghEndpoint = `https://api.github.com/repos/${repoOwner}/${repoName}/issues`;

      const postIssue = async (includeLabels) => {
        const payload = {
          title: issueTitle,
          body: issueBody,
        };
        if (includeLabels) {
          payload.labels = ["bug"];
        }
        const resp = await fetchWithTimeout(
          ghEndpoint,
          {
            method: "POST",
            headers: ghHeaders,
            body: JSON.stringify(payload),
          },
          10000
        );
        const data = await resp.json().catch(() => ({}));
        return { resp, data };
      };

      try {
        let { resp: ghRes, data: ghData } = await postIssue(true);
        if (ghRes.status === 422) {
          ({ resp: ghRes, data: ghData } = await postIssue(false));
        }

        if (!ghRes.ok) {
          let friendlyError = `GitHub Issueの作成に失敗しました (HTTP ${ghRes.status})`;
          if (ghRes.status === 401) {
            friendlyError = "GitHub認証エラー(401): サーバー側のトークン設定をご確認ください";
          } else if (ghRes.status === 403) {
            friendlyError = "GitHub権限エラー(403): サーバー側のIssues書き込み権限をご確認ください";
          } else if (ghRes.status === 404) {
            friendlyError = "GitHubリポジトリが見つかりません(404): サーバー側のリポジトリ設定をご確認ください";
          } else if (ghRes.status === 410) {
            friendlyError = "GitHubリポジトリ側で Issues 機能が無効になっています(410)";
          } else if (ghRes.status === 422) {
            friendlyError = "GitHub APIの入力検証で拒否されました(422)";
          }
          return jsonResponse(
            {
              created: false,
              githubStatus: ghRes.status,
              error: friendlyError,
            },
            502,
            corsHeaders
          );
        }

        const rawIssueUrl = typeof ghData?.html_url === "string" ? ghData.html_url : "";
        const issueUrl = rawIssueUrl.startsWith("https://github.com/") ? rawIssueUrl : "";
        const issueNumber = typeof ghData?.number === "number" ? ghData.number : undefined;
        return jsonResponse({ created: true, issueNumber, issueUrl }, 200, corsHeaders);
      } catch {
        return jsonResponse(
          { created: false, error: "GitHub APIへの接続に失敗しました" },
          502,
          corsHeaders
        );
      }
    }

    return jsonResponse({ error: "Not found" }, 404, corsHeaders);
  },
};
