import type { Express } from "express";
import {
  buildBlogOgpSvg,
  escapeHtml,
  normalizeOgpTheme,
  sanitizePlainText,
} from "../src/lib/social/blogExportAndOgp.ts";
import { buildProfileCardSvg } from "../src/lib/social/profileCardExport.ts";
import { checkApiRateLimit } from "./rateLimit.ts";

const TRUSTED_SHARE_HOST_REGEX =
  /^(?:wasechat-c6d1f\.web\.app|wasechat-c6d1f\.firebaseapp\.com|wasechat\.abrdns\.com|ais-(?:dev|pre)-6ojzjvjuc57edlq5kzxhjo-[a-z0-9-]+\.[a-z0-9-]+\.run\.app|(?:localhost|127\.0\.0\.1)(?::\d{1,5})?)$/i;

export function isTrustedPublicHost(hostRaw: string): boolean {
  const cleaned = String(hostRaw || "").trim();
  if (!cleaned || cleaned.length > 253) return false;
  return TRUSTED_SHARE_HOST_REGEX.test(cleaned);
}

export function resolvePublicBaseUrl(req: any): string {
  const envAppUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envAppUrl) {
    try {
      const u = new URL(envAppUrl);
      if (u.protocol === "https:" || u.protocol === "http:") {
        return u.origin;
      }
    } catch {}
  }
  const protoRaw = String(req?.headers?.["x-forwarded-proto"] || req?.protocol || "https")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const hostRaw = String(req?.headers?.["x-forwarded-host"] || req?.headers?.host || "")
    .split(",")[0]
    .trim();
  if (!isTrustedPublicHost(hostRaw)) {
    return "https://wasechat-c6d1f.web.app";
  }
  const isLoopback = /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i.test(hostRaw);
  const proto = isLoopback && protoRaw === "http" ? "http" : "https";
  return `${proto}://${hostRaw}`;
}

function parseSafeQueryCount(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(99_999_999, Math.floor(n));
}

function setSvgOgpHeaders(res: any): void {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
}

function setShareHtmlHeaders(res: any): void {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
  );
}

export function registerOgpShareRoutes(app: Express): void {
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

    setSvgOgpHeaders(res);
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

    setShareHtmlHeaders(res);
    return res.status(200).send(html);
  });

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

    setSvgOgpHeaders(res);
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

    setShareHtmlHeaders(res);
    return res.status(200).send(html);
  });
}
