import { classifyCallQuality, type CallQualityMetrics } from './webrtcHelpers';

export type IceCandidateKind = 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';

export interface ParsedIceCandidate {
  kind: IceCandidateKind;
  protocol: string;
  port: number | null;
}

export interface IceCandidateSummary {
  total: number;
  host: number;
  srflx: number;
  prflx: number;
  relay: number;
  udp: number;
  tcp: number;
  gatheringMs: number | null;
  natStatus: 'relay_ready' | 'stun_ready' | 'host_only' | 'none';
}

export interface LatencySummary {
  count: number;
  latestMs: number | null;
  minMs: number | null;
  avgMs: number | null;
  maxMs: number | null;
  p95Ms: number | null;
  jitterMs: number | null;
}

export interface AudioStatsPrevSample {
  timestamp: number;
  bytesReceived: number;
  packetsReceived: number;
  packetsLost: number;
}

export interface ExtractedAudioStats {
  quality: CallQualityMetrics;
  jitterMs: number | null;
  codec: string | null;
  localCandidateType: string | null;
  remoteCandidateType: string | null;
  protocol: string | null;
  packetsReceived: number | null;
  packetsLost: number | null;
  nextPrevSample: AudioStatsPrevSample | null;
}

export function parseIceCandidateSummary(candidateLine: string): ParsedIceCandidate | null {
  const raw = String(candidateLine || '').trim();
  if (!raw || !raw.includes('typ ')) return null;

  const parts = raw.split(/\s+/);
  // RFC 8445: candidate:<foundation> <component> <protocol> <priority> <ip> <port> typ <type> ...
  const protocol = parts[2] ? parts[2].toLowerCase() : 'unknown';
  const portNum = parts[5] ? Number(parts[5]) : NaN;
  const typIdx = parts.indexOf('typ');
  const rawType = typIdx >= 0 && parts[typIdx + 1] ? parts[typIdx + 1].toLowerCase() : 'unknown';
  const kind: IceCandidateKind =
    rawType === 'host' || rawType === 'srflx' || rawType === 'prflx' || rawType === 'relay'
      ? rawType
      : 'unknown';

  return {
    kind,
    protocol: protocol === 'udp' || protocol === 'tcp' ? protocol : 'other',
    port: Number.isFinite(portNum) && portNum > 0 ? portNum : null,
  };
}

export function summarizeIceCandidates(
  candidates: ParsedIceCandidate[],
  gatheringMs: number | null = null
): IceCandidateSummary {
  let host = 0;
  let srflx = 0;
  let prflx = 0;
  let relay = 0;
  let udp = 0;
  let tcp = 0;

  for (const c of candidates) {
    if (c.kind === 'host') host += 1;
    else if (c.kind === 'srflx') srflx += 1;
    else if (c.kind === 'prflx') prflx += 1;
    else if (c.kind === 'relay') relay += 1;

    if (c.protocol === 'udp') udp += 1;
    else if (c.protocol === 'tcp') tcp += 1;
  }

  const total = candidates.length;
  const natStatus: IceCandidateSummary['natStatus'] =
    relay > 0
      ? 'relay_ready'
      : srflx > 0
        ? 'stun_ready'
        : host > 0
          ? 'host_only'
          : 'none';

  return {
    total,
    host,
    srflx,
    prflx,
    relay,
    udp,
    tcp,
    gatheringMs:
      typeof gatheringMs === 'number' && Number.isFinite(gatheringMs) && gatheringMs >= 0
        ? Math.round(gatheringMs)
        : null,
    natStatus,
  };
}

export function summarizeLatencySamples(samples: number[]): LatencySummary {
  const clean = samples.filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  if (clean.length === 0) {
    return {
      count: 0,
      latestMs: null,
      minMs: null,
      avgMs: null,
      maxMs: null,
      p95Ms: null,
      jitterMs: null,
    };
  }

  const sorted = [...clean].sort((a, b) => a - b);
  const sum = clean.reduce((acc, v) => acc + v, 0);
  const p95Idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);

  let jitterMs: number | null = null;
  if (clean.length >= 2) {
    let diffSum = 0;
    for (let i = 1; i < clean.length; i++) {
      diffSum += Math.abs(clean[i] - clean[i - 1]);
    }
    jitterMs = Number((diffSum / (clean.length - 1)).toFixed(1));
  }

  return {
    count: clean.length,
    latestMs: Number(clean[clean.length - 1].toFixed(1)),
    minMs: Number(sorted[0].toFixed(1)),
    avgMs: Number((sum / clean.length).toFixed(1)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(1)),
    p95Ms: Number(sorted[p95Idx].toFixed(1)),
    jitterMs,
  };
}

export function extractWebRtcAudioStats(
  report: Iterable<Record<string, any>>,
  prevSample?: AudioStatsPrevSample | null
): ExtractedAudioStats {
  const byId = new Map<string, Record<string, any>>();
  const reports: Record<string, any>[] = [];
  for (const item of report) {
    if (!item || typeof item !== 'object') continue;
    reports.push(item);
    if (typeof item.id === 'string') {
      byId.set(item.id, item);
    }
  }

  let rttMs: number | null = null;
  let localCandidateType: string | null = null;
  let remoteCandidateType: string | null = null;
  let protocol: string | null = null;

  const selectedPair =
    reports.find(
      (r) => r.type === 'candidate-pair' && (r.selected === true || r.nominated === true) && r.state === 'succeeded'
    ) ||
    reports.find((r) => r.type === 'candidate-pair' && r.state === 'succeeded');

  if (selectedPair) {
    if (typeof selectedPair.currentRoundTripTime === 'number' && selectedPair.currentRoundTripTime >= 0) {
      rttMs = selectedPair.currentRoundTripTime * 1000;
    }
    const localCand = typeof selectedPair.localCandidateId === 'string' ? byId.get(selectedPair.localCandidateId) : null;
    const remoteCand = typeof selectedPair.remoteCandidateId === 'string' ? byId.get(selectedPair.remoteCandidateId) : null;
    if (localCand) {
      localCandidateType = typeof localCand.candidateType === 'string' ? localCand.candidateType : null;
      protocol = typeof localCand.protocol === 'string' ? localCand.protocol.toLowerCase() : null;
    }
    if (remoteCand) {
      remoteCandidateType = typeof remoteCand.candidateType === 'string' ? remoteCand.candidateType : null;
    }
  }

  const inboundAudio = reports.find(
    (r) => r.type === 'inbound-rtp' && (r.kind === 'audio' || r.mediaType === 'audio')
  );

  let jitterMs: number | null = null;
  let codec: string | null = null;
  let packetsReceived: number | null = null;
  let packetsLost: number | null = null;
  let packetLossPct: number | null = null;
  let kbps: number | null = null;
  let nextPrevSample: AudioStatsPrevSample | null = null;

  if (inboundAudio) {
    if (typeof inboundAudio.jitter === 'number' && inboundAudio.jitter >= 0) {
      jitterMs = Number((inboundAudio.jitter * 1000).toFixed(1));
    }
    const rec = Number(inboundAudio.packetsReceived);
    const lost = Number(inboundAudio.packetsLost);
    const bytes = Number(inboundAudio.bytesReceived);
    const ts = Number(inboundAudio.timestamp);

    if (Number.isFinite(rec) && rec >= 0) packetsReceived = rec;
    if (Number.isFinite(lost) && lost >= 0) packetsLost = lost;

    if (prevSample && Number.isFinite(ts) && ts > prevSample.timestamp) {
      const dtSec = (ts - prevSample.timestamp) / 1000;
      if (dtSec > 0 && Number.isFinite(bytes) && bytes >= prevSample.bytesReceived) {
        kbps = ((bytes - prevSample.bytesReceived) * 8) / dtSec / 1000;
      }
      if (packetsReceived !== null && packetsLost !== null) {
        const dRec = Math.max(0, packetsReceived - prevSample.packetsReceived);
        const dLost = Math.max(0, packetsLost - prevSample.packetsLost);
        const totalDelta = dRec + dLost;
        if (totalDelta > 0) {
          packetLossPct = (dLost / totalDelta) * 100;
        }
      }
    } else if (packetsReceived !== null && packetsLost !== null && packetsReceived + packetsLost > 0) {
      packetLossPct = (packetsLost / (packetsReceived + packetsLost)) * 100;
    }

    if (typeof inboundAudio.codecId === 'string') {
      const codecReport = byId.get(inboundAudio.codecId);
      if (codecReport && typeof codecReport.mimeType === 'string') {
        const rate = typeof codecReport.clockRate === 'number' ? `/${codecReport.clockRate}` : '';
        codec = `${codecReport.mimeType}${rate}`;
      }
    }

    if (Number.isFinite(ts) && Number.isFinite(bytes) && packetsReceived !== null && packetsLost !== null) {
      nextPrevSample = {
        timestamp: ts,
        bytesReceived: bytes,
        packetsReceived,
        packetsLost,
      };
    }
  }

  return {
    quality: classifyCallQuality({ rttMs, packetLossPct, kbps }),
    jitterMs,
    codec,
    localCandidateType,
    remoteCandidateType,
    protocol,
    packetsReceived,
    packetsLost,
    nextPrevSample,
  };
}

export function sanitizeIceServerSummary(iceServers: RTCIceServer[]): {
  stunCount: number;
  turnCount: number;
  hasTurnCredentials: boolean;
} {
  let stunCount = 0;
  let turnCount = 0;
  let hasTurnCredentials = false;
  for (const server of iceServers) {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    for (const url of urls) {
      const lower = String(url || '').toLowerCase();
      if (lower.startsWith('turn:') || lower.startsWith('turns:')) {
        turnCount += 1;
        if (server.username && server.credential) {
          hasTurnCredentials = true;
        }
      } else if (lower.startsWith('stun:') || lower.startsWith('stuns:')) {
        stunCount += 1;
      }
    }
  }
  return { stunCount, turnCount, hasTurnCredentials };
}
