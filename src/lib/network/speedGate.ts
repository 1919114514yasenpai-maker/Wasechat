export interface NetworkConnectionSnapshot {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  addEventListener?: (type: string, cb: () => void) => void;
  removeEventListener?: (type: string, cb: () => void) => void;
}

export function getNetworkConnection(): NetworkConnectionSnapshot | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as any;
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

export function isSlowConnectionInfo(conn: NetworkConnectionSnapshot | null | undefined): boolean {
  if (!conn) return false;
  if (conn.saveData === true) return true;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') return true;
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.2) return true;
  if (typeof conn.rtt === 'number' && conn.rtt >= 400) return true;
  return false;
}

export function hasSufficientSpeedForVerification(opts: {
  lowDataMode: boolean;
  measuredLatencyMs: number | null;
  maxLatencyMs?: number;
}): { ok: boolean; reason: string } {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, reason: 'offline' };
  }
  if (opts.lowDataMode) {
    return { ok: false, reason: 'low_data_mode' };
  }
  const conn = getNetworkConnection();
  if (conn) {
    if (conn.saveData === true) return { ok: false, reason: 'save_data' };
    if (conn.effectiveType && conn.effectiveType !== '4g') {
      return { ok: false, reason: `slow_type_${conn.effectiveType}` };
    }
    if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.5) {
      return { ok: false, reason: 'low_downlink' };
    }
    if (typeof conn.rtt === 'number' && conn.rtt > 300) {
      return { ok: false, reason: 'high_rtt' };
    }
  }
  const maxLatency = opts.maxLatencyMs ?? 1800;
  if (typeof opts.measuredLatencyMs === 'number' && opts.measuredLatencyMs >= maxLatency) {
    return { ok: false, reason: 'high_boot_latency' };
  }
  return { ok: true, reason: 'sufficient' };
}

export function scheduleIdleTask(cb: () => void, timeoutMs = 1500): () => void {
  if (typeof window === 'undefined') return () => {};
  const win = window as any;
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(() => cb(), { timeout: timeoutMs });
    return () => {
      try {
        win.cancelIdleCallback(id);
      } catch {}
    };
  }
  const timer = window.setTimeout(cb, Math.min(timeoutMs, 900));
  return () => window.clearTimeout(timer);
}
