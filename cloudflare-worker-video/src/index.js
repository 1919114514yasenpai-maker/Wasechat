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
  "https://*.run.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

let cachedJwks = null;
let cachedJwksExp = 0;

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
    if (pat === normalized) return true;
    if (pat.includes("*.")) {
      const [patProto, patHost] = pat.split("://");
      if (patProto === parsed.protocol.replace(":", "") && patHost?.startsWith("*.")) {
        const suffix = patHost.slice(1);
        if (parsed.hostname.endsWith(suffix) && parsed.hostname.length > suffix.length) {
          return true;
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
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-Firebase-AppCheck, X-Video-Filename, Range";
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

async function getFirebaseJwks() {
  const now = Date.now();
  if (cachedJwks && now < cachedJwksExp) return cachedJwks;
  const res = await fetch(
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
  const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadB64)));
  const nowSec = Math.floor(Date.now() / 1000);

  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported token algorithm");
  if (payload.aud !== projectId) throw new Error("Token audience mismatch");
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw new Error("Token issuer mismatch");
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("Missing subject");
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) throw new Error("Token expired");

  const keys = await getFirebaseJwks();
  const jwk = keys.find((k) => k.kid === header.kid);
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
    const projectId = String(env.FIREBASE_PROJECT_ID || "wasechat-c6d1f").trim();

    if (reqUrl.pathname === "/upload-video" || reqUrl.pathname === "/api/upload-video") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
      }

      const origin = String(request.headers.get("Origin") || "").trim();
      if (origin && !isOriginAllowed(origin, env)) {
        return jsonResponse({ error: "許可されていないオリジンです" }, 403, corsHeaders);
      }

      const authHeader = String(request.headers.get("Authorization") || "").trim();
      if (!authHeader.toLowerCase().startsWith("bearer ")) {
        return jsonResponse({ error: "認証が必要です" }, 401, corsHeaders);
      }
      try {
        await verifyFirebaseIdToken(authHeader.slice(7).trim(), projectId);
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

      const ext = contentType === "video/webm" ? "webm" : contentType === "video/quicktime" ? "mov" : "mp4";
      const rawName = String(request.headers.get("X-Video-Filename") || "").trim();
      const baseName = (rawName || `video_${Date.now()}.${ext}`)
        .replace(/[^a-zA-Z0-9_.-]/g, "_")
        .slice(-80);
      const safeName = /\.(mp4|webm|mov|m4v)$/i.test(baseName) ? baseName : `${baseName}.${ext}`;
      const fileKey = `videos/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;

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
          "cache-control": "public, max-age=31536000, immutable",
        },
      });

      const b2Res = await fetch(targetUrl, {
        method: "PUT",
        headers: fetchHeaders,
        body: bodyBuffer,
      });
      if (!b2Res.ok) {
        const errText = await b2Res.text().catch(() => "");
        return jsonResponse(
          { error: `Backblaze B2 保存エラー (${b2Res.status}): ${errText.slice(0, 140)}` },
          502,
          corsHeaders
        );
      }

      const videoUrl = `${reqUrl.origin}/video-proxy?key=${encodeURIComponent(fileKey)}`;
      return jsonResponse({ success: true, url: videoUrl, fileKey, bytes: bodyBuffer.byteLength }, 200, corsHeaders);
    }

    if (reqUrl.pathname === "/video-proxy" || reqUrl.pathname === "/api/video-proxy") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
      }
      const fileKey = String(reqUrl.searchParams.get("key") || "").trim();
      if (!fileKey || fileKey.includes("..") || fileKey.startsWith("/") || !/^videos\/[a-zA-Z0-9_.-]{1,200}$/.test(fileKey)) {
        return jsonResponse({ error: "不正なファイルキーです" }, 400, corsHeaders);
      }
      if (!keyId || !appKey) {
        return jsonResponse({ error: "Backblaze B2が未設定です" }, 503, corsHeaders);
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

      const b2Res = await fetch(targetUrl, {
        method: request.method,
        headers: fetchHeaders,
      });

      if (!b2Res.ok && b2Res.status !== 206) {
        return jsonResponse({ error: "動画が見つかりません" }, b2Res.status === 416 ? 416 : 404, corsHeaders);
      }

      const outHeaders = new Headers(corsHeaders);
      const safeMime = normalizeVideoMime(b2Res.headers.get("Content-Type")) || "video/mp4";
      outHeaders.set("Content-Type", safeMime);
      outHeaders.set("Accept-Ranges", "bytes");
      outHeaders.set("Cache-Control", "public, max-age=31536000, immutable");
      const contentLen = b2Res.headers.get("Content-Length");
      if (contentLen) outHeaders.set("Content-Length", contentLen);
      const contentRange = b2Res.headers.get("Content-Range");
      if (contentRange) outHeaders.set("Content-Range", contentRange);

      return new Response(request.method === "HEAD" ? null : b2Res.body, {
        status: b2Res.status,
        headers: outHeaders,
      });
    }

    return jsonResponse({ error: "Not found" }, 404, corsHeaders);
  },
};
