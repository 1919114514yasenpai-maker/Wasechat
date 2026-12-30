import {
  extractWebRtcAudioStats,
  parseIceCandidateSummary,
  sanitizeIceServerSummary,
  summarizeIceCandidates,
  summarizeLatencySamples,
} from './webrtcDiagnostics';

describe('webrtcDiagnostics helpers', () => {
  it('parses ICE candidate type, protocol, and port without exposing IPs', () => {
    const host = parseIceCandidateSummary(
      'candidate:1 1 udp 2122260223 192.168.1.10 54321 typ host generation 0'
    );
    expect(host).toEqual({ kind: 'host', protocol: 'udp', port: 54321 });

    const srflx = parseIceCandidateSummary(
      'candidate:2 1 UDP 1686052607 203.0.113.5 60000 typ srflx raddr 192.168.1.10 rport 54321'
    );
    expect(srflx).toEqual({ kind: 'srflx', protocol: 'udp', port: 60000 });

    const relay = parseIceCandidateSummary(
      'candidate:3 1 tcp 1518280447 198.51.100.7 443 typ relay raddr 203.0.113.5 rport 60000'
    );
    expect(relay).toEqual({ kind: 'relay', protocol: 'tcp', port: 443 });
    expect(parseIceCandidateSummary('')).toBeNull();
  });

  it('summarizes ICE candidates and NAT status accurately', () => {
    const hostOnly = summarizeIceCandidates([{ kind: 'host', protocol: 'udp', port: 5000 }], 120);
    expect(hostOnly.natStatus).toBe('host_only');
    expect(hostOnly.gatheringMs).toBe(120);

    const stunReady = summarizeIceCandidates(
      [
        { kind: 'host', protocol: 'udp', port: 5000 },
        { kind: 'srflx', protocol: 'udp', port: 6000 },
      ],
      280
    );
    expect(stunReady.natStatus).toBe('stun_ready');

    const relayReady = summarizeIceCandidates(
      [
        { kind: 'srflx', protocol: 'udp', port: 6000 },
        { kind: 'relay', protocol: 'tcp', port: 443 },
      ],
      450
    );
    expect(relayReady.natStatus).toBe('relay_ready');
    expect(relayReady.tcp).toBe(1);
  });

  it('computes latency min, avg, max, p95, and jitter', () => {
    expect(summarizeLatencySamples([]).count).toBe(0);
    const stats = summarizeLatencySamples([10, 20, 30, 40, 100]);
    expect(stats.count).toBe(5);
    expect(stats.latestMs).toBe(100);
    expect(stats.minMs).toBe(10);
    expect(stats.maxMs).toBe(100);
    expect(stats.avgMs).toBe(40);
    expect(stats.p95Ms).toBe(100);
    expect(stats.jitterMs).toBe(22.5);
  });

  it('extracts WebRTC audio metrics from RTCStatsReport entries', () => {
    const first = extractWebRtcAudioStats([
      {
        id: 'pair1',
        type: 'candidate-pair',
        selected: true,
        state: 'succeeded',
        currentRoundTripTime: 0.042,
        localCandidateId: 'loc1',
        remoteCandidateId: 'rem1',
      },
      { id: 'loc1', type: 'local-candidate', candidateType: 'srflx', protocol: 'udp' },
      { id: 'rem1', type: 'remote-candidate', candidateType: 'host', protocol: 'udp' },
      { id: 'codec1', type: 'codec', mimeType: 'audio/opus', clockRate: 48000 },
      {
        id: 'in1',
        type: 'inbound-rtp',
        kind: 'audio',
        codecId: 'codec1',
        timestamp: 1000,
        bytesReceived: 1000,
        packetsReceived: 100,
        packetsLost: 0,
        jitter: 0.008,
      },
    ]);

    expect(first.quality.rttMs).toBe(42);
    expect(first.quality.level).toBe('excellent');
    expect(first.jitterMs).toBe(8);
    expect(first.codec).toBe('audio/opus/48000');
    expect(first.localCandidateType).toBe('srflx');
    expect(first.protocol).toBe('udp');

    const second = extractWebRtcAudioStats(
      [
        {
          id: 'pair1',
          type: 'candidate-pair',
          selected: true,
          state: 'succeeded',
          currentRoundTripTime: 0.05,
        },
        {
          id: 'in1',
          type: 'inbound-rtp',
          kind: 'audio',
          timestamp: 2000,
          bytesReceived: 9000,
          packetsReceived: 149,
          packetsLost: 1,
          jitter: 0.012,
        },
      ],
      first.nextPrevSample
    );

    expect(second.quality.kbps).toBe(64);
    expect(second.quality.packetLossPct).toBe(2);
    expect(second.quality.level).toBe('good');
  });

  it('summarizes ICE servers without exposing credentials', () => {
    const info = sanitizeIceServerSummary([
      { urls: ['stun:stun.example.com:3478', 'stun:stun2.example.com:3478'] },
      { urls: 'turn:turn.example.com:3478', username: 'u', credential: 'secret' },
    ]);
    expect(info).toEqual({ stunCount: 2, turnCount: 1, hasTurnCredentials: true });
    expect(JSON.stringify(info)).not.toContain('secret');
  });
});
