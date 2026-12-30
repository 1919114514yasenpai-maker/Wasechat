import express, { type Express } from "express";
import { checkApiRateLimit } from "./rateLimit.ts";

const NETTEST_MAX_BYTES = 2 * 1024 * 1024;
const NETTEST_MIN_BYTES = 16 * 1024;
const NETTEST_DEFAULT_BYTES = 512 * 1024;

const NETTEST_PAYLOAD_BUFFER = (() => {
  // Deterministic non-repeating byte pattern so HTTP compression does not inflate throughput numbers.
  const buf = Buffer.allocUnsafe(NETTEST_MAX_BYTES);
  let seed = 0x9e3779b9;
  for (let i = 0; i < buf.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    buf[i] = seed & 0xff;
  }
  return buf;
})();

export function registerNettestRoutes(app: Express): void {
  app.get("/api/nettest/ping", (req: any, res: any) => {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    res.set("X-Content-Type-Options", "nosniff");
    if (!checkApiRateLimit(req, "nettest-ping", 120)) {
      return res.status(429).json({ ok: false, error: "測定回数の上限に達しました" });
    }
    return res.json({ ok: true, serverTime: Date.now() });
  });

  app.get("/api/nettest/download", (req: any, res: any) => {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Encoding", "identity");
    if (!checkApiRateLimit(req, "nettest-download", 24)) {
      return res.status(429).json({ ok: false, error: "測定回数の上限に達しました" });
    }
    const rawBytes = Number(req.query?.bytes);
    const byteLength = Number.isFinite(rawBytes)
      ? Math.max(NETTEST_MIN_BYTES, Math.min(NETTEST_MAX_BYTES, Math.floor(rawBytes)))
      : NETTEST_DEFAULT_BYTES;
    res.set("Content-Type", "application/octet-stream");
    res.set("Content-Length", String(byteLength));
    return res.status(200).send(NETTEST_PAYLOAD_BUFFER.subarray(0, byteLength));
  });

  app.post(
    "/api/nettest/upload",
    express.raw({ type: ["application/octet-stream", "text/plain"], limit: "2mb" }),
    (req: any, res: any) => {
      res.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      res.set("X-Content-Type-Options", "nosniff");
      if (!checkApiRateLimit(req, "nettest-upload", 24)) {
        return res.status(429).json({ ok: false, error: "測定回数の上限に達しました" });
      }
      const receivedBytes = Buffer.isBuffer(req.body)
        ? req.body.byteLength
        : typeof req.body === "string"
          ? Buffer.byteLength(req.body)
          : 0;
      return res.json({ ok: true, receivedBytes, serverTime: Date.now() });
    }
  );
}
