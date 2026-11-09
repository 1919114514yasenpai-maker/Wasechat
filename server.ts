import "dotenv/config";
import { onRequest } from "firebase-functions/v2/https";
import express from "express";
import path from "path";
import webpush from "web-push";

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

