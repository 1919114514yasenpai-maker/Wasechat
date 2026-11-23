import "dotenv/config";
import { onRequest } from "firebase-functions/v2/https";
import express from "express";
import path from "path";
import webpush from "web-push";
import {
  bytesToBase64Url,
  constantTimeEqual,
  createFirebaseCustomToken,
  extractAuthDataFromAttestation,
  isAllowedWebAuthnOrigin,
  isValidBase64Url,
  parseAuthData,
  parseFirebaseServiceAccount,
  randomBase64Url,
  sha256,
  signChallengeToken,
  stripControlChars,
  validatePqPublicKey,
  validateSpkiPublicKey,
  verifyChallengeToken,
  verifyClientDataAndRp,
  verifyFirebaseIdToken,
  verifyPasskeyAgainstFirestoreAndMintToken,
  verifyPasskeyAgainstFirestoreWithBearerToken,
  verifyPqSignature,
  verifyWebAuthnAssertionSignature
} from "./src/lib/security/webauthnServer.ts";

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable("x-powered-by");
app.use(express.json({ limit: "256kb" }));

function isTrustedServerOrigin(origin: string): boolean {
  if (!origin) return false;
  if (isAllowedWebAuthnOrigin(origin)) return true;
  const appUrl = (process.env.APP_URL || "").trim();
  if (appUrl) {
    try {
      if (new URL(appUrl).origin === origin) return true;
    } catch {}
  }
  return false;
}

// Security headers on API & HTML responses (preserve AI Studio preview iframe compatibility)
const PASSKEY_CONNECT_ORIGIN = (() => {
  const raw = (process.env.CLOUDFLARE_PASSKEY_URL || "").trim();
  if (!raw) return "";
  try {
    return new URL(raw).origin;
  } catch {
    return "";
  }
})();

const HTML_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  `connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://accounts.google.com https://www.googleapis.com${PASSKEY_CONNECT_ORIGIN ? ` ${PASSKEY_CONNECT_ORIGIN}` : ""}`,
  "frame-src 'self' https://accounts.google.com https://wasechat-c6d1f.firebaseapp.com https://*.firebaseapp.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog"
].join("; ");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=(), payment=(), usb=()");
  if (req.path.startsWith("/api/")) {
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  } else {
    res.setHeader("Content-Security-Policy", HTML_CONTENT_SECURITY_POLICY);
  }
  next();
});

// Strict Origin Allowlist CORS (no wildcard '*')
app.use((req, res, next) => {
  const origin = String(req.headers.origin || "").trim();
  if (origin) {
    res.setHeader("Vary", "Origin");
    if (isTrustedServerOrigin(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Max-Age", "600");
    } else if (req.path.startsWith("/api/")) {
      return res.status(403).json({ error: "許可されていないオリジンからのAPIアクセスです" });
    }
  }
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

// Proxy-hardened in-memory rate limiting for API abuse prevention
const apiRateLimits = new Map<string, { count: number; resetAt: number }>();
function resolveRateLimitIp(req: any): string {
  const sockIp = String(req.socket?.remoteAddress || req.ip || "unknown").trim();
  const xffParts = String(req.headers["x-forwarded-for"] || "")
    .split(",")
    .map((part: string) => part.trim())
    .filter(Boolean);
  if (xffParts.length >= 2) {
    return xffParts[xffParts.length - 2];
  }
  if (xffParts.length === 1) {
    return `${sockIp}:${xffParts[0]}`;
  }
  return sockIp;
}

function checkApiRateLimit(req: any, bucket: string, maxReq: number, windowMs = 60_000, subjectKey = ""): boolean {
  const now = Date.now();
  if (apiRateLimits.size > 4000) {
    for (const [k, v] of apiRateLimits.entries()) {
      if (now > v.resetAt) apiRateLimits.delete(k);
    }
  }
  const ip = resolveRateLimitIp(req);
  const key = subjectKey ? `${bucket}:${ip}:${subjectKey}` : `${bucket}:${ip}`;
  const cur = apiRateLimits.get(key);
  if (!cur || now > cur.resetAt) {
    apiRateLimits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= maxReq) return false;
  cur.count += 1;
  return true;
}

// Strict SSRF validation for Web Push endpoints (blocks internal metadata IPs, loopback, private LANs, and non-HTTPS URLs)
function isSafePushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length < 12 || endpoint.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(":")
  ) {
    return false;
  }
  return (
    host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host === "push.api.opera.com" ||
    host.endsWith(".push.apple.com") ||
    host.endsWith(".notify.windows.com") ||
    host.endsWith(".push.samsungosp.com")
  );
}

// Set up VAPID details for Web Push protocol (prefer env secrets)
const vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || "BOi7de_aQMsZZHYMcE3igrejg7T7xovJsaTb7W22KbaqNxp8gpGkni5EeVVHRfAwCdoeAHGSux8wXjmydAkOo6k").trim();
const vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
let webPushConfigured = false;
if (vapidPublicKey && vapidPrivateKey) {
  try {
    webpush.setVapidDetails(
      "mailto:aimutsu0120@gmail.com",
      vapidPublicKey,
      vapidPrivateKey
    );
    webPushConfigured = true;
  } catch (e) {
    console.warn("[PUSH GATEWAY] Invalid VAPID config:", (e as Error).message);
  }
}

// Explicitly serve sw.js with non-cacheable headers to avoid any browser or CDN caching
app.get("/sw.js", (_req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  const swPath = path.join(process.cwd(), process.env.NODE_ENV !== "production" ? "public/sw.js" : "dist/sw.js");
  res.sendFile(swPath);
});

// Standalone Terms of Service & Privacy Policy routes
app.get(["/terms", "/terms/"], (_req, res) => {
  const filePath = path.join(process.cwd(), process.env.NODE_ENV !== "production" ? "public/terms.html" : "dist/terms.html");
  res.sendFile(filePath);
});

app.get(["/privacy", "/privacy/"], (_req, res) => {
  const filePath = path.join(process.cwd(), process.env.NODE_ENV !== "production" ? "public/privacy.html" : "dist/privacy.html");
  res.sendFile(filePath);
});

// Authenticated Web Push gateway (Firebase ID token verified, SSRF-protected & rate-limited)
app.post("/api/send-push", async (req: any, res: any) => {
  res.set("Cache-Control", "private, max-age=0, s-maxage=0, no-cache, no-store");
  if (!checkApiRateLimit(req, "push", 20)) {
    return res.status(429).json({ error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" });
  }
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return res.status(401).json({ error: "Push送信にはFirebase認証トークンが必要です" });
  }
  try {
    await verifyFirebaseIdToken(authHeader.slice(7).trim(), "wasechat-c6d1f");
  } catch (authErr: any) {
    return res.status(401).json({ error: authErr?.message || "認証トークンが無効です" });
  }
  if (!webPushConfigured) {
    return res.status(503).json({ error: "Web Pushサーバーキー(VAPID_PRIVATE_KEY)が未設定です" });
  }

  const { subscription, title, body, delay, tag, url, roomId } = req.body || {};
  if (!subscription || typeof subscription !== "object" || !isSafePushEndpoint(subscription.endpoint)) {
    return res.status(400).json({ error: "許可されていない、または不正なPushサブスクリプションエンドポイントです" });
  }

  const safeTitle = stripControlChars(title || "Wasechat", 100) || "Wasechat";
  const safeBody = stripControlChars(body || "新着メッセージがあります", 500) || "新着メッセージがあります";
  const safeTag = typeof tag === "string" ? stripControlChars(tag, 120) : "";
  const safeRoomId = typeof roomId === "string" && /^[a-zA-Z0-9_\-]{1,128}$/.test(roomId.trim()) ? roomId.trim() : "";
  const safeUrl = typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? stripControlChars(url, 200) : "";
  const boundedDelay = typeof delay === "number" && Number.isFinite(delay) && delay > 0 ? Math.min(delay, 15000) : 0;

  const payload = JSON.stringify({
    title: safeTitle,
    body: safeBody,
    ...(safeTag ? { tag: safeTag } : {}),
    ...(safeRoomId ? { roomId: safeRoomId } : {}),
    ...(safeUrl ? { url: safeUrl } : {})
  });

  // Configure explicit APNs headers for immediate high-priority delivery on iOS/iPadOS PWA Web Push.
  const pushOptions = {
    headers: {
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": "0"
    }
  };

  if (boundedDelay > 0) {
    await new Promise(resolve => setTimeout(resolve, boundedDelay));
    try {
      await webpush.sendNotification(subscription, payload, pushOptions);
      return res.json({ success: true, status: "scheduled" });
    } catch (error: any) {
      if (error.statusCode === 410 || error.statusCode === 404) {
        return res.status(410).json({ error: "Subscription has expired or is invalid", gone: true });
      }
      return res.status(500).json({ error: "Push notification failed" });
    }
  }

  try {
    await webpush.sendNotification(subscription, payload, pushOptions);
    return res.json({ success: true });
  } catch (error: any) {
    if (error.statusCode === 410 || error.statusCode === 404) {
      return res.status(410).json({ error: "Subscription has expired or is invalid", gone: true });
    }
    return res.status(500).json({ error: "Push notification failed" });
  }
});

// Cloudflare Worker Proxy / Hardened Server-side FIDO2 WebAuthn Passkey Endpoints
const PASSKEY_HMAC_SECRET =
  process.env.PASSKEY_HMAC_SECRET && process.env.PASSKEY_HMAC_SECRET.length >= 16
    ? process.env.PASSKEY_HMAC_SECRET
    : randomBase64Url(32);
const PASSKEY_CHALLENGE_TTL_MS = 2 * 60 * 1000;
const issuedChallengeNonces = new Map<string, number>();
const passkeyUserFailures = new Map<string, { count: number; lockedUntil: number }>();

app.use("/api/passkey", (req: any, res: any, next: any) => {
  if (!checkApiRateLimit(req, "passkey", 30)) {
    return res.status(429).json({ error: "パスキーAPIのレート制限に達しました。1分後に再試行してください。" });
  }
  const bodyUserId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
  if (bodyUserId && /^[a-zA-Z0-9_\-]{1,48}$/.test(bodyUserId)) {
    if (!checkApiRateLimit(req, "passkey_user", 12, 60_000, bodyUserId)) {
      return res.status(429).json({ error: "このユーザー宛のパスキー試行が上限に達しました。1分後に再試行してください。" });
    }
  }
  next();
});

function pruneIssuedNonces(now: number) {
  if (issuedChallengeNonces.size > 2000) {
    for (const [k, exp] of issuedChallengeNonces.entries()) {
      if (now > exp) issuedChallengeNonces.delete(k);
    }
  }
}

async function proxyToCloudflarePasskey(endpointPath: string, method: string, body?: any, originHeader?: string) {
  const cfUrl = (process.env.CLOUDFLARE_PASSKEY_URL || "").trim().replace(/\/+$/, "");
  if (!cfUrl) return null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (originHeader) headers["Origin"] = originHeader;
  const resp = await fetch(`${cfUrl}${endpointPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await resp.json().catch(() => ({}));
  return { status: resp.status, data };
}

app.get("/api/passkey/health", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const proxied = await proxyToCloudflarePasskey("/health", "GET");
    if (proxied) return res.status(proxied.status).json(proxied.data);
  } catch (e: any) {
    console.warn("[PASSKEY] Cloudflare health proxy error:", e?.message);
  }
  return res.json({
    ok: true,
    provider: "wasechat-server-webauthn-hardened",
    cloudflareConfigured: Boolean(process.env.CLOUDFLARE_PASSKEY_URL),
    secretConfigured: Boolean(process.env.PASSKEY_HMAC_SECRET && process.env.PASSKEY_HMAC_SECRET.length >= 16),
    customTokenEnabled: Boolean(parseFirebaseServiceAccount(process.env as any)),
    strictSignatureVerification: true
  });
});

app.post("/api/passkey/register/options", async (req: any, res: any) => {
  res.set("Cache-Control", "no-store");
  try {
    const reqOrigin = String(req.headers.origin || req.body?.origin || "").trim();
    const proxied = await proxyToCloudflarePasskey("/register/options", "POST", req.body, reqOrigin);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    const userId = String(req.body?.userId || "").trim();
    const userName = String(req.body?.userName || userId).trim().slice(0, 64);
    if (!/^[a-zA-Z0-9_\-]{1,32}$/.test(userId)) {
      return res.status(400).json({ error: "不正なユーザーID形式です" });
    }
    if (reqOrigin && !isTrustedServerOrigin(reqOrigin)) {
      return res.status(403).json({ error: "許可されていないオリジンです" });
    }
    const rpId = reqOrigin ? new URL(reqOrigin).hostname : req.hostname;
    if (req.body?.rpId && String(req.body.rpId) !== rpId) {
      return res.status(400).json({ error: "RP ID がオリジンと一致しません" });
    }
    const rawAttachment = req.body?.authenticatorAttachment;
    const authenticatorAttachment =
      rawAttachment === "platform" || rawAttachment === "cross-platform"
        ? rawAttachment
        : undefined;

    const now = Date.now();
    pruneIssuedNonces(now);
    const challenge = randomBase64Url(32);
    const nonce = randomBase64Url(16);
    const exp = now + PASSKEY_CHALLENGE_TTL_MS;
    issuedChallengeNonces.set(nonce, exp);
    const challengeToken = await signChallengeToken(
      { challenge, userId, rpId, origin: reqOrigin, type: "register", exp, nonce },
      PASSKEY_HMAC_SECRET
    );

    return res.json({
      provider: "wasechat-server-webauthn-hardened",
      challenge,
      challengeToken,
      rp: { name: "Wasechat", id: rpId },
      user: {
        id: bytesToBase64Url(new TextEncoder().encode(userId)),
        name: userId,
        displayName: userName
      },
      pubKeyCredParams: [
        { alg: -7, type: "public-key" },
        { alg: -257, type: "public-key" }
      ],
      authenticatorSelection: {
        ...(authenticatorAttachment ? { authenticatorAttachment } : {}),
        userVerification: "preferred",
        residentKey: "required",
        requireResidentKey: true
      },
      timeout: 90000,
      attestation: "none"
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Failed to issue registration options" });
  }
});

app.post("/api/passkey/register/verify", async (req: any, res: any) => {
  res.set("Cache-Control", "no-store");
  try {
    const reqOrigin = String(req.headers.origin || "").trim();
    const proxied = await proxyToCloudflarePasskey("/register/verify", "POST", req.body, reqOrigin);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    const { challengeToken, credential, label, pqPublicKey, pqAlgorithm } = req.body || {};
    const payload = await verifyChallengeToken(challengeToken, PASSKEY_HMAC_SECRET);
    if (payload.type !== "register") {
      return res.status(400).json({ error: "Invalid challenge type" });
    }
    if (reqOrigin && payload.origin && reqOrigin !== payload.origin) {
      return res.status(403).json({ error: "オリジン不一致のため拒否されました" });
    }
    if (!issuedChallengeNonces.has(payload.nonce)) {
      return res.status(400).json({ error: "Challenge already used or expired" });
    }
    issuedChallengeNonces.delete(payload.nonce);

    if (!credential || !isValidBase64Url(credential.id, 512)) {
      return res.status(400).json({ error: "クレデンシャルIDが不正です" });
    }
    if (credential.rawId && credential.rawId !== credential.id) {
      return res.status(400).json({ error: "クレデンシャルIDの整合性チェックに失敗しました" });
    }

    await verifyClientDataAndRp(
      credential?.response?.clientDataJSON,
      "webauthn.create",
      payload.challenge,
      payload.origin
    );

    if (credential?.response?.attestationObject) {
      const authData = extractAuthDataFromAttestation(credential.response.attestationObject);
      if (!authData) {
        return res.status(400).json({ error: "Attestationデータの検証に失敗しました" });
      }
      const parsed = parseAuthData(authData);
      const expectedRpHash = await sha256(new TextEncoder().encode(payload.rpId));
      if (!constantTimeEqual(parsed.rpIdHash, expectedRpHash)) {
        return res.status(400).json({ error: "RP ID hash mismatch" });
      }
      if (!parsed.userPresent) {
        return res.status(400).json({ error: "User presence flag missing" });
      }
    }

    const algorithm = Number(credential?.response?.publicKeyAlgorithm ?? -7);
    const publicKey = String(credential?.response?.publicKey || "");
    await validateSpkiPublicKey(publicKey, algorithm);

    let validatedPqKey = "";
    if (pqPublicKey) {
      validatePqPublicKey(String(pqPublicKey));
      validatedPqKey = String(pqPublicKey);
    }

    const safeLabel = stripControlChars(
      label || (validatedPqKey ? "耐量子PQC + FIDO2 パスキー" : "FIDO2 パスキー"),
      64
    ) || "FIDO2 パスキー";

    return res.json({
      verified: true,
      pqProtected: Boolean(validatedPqKey),
      provider: "wasechat-server-webauthn",
      passkey: {
        id: credential.id,
        userId: payload.userId,
        publicKey,
        algorithm,
        pqPublicKey: validatedPqKey || undefined,
        pqAlgorithm: validatedPqKey ? (pqAlgorithm || "ML-DSA-65") : undefined,
        createdAt: Date.now(),
        label: safeLabel,
        issuer: validatedPqKey ? "Wasechat (FIDO2 + ML-DSA-65)" : "Wasechat FIDO2 WebAuthn"
      }
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Passkey registration verification failed" });
  }
});

app.post("/api/passkey/login/options", async (req: any, res: any) => {
  res.set("Cache-Control", "no-store");
  try {
    const reqOrigin = String(req.headers.origin || req.body?.origin || "").trim();
    const proxied = await proxyToCloudflarePasskey("/login/options", "POST", req.body, reqOrigin);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    if (reqOrigin && !isTrustedServerOrigin(reqOrigin)) {
      return res.status(403).json({ error: "許可されていないオリジンです" });
    }
    const rpId = reqOrigin ? new URL(reqOrigin).hostname : req.hostname;
    if (req.body?.rpId && String(req.body.rpId) !== rpId) {
      return res.status(400).json({ error: "RP ID がオリジンと一致しません" });
    }
    const allowIds: string[] = Array.isArray(req.body?.allowIds)
      ? req.body.allowIds.filter((id: unknown) => isValidBase64Url(id, 512)).slice(0, 20)
      : [];

    const now = Date.now();
    pruneIssuedNonces(now);
    const challenge = randomBase64Url(32);
    const nonce = randomBase64Url(16);
    const exp = now + PASSKEY_CHALLENGE_TTL_MS;
    issuedChallengeNonces.set(nonce, exp);
    const challengeToken = await signChallengeToken(
      { challenge, rpId, origin: reqOrigin, type: "authenticate", exp, nonce },
      PASSKEY_HMAC_SECRET
    );

    return res.json({
      provider: "wasechat-server-webauthn-hardened",
      challenge,
      challengeToken,
      rpId,
      userVerification: "preferred",
      timeout: 90000,
      allowCredentials: allowIds.map((id) => ({ id, type: "public-key" }))
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Failed to issue login options" });
  }
});

app.post("/api/passkey/login/verify", async (req: any, res: any) => {
  res.set("Cache-Control", "no-store");
  try {
    const reqOrigin = String(req.headers.origin || "").trim();
    const proxied = await proxyToCloudflarePasskey("/login/verify", "POST", req.body, reqOrigin);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    const { challengeToken, credential, userId, pqSignature } = req.body || {};
    let publicKey: string | undefined;
    let algorithm: number | undefined;
    let pqPublicKey: string | undefined;
    const trimmedUserId = typeof userId === "string" ? userId.trim() : "";
    const now = Date.now();
    if (trimmedUserId) {
      const lockState = passkeyUserFailures.get(trimmedUserId);
      if (lockState && lockState.lockedUntil > now) {
        const waitSec = Math.ceil((lockState.lockedUntil - now) / 1000);
        return res.status(429).json({ error: `連続失敗のためアカウント保護ロック中です。${waitSec}秒後に再試行してください。` });
      }
    }
    const recordFailure = () => {
      if (!trimmedUserId) return;
      const cur = passkeyUserFailures.get(trimmedUserId) || { count: 0, lockedUntil: 0 };
      const nextCount = cur.count + 1;
      passkeyUserFailures.set(trimmedUserId, {
        count: nextCount,
        lockedUntil: nextCount >= 5 ? Date.now() + 60_000 : 0
      });
    };

    const payload = await verifyChallengeToken(challengeToken, PASSKEY_HMAC_SECRET);
    if (payload.type !== "authenticate") {
      return res.status(400).json({ error: "Invalid challenge type" });
    }
    if (reqOrigin && payload.origin && reqOrigin !== payload.origin) {
      return res.status(403).json({ error: "オリジン不一致のため拒否されました" });
    }
    if (!issuedChallengeNonces.has(payload.nonce)) {
      return res.status(400).json({ error: "Challenge already used or expired" });
    }
    issuedChallengeNonces.delete(payload.nonce);

    if (!credential || !isValidBase64Url(credential.id, 512)) {
      return res.status(400).json({ error: "クレデンシャルIDが不正です" });
    }
    if (credential.rawId && credential.rawId !== credential.id) {
      return res.status(400).json({ error: "クレデンシャルIDの整合性チェックに失敗しました" });
    }

    if (!trimmedUserId || !/^[a-zA-Z0-9_\-]{1,48}$/.test(trimmedUserId)) {
      return res.status(400).json({ error: "ユーザーIDが特定できないためパスキー検証を実行できません" });
    }

    const sa = parseFirebaseServiceAccount(process.env as any);
    let customTokenTargetUid = "";
    if (sa) {
      const authz = await verifyPasskeyAgainstFirestoreAndMintToken({
        sa,
        userId: trimmedUserId,
        credentialId: credential.id,
        pqVerified: false
      });
      publicKey = authz.authoritativePasskey.publicKey;
      algorithm = authz.authoritativePasskey.algorithm;
      pqPublicKey = authz.authoritativePasskey.pqPublicKey || undefined;
      customTokenTargetUid = authz.targetUid;
    } else {
      const authHeader = String(req.headers.authorization || "").trim();
      if (!authHeader.toLowerCase().startsWith("bearer ")) {
        recordFailure();
        return res.status(401).json({ error: "パスキーの権威検証には認証トークンが必要です" });
      }
      const bearerToken = authHeader.slice(7).trim();
      try {
        await verifyFirebaseIdToken(bearerToken, "wasechat-c6d1f");
        const authz = await verifyPasskeyAgainstFirestoreWithBearerToken({
          idToken: bearerToken,
          userId: trimmedUserId,
          credentialId: credential.id
        });
        publicKey = authz.authoritativePasskey.publicKey;
        algorithm = authz.authoritativePasskey.algorithm;
        pqPublicKey = authz.authoritativePasskey.pqPublicKey || undefined;
      } catch (lookupErr: any) {
        recordFailure();
        return res.status(401).json({ error: lookupErr?.message || "Firestore上のパスキー公開鍵検証に失敗しました" });
      }
    }

    if (!publicKey || typeof publicKey !== "string") {
      recordFailure();
      return res.status(401).json({ error: "公開鍵が未登録のため署名検証できません。ログイン後パスキーを再登録してください。" });
    }

    await verifyClientDataAndRp(
      credential?.response?.clientDataJSON,
      "webauthn.get",
      payload.challenge,
      payload.origin
    );

    const signatureVerified = await verifyWebAuthnAssertionSignature({
      publicKeySpkiB64: publicKey,
      algorithm: Number(algorithm ?? -7),
      authenticatorDataB64: credential?.response?.authenticatorData,
      clientDataJSONB64: credential?.response?.clientDataJSON,
      signatureB64: credential?.response?.signature,
      rpId: payload.rpId
    });
    if (!signatureVerified) {
      recordFailure();
      return res.status(401).json({ error: "パスキーの署名検証に失敗しました" });
    }

    let pqVerified = false;
    if (pqPublicKey && typeof pqPublicKey === "string" && typeof pqSignature === "string" && pqSignature.length > 0) {
      const pqMessage = `${payload.challenge}:${payload.origin}:${credential.id}`;
      pqVerified = verifyPqSignature(pqPublicKey, pqSignature, pqMessage);
      if (!pqVerified) {
        recordFailure();
        return res.status(401).json({ error: "耐量子署名(ML-DSA-65)の検証に失敗しました" });
      }
    }

    if (trimmedUserId) {
      passkeyUserFailures.delete(trimmedUserId);
    }

    let firebaseCustomToken: string | undefined;
    if (sa && customTokenTargetUid) {
      firebaseCustomToken = await createFirebaseCustomToken({
        sa,
        uid: customTokenTargetUid,
        claims: { passkeyAuth: true, waseId: trimmedUserId, pqVerified }
      });
    }

    return res.json({
      verified: true,
      signatureVerified: true,
      pqVerified,
      ...(firebaseCustomToken ? { firebaseCustomToken } : {}),
      provider: "wasechat-server-webauthn",
      credentialId: credential.id
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Passkey login verification failed" });
  }
});

// Fallback for API routes to always return JSON 404 instead of HTML
app.all("/api/*", (req, res) => {
  res.set('Cache-Control', 'private, max-age=0, s-maxage=0, no-cache, no-store');
  res.status(404).json({ error: "API route not found" });
});

const isFirebaseFunction = !!process.env.FIREBASE_CONFIG || !!process.env.FUNCTIONS_EMULATOR;

// Configure Vite or Static delivery (only run if NOT deployed as a function)
if (!isFirebaseFunction) {
  async function start() {
    if (process.env.NODE_ENV !== "production") {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
        },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), "dist");
      app.use(express.static(distPath));
      app.get("*", (req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
    });
  }

  start();
}

// Export the Express app as a Cloud Function
export const api = onRequest({ cors: false }, app);

