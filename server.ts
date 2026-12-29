import "dotenv/config";
import compression from "compression";
import express from "express";
import fs from "fs";
import path from "path";
import webpush from "web-push";
import {
  bytesToBase64Url,
  constantTimeEqual,
  createFirebaseCustomToken,
  extractAuthDataFromAttestation,
  fetchFirestorePublicDoc,
  fetchFirestorePublicDocWithToken,
  getGoogleDatastoreAccessToken,
  isAllowedWebAuthnOrigin,
  isValidBase64Url,
  listFirestorePublicCollectionPage,
  parseAuthData,
  parseFirebaseServiceAccount,
  patchFirestorePublicDoc,
  queryFirestorePublicCollection,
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
  verifyPqSignature,
  verifyWebAuthnAssertionSignature
} from "./src/lib/security/webauthnServer.ts";
import { handleEconomyAction } from "./cloudflare-worker-economy/src/economy.ts";
import { handleSealedSend } from "./cloudflare-worker/src/sealed.ts";
import {
  buildAuthoritativePushContent,
  extractPushMentionTargets,
  extractPushSubscriptionObjectsFromUserDoc,
  extractRegisteredEndpointsFromUserDoc,
  isSafePushEndpoint,
  isTargetMutedForRoom,
  isVerifiedDmPushPair,
  mergePublicAndPrivateUserDoc,
  removeExpiredEndpointsFromPushSubscriptionData,
  SAFE_WASE_ID_REGEX,
  sanitizePushRoomId,
  sanitizePushUrl,
  userDocMatchesUid
} from "./src/lib/security/pushValidation.ts";
import {
  buildBlogOgpSvg,
  escapeHtml,
  normalizeOgpTheme,
  sanitizePlainText
} from "./src/lib/social/blogExportAndOgp.ts";
import { buildProfileCardSvg } from "./src/lib/social/profileCardExport.ts";

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(compression({ threshold: 1024 }));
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

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (req.path.startsWith("/api/")) {
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  }
  next();
});

app.use((req, res, next) => {
  const origin = String(req.headers.origin || "").trim();
  if (origin) {
    res.setHeader("Vary", "Origin");
    if (isTrustedServerOrigin(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Firebase-AppCheck, X-Video-Filename, X-Video-Visibility, X-Video-Room-Id, X-Video-Peer-Id, X-Video-Participant-Uids, Range"
      );
      res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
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

const apiRateLimits = new Map<string, { count: number; resetAt: number }>();
function checkApiRateLimit(req: any, bucket: string, maxReq: number, windowMs = 60_000): boolean {
  const now = Date.now();
  if (apiRateLimits.size > 4000) {
    for (const [k, v] of apiRateLimits.entries()) {
      if (now > v.resetAt) apiRateLimits.delete(k);
    }
    if (apiRateLimits.size > 8000) {
      let toDrop = apiRateLimits.size - 8000;
      for (const k of apiRateLimits.keys()) {
        if (toDrop-- <= 0) break;
        apiRateLimits.delete(k);
      }
    }
  }
  const ip = String(req.ip || req.socket?.remoteAddress || "unknown").trim();
  const key = `${bucket}:${ip}`;
  const cur = apiRateLimits.get(key);
  if (!cur || now > cur.resetAt) {
    apiRateLimits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= maxReq) return false;
  cur.count += 1;
  return true;
}

const vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || "").trim();
const vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
let webPushConfigured = false;
const vapidSubject = (process.env.VAPID_SUBJECT || "mailto:admin@wasechat.example").trim();
if (vapidPublicKey && vapidPrivateKey) {
  try {
    webpush.setVapidDetails(
      vapidSubject,
      vapidPublicKey,
      vapidPrivateKey
    );
    webPushConfigured = true;
  } catch (e) {
    console.warn("[PUSH GATEWAY] Invalid VAPID config:", (e as Error).message);
  }
}

app.get("/api/vapid-config", (_req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json({ publicKey: vapidPublicKey, configured: webPushConfigured });
});

app.get("/sw.js", (_req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  const swPath = path.join(process.cwd(), process.env.NODE_ENV !== "production" ? "public/sw.js" : "dist/sw.js");
  res.sendFile(swPath);
});

app.get(["/terms", "/terms/"], (_req, res) => {
  const filePath = path.join(process.cwd(), process.env.NODE_ENV !== "production" ? "public/terms.html" : "dist/terms.html");
  res.sendFile(filePath);
});

app.get(["/privacy", "/privacy/"], (_req, res) => {
  const filePath = path.join(process.cwd(), process.env.NODE_ENV !== "production" ? "public/privacy.html" : "dist/privacy.html");
  res.sendFile(filePath);
});

function resolvePublicBaseUrl(req: any): string {
  const envAppUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envAppUrl) {
    try {
      const u = new URL(envAppUrl);
      if (u.protocol === "https:" || u.protocol === "http:") {
        return u.origin;
      }
    } catch {}
  }
  const protoRaw = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim().toLowerCase();
  const proto = protoRaw === "http" ? "http" : "https";
  const hostRaw = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const safeHost = /^[a-zA-Z0-9.:-]+$/.test(hostRaw) ? hostRaw : "localhost:3000";
  return `${proto}://${safeHost}`;
}

app.get("/api/ogp/blog", (req: any, res: any) => {
  if (!checkApiRateLimit(req, "ogp-blog", 120)) {
    return res.status(429).type("text/plain").send("Too many requests");
  }
  const title = sanitizePlainText(String(req.query?.title || "Wasechat Blog"), 90) || "Wasechat Blog";
  const author = sanitizePlainText(String(req.query?.author || "anonymous"), 40).replace(/^@+/, "") || "anonymous";
  const coauthorsRaw = sanitizePlainText(String(req.query?.coauthors || ""), 180);
  const coauthorNames = coauthorsRaw
    ? coauthorsRaw.split(",").map((s) => s.trim().replace(/^@+/, "")).filter(Boolean).slice(0, 6)
    : [];
  const category = sanitizePlainText(String(req.query?.category || ""), 36);
  const challengeTag = sanitizePlainText(String(req.query?.tag || ""), 32).replace(/^#+/, "");
  const dateParam = sanitizePlainText(String(req.query?.date || ""), 20);
  const excerpt = sanitizePlainText(String(req.query?.excerpt || ""), 120);
  const theme = normalizeOgpTheme(req.query?.theme);

  let ts = Date.now();
  if (/^\d{4}\.\d{2}\.\d{2}$/.test(dateParam)) {
    const parsed = Date.parse(dateParam.replace(/\./g, "-") + "T00:00:00Z");
    if (Number.isFinite(parsed)) ts = parsed;
  }

  const svg = buildBlogOgpSvg({
    title,
    u: author,
    authorName: author,
    coauthorNames,
    listName: category || null,
    challengeTag: challengeTag || null,
    content: excerpt,
    time: ts,
    theme,
  });

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
  return res.status(200).send(svg);
});

app.get("/share/blog", (req: any, res: any) => {
  if (!checkApiRateLimit(req, "share-blog", 120)) {
    return res.status(429).type("text/plain").send("Too many requests");
  }
  const baseUrl = resolvePublicBaseUrl(req);
  const id = sanitizePlainText(String(req.query?.id || ""), 80).replace(/[^a-zA-Z0-9_-]/g, "");
  const title = sanitizePlainText(String(req.query?.title || "Wasechat Blog"), 90) || "Wasechat Blog";
  const author = sanitizePlainText(String(req.query?.author || "anonymous"), 40).replace(/^@+/, "") || "anonymous";
  const coauthorsRaw = sanitizePlainText(String(req.query?.coauthors || ""), 180);
  const coauthors = coauthorsRaw
    ? coauthorsRaw.split(",").map((s) => s.trim().replace(/^@+/, "")).filter(Boolean).slice(0, 6)
    : [];
  const category = sanitizePlainText(String(req.query?.category || ""), 36);
  const tag = sanitizePlainText(String(req.query?.tag || ""), 32).replace(/^#+/, "");
  const dateParam = sanitizePlainText(String(req.query?.date || ""), 20);
  const excerpt = sanitizePlainText(String(req.query?.excerpt || ""), 150) || `${title} — @${author}`;
  const theme = normalizeOgpTheme(req.query?.theme);

  const imgParams = new URLSearchParams();
  if (id) imgParams.set("id", id);
  imgParams.set("title", title);
  imgParams.set("author", author);
  if (coauthors.length > 0) imgParams.set("coauthors", coauthors.join(","));
  if (category) imgParams.set("category", category);
  if (tag) imgParams.set("tag", tag);
  if (dateParam) imgParams.set("date", dateParam);
  if (excerpt) imgParams.set("excerpt", excerpt.slice(0, 110));
  imgParams.set("theme", theme);

  const ogImageUrl = `${baseUrl}/api/ogp/blog?${imgParams.toString()}`;
  const shareUrl = `${baseUrl}/share/blog?${imgParams.toString()}`;
  const appTargetUrl = id ? `${baseUrl}/?blog=${encodeURIComponent(id)}` : `${baseUrl}/`;
  const authorListText = [`@${author}`, ...coauthors.map((c) => `@${c}`)].join(", ");
  const fullTitle = `${title} | Wasechat Blog`;
  const description = excerpt.slice(0, 160);

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    image: ogImageUrl,
    url: shareUrl,
    author: [`@${author}`, ...coauthors.map((c) => `@${c}`)].map((name) => ({
      "@type": "Person",
      name,
    })),
    ...(category ? { articleSection: category } : {}),
    publisher: { "@type": "Organization", name: "Wasechat" },
  }).replace(/</g, "\\u003c");

  const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(shareUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="Wasechat Blog" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(shareUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:type" content="image/svg+xml" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
  <script type="application/ld+json">${jsonLd}</script>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Noto Sans JP",sans-serif;background:#0b1120;color:#f8fafc;}
    .card{max-width:720px;width:100%;background:#13162b;border:1px solid rgba(167,139,250,.28);border-radius:24px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.4);}
    .preview{display:block;width:100%;height:auto;border-bottom:1px solid rgba(148,163,184,.18);}
    .body{padding:24px;}
    .meta{font-size:13px;color:#94a3b8;margin-bottom:8px;}
    h1{font-size:22px;line-height:1.35;margin:0 0 12px;}
    p{font-size:14px;line-height:1.7;color:#cbd5e1;margin:0 0 20px;}
    .btn{display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:12px;}
  </style>
</head>
<body>
  <main class="card">
    <img class="preview" src="${escapeHtml(ogImageUrl)}" alt="${escapeHtml(title)}" width="1200" height="630" />
    <div class="body">
      <div class="meta">${escapeHtml(authorListText)}${category ? ` · ${escapeHtml(category)}` : ""}${dateParam ? ` · ${escapeHtml(dateParam)}` : ""}</div>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(description)}</p>
      <a class="btn" href="${escapeHtml(appTargetUrl)}">Wasechatで記事を開く</a>
    </div>
  </main>
</body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'");
  return res.status(200).send(html);
});

function parseSafeQueryCount(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(99_999_999, Math.floor(n));
}

app.get("/api/ogp/profile", (req: any, res: any) => {
  if (!checkApiRateLimit(req, "ogp-profile", 120)) {
    return res.status(429).type("text/plain").send("Too many requests");
  }
  const id = sanitizePlainText(String(req.query?.id || "user"), 40).replace(/[^a-zA-Z0-9_.-]/g, "") || "user";
  const displayName = sanitizePlainText(String(req.query?.name || id), 48) || id;
  const statusMsg = sanitizePlainText(String(req.query?.bio || ""), 120);
  const badgesRaw = sanitizePlainText(String(req.query?.badges || ""), 140);
  const badges = badgesRaw
    ? badgesRaw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4)
    : [];
  const theme = normalizeOgpTheme(req.query?.theme);

  const svg = buildProfileCardSvg({
    id,
    displayName,
    statusMsg,
    badges,
    coins: parseSafeQueryCount(req.query?.coins),
    ownedItemsCount: parseSafeQueryCount(req.query?.items),
    cheerTotal: parseSafeQueryCount(req.query?.cheers),
    blogCount: parseSafeQueryCount(req.query?.blogs),
    tweetCount: parseSafeQueryCount(req.query?.tweets),
    followersCount: parseSafeQueryCount(req.query?.followers),
    theme,
  });

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
  return res.status(200).send(svg);
});

app.get("/share/profile", (req: any, res: any) => {
  if (!checkApiRateLimit(req, "share-profile", 120)) {
    return res.status(429).type("text/plain").send("Too many requests");
  }
  const baseUrl = resolvePublicBaseUrl(req);
  const id = sanitizePlainText(String(req.query?.id || "user"), 40).replace(/[^a-zA-Z0-9_.-]/g, "") || "user";
  const displayName = sanitizePlainText(String(req.query?.name || id), 48) || id;
  const statusMsg = sanitizePlainText(String(req.query?.bio || ""), 120);
  const badgesRaw = sanitizePlainText(String(req.query?.badges || ""), 140);
  const badges = badgesRaw
    ? badgesRaw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4)
    : [];
  const coins = parseSafeQueryCount(req.query?.coins);
  const items = parseSafeQueryCount(req.query?.items);
  const cheers = parseSafeQueryCount(req.query?.cheers);
  const blogs = parseSafeQueryCount(req.query?.blogs);
  const tweets = parseSafeQueryCount(req.query?.tweets);
  const followers = parseSafeQueryCount(req.query?.followers);
  const theme = normalizeOgpTheme(req.query?.theme);

  const imgParams = new URLSearchParams();
  imgParams.set("id", id);
  if (displayName !== id) imgParams.set("name", displayName);
  if (statusMsg) imgParams.set("bio", statusMsg.slice(0, 100));
  if (badges.length > 0) imgParams.set("badges", badges.join(","));
  if (coins > 0) imgParams.set("coins", String(coins));
  if (items > 0) imgParams.set("items", String(items));
  if (cheers > 0) imgParams.set("cheers", String(cheers));
  if (blogs > 0) imgParams.set("blogs", String(blogs));
  if (tweets > 0) imgParams.set("tweets", String(tweets));
  if (followers > 0) imgParams.set("followers", String(followers));
  imgParams.set("theme", theme);

  const ogImageUrl = `${baseUrl}/api/ogp/profile?${imgParams.toString()}`;
  const shareUrl = `${baseUrl}/share/profile?${imgParams.toString()}`;
  const appTargetUrl = `${baseUrl}/?profile=${encodeURIComponent(id)}`;
  const fullTitle = `${displayName} (@${id}) | Wasechat`;
  const summaryStats = `公開ブログ ${blogs}記事 · コイン ${coins.toLocaleString("ja-JP")}WC · 応援獲得 ${cheers.toLocaleString("ja-JP")}WC · フォロワー ${followers}人`;
  const description = (statusMsg ? `${statusMsg} / ${summaryStats}` : summaryStats).slice(0, 160);

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Person",
    name: displayName,
    alternateName: `@${id}`,
    description,
    image: ogImageUrl,
    url: shareUrl,
  }).replace(/</g, "\\u003c");

  const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(shareUrl)}" />
  <meta property="og:type" content="profile" />
  <meta property="og:site_name" content="Wasechat" />
  <meta property="og:title" content="${escapeHtml(fullTitle)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(shareUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:type" content="image/svg+xml" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(fullTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
  <script type="application/ld+json">${jsonLd}</script>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Noto Sans JP",sans-serif;background:#0b1120;color:#f8fafc;}
    .card{max-width:720px;width:100%;background:#13162b;border:1px solid rgba(167,139,250,.28);border-radius:24px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.4);}
    .preview{display:block;width:100%;height:auto;border-bottom:1px solid rgba(148,163,184,.18);}
    .body{padding:24px;}
    .meta{font-size:13px;color:#a78bfa;font-weight:700;margin-bottom:6px;}
    h1{font-size:22px;line-height:1.35;margin:0 0 10px;}
    p{font-size:14px;line-height:1.7;color:#cbd5e1;margin:0 0 20px;}
    .btn{display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:12px;}
  </style>
</head>
<body>
  <main class="card">
    <img class="preview" src="${escapeHtml(ogImageUrl)}" alt="${escapeHtml(fullTitle)}" width="1200" height="630" />
    <div class="body">
      <div class="meta">@${escapeHtml(id)}${badges.length > 0 ? ` · ${escapeHtml(badges.join(" / "))}` : ""}</div>
      <h1>${escapeHtml(displayName)}</h1>
      <p>${escapeHtml(description)}</p>
      <a class="btn" href="${escapeHtml(appTargetUrl)}">Wasechatでプロフィールを見る</a>
    </div>
  </main>
</body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'");
  return res.status(200).send(html);
});

app.post("/api/send-push", async (req: any, res: any) => {
  res.set("Cache-Control", "private, max-age=0, s-maxage=0, no-cache, no-store");
  if (!checkApiRateLimit(req, "push", 20)) {
    return res.status(429).json({ error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" });
  }
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return res.status(401).json({ error: "Push送信にはFirebase認証トークンが必要です" });
  }
  const idToken = authHeader.slice(7).trim();
  let decodedToken: { uid: string; email?: string };
  try {
    decodedToken = await verifyFirebaseIdToken(idToken, "wasechat-c6d1f");
  } catch (authErr: any) {
    console.warn("[PUSH] Token verification failed:", authErr?.message);
    return res.status(401).json({ error: "認証トークンが無効です" });
  }
  if (!webPushConfigured) {
    return res.status(503).json({ error: "Web Pushサーバーキー(VAPID_PRIVATE_KEY)が未設定です" });
  }

  const { subscription, title, body, delay, tag, url, roomId, targetUserId, senderUserId, messageId } = req.body || {};
  const hasExplicitSub = subscription !== undefined && subscription !== null;
  if (hasExplicitSub && (typeof subscription !== "object" || !isSafePushEndpoint(subscription.endpoint))) {
    return res.status(400).json({ error: "許可されていない、または不正なPushサブスクリプションエンドポイントです" });
  }

  const cleanTargetId = typeof targetUserId === "string" ? targetUserId.trim() : "";
  if (!SAFE_WASE_ID_REGEX.test(cleanTargetId)) {
    return res.status(400).json({ error: "Push送信には有効なtargetUserIdが必要です" });
  }

  const safeRoomId = sanitizePushRoomId(roomId);
  if (safeRoomId === null) {
    return res.status(400).json({ error: "不正なroomId形式です" });
  }

  const safeUrl = sanitizePushUrl(url);
  if (safeUrl === null) {
    return res.status(400).json({ error: "許可されていない通知遷移先URLです（アプリ内相対パスのみ許可）" });
  }

  const appCheckHeader = typeof req.headers["x-firebase-appcheck"] === "string"
    ? req.headers["x-firebase-appcheck"].trim()
    : "";
  const sa = parseFirebaseServiceAccount(process.env as any);
  const readPublicDoc = (col: string, id: string) =>
    sa
      ? fetchFirestorePublicDoc(sa, col, id)
      : fetchFirestorePublicDocWithToken("wasechat-c6d1f", idToken, col, id, appCheckHeader);

  let targetPublicDoc: Record<string, any> | null = null;
  try {
    targetPublicDoc = await readPublicDoc("users", cleanTargetId);
  } catch (err: any) {
    console.warn("[PUSH] Target user lookup failed:", err?.message);
    return res.status(403).json({ error: "宛先ユーザー情報の検証に失敗しました" });
  }
  if (!targetPublicDoc) {
    return res.status(404).json({ error: "宛先ユーザーが見つかりません" });
  }

  const isSelfPush = userDocMatchesUid(targetPublicDoc, decodedToken.uid);
  if (!hasExplicitSub && !sa && !isSelfPush) {
    return res.status(503).json({
      error: "他ユーザー宛てPush配信のサーバー側参照設定 (FIREBASE_SERVICE_ACCOUNT_JSON) が未設定です"
    });
  }

  const targetPrivateDoc = await readPublicDoc("users_private", cleanTargetId).catch(() => null);
  const mergedTargetDoc = mergePublicAndPrivateUserDoc(targetPublicDoc, targetPrivateDoc) || targetPublicDoc;

  if (safeRoomId && isTargetMutedForRoom(mergedTargetDoc, safeRoomId)) {
    return res.status(403).json({ error: "対象ユーザーはこのルームの通知をミュートしています" });
  }

  const registeredEndpoints = extractRegisteredEndpointsFromUserDoc(mergedTargetDoc);
  const registeredSubs = extractPushSubscriptionObjectsFromUserDoc(mergedTargetDoc);
  if (hasExplicitSub && !registeredEndpoints.has(subscription.endpoint)) {
    return res.status(403).json({ error: "指定されたPush購読先は対象ユーザーの登録済み端末と一致しません" });
  }

  const deliverySubs = hasExplicitSub ? [subscription] : registeredSubs;
  if (deliverySubs.length === 0) {
    return res.status(404).json({ error: "対象ユーザーのPush購読先が登録されていません", noSubscription: true });
  }

  let serverPushOverride: {
    title: string;
    body: string;
    tag: string;
    url: string;
    cipherText?: string;
    senderLabel?: string;
    isEncrypted?: boolean;
    isSticker?: boolean;
    isPrivateRoom?: boolean;
  } | null = null;
  if (!isSelfPush) {
    const cleanSenderId = typeof senderUserId === "string" ? senderUserId.trim() : "";
    const cleanMessageId = typeof messageId === "string" ? messageId.trim() : "";
    if (!SAFE_WASE_ID_REGEX.test(cleanSenderId) || !safeRoomId || !/^msg_[a-zA-Z0-9_\-]{1,120}$/.test(cleanMessageId)) {
      return res.status(403).json({ error: "他ユーザー宛てPushには有効な送信者・ルーム・メッセージIDの検証が必要です" });
    }

    const [senderDoc, senderBanDoc, msgDoc] = await Promise.all([
      readPublicDoc("users", cleanSenderId).catch(() => null),
      readPublicDoc("bans", cleanSenderId).catch(() => null),
      readPublicDoc("messages", cleanMessageId).catch(() => null)
    ]);
    if (!senderDoc || !userDocMatchesUid(senderDoc, decodedToken.uid)) {
      return res.status(403).json({ error: "送信者ユーザーIDの所有権を検証できませんでした" });
    }
    if (senderBanDoc?.banned === true) {
      return res.status(403).json({ error: "利用制限中のアカウントからはPush送信できません" });
    }
    if (!msgDoc || msgDoc.u !== cleanSenderId || msgDoc.roomId !== safeRoomId) {
      return res.status(403).json({ error: "メッセージの存在・送信者・ルーム整合性を検証できませんでした" });
    }
    if (typeof msgDoc.time !== "number" || Math.abs(Date.now() - msgDoc.time) > 5 * 60 * 1000) {
      return res.status(403).json({ error: "古いメッセージに対するPush送信は許可されていません" });
    }

    let resolvedRoomName: string | undefined;
    if (safeRoomId.startsWith("dm_")) {
      const isDmMatch = isVerifiedDmPushPair({
        roomId: safeRoomId,
        senderId: cleanSenderId,
        targetId: cleanTargetId,
        msgDoc,
        senderDoc,
        targetDoc: targetPublicDoc
      });
      if (!isDmMatch) {
        return res.status(403).json({ error: "対象ユーザーはこのDMの参加者ではありません" });
      }
    } else if (safeRoomId.startsWith("pri_")) {
      const priRoomDoc = await readPublicDoc("rooms", safeRoomId).catch(() => null);
      const members = Array.isArray(priRoomDoc?.members) ? priRoomDoc.members : [];
      const memberUids = Array.isArray(priRoomDoc?.memberUids) ? priRoomDoc.memberUids : [];
      const creator = typeof priRoomDoc?.creator === "string" ? priRoomDoc.creator : "";
      const senderAuthorized =
        members.includes(cleanSenderId) ||
        creator === cleanSenderId ||
        memberUids.some((uid: unknown) => typeof uid === "string" && userDocMatchesUid(senderDoc, uid));
      const targetAuthorized =
        members.includes(cleanTargetId) ||
        creator === cleanTargetId ||
        memberUids.some((uid: unknown) => typeof uid === "string" && userDocMatchesUid(targetPublicDoc, uid));
      if (!priRoomDoc || !senderAuthorized || !targetAuthorized) {
        return res.status(403).json({ error: "送信者または受信者がプライベートルームのメンバーではありません" });
      }
      if (typeof priRoomDoc?.name === "string" && priRoomDoc.name.trim()) {
        resolvedRoomName = priRoomDoc.name.trim();
      }
    } else {
      const mentioned = extractPushMentionTargets(msgDoc.t);
      if (!mentioned.has(cleanTargetId)) {
        return res.status(403).json({ error: "公開ルームの通知はメンション対象ユーザーのみ許可されています" });
      }
    }

    serverPushOverride = buildAuthoritativePushContent({
      roomId: safeRoomId,
      senderId: cleanSenderId,
      messageId: cleanMessageId,
      msgDoc,
      roomName: resolvedRoomName
    });
  }

  const safeTitle = serverPushOverride
    ? serverPushOverride.title
    : stripControlChars(title || "Wasechat", 100) || "Wasechat";
  const safeBody = serverPushOverride
    ? serverPushOverride.body
    : stripControlChars(body || "新着メッセージがあります", 500) || "新着メッセージがあります";
  const safeTag = serverPushOverride
    ? serverPushOverride.tag
    : typeof tag === "string" ? stripControlChars(tag, 120) : "";
  const finalUrl = serverPushOverride ? serverPushOverride.url : safeUrl;
  const boundedDelay = typeof delay === "number" && Number.isFinite(delay) && delay > 0 ? Math.min(delay, 5000) : 0;

  const payload = JSON.stringify({
    title: safeTitle,
    body: safeBody,
    ...(safeTag ? { tag: safeTag } : {}),
    ...(safeRoomId ? { roomId: safeRoomId } : {}),
    ...(serverPushOverride?.cipherText
      ? {
          cipherText: serverPushOverride.cipherText,
          senderLabel: serverPushOverride.senderLabel,
          isEncrypted: true,
          isSticker: serverPushOverride.isSticker === true,
          isPrivateRoom: serverPushOverride.isPrivateRoom === true
        }
      : {}),
    url: finalUrl
  });

  const pushOptions = {
    headers: {
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": "0"
    }
  };

  if (boundedDelay > 0) {
    await new Promise(resolve => setTimeout(resolve, boundedDelay));
  }

  const results = await Promise.allSettled(
    deliverySubs.map((sub) => webpush.sendNotification(sub, payload, pushOptions))
  );
  let sentCount = 0;
  const expiredEndpoints = new Set<string>();
  results.forEach((result, idx) => {
    if (result.status === "fulfilled") {
      sentCount += 1;
    } else {
      const statusCode = (result.reason as any)?.statusCode;
      if (statusCode === 410 || statusCode === 404) {
        expiredEndpoints.add(deliverySubs[idx].endpoint);
      }
    }
  });

  if (expiredEndpoints.size > 0 && sa && targetPrivateDoc?.pushSubscription) {
    const prunedSub = removeExpiredEndpointsFromPushSubscriptionData(
      targetPrivateDoc.pushSubscription,
      expiredEndpoints
    );
    await patchFirestorePublicDoc({
      sa,
      collectionName: "users_private",
      docId: cleanTargetId,
      fields: {
        id: cleanTargetId,
        pushSubscription: prunedSub,
        updatedAt: Date.now()
      }
    }).catch(() => {});
  }

  if (sentCount > 0) {
    return res.json({
      success: true,
      sentCount,
      totalTargets: deliverySubs.length,
      expiredCount: expiredEndpoints.size,
      ...(boundedDelay > 0 ? { status: "scheduled" } : {})
    });
  }
  if (expiredEndpoints.size === deliverySubs.length) {
    return res.status(410).json({ error: "Subscription has expired or is invalid", gone: true });
  }
  return res.status(500).json({ error: "Push notification failed" });
});

const PASSKEY_HMAC_SECRET_RAW = process.env.PASSKEY_HMAC_SECRET;
const PASSKEY_SECRET_CONFIGURED = Boolean(PASSKEY_HMAC_SECRET_RAW && PASSKEY_HMAC_SECRET_RAW.length >= 16);
const PASSKEY_HMAC_SECRET = PASSKEY_SECRET_CONFIGURED ? (PASSKEY_HMAC_SECRET_RAW as string) : randomBase64Url(32);
const PASSKEY_CHALLENGE_TTL_MS = 2 * 60 * 1000;
const issuedChallengeNonces = new Map<string, number>();
const passkeyUserFailures = new Map<string, { count: number; lockedUntil: number }>();

app.use("/api/passkey", (req: any, res: any, next: any) => {
  if (!PASSKEY_SECRET_CONFIGURED && !String(req.path || "").endsWith("/health")) {
    console.error("[PASSKEY] PASSKEY_HMAC_SECRET is missing or shorter than 16 characters; passkey endpoints are disabled");
    return res.status(503).json({ error: "サーバー設定エラー: PASSKEY_HMAC_SECRET が未設定です" });
  }
  if (!checkApiRateLimit(req, "passkey", 30)) {
    return res.status(429).json({ error: "パスキーAPIのレート制限に達しました。1分後に再試行してください。" });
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
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000)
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
    if (!reqOrigin || !isTrustedServerOrigin(reqOrigin)) {
      return res.status(403).json({ error: "許可されていないオリジンです" });
    }
    const rpId = new URL(reqOrigin).hostname;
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
    console.warn("[PASSKEY] register/options failed:", err?.message);
    return res.status(400).json({ error: "パスキー登録オプションの発行に失敗しました" });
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
    if (!payload.origin || !isTrustedServerOrigin(payload.origin)) {
      return res.status(403).json({ error: "許可されていないオリジンです" });
    }
    if (reqOrigin && reqOrigin !== payload.origin) {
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

    if (!credential?.response?.attestationObject) {
      return res.status(400).json({ error: "Attestationデータが必要です" });
    }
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
    console.warn("[PASSKEY] register/verify failed:", err?.message);
    return res.status(400).json({ error: "パスキー登録の検証に失敗しました" });
  }
});

app.post("/api/passkey/login/options", async (req: any, res: any) => {
  res.set("Cache-Control", "no-store");
  try {
    const reqOrigin = String(req.headers.origin || req.body?.origin || "").trim();
    const proxied = await proxyToCloudflarePasskey("/login/options", "POST", req.body, reqOrigin);
    if (proxied) return res.status(proxied.status).json(proxied.data);

    if (!reqOrigin || !isTrustedServerOrigin(reqOrigin)) {
      return res.status(403).json({ error: "許可されていないオリジンです" });
    }
    const rpId = new URL(reqOrigin).hostname;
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
    console.warn("[PASSKEY] login/options failed:", err?.message);
    return res.status(400).json({ error: "パスキーログインオプションの発行に失敗しました" });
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
    if (!payload.origin || !isTrustedServerOrigin(payload.origin)) {
      return res.status(403).json({ error: "許可されていないオリジンです" });
    }
    if (reqOrigin && reqOrigin !== payload.origin) {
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
    if (!sa) {
      return res.status(503).json({ error: "パスキー検証基盤が未設定のためログインできません。" });
    }
    let customTokenTargetUid = "";
    if (!trimmedUserId) {
      recordFailure();
      return res.status(401).json({ error: "パスキーの本人検証にはユーザーIDが必要です" });
    }
    const authz = await verifyPasskeyAgainstFirestoreAndMintToken({
      sa,
      userId: trimmedUserId,
      credentialId: credential.id,
      pqVerified: false
    });
    publicKey = authz.authoritativePasskey.publicKey;
    algorithm = authz.authoritativePasskey.algorithm ?? algorithm;
    pqPublicKey = authz.authoritativePasskey.pqPublicKey || undefined;
    customTokenTargetUid = authz.targetUid;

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
    console.warn("[PASSKEY] login/verify failed:", err?.message);
    return res.status(400).json({ error: "パスキー認証の検証に失敗しました" });
  }
});

app.post("/api/economy/*", express.json({ limit: "32kb" }), async (req: any, res: any) => {
  try {
    const sa = parseFirebaseServiceAccount(process.env as any);
    if (!sa) {
      return res.status(503).json({ error: "サーバー設定エラー: FIREBASE_SERVICE_ACCOUNT_JSON が未設定です" });
    }
    const action = String(req.params[0] || "").replace(/\/+$/, "");
    const result = await handleEconomyAction(
      {
        appId: "c_68da442d1d346823_migration_html-842",
        sa,
        getAccessToken: (s) => getGoogleDatastoreAccessToken(s),
      },
      action,
      typeof req.headers.authorization === "string" ? req.headers.authorization : null,
      req.body && typeof req.body === "object" ? req.body : {}
    );
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.warn("[ECONOMY] Request failed:", err?.message);
    return res.status(500).json({ error: "コイン処理に失敗しました" });
  }
});

app.post("/api/sealed/send", express.json({ limit: "180kb" }), async (req: any, res: any) => {
  try {
    const sa = parseFirebaseServiceAccount(process.env as any);
    if (!sa) {
      return res.status(503).json({ error: "匿名中継サーバーが未設定です（FIREBASE_SERVICE_ACCOUNT_JSON または VITE_SEALED_SENDER_URL を設定してください）" });
    }
    const result = await handleSealedSend(
      {
        appId: "c_68da442d1d346823_migration_html-842",
        sa,
        getAccessToken: (s) => getGoogleDatastoreAccessToken(s),
      },
      typeof req.headers.authorization === "string" ? req.headers.authorization : null,
      req.body && typeof req.body === "object" ? req.body : {}
    );
    return res.status(result.status).json(result.body);
  } catch {
    // Never log sealed envelope, sender, or recipient details
    return res.status(500).json({ error: "匿名送信に失敗しました" });
  }
});

const botTranslateUidLimits = new Map<string, { count: number; resetAt: number }>();
const ALLOWED_BOT_TRANSLATE_LANGS = new Set(["ja", "en", "fr", "zh", "zh-CN", "zh-TW", "ko", "es"]);

function checkBotTranslateUidLimit(uid: string, maxReq = 20): boolean {
  const now = Date.now();
  if (botTranslateUidLimits.size > 2000) {
    for (const [k, v] of botTranslateUidLimits.entries()) {
      if (now > v.resetAt) botTranslateUidLimits.delete(k);
    }
  }
  const cur = botTranslateUidLimits.get(uid);
  if (!cur || now > cur.resetAt) {
    botTranslateUidLimits.set(uid, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (cur.count >= maxReq) return false;
  cur.count += 1;
  return true;
}

app.post("/api/bot/translate", async (req: any, res: any) => {
  res.set("Cache-Control", "private, max-age=0, s-maxage=0, no-cache, no-store");
  if (!checkApiRateLimit(req, "bot-translate", 30)) {
    return res.status(429).json({ ok: false, error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" });
  }

  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return res.status(401).json({ ok: false, error: "翻訳Botの利用にはログインが必要です" });
  }
  let decodedToken: { uid: string };
  try {
    decodedToken = await verifyFirebaseIdToken(authHeader.slice(7).trim(), "wasechat-c6d1f");
  } catch {
    return res.status(401).json({ ok: false, error: "認証トークンが無効です" });
  }
  if (!decodedToken.uid || !checkBotTranslateUidLimit(decodedToken.uid, 20)) {
    return res.status(429).json({ ok: false, error: "翻訳回数の上限に達しました。1分後に再試行してください。" });
  }

  const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!rawText || rawText.length > 500) {
    return res.status(400).json({ ok: false, error: "翻訳テキストは1〜500文字で指定してください" });
  }
  const rawTarget = typeof req.body?.targetLang === "string" ? req.body.targetLang.trim() : "";
  if (!ALLOWED_BOT_TRANSLATE_LANGS.has(rawTarget)) {
    return res.status(400).json({ ok: false, error: "未対応の翻訳先言語です" });
  }
  const rawSource = typeof req.body?.sourceLang === "string" ? req.body.sourceLang.trim() : "auto";
  const safeSource =
    rawSource === "auto"
      ? /[\u3040-\u30ff\u4e00-\u9faf]/.test(rawText)
        ? (rawTarget === "ja" ? "en" : "ja")
        : (rawTarget === "en" ? "ja" : "en")
      : ALLOWED_BOT_TRANSLATE_LANGS.has(rawSource)
        ? rawSource
        : "en";

  if (safeSource === rawTarget) {
    return res.json({ ok: true, translatedText: rawText, detectedLang: safeSource });
  }

  try {
    const params = new URLSearchParams({
      q: stripControlChars(rawText, 500),
      langpair: `${safeSource}|${rawTarget}`,
    });
    const upstream = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });
    if (!upstream.ok) {
      return res.status(502).json({ ok: false, error: `翻訳サービスが応答しませんでした (HTTP ${upstream.status})` });
    }
    const data: any = await upstream.json().catch(() => null);
    const translated = typeof data?.responseData?.translatedText === "string"
      ? data.responseData.translatedText.trim()
      : "";
    if (!translated) {
      return res.status(502).json({ ok: false, error: "翻訳結果を取得できませんでした" });
    }
    return res.json({
      ok: true,
      translatedText: translated.slice(0, 800),
      detectedLang: safeSource,
    });
  } catch {
    return res.status(502).json({ ok: false, error: "翻訳サービスへの接続に失敗しました" });
  }
});

const githubIssueUidLimits = new Map<string, { count: number; resetAt: number }>();
function checkGithubIssueUidLimit(uid: string, maxReq = 10): boolean {
  const now = Date.now();
  if (githubIssueUidLimits.size > 2000) {
    for (const [k, v] of githubIssueUidLimits.entries()) {
      if (now > v.resetAt) githubIssueUidLimits.delete(k);
    }
  }
  const cur = githubIssueUidLimits.get(uid);
  if (!cur || now > cur.resetAt) {
    githubIssueUidLimits.set(uid, { count: 1, resetAt: now + 5 * 60_000 });
    return true;
  }
  if (cur.count >= maxReq) return false;
  cur.count += 1;
  return true;
}

app.post("/api/github-bug-issue", async (req: any, res: any) => {
  res.set("Cache-Control", "private, max-age=0, s-maxage=0, no-cache, no-store");
  if (!checkApiRateLimit(req, "github-bug-issue", 10)) {
    return res.status(429).json({ error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" });
  }

  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return res.status(401).json({ error: "認証トークンが必要です" });
  }
  const idToken = authHeader.slice(7).trim();
  let decodedToken: { uid: string; email?: string; signInProvider?: string };
  try {
    decodedToken = await verifyFirebaseIdToken(idToken, "wasechat-c6d1f");
  } catch (authErr: any) {
    return res.status(401).json({ error: authErr?.message || "認証トークンが無効です" });
  }

  if (decodedToken.signInProvider === "anonymous") {
    return res.status(403).json({ error: "匿名セッションからはGitHub Issueを自動作成できません。ログイン後にお試しください。" });
  }
  if (!checkGithubIssueUidLimit(decodedToken.uid, 10)) {
    return res.status(429).json({ error: "短時間に多くのIssueは作成できません。数分後に再試行してください。" });
  }

  const rawToken = (process.env.GITHUB_TOKEN || process.env.GH_ISSUE_TOKEN || process.env.GITHUB_PAT || "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
  const githubToken = rawToken.replace(/^Bearer\s+/i, "").trim();
  const githubRepoClean = (process.env.GITHUB_REPO || process.env.GH_ISSUE_REPO || "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");

  if (!githubToken || !githubRepoClean) {
    return res.json({
      created: false,
      configured: false,
      missingToken: !githubToken,
      missingRepo: !githubRepoClean
    });
  }

  const repoMatch = githubRepoClean.match(/^([a-zA-Z0-9_.-]{1,100})\/([a-zA-Z0-9_.-]{1,100})$/);
  if (!repoMatch) {
    console.warn("[GITHUB ISSUE] Invalid GITHUB_REPO format (expected owner/repo)");
    return res.status(503).json({
      created: false,
      error: "GITHUB_REPO の形式が不正です（例: owner/repo）"
    });
  }
  const [, repoOwner, repoName] = repoMatch;

  const body = req.body || {};
  const rawDescription = typeof body.description === "string" ? body.description.trim() : "";
  if (!rawDescription || rawDescription.length > 2000) {
    return res.status(400).json({ error: "バグ報告の内容は1〜2000文字で入力してください" });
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
    "_Auto-generated from Wasechat Bug Report Modal_"
  ].join("\n");

  const ghHeaders = {
    Authorization: `Bearer ${githubToken}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Wasechat-BugReporter"
  };
  const ghEndpoint = `https://api.github.com/repos/${repoOwner}/${repoName}/issues`;

  const postIssue = async (includeLabels: boolean) => {
    const payload: Record<string, unknown> = {
      title: issueTitle,
      body: issueBody
    };
    if (includeLabels) {
      payload.labels = ["bug"];
    }
    const resp = await fetch(ghEndpoint, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    const data: any = await resp.json().catch(() => ({}));
    return { resp, data };
  };

  try {
    let { resp: ghRes, data: ghData } = await postIssue(true);
    if (ghRes.status === 422) {
      ({ resp: ghRes, data: ghData } = await postIssue(false));
    }

    if (!ghRes.ok) {
      const ghMsg = stripControlChars(String(ghData?.message || ""), 120);
      console.warn("[GITHUB ISSUE] API error:", ghRes.status, `${repoOwner}/${repoName}`, ghMsg);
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
      return res.status(502).json({
        created: false,
        githubStatus: ghRes.status,
        error: friendlyError
      });
    }

    const rawIssueUrl = typeof ghData?.html_url === "string" ? ghData.html_url : "";
    const issueUrl = rawIssueUrl.startsWith("https://github.com/") ? rawIssueUrl : "";
    const issueNumber = typeof ghData?.number === "number" ? ghData.number : undefined;
    return res.json({ created: true, issueNumber, issueUrl });
  } catch (err: any) {
    console.warn("[GITHUB ISSUE] Request failed:", err?.message);
    return res.status(502).json({ created: false, error: "GitHub APIへの接続がタイムアウトまたは失敗しました" });
  }
});

app.post("/api/admin/sync-uid", async (req: any, res: any) => {
  res.set("Cache-Control", "private, max-age=0, s-maxage=0, no-cache, no-store");
  if (!checkApiRateLimit(req, "admin-sync", 10)) {
    return res.status(429).json({ error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" });
  }
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return res.status(401).json({ error: "認証トークンが必要です" });
  }
  let decodedToken: { uid: string; email?: string; emailVerified?: boolean; signInProvider?: string };
  try {
    decodedToken = await verifyFirebaseIdToken(authHeader.slice(7).trim(), "wasechat-c6d1f");
  } catch (authErr: any) {
    return res.status(401).json({ error: authErr?.message || "認証トークンが無効です" });
  }
  if (!decodedToken.uid || decodedToken.signInProvider === "anonymous") {
    return res.json({ synced: false, isAdmin: false });
  }

  const allowUids = new Set(
    String(process.env.ADMIN_UIDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const allowEmails = new Set(
    String(process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const isAllowlisted =
    allowUids.has(decodedToken.uid) ||
    Boolean(decodedToken.emailVerified && decodedToken.email && allowEmails.has(decodedToken.email.toLowerCase()));

  if (!isAllowlisted) {
    return res.json({ synced: false, isAdmin: false });
  }

  const sa = parseFirebaseServiceAccount(process.env as any);
  if (!sa) {
    return res.status(503).json({
      synced: false,
      configured: false,
      error: "FIREBASE_SERVICE_ACCOUNT_JSON が未設定のためサーバーから管理者UIDを同期できません"
    });
  }

  const requestedUserId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
  const safeUserId = SAFE_WASE_ID_REGEX.test(requestedUserId) ? requestedUserId : "";

  try {
    const existing = await fetchFirestorePublicDoc(sa, "admins", decodedToken.uid);
    if (!existing || existing.role !== "admin") {
      await patchFirestorePublicDoc({
        sa,
        collectionName: "admins",
        docId: decodedToken.uid,
        fields: {
          role: "admin",
          userId: safeUserId || String(existing?.userId || ""),
          time: Date.now()
        },
        replaceWholeDoc: true
      });
    }
    return res.json({ synced: true, isAdmin: true });
  } catch (err: any) {
    console.warn("[ADMIN SYNC] Failed:", err?.message);
    return res.status(500).json({ synced: false, error: "管理者UIDの同期に失敗しました" });
  }
});

app.post("/api/account/link-sync", async (req: any, res: any) => {
  res.set("Cache-Control", "private, max-age=0, s-maxage=0, no-cache, no-store");
  if (!checkApiRateLimit(req, "account-link", 10)) {
    return res.status(429).json({ error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" });
  }
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return res.status(401).json({ error: "アカウント連携にはFirebase認証トークンが必要です" });
  }
  let decodedToken: { uid: string; email?: string; emailVerified?: boolean; signInProvider?: string };
  try {
    decodedToken = await verifyFirebaseIdToken(authHeader.slice(7).trim(), "wasechat-c6d1f");
  } catch (authErr: any) {
    return res.status(401).json({ error: authErr?.message || "認証トークンが無効です" });
  }
  if (!decodedToken.uid || decodedToken.signInProvider === "anonymous") {
    return res.status(403).json({ error: "匿名セッションからのアカウント連携はできません。Googleまたはメールで認証してください。" });
  }

  const sa = parseFirebaseServiceAccount(process.env as any);
  if (!sa) {
    return res.status(503).json({
      linked: false,
      configured: false,
      error: "アカウント連携APIのサーバー設定 (FIREBASE_SERVICE_ACCOUNT_JSON) が未設定です"
    });
  }

  const body = req.body || {};
  const mode = typeof body.mode === "string" ? body.mode.trim() : "link_self";
  if (mode !== "email_sync" && mode !== "link_self") {
    return res.status(400).json({ linked: false, error: "旧Wase IDパスワードによる連携は廃止されました" });
  }
  const previousIdToken = typeof body.previousIdToken === "string" ? body.previousIdToken.trim() : "";

  try {
    let targetUserId = typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
    let userDoc: Record<string, any> | null = null;
    let privateDoc: Record<string, any> | null = null;

    if (mode === "email_sync") {
      if (!decodedToken.emailVerified || !decodedToken.email) {
        return res.status(403).json({ linked: false, error: "メール確認済みのアカウントでのみ別端末同期が可能です" });
      }
      const existingByUid = await queryFirestorePublicCollection({
        sa,
        collectionName: "users",
        fieldPath: "authUid",
        op: "EQUAL",
        value: decodedToken.uid,
        limit: 2
      });
      if (existingByUid.length > 0) {
        return res.json({ linked: true, userId: existingByUid[0].id, alreadyLinked: true });
      }
      const existingByUids = await queryFirestorePublicCollection({
        sa,
        collectionName: "users",
        fieldPath: "authUids",
        op: "ARRAY_CONTAINS",
        value: decodedToken.uid,
        limit: 2
      });
      if (existingByUids.length > 0) {
        return res.json({ linked: true, userId: existingByUids[0].id, alreadyLinked: true });
      }

      let emailMatches = await queryFirestorePublicCollection({
        sa,
        collectionName: "users_private",
        fieldPath: "email",
        op: "EQUAL",
        value: decodedToken.email,
        limit: 3
      });
      if (emailMatches.length === 0 && decodedToken.email.toLowerCase() !== decodedToken.email) {
        emailMatches = await queryFirestorePublicCollection({
          sa,
          collectionName: "users_private",
          fieldPath: "email",
          op: "EQUAL",
          value: decodedToken.email.toLowerCase(),
          limit: 3
        });
      }
      if (emailMatches.length === 0) {
        emailMatches = await queryFirestorePublicCollection({
          sa,
          collectionName: "users",
          fieldPath: "email",
          op: "EQUAL",
          value: decodedToken.email,
          limit: 3
        });
        if (emailMatches.length === 0 && decodedToken.email.toLowerCase() !== decodedToken.email) {
          emailMatches = await queryFirestorePublicCollection({
            sa,
            collectionName: "users",
            fieldPath: "email",
            op: "EQUAL",
            value: decodedToken.email.toLowerCase(),
            limit: 3
          });
        }
      }
      if (emailMatches.length === 0) {
        return res.json({ linked: false, notFound: true });
      }
      if (emailMatches.length > 1) {
        return res.status(409).json({ linked: false, error: "同じメールアドレスに一致するアカウントが複数存在するため自動同期できません" });
      }
      targetUserId = emailMatches[0].id;
      [userDoc, privateDoc] = await Promise.all([
        fetchFirestorePublicDoc(sa, "users", targetUserId),
        fetchFirestorePublicDoc(sa, "users_private", targetUserId).catch(() => null)
      ]);
      if (!userDoc) {
        return res.json({ linked: false, notFound: true });
      }
    } else {
      if (!SAFE_WASE_ID_REGEX.test(targetUserId)) {
        return res.status(400).json({ error: "有効なWasechat IDを指定してください" });
      }
      [userDoc, privateDoc] = await Promise.all([
        fetchFirestorePublicDoc(sa, "users", targetUserId),
        fetchFirestorePublicDoc(sa, "users_private", targetUserId).catch(() => null)
      ]);
      if (!userDoc) {
        return res.status(404).json({ error: "指定されたWasechat IDが見つかりません" });
      }
    }

    const banDoc = await fetchFirestorePublicDoc(sa, "bans", targetUserId).catch(() => null);
    if (banDoc?.banned === true) {
      return res.status(403).json({ error: "このアカウントは現在利用制限されています" });
    }

    const [conflictByUid, conflictByUids] = await Promise.all([
      queryFirestorePublicCollection({
        sa,
        collectionName: "users",
        fieldPath: "authUid",
        op: "EQUAL",
        value: decodedToken.uid,
        limit: 2
      }),
      queryFirestorePublicCollection({
        sa,
        collectionName: "users",
        fieldPath: "authUids",
        op: "ARRAY_CONTAINS",
        value: decodedToken.uid,
        limit: 2
      })
    ]);
    const conflictDoc = [...conflictByUid, ...conflictByUids].find((d) => d.id && d.id !== targetUserId);
    if (conflictDoc) {
      return res.status(409).json({
        error: `この認証アカウントは既に別のアカウント (@${conflictDoc.id}) に連携されています`
      });
    }

    const storedEmail =
      (typeof privateDoc?.email === "string" && privateDoc.email.trim()) ||
      (typeof userDoc.email === "string" && userDoc.email.trim()) ||
      "";

    let authorized = false;
    const emailMatches = Boolean(
      decodedToken.emailVerified &&
      decodedToken.email &&
      storedEmail &&
      decodedToken.email.trim().toLowerCase() === storedEmail.toLowerCase()
    );

    if (mode === "email_sync") {
      authorized = emailMatches;
    } else if (mode === "link_self") {
      if (userDocMatchesUid(userDoc, decodedToken.uid) || emailMatches) {
        authorized = true;
      } else if (previousIdToken) {
        try {
          const prevToken = await verifyFirebaseIdToken(previousIdToken, "wasechat-c6d1f");
          if (prevToken.signInProvider !== "anonymous" && userDocMatchesUid(userDoc, prevToken.uid)) {
            authorized = true;
          }
        } catch {}
      }
    }

    if (!authorized) {
      return res.status(403).json({
        error: "本人確認に失敗しました。元の連携済みGoogle/確認済みメールでログインするか、管理者サポートをご利用ください。"
      });
    }

    const existingUids = [
      ...(typeof userDoc.authUid === "string" && userDoc.authUid ? [userDoc.authUid] : []),
      ...(Array.isArray(userDoc.authUids) ? userDoc.authUids.filter((u: any) => typeof u === "string" && u) : [])
    ];
    const nextUids = Array.from(new Set([...existingUids, decodedToken.uid])).slice(-20);
    const nextEmail =
      decodedToken.emailVerified && decodedToken.email
        ? decodedToken.email
        : storedEmail;
    const nextProvider = decodedToken.signInProvider === "google.com" ? "google" : "password";

    const publicUpdateFields: Record<string, any> = {
      authUid: decodedToken.uid,
      authUids: nextUids,
      authProvider: nextProvider,
      isMigrated: true,
      disabledLegacyLogin: true
    };

    await patchFirestorePublicDoc({
      sa,
      collectionName: "users",
      docId: targetUserId,
      fields: publicUpdateFields,
      deleteFieldPaths: ["pass", "secretQuestion", "secretAnswer", "masterKey", "email"]
    });

    if (nextEmail) {
      await patchFirestorePublicDoc({
        sa,
        collectionName: "users_private",
        docId: targetUserId,
        fields: {
          id: targetUserId,
          email: nextEmail,
          updatedAt: Date.now()
        }
      });
    }

    return res.json({
      linked: true,
      userId: targetUserId,
      patch: {
        ...publicUpdateFields,
        ...(nextEmail ? { email: nextEmail } : {})
      }
    });
  } catch (err: any) {
    console.warn("[ACCOUNT LINK] Failed:", err?.message);
    return res.status(500).json({ error: "アカウント連携処理中にサーバーエラーが発生しました" });
  }
});

app.post("/api/account/migrate-private", async (req: any, res: any) => {
  res.set("Cache-Control", "private, max-age=0, s-maxage=0, no-cache, no-store");
  if (!checkApiRateLimit(req, "account-migrate", 20)) {
    return res.status(429).json({ error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" });
  }
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return res.status(401).json({ error: "認証トークンが必要です" });
  }
  let decodedToken: { uid: string; signInProvider?: string };
  try {
    decodedToken = await verifyFirebaseIdToken(authHeader.slice(7).trim(), "wasechat-c6d1f");
  } catch (authErr: any) {
    return res.status(401).json({ error: authErr?.message || "認証トークンが無効です" });
  }
  if (!decodedToken.uid || decodedToken.signInProvider === "anonymous") {
    return res.status(403).json({ error: "匿名セッションからはデータ移行を実行できません" });
  }

  const sa = parseFirebaseServiceAccount(process.env as any);
  if (!sa) {
    return res.status(503).json({
      migrated: false,
      configured: false,
      error: "FIREBASE_SERVICE_ACCOUNT_JSON が未設定です"
    });
  }

  try {
    let targetUserId = typeof req.body?.targetUserId === "string" ? req.body.targetUserId.trim() : "";
    if (!targetUserId) {
      const byUid = await queryFirestorePublicCollection({
        sa,
        collectionName: "users",
        fieldPath: "authUid",
        op: "EQUAL",
        value: decodedToken.uid,
        limit: 1
      });
      if (byUid.length > 0) {
        targetUserId = byUid[0].id;
      } else {
        const byUids = await queryFirestorePublicCollection({
          sa,
          collectionName: "users",
          fieldPath: "authUids",
          op: "ARRAY_CONTAINS",
          value: decodedToken.uid,
          limit: 1
        });
        if (byUids.length > 0) targetUserId = byUids[0].id;
      }
    }
    if (!SAFE_WASE_ID_REGEX.test(targetUserId)) {
      return res.status(400).json({ error: "有効な対象ユーザーIDを指定してください" });
    }

    const [userDoc, existingPrivate, existingSecrets, banDoc] = await Promise.all([
      fetchFirestorePublicDoc(sa, "users", targetUserId),
      fetchFirestorePublicDoc(sa, "users_private", targetUserId).catch(() => null),
      fetchFirestorePublicDoc(sa, "users_secrets", targetUserId).catch(() => null),
      fetchFirestorePublicDoc(sa, "bans", targetUserId).catch(() => null)
    ]);
    if (!userDoc) {
      return res.status(404).json({ error: "対象ユーザーが見つかりません" });
    }
    if (!userDocMatchesUid(userDoc, decodedToken.uid)) {
      return res.status(403).json({ error: "対象アカウントの所有権を確認できませんでした" });
    }
    if (banDoc?.banned === true) {
      return res.status(403).json({ error: "利用制限中のアカウントです" });
    }

    const secretKeys = ["pass", "secretQuestion", "secretAnswer", "masterKey"] as const;
    const secretPatch: Record<string, any> = {};
    for (const k of secretKeys) {
      if (typeof userDoc[k] === "string" && userDoc[k] && !existingSecrets?.[k]) {
        secretPatch[k] = userDoc[k];
      }
    }
    if (Object.keys(secretPatch).length > 0) {
      await patchFirestorePublicDoc({
        sa,
        collectionName: "users_secrets",
        docId: targetUserId,
        fields: secretPatch
      });
    }

    const publicPromotion: Record<string, any> = {};
    const legacyPushSub =
      userDoc.pushSubscription && typeof userDoc.pushSubscription === "object"
        ? userDoc.pushSubscription
        : null;
    if (typeof legacyPushSub?.e2eePubKey === "string" && legacyPushSub.e2eePubKey.trim() && !userDoc.e2eePubKey) {
      publicPromotion.e2eePubKey = legacyPushSub.e2eePubKey.trim();
    }
    if (
      Array.isArray(legacyPushSub?.e2eePubHistory) &&
      legacyPushSub.e2eePubHistory.length > 0 &&
      (!Array.isArray(userDoc.e2eePubHistory) || userDoc.e2eePubHistory.length === 0)
    ) {
      publicPromotion.e2eePubHistory = legacyPushSub.e2eePubHistory
        .filter((k: any) => typeof k === "string" && k.trim())
        .slice(0, 16);
    }
    if ((publicPromotion.e2eePubKey || legacyPushSub?.e2eeUpdatedAt) && !userDoc.e2eeUpdatedAt) {
      publicPromotion.e2eeUpdatedAt =
        typeof legacyPushSub?.e2eeUpdatedAt === "number" ? legacyPushSub.e2eeUpdatedAt : Date.now();
    }

    const privatePatch: Record<string, any> = {
      id: targetUserId,
      updatedAt: Date.now()
    };
    if (typeof userDoc.email === "string" && userDoc.email.trim() && !existingPrivate?.email) {
      privatePatch.email = userDoc.email.trim();
    }
    if (legacyPushSub && !existingPrivate?.pushSubscription) {
      const cleanSub: Record<string, any> = { ...legacyPushSub };
      delete cleanSub.e2eePubKey;
      delete cleanSub.e2eePubHistory;
      delete cleanSub.e2eeUpdatedAt;
      if (Object.keys(cleanSub).length > 0) {
        privatePatch.pushSubscription = cleanSub;
      }
    }
    if (Array.isArray(userDoc.passkeys) && (!Array.isArray(existingPrivate?.passkeys) || existingPrivate.passkeys.length === 0)) {
      privatePatch.passkeys = userDoc.passkeys.slice(0, 10);
    }
    if (userDoc.lastReadTimes && typeof userDoc.lastReadTimes === "object") {
      privatePatch.lastReadTimes = {
        ...(userDoc.lastReadTimes || {}),
        ...(existingPrivate?.lastReadTimes || {})
      };
    }
    if (userDoc.mutedRooms && typeof userDoc.mutedRooms === "object") {
      privatePatch.mutedRooms = {
        ...(userDoc.mutedRooms || {}),
        ...(existingPrivate?.mutedRooms || {})
      };
    }

    if (Object.keys(privatePatch).length > 2) {
      await patchFirestorePublicDoc({
        sa,
        collectionName: "users_private",
        docId: targetUserId,
        fields: privatePatch
      });
    }

    const fieldsToRemove = [
      "pass",
      "secretQuestion",
      "secretAnswer",
      "masterKey",
      "email",
      "pushSubscription",
      "passkeys",
      "lastReadTimes",
      "mutedRooms"
    ].filter((k) => userDoc[k] !== undefined);

    if (Object.keys(publicPromotion).length > 0 || fieldsToRemove.length > 0) {
      await patchFirestorePublicDoc({
        sa,
        collectionName: "users",
        docId: targetUserId,
        fields: publicPromotion,
        deleteFieldPaths: fieldsToRemove
      });
    }

    return res.json({
      migrated: true,
      userId: targetUserId,
      movedFields: fieldsToRemove
    });
  } catch (err: any) {
    console.warn("[MIGRATE PRIVATE] Failed:", err?.message);
    return res.status(500).json({ error: "非公開データ移行中にサーバーエラーが発生しました" });
  }
});

app.post("/api/admin/migrate-legacy-secrets", async (req: any, res: any) => {
  res.set("Cache-Control", "private, max-age=0, s-maxage=0, no-cache, no-store");
  if (!checkApiRateLimit(req, "admin-migrate-secrets", 6)) {
    return res.status(429).json({ error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください。" });
  }
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return res.status(401).json({ error: "管理者認証トークンが必要です" });
  }
  let decodedToken: { uid: string; signInProvider?: string };
  try {
    decodedToken = await verifyFirebaseIdToken(authHeader.slice(7).trim(), "wasechat-c6d1f");
  } catch (authErr: any) {
    return res.status(401).json({ error: authErr?.message || "認証トークンが無効です" });
  }
  if (!decodedToken.uid || decodedToken.signInProvider === "anonymous") {
    return res.status(403).json({ error: "管理者権限が必要です" });
  }

  const sa = parseFirebaseServiceAccount(process.env as any);
  if (!sa) {
    return res.status(503).json({ error: "FIREBASE_SERVICE_ACCOUNT_JSON が未設定です" });
  }

  try {
    const adminDoc = await fetchFirestorePublicDoc(sa, "admins", decodedToken.uid).catch(() => null);
    if (!adminDoc || adminDoc.active !== true) {
      return res.status(403).json({ error: "アクティブな管理者のみ実行できます" });
    }

    const dryRun = req.body?.dryRun !== false;
    const requestedPageSize = Number(req.body?.pageSize);
    const pageSize = Number.isFinite(requestedPageSize) ? Math.max(1, Math.min(200, Math.floor(requestedPageSize))) : 100;
    const pageToken = typeof req.body?.pageToken === "string" ? req.body.pageToken.trim() : "";

    const secretKeys = ["pass", "secretQuestion", "secretAnswer", "masterKey"] as const;
    const privateKeys = ["email", "pushSubscription", "passkeys", "lastReadTimes", "mutedRooms"] as const;

    const { docs, nextPageToken } = await listFirestorePublicCollectionPage({
      sa,
      collectionName: "users",
      pageSize,
      pageToken
    });

    const summary = {
      dryRun,
      scanned: docs.length,
      affectedUsers: 0,
      migratedUsers: 0,
      nextPageToken,
      samples: [] as Array<{ userId: string; legacyFields: string[] }>
    };

    for (const item of docs) {
      const userId = item.id;
      const userDoc = item.data || {};
      const presentSecrets = secretKeys.filter((k) => userDoc[k] !== undefined && userDoc[k] !== null && userDoc[k] !== "");
      const presentPrivate = privateKeys.filter((k) => userDoc[k] !== undefined && userDoc[k] !== null);
      const presentToDelete = [...secretKeys, ...privateKeys].filter((k) => userDoc[k] !== undefined);
      if (presentToDelete.length === 0) continue;

      summary.affectedUsers += 1;
      if (summary.samples.length < 30) {
        summary.samples.push({ userId, legacyFields: presentToDelete });
      }
      if (dryRun) continue;

      const [existingPrivate, existingSecrets] = await Promise.all([
        fetchFirestorePublicDoc(sa, "users_private", userId).catch(() => null),
        fetchFirestorePublicDoc(sa, "users_secrets", userId).catch(() => null)
      ]);

      const secretPatch: Record<string, any> = {};
      for (const k of presentSecrets) {
        if (typeof userDoc[k] === "string" && !existingSecrets?.[k]) {
          secretPatch[k] = userDoc[k];
        }
      }
      if (Object.keys(secretPatch).length > 0) {
        await patchFirestorePublicDoc({
          sa,
          collectionName: "users_secrets",
          docId: userId,
          fields: secretPatch
        });
      }

      const publicPromotion: Record<string, any> = {};
      const legacyPushSub =
        userDoc.pushSubscription && typeof userDoc.pushSubscription === "object" ? userDoc.pushSubscription : null;
      if (typeof legacyPushSub?.e2eePubKey === "string" && legacyPushSub.e2eePubKey.trim() && !userDoc.e2eePubKey) {
        publicPromotion.e2eePubKey = legacyPushSub.e2eePubKey.trim();
      }
      if (
        Array.isArray(legacyPushSub?.e2eePubHistory) &&
        legacyPushSub.e2eePubHistory.length > 0 &&
        (!Array.isArray(userDoc.e2eePubHistory) || userDoc.e2eePubHistory.length === 0)
      ) {
        publicPromotion.e2eePubHistory = legacyPushSub.e2eePubHistory
          .filter((k: any) => typeof k === "string" && k.trim())
          .slice(0, 16);
      }

      const privatePatch: Record<string, any> = { id: userId, updatedAt: Date.now() };
      if (presentPrivate.includes("email") && typeof userDoc.email === "string" && userDoc.email.trim() && !existingPrivate?.email) {
        privatePatch.email = userDoc.email.trim();
      }
      if (legacyPushSub && !existingPrivate?.pushSubscription) {
        const cleanSub: Record<string, any> = { ...legacyPushSub };
        delete cleanSub.e2eePubKey;
        delete cleanSub.e2eePubHistory;
        delete cleanSub.e2eeUpdatedAt;
        if (Object.keys(cleanSub).length > 0) privatePatch.pushSubscription = cleanSub;
      }
      if (Array.isArray(userDoc.passkeys) && (!Array.isArray(existingPrivate?.passkeys) || existingPrivate.passkeys.length === 0)) {
        privatePatch.passkeys = userDoc.passkeys.slice(0, 10);
      }
      if (userDoc.lastReadTimes && typeof userDoc.lastReadTimes === "object") {
        privatePatch.lastReadTimes = { ...(userDoc.lastReadTimes || {}), ...(existingPrivate?.lastReadTimes || {}) };
      }
      if (userDoc.mutedRooms && typeof userDoc.mutedRooms === "object") {
        privatePatch.mutedRooms = { ...(userDoc.mutedRooms || {}), ...(existingPrivate?.mutedRooms || {}) };
      }
      if (Object.keys(privatePatch).length > 2) {
        await patchFirestorePublicDoc({
          sa,
          collectionName: "users_private",
          docId: userId,
          fields: privatePatch
        });
      }

      await patchFirestorePublicDoc({
        sa,
        collectionName: "users",
        docId: userId,
        fields: publicPromotion,
        deleteFieldPaths: presentToDelete
      });
      summary.migratedUsers += 1;
    }

    return res.json(summary);
  } catch (err: any) {
    console.warn("[ADMIN MIGRATE SECRETS] Failed:", err?.message);
    return res.status(500).json({ error: "一括移行処理中にサーバーエラーが発生しました" });
  }
});

app.all("/api/*", (req, res) => {
  res.set('Cache-Control', 'private, max-age=0, s-maxage=0, no-cache, no-store');
  res.status(404).json({ error: "API route not found" });
});

app.use((err: any, req: any, res: any, _next: any) => {
  if (res.headersSent) return;
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: "リクエストサイズが大きすぎます" });
  }
  if (err instanceof SyntaxError && (err as any)?.status === 400) {
    return res.status(400).json({ error: "JSON形式が不正です" });
  }
  console.error("[EXPRESS ERROR]", req?.path || "", err?.message || err);
  if (req?.path?.startsWith("/api/")) {
    return res.status(500).json({ error: "サーバー内部エラーが発生しました" });
  }
  return res.status(500).send("Internal Server Error");
});

const isFirebaseFunction = !!process.env.FIREBASE_CONFIG || !!process.env.FUNCTIONS_EMULATOR;

export let api: unknown = undefined;

if (!isFirebaseFunction) {
  process.on("unhandledRejection", (reason: any) => {
    console.warn("[SERVER] Unhandled rejection:", reason?.message || reason);
  });

  async function start() {
    const isCompiledBundle =
      typeof __filename === "string" && __filename.toLowerCase().endsWith(".cjs");
    const useViteDev =
      process.env.NODE_ENV !== "production" && !isCompiledBundle;
    if (useViteDev) {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
        },
        appType: "spa",
      });
      app.use("/api", (req, res, next) => {
        next();
      });
      app.use((req, res, next) => {
        if (req.path.startsWith("/assets/")) {
          const publicDir = path.resolve(process.cwd(), "public");
          const candidate = path.resolve(publicDir, "." + req.path);
          if (!candidate.startsWith(publicDir + path.sep) || !fs.existsSync(candidate)) {
            res.setHeader("Cache-Control", "no-store");
            return res.status(404).type("text/plain").send("Asset not found");
          }
        } else if (req.path.startsWith("/src/")) {
          const srcDir = path.resolve(process.cwd(), "src");
          const candidate = path.resolve(process.cwd(), "." + req.path);
          if (!candidate.startsWith(srcDir + path.sep) || !fs.existsSync(candidate)) {
            res.setHeader("Cache-Control", "no-store");
            return res.status(404).type("text/plain").send("Module not found");
          }
        }
        next();
      });
      app.use(vite.middlewares);
      app.use((req, res, next) => {
        if (
          req.path.startsWith("/assets/") ||
          req.path.startsWith("/src/") ||
          /\.(?:mjs|js|jsx|ts|tsx|css|map)$/i.test(req.path)
        ) {
          res.setHeader("Cache-Control", "no-store");
          return res.status(404).type("text/plain").send("Module not found");
        }
        next();
      });
    } else {
      const distPath = path.join(process.cwd(), "dist");
      app.use(
        express.static(distPath, {
          maxAge: "1y",
          immutable: true,
          setHeaders(res, filePath) {
            if (filePath.endsWith(".html") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.json")) {
              res.setHeader("Cache-Control", "no-cache");
            } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
            }
          },
        })
      );
      app.get(["/terms", "/terms.html"], (req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(path.join(distPath, "terms.html"));
      });
      app.get(["/privacy", "/privacy.html"], (req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(path.join(distPath, "privacy.html"));
      });
      app.get(["/beta", "/beta.html"], (req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(path.join(distPath, "beta.html"));
      });
      app.use((req, res, next) => {
        if (
          req.path.startsWith("/assets/") ||
          req.path.startsWith("/src/") ||
          /\.(?:mjs|js|jsx|ts|tsx|css|map)$/i.test(req.path)
        ) {
          res.setHeader("Cache-Control", "no-store");
          return res.status(404).type("text/plain").send("Asset not found");
        }
        next();
      });
      app.get("*", (req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(path.join(distPath, "index.html"));
      });
    }

    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
    });
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;

    const shutdown = (signal: string) => {
      console.log(`[SERVER] Received ${signal}, closing gracefully...`);
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 5000).unref();
    };
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  }

  start().catch((err) => {
    console.error("[SERVER] Failed to start:", err);
    process.exit(1);
  });
} else {
  try {
    const mod = typeof require === "function" ? require("firebase-functions/v2/https") : null;
    if (mod?.onRequest) {
      api = mod.onRequest({ cors: false }, app);
    }
  } catch (err) {
    console.warn("[SERVER] Failed to initialize Firebase Function handler:", (err as Error)?.message);
  }
}

