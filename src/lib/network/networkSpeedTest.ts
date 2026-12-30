import { summarizeLatencySamples, type LatencySummary } from '../chat/webrtcDiagnostics';

export type NetworkSpeedGrade = 'excellent' | 'good' | 'fair' | 'poor' | 'unknown';

export interface NetworkTestResult {
  testedAt: string;
  ping: LatencySummary;
  downloadMbps: number | null;
  downloadBytes: number;
  downloadMs: number | null;
  uploadMbps: number | null;
  uploadBytes: number;
  uploadMs: number | null;
  grade: NetworkSpeedGrade;
  connectionHint: {
    effectiveType?: string;
    downlinkMbps?: number;
    rttMs?: number;
  } | null;
  usedFallback?: boolean;
}

export function computeThroughputMbps(bytes: number, durationMs: number): number | null {
  if (!Number.isFinite(bytes) || !Number.isFinite(durationMs) || bytes <= 0 || durationMs <= 0) {
    return null;
  }
  const bits = bytes * 8;
  const seconds = durationMs / 1000;
  return Number((bits / seconds / 1_000_000).toFixed(2));
}

export function classifyNetworkSpeedGrade(params: {
  avgPingMs?: number | null;
  downloadMbps?: number | null;
  uploadMbps?: number | null;
}): NetworkSpeedGrade {
  const ping = typeof params.avgPingMs === 'number' && Number.isFinite(params.avgPingMs) ? params.avgPingMs : null;
  const dl = typeof params.downloadMbps === 'number' && Number.isFinite(params.downloadMbps) ? params.downloadMbps : null;
  const ul = typeof params.uploadMbps === 'number' && Number.isFinite(params.uploadMbps) ? params.uploadMbps : null;

  if (ping === null && dl === null && ul === null) return 'unknown';

  const okPing = ping ?? 0;
  const okDl = dl ?? 50;
  const okUl = ul ?? 15;

  if (okPing <= 60 && okDl >= 25 && okUl >= 8) return 'excellent';
  if (okPing <= 150 && okDl >= 8 && okUl >= 3) return 'good';
  if (okPing <= 300 && okDl >= 2 && okUl >= 1) return 'fair';
  return 'poor';
}

export function createUploadPayload(byteLength: number): Uint8Array {
  const safeLen = Math.max(1024, Math.min(2 * 1024 * 1024, Math.floor(byteLength)));
  const buf = new Uint8Array(safeLen);
  // Deterministic non-compressible byte sequence (avoids calling crypto.getRandomValues on large buffers).
  let state = 0x6d2b79f5;
  for (let i = 0; i < buf.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    buf[i] = state & 0xff;
  }
  return buf;
}

export function readBrowserConnectionHint(): NetworkTestResult['connectionHint'] {
  if (typeof navigator === 'undefined') return null;
  const conn = (navigator as Navigator & {
    connection?: { effectiveType?: string; downlink?: number; rtt?: number };
  }).connection;
  if (!conn) return null;
  return {
    effectiveType: typeof conn.effectiveType === 'string' ? conn.effectiveType : undefined,
    downlinkMbps: typeof conn.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : undefined,
    rttMs: typeof conn.rtt === 'number' && Number.isFinite(conn.rtt) ? conn.rtt : undefined,
  };
}

export async function measureRealHttpPing(params: {
  samples?: number;
  signal?: AbortSignal;
  onSample?: (samples: number[]) => void;
}): Promise<{ summary: LatencySummary; rawSamples: number[]; usedFallback: boolean }> {
  const totalSamples = Math.max(2, Math.min(12, params.samples ?? 6));
  const rawSamples: number[] = [];
  let usedFallback = false;

  for (let i = 0; i < totalSamples; i++) {
    if (params.signal?.aborted) break;
    const url = usedFallback
      ? `/manifest.webmanifest?t=${Date.now()}_${i}`
      : `/api/nettest/ping?t=${Date.now()}_${i}`;
    const start = performance.now();
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: params.signal,
    });
    if (!res.ok) {
      if (!usedFallback && i === 0 && (res.status === 404 || res.status === 405)) {
        usedFallback = true;
        i -= 1;
        continue;
      }
      throw new Error(`Ping HTTP ${res.status}`);
    }
    await res.arrayBuffer();
    const elapsed = Math.max(0, performance.now() - start);
    rawSamples.push(elapsed);
    params.onSample?.([...rawSamples]);
  }

  return {
    summary: summarizeLatencySamples(rawSamples),
    rawSamples,
    usedFallback,
  };
}

export async function measureRealDownloadSpeed(params: {
  bytes?: number;
  signal?: AbortSignal;
  onProgress?: (loadedBytes: number, totalBytes: number, liveMbps: number | null) => void;
}): Promise<{ mbps: number | null; bytes: number; durationMs: number }> {
  const targetBytes = Math.max(16 * 1024, Math.min(2 * 1024 * 1024, Math.floor(params.bytes ?? 1536 * 1024)));
  const start = performance.now();
  const res = await fetch(`/api/nettest/download?bytes=${targetBytes}&t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
    signal: params.signal,
  });
  if (!res.ok) {
    throw new Error(`Download HTTP ${res.status}`);
  }

  let loaded = 0;
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      loaded += value?.byteLength ?? 0;
      const elapsed = Math.max(1, performance.now() - start);
      params.onProgress?.(loaded, targetBytes, computeThroughputMbps(loaded, elapsed));
    }
  } else {
    const buf = await res.arrayBuffer();
    loaded = buf.byteLength;
    const elapsed = Math.max(1, performance.now() - start);
    params.onProgress?.(loaded, targetBytes, computeThroughputMbps(loaded, elapsed));
  }

  const durationMs = Math.max(1, performance.now() - start);
  return {
    mbps: computeThroughputMbps(loaded, durationMs),
    bytes: loaded,
    durationMs: Math.round(durationMs),
  };
}

export async function measureRealUploadSpeed(params: {
  bytes?: number;
  signal?: AbortSignal;
}): Promise<{ mbps: number | null; bytes: number; durationMs: number }> {
  const targetBytes = Math.max(16 * 1024, Math.min(1024 * 1024, Math.floor(params.bytes ?? 512 * 1024)));
  const payload = createUploadPayload(targetBytes);
  const start = performance.now();
  const res = await fetch(`/api/nettest/upload?t=${Date.now()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: payload as BodyInit,
    cache: 'no-store',
    signal: params.signal,
  });
  if (!res.ok) {
    throw new Error(`Upload HTTP ${res.status}`);
  }
  const data = (await res.json().catch(() => null)) as { receivedBytes?: number } | null;
  const durationMs = Math.max(1, performance.now() - start);
  const confirmedBytes =
    typeof data?.receivedBytes === 'number' && data.receivedBytes > 0
      ? data.receivedBytes
      : payload.byteLength;

  return {
    mbps: computeThroughputMbps(confirmedBytes, durationMs),
    bytes: confirmedBytes,
    durationMs: Math.round(durationMs),
  };
}
