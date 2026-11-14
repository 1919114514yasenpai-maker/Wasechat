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
  validatePqPublicKey,
  validateSpkiPublicKey,
  verifyChallengeToken,
  verifyClientDataAndRp,
  verifyPasskeyAgainstFirestoreAndMintToken,
  verifyPqSignature,
  verifyWebAuthnAssertionSignature
} from "./src/lib/webauthnServer.ts";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "256kb" }));

// Security headers on API responses
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.path.startsWith("/api/passkey")) {
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  }
  next();
});

// Enable CORS so static external deployments (like the user's manual Firebase Hosting) can call our APIs
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Set up VAPID details for Web Push protocol
const vapidPublicKey = "BOi7de_aQMsZZHYMcE3igrejg7T7xovJsaTb7W22KbaqNxp8gpGkni5EeVVHRfAwCdoeAHGSux8wXjmydAkOo6k";
const vapidPrivateKey = "jFlrUA1mIoWTmCslWkQSEMiPj_Ry_zc-dqY6DHeRHrI";

webpush.setVapidDetails(
  "mailto:aimutsu0120@gmail.com",
  vapidPublicKey,
  vapidPrivateKey
);

// Explicitly serve sw.js with non-cacheable headers to avoid any browser or CDN caching
app.get("/sw.js", (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  const swPath = path.join(process.cwd(), process.env.NODE_ENV !== "production" ? "public/sw.js" : "dist/sw.js");
  res.sendFile(swPath);
});

// Stateless Web Push gateway
app.post("/api/send-push", async (req: any, res: any) => {
  res.set('Cache-Control', 'private, max-age=0, s-maxage=0, no-cache, no-store');
  const { subscription, title, body, delay } = req.body;

  console.log(`[PUSH GATEWAY] Received request. Delay: ${delay || 0}ms, Title: "${title}", Body: "${body}"`);
  console.log(`[PUSH GATEWAY] Subscription Endpoint:`, subscription?.endpoint);

  if (!subscription) {
    console.error("[PUSH GATEWAY] Error: Subscription payload is missing.");
    return res.status(400).json({ error: "Subscription payload is required" });
  }

  const payload = JSON.stringify({
    title: title || "Wasechat",
    body: body || "新着メッセージがあります"
  });

  // Configure explicit APNs headers for immediate high-priority delivery on iOS/iPadOS PWA Web Push.
  // Without these headers, Apple push servers may drop or heavily delay notifications when the device is locked or asleep.
  const pushOptions = {
    headers: {
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": "0"
    }
  };

  // If a delay is requested (e.g. for testing background notifications), handle it asynchronously.
  // Note: In Cloud Functions, we MUST keep the request open to keep the execution environment alive.
  if (delay && typeof delay === 'number' && delay > 0) {
    console.log(`[PUSH GATEWAY] Waiting for delay of ${delay}ms before sending...`);
    await new Promise(resolve => setTimeout(resolve, delay));
    try {
      console.log("[PUSH GATEWAY] Sending delayed Web Push notification...");
      await webpush.sendNotification(subscription, payload, pushOptions);
      console.log("[PUSH GATEWAY] Delayed Web Push sent successfully!");
      return res.json({ success: true, status: "scheduled" });
    } catch (error: any) {
      console.error("[PUSH GATEWAY] Delayed Web Push sending error:", error);
      if (error.statusCode === 410 || error.statusCode === 404) {
        return res.status(410).json({ error: "Subscription has expired or is invalid", gone: true });
      }
      return res.status(500).json({ error: error.message });
    }
  }

  try {
    console.log("[PUSH GATEWAY] Sending immediate Web Push notification...");
    await webpush.sendNotification(subscription, payload, pushOptions);
    console.log("[PUSH GATEWAY] Immediate Web Push sent successfully!");
    return res.json({ success: true });
  } catch (error: any) {
    console.error("[PUSH GATEWAY] Web Push sending error:", error);
    // If subscription is expired or inactive (e.g. user uninstalled PWA), return specific status so client can clean up
    if (error.statusCode === 410 || error.statusCode === 404) {
      return res.status(410).json({ error: "Subscription has expired or is invalid", gone: true });
    }
    return res.status(500).json({ error: error.message });
  }
});

// Cloudflare Worker Proxy / Hardened Server-side FIDO2 WebAuthn Passkey Endpoints
const PASSKEY_HMAC_SECRET = process.env.PASSKEY_HMAC_SECRET || "wasechat-local-dev-passkey-secret";
const PASSKEY_CHALLENGE_TTL_MS = 2 * 60 * 1000;
const issuedChallengeNonces = new Map<string, number>();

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
    if (reqOrigin && !isAllowedWebAuthnOrigin(reqOrigin)) {
      return res.status(403).json({ error: "許可されていないオリジンです" });
    }
    const rpId = reqOrigin ? new URL(reqOrigin).hostname : req.hostname;
    if (req.body?.rpId && String(req.body.rpId) !== rpId) {
      return res.status(400).json({ error: "RP ID がオリジンと一致しません" });
    }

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
        authenticatorAttachment: "platform",
        userVerification: "preferred",
        residentKey: "preferred"
      },
      timeout: 60000,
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
        label: String(label || (validatedPqKey ? "耐量子PQC + FIDO2 パスキー" : "FIDO2 パスキー")).slice(0, 64),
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

    if (reqOrigin && !isAllowedWebAuthnOrigin(reqOrigin)) {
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
      timeout: 60000,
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
    let { publicKey, algorithm, pqPublicKey } = req.body || {};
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

    const sa = parseFirebaseServiceAccount(process.env as any);
    let customTokenTargetUid = "";
    if (sa && typeof userId === "string" && userId.trim()) {
      const authz = await verifyPasskeyAgainstFirestoreAndMintToken({
        sa,
        userId: userId.trim(),
        credentialId: credential.id,
        pqVerified: false
      });
      publicKey = authz.authoritativePasskey.publicKey;
      algorithm = authz.authoritativePasskey.algorithm ?? algorithm;
      pqPublicKey = authz.authoritativePasskey.pqPublicKey || undefined;
      customTokenTargetUid = authz.targetUid;
    }

    if (!publicKey || typeof publicKey !== "string") {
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
      return res.status(401).json({ error: "パスキーの署名検証に失敗しました" });
    }

    let pqVerified = false;
    if (pqPublicKey && typeof pqPublicKey === "string") {
      if (!pqSignature || typeof pqSignature !== "string") {
        return res.status(401).json({ error: "耐量子署名(ML-DSA-65)が送信されていません。再登録したパスキーをご使用ください。" });
      }
      const pqMessage = `${payload.challenge}:${payload.origin}:${credential.id}`;
      pqVerified = verifyPqSignature(pqPublicKey, pqSignature, pqMessage);
      if (!pqVerified) {
        return res.status(401).json({ error: "耐量子署名(ML-DSA-65)の検証に失敗しました" });
      }
    }

    let firebaseCustomToken: string | undefined;
    if (sa && customTokenTargetUid) {
      firebaseCustomToken = await createFirebaseCustomToken({
        sa,
        uid: customTokenTargetUid,
        claims: { passkeyAuth: true, waseId: String(userId).trim(), pqVerified }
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
        server: { middlewareMode: true },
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
export const api = onRequest({ cors: true }, app);

