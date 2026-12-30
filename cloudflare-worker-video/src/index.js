const DEFAULT_ALLOWED_ORIGINS = [
  "https://wasechat-c6d1f.web.app",
  "https://wasechat-c6d1f.firebaseapp.com",
  "https://wasechat.abrdns.com",
  "https://ais-dev-6ojzjvjuc57edlq5kzxhjo-*.run.app",
  "https://ais-pre-6ojzjvjuc57edlq5kzxhjo-*.run.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

const FIREBASE_APP_ID = "c_68da442d1d346823_migration_html-842";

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
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-Firebase-AppCheck";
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
  const token = String(idToken || "").trim();
  if (!token || token.length > 16384) throw new Error("Invalid ID token length");
  const parts = token.split(".");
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
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) throw new Error("Missing subject");
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) throw new Error("Token expired");
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) throw new Error("Invalid token issue time");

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

    const projectId = String(env.FIREBASE_PROJECT_ID || FIREBASE_APP_ID).trim();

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
