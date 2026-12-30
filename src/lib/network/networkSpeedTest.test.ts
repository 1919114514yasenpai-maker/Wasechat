import {
  classifyNetworkSpeedGrade,
  computeThroughputMbps,
  createUploadPayload,
} from './networkSpeedTest';

describe('networkSpeedTest helpers', () => {
  it('computes throughput in Mbps accurately', () => {
    expect(computeThroughputMbps(1_000_000, 1000)).toBe(8);
    expect(computeThroughputMbps(500_000, 200)).toBe(20);
    expect(computeThroughputMbps(0, 1000)).toBeNull();
    expect(computeThroughputMbps(1000, 0)).toBeNull();
  });

  it('classifies network speed grades across ping and bandwidth ranges', () => {
    expect(classifyNetworkSpeedGrade({ avgPingMs: 22, downloadMbps: 80, uploadMbps: 25 })).toBe('excellent');
    expect(classifyNetworkSpeedGrade({ avgPingMs: 90, downloadMbps: 15, uploadMbps: 5 })).toBe('good');
    expect(classifyNetworkSpeedGrade({ avgPingMs: 210, downloadMbps: 3, uploadMbps: 1.5 })).toBe('fair');
    expect(classifyNetworkSpeedGrade({ avgPingMs: 420, downloadMbps: 0.8, uploadMbps: 0.4 })).toBe('poor');
    expect(classifyNetworkSpeedGrade({})).toBe('unknown');
  });

  it('generates bounded non-uniform upload payloads safely', () => {
    const p = createUploadPayload(4096);
    expect(p.byteLength).toBe(4096);
    const uniqueBytes = new Set(Array.from(p.slice(0, 64))).size;
    expect(uniqueBytes).toBeGreaterThan(20);
  });
});
