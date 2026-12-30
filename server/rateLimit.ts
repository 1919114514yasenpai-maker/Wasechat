import { isAllowedWebAuthnOrigin } from "../src/lib/security/webauthnServer.ts";

export function isTrustedServerOrigin(origin: string): boolean {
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

const apiRateLimits = new Map<string, { count: number; resetAt: number }>();

export function checkApiRateLimit(
  req: any,
  bucket: string,
  maxReq: number,
  windowMs = 60_000
): boolean {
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

export function createUidRateLimiter(windowMs: number) {
  const limits = new Map<string, { count: number; resetAt: number }>();
  return function checkUidLimit(uid: string, maxReq: number): boolean {
    const now = Date.now();
    if (limits.size > 2000) {
      for (const [k, v] of limits.entries()) {
        if (now > v.resetAt) limits.delete(k);
      }
    }
    if (limits.size >= 5000) {
      const excess = limits.size - 4500;
      let removed = 0;
      for (const k of limits.keys()) {
        limits.delete(k);
        if (++removed >= excess) break;
      }
    }
    const cur = limits.get(uid);
    if (!cur || now > cur.resetAt) {
      limits.set(uid, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (cur.count >= maxReq) return false;
    cur.count += 1;
    return true;
  };
}
