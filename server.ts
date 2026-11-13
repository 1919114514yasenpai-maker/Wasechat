import "dotenv/config";
import { onRequest } from "firebase-functions/v2/https";
import express from "express";
import path from "path";
import webpush from "web-push";
import {
  bytesToBase64Url,
  constantTimeEqual,
  extractAuthDataFromAttestation,
  parseAuthData,
  randomBase64Url,
  sha256,
  signChallengeToken,
  verifyChallengeToken,
  verifyClientDataAndRp,
  verifyWebAuthnAssertionSignature
} from "./src/lib/webauthnServer.ts";

const app = express();
const PORT = 3000;

app.use(express.json());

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

// Cloudflare Worker Proxy / Server-side FIDO2 WebAuthn Passkey Endpoints
const PASSKEY_HMAC_SECRET = process.env.PASSKEY_HMAC_SECRET || "wasechat-local-dev-passkey-secret";
const issuedChallengeNonces = new Map<string, number>();

async function proxyToCloudflarePasskey(endpointPath: string, method: string, body?: any) {
  const cfUrl = (process.env.CLOUDFLARE_PASSKEY_URL || "").trim().replace(/\/+$/, "");
  if (!cfUrl) return null;
  const resp = await fetch(`${cfUrl}${endpointPath}`, {
    method,
    headers: { "Content-Type": "application/json" },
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
    provider: "wasechat-server-webauthn",
    cloudflareConfigured: Boolean(process.env.CLOUDFLARE_PASSKEY_URL)
  });
});

app.post("/api/passkey/register/options", async (req: any, res: any) => {
  res.set("Cache-Control", "no-store");
  try {
    const proxied = await proxyToCloudflarePasskey("/register/options", "POST", req.body);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    const userId = String(req.body?.userId || "").trim();
    const userName = String(req.body?.userName || userId).trim();
    const origin = String(req.body?.origin || req.headers.origin || "");
    const rpId = String(req.body?.rpId || (origin ? new URL(origin).hostname : req.hostname));
    if (!userId) return res.status(400).json({ error: "userId is required" });

    const challenge = randomBase64Url(32);
    const nonce = randomBase64Url(16);
    const exp = Date.now() + 5 * 60 * 1000;
    issuedChallengeNonces.set(nonce, exp);
    const challengeToken = await signChallengeToken(
      { challenge, userId, rpId, origin, type: "register", exp, nonce },
      PASSKEY_HMAC_SECRET
    );

    return res.json({
      provider: "wasechat-server-webauthn",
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
    const proxied = await proxyToCloudflarePasskey("/register/verify", "POST", req.body);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    const { challengeToken, credential, origin: bodyOrigin, label } = req.body || {};
    const payload = await verifyChallengeToken(challengeToken, PASSKEY_HMAC_SECRET);
    if (payload.type !== "register") {
      return res.status(400).json({ error: "Invalid challenge type" });
    }
    if (!issuedChallengeNonces.has(payload.nonce)) {
      return res.status(400).json({ error: "Challenge already used or expired" });
    }
    issuedChallengeNonces.delete(payload.nonce);

    const expectedOrigin = String(bodyOrigin || payload.origin || req.headers.origin || "");
    await verifyClientDataAndRp(
      credential?.response?.clientDataJSON,
      "webauthn.create",
      payload.challenge,
      expectedOrigin
    );

    if (credential?.response?.attestationObject) {
      const authData = extractAuthDataFromAttestation(credential.response.attestationObject);
      if (authData) {
        const parsed = parseAuthData(authData);
        const expectedRpHash = await sha256(new TextEncoder().encode(payload.rpId));
        if (!constantTimeEqual(parsed.rpIdHash, expectedRpHash)) {
          return res.status(400).json({ error: "RP ID hash mismatch" });
        }
        if (!parsed.userPresent) {
          return res.status(400).json({ error: "User presence flag missing" });
        }
      }
    }

    return res.json({
      verified: true,
      provider: "wasechat-server-webauthn",
      passkey: {
        id: credential.id,
        userId: payload.userId,
        publicKey: credential?.response?.publicKey || "",
        algorithm: Number(credential?.response?.publicKeyAlgorithm ?? -7),
        createdAt: Date.now(),
        label: label || "FIDO2 パスキー (Cloudflare/WebAuthn)",
        issuer: "Wasechat FIDO2 WebAuthn"
      }
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Passkey registration verification failed" });
  }
});

app.post("/api/passkey/login/options", async (req: any, res: any) => {
  res.set("Cache-Control", "no-store");
  try {
    const proxied = await proxyToCloudflarePasskey("/login/options", "POST", req.body);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    const origin = String(req.body?.origin || req.headers.origin || "");
    const rpId = String(req.body?.rpId || (origin ? new URL(origin).hostname : req.hostname));
    const allowIds: string[] = Array.isArray(req.body?.allowIds) ? req.body.allowIds : [];

    const challenge = randomBase64Url(32);
    const nonce = randomBase64Url(16);
    const exp = Date.now() + 5 * 60 * 1000;
    issuedChallengeNonces.set(nonce, exp);
    const challengeToken = await signChallengeToken(
      { challenge, rpId, origin, type: "authenticate", exp, nonce },
      PASSKEY_HMAC_SECRET
    );

    return res.json({
      provider: "wasechat-server-webauthn",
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
    const proxied = await proxyToCloudflarePasskey("/login/verify", "POST", req.body);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    const { challengeToken, credential, publicKey, algorithm, origin: bodyOrigin } = req.body || {};
    const payload = await verifyChallengeToken(challengeToken, PASSKEY_HMAC_SECRET);
    if (payload.type !== "authenticate") {
      return res.status(400).json({ error: "Invalid challenge type" });
    }
    if (!issuedChallengeNonces.has(payload.nonce)) {
      return res.status(400).json({ error: "Challenge already used or expired" });
    }
    issuedChallengeNonces.delete(payload.nonce);

    const expectedOrigin = String(bodyOrigin || payload.origin || req.headers.origin || "");
    await verifyClientDataAndRp(
      credential?.response?.clientDataJSON,
      "webauthn.get",
      payload.challenge,
      expectedOrigin
    );

    let signatureVerified = false;
    if (publicKey) {
      signatureVerified = await verifyWebAuthnAssertionSignature({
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
    }

    return res.json({
      verified: true,
      signatureVerified,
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

