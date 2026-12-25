import { translate } from '../i18n';

export type CallMode = 'audio' | 'video';
export type CallScope = 'dm' | 'private';
export type CallStatus =
  | 'ringing'
  | 'accepted'
  | 'active'
  | 'rejected'
  | 'ended'
  | 'missed'
  | 'busy';

export type CallQualityLevel = 'excellent' | 'good' | 'fair' | 'poor' | 'unknown';

export interface CallQualityMetrics {
  level: CallQualityLevel;
  label: string;
  rttMs: number | null;
  packetLossPct: number | null;
  kbps: number | null;
}

export interface CallPeerPresence {
  uid: string;
  userId: string;
  joinedAt: number;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing?: boolean;
}

export interface WebRtcCallRecord {
  id: string;
  roomId: string;
  mode: CallMode;
  scope: CallScope;
  callerId: string;
  callerUid: string;
  calleeId: string;
  calleeUid: string;
  participantUids: string[];
  status: CallStatus;
  activePeers?: Record<string, CallPeerPresence>;
  createdAt: number;
  updatedAt: number;
  answeredAt?: number;
  endedAt?: number;
  endedBy?: string;
}

export interface WebRtcSignalRecord {
  id: string;
  type: 'offer' | 'answer' | 'candidate';
  senderUid: string;
  senderId: string;
  targetUid: string;
  sdp?: string;
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  createdAt: number;
}

export const CALL_RING_TIMEOUT_MS = 45_000;
export const CALL_STALE_RINGING_MS = 60_000;
export const CALL_MAX_PRIVATE_PEERS = 6;
export const CALL_MAX_SDP_LENGTH = 24_000;
export const CALL_MAX_CANDIDATE_LENGTH = 2_000;
export const CALL_SIGNAL_TIMEOUT_MS = 4_000;

export function withSignalingTimeout<T>(
  promise: Promise<T>,
  timeoutMs = CALL_SIGNAL_TIMEOUT_MS,
  label = 'Signaling operation'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${timeoutMs}ms`);
      (err as any).code = 'SIGNALING_TIMEOUT';
      reject(err);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  });
}

export function normalizeCallRecord(callId: string, raw: any): WebRtcCallRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const participantUids =
    raw.participants && typeof raw.participants === 'object'
      ? Object.keys(raw.participants)
      : Array.isArray(raw.participantUids)
        ? raw.participantUids.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
        : [];
  return {
    id: raw.id || callId,
    roomId: String(raw.roomId || ''),
    mode: raw.mode === 'video' ? 'video' : 'audio',
    scope: raw.scope === 'private' ? 'private' : 'dm',
    callerId: String(raw.callerId || ''),
    callerUid: String(raw.callerUid || ''),
    calleeId: String(raw.calleeId || ''),
    calleeUid: String(raw.calleeUid || ''),
    participantUids,
    status: raw.status || 'ringing',
    activePeers: raw.activePeers && typeof raw.activePeers === 'object' ? raw.activePeers : {},
    createdAt: Number(raw.createdAt) || 0,
    updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || 0,
    answeredAt: typeof raw.answeredAt === 'number' ? raw.answeredAt : undefined,
    endedAt: typeof raw.endedAt === 'number' ? raw.endedAt : undefined,
    endedBy: typeof raw.endedBy === 'string' ? raw.endedBy : undefined,
  };
}

export const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['stun:stun2.l.google.com:19302', 'stun:stun3.l.google.com:19302'] },
];

export interface TurnEnvConfig {
  turnUrls?: string;
  turnUsername?: string;
  turnCredential?: string;
}

export function buildIceServers(envConfig?: TurnEnvConfig): RTCIceServer[] {
  const servers: RTCIceServer[] = DEFAULT_STUN_SERVERS.map((entry) => ({
    urls: Array.isArray(entry.urls) ? [...entry.urls] : entry.urls,
  }));
  const rawUrls = (envConfig?.turnUrls || '').trim();
  if (!rawUrls) return servers;

  const parsedUrls = rawUrls
    .split(',')
    .map((u) => u.trim())
    .filter((u) => /^(turns?|stuns?):/i.test(u));

  if (parsedUrls.length === 0) return servers;

  const turnEntry: RTCIceServer = { urls: parsedUrls };
  if (envConfig?.turnUsername?.trim()) {
    turnEntry.username = envConfig.turnUsername.trim();
  }
  if (envConfig?.turnCredential?.trim()) {
    turnEntry.credential = envConfig.turnCredential.trim();
  }
  servers.push(turnEntry);
  return servers;
}

export function readRuntimeTurnConfig(): TurnEnvConfig {
  try {
    const metaEnv = (typeof import.meta !== 'undefined' ? (import.meta as any).env : undefined) || {};
    return {
      turnUrls: String(metaEnv.VITE_TURN_URLS || metaEnv.VITE_TURN_URL || ''),
      turnUsername: String(metaEnv.VITE_TURN_USERNAME || ''),
      turnCredential: String(metaEnv.VITE_TURN_CREDENTIAL || ''),
    };
  } catch {
    return {};
  }
}

export function buildRtcConfig(envConfig?: TurnEnvConfig): RTCConfiguration {
  return {
    iceServers: buildIceServers(envConfig ?? readRuntimeTurnConfig()),
    iceCandidatePoolSize: 4,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
  };
}

export function buildMediaConstraints(
  mode: CallMode,
  facingMode: 'user' | 'environment' = 'user',
  audioOnlyFallback = false
): MediaStreamConstraints {
  const audio: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
    sampleRate: 48_000,
    sampleSize: 16,
  };

  if (mode === 'audio' || audioOnlyFallback) {
    return { audio, video: false };
  }

  return {
    audio,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: 1280, max: 1920 },
      height: { ideal: 720, max: 1080 },
      frameRate: { ideal: 30, max: 30 },
    },
  };
}

export function buildScreenShareConstraints(): DisplayMediaStreamOptions {
  return {
    video: {
      width: { ideal: 1920, max: 2560 },
      height: { ideal: 1080, max: 1440 },
      frameRate: { ideal: 30, max: 60 },
    },
    audio: false,
  };
}

export function generateCallId(): string {
  const ts = Date.now().toString(36);
  let rand = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(8);
    crypto.getRandomValues(buf);
    rand = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    rand = Math.random().toString(36).slice(2, 12);
  }
  return `call_${ts}_${rand}`.slice(0, 64);
}

export function generateSignalId(prefix: 'off' | 'ans' | 'ice'): string {
  const ts = Date.now().toString(36);
  let rand = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(6);
    crypto.getRandomValues(buf);
    rand = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    rand = Math.random().toString(36).slice(2, 10);
  }
  return `sig_${prefix}_${ts}_${rand}`.slice(0, 64);
}

export function formatCallDuration(durationMs: number): string {
  const safeSec = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function isCallTerminalStatus(status?: string | null): boolean {
  return status === 'ended' || status === 'rejected' || status === 'missed' || status === 'busy';
}

export function isIncomingCallFresh(
  call: Pick<WebRtcCallRecord, 'status' | 'createdAt' | 'updatedAt' | 'scope'>,
  nowMs = Date.now()
): boolean {
  if (!call) return false;
  if (call.status !== 'ringing') return false;
  const refTime = typeof call.updatedAt === 'number' && call.updatedAt > 0 ? call.updatedAt : call.createdAt;
  if (typeof refTime !== 'number' || refTime <= 0) return false;
  return nowMs - refTime <= CALL_STALE_RINGING_MS;
}

export function shouldCreateOfferDeterministically(myUid: string, peerUid: string): boolean {
  return String(myUid) < String(peerUid);
}

export function classifyCallQuality(params: {
  rttMs?: number | null;
  packetLossPct?: number | null;
  kbps?: number | null;
}): CallQualityMetrics {
  const rttMs =
    typeof params.rttMs === 'number' && Number.isFinite(params.rttMs) && params.rttMs >= 0
      ? Math.round(params.rttMs)
      : null;
  const packetLossPct =
    typeof params.packetLossPct === 'number' &&
    Number.isFinite(params.packetLossPct) &&
    params.packetLossPct >= 0
      ? Number(params.packetLossPct.toFixed(1))
      : null;
  const kbps =
    typeof params.kbps === 'number' && Number.isFinite(params.kbps) && params.kbps >= 0
      ? Math.round(params.kbps)
      : null;

  if (rttMs === null && packetLossPct === null) {
    return { level: 'unknown', label: translate('call.qualityMeasuring'), rttMs, packetLossPct, kbps };
  }

  const rtt = rttMs ?? 0;
  const loss = packetLossPct ?? 0;

  if (rtt <= 80 && loss <= 1) {
    return { level: 'excellent', label: translate('call.qualityExcellent'), rttMs, packetLossPct, kbps };
  }
  if (rtt <= 180 && loss <= 3) {
    return { level: 'good', label: translate('call.qualityGood'), rttMs, packetLossPct, kbps };
  }
  if (rtt <= 350 && loss <= 7) {
    return { level: 'fair', label: translate('call.qualityFair'), rttMs, packetLossPct, kbps };
  }
  return { level: 'poor', label: translate('call.qualityPoor'), rttMs, packetLossPct, kbps };
}

export function isCallableRoomId(roomId?: string | null): boolean {
  if (!roomId || typeof roomId !== 'string') return false;
  if (roomId === 'private_rooms' || roomId === 'messages') return false;
  return roomId.startsWith('dm_') || roomId.startsWith('pri_');
}

export function isValidSdpPayload(sdp?: string | null): boolean {
  return typeof sdp === 'string' && sdp.length > 0 && sdp.length <= CALL_MAX_SDP_LENGTH;
}

export function isValidIceCandidatePayload(candidate?: string | null): boolean {
  return typeof candidate === 'string' && candidate.length > 0 && candidate.length <= CALL_MAX_CANDIDATE_LENGTH;
}

export function extractPreferredPeerUid(userDoc: any): string {
  if (!userDoc || typeof userDoc !== 'object') return '';
  if (typeof userDoc.authUid === 'string' && userDoc.authUid.trim()) {
    return userDoc.authUid.trim();
  }
  if (Array.isArray(userDoc.authUids)) {
    const first = userDoc.authUids.find((u: unknown) => typeof u === 'string' && u.trim());
    if (first) return first.trim();
  }
  return '';
}

export function extractAllKnownUserUids(userDoc: any): string[] {
  if (!userDoc || typeof userDoc !== 'object') return [];
  const set = new Set<string>();
  if (typeof userDoc.authUid === 'string' && userDoc.authUid.trim()) {
    set.add(userDoc.authUid.trim());
  }
  if (Array.isArray(userDoc.authUids)) {
    for (const u of userDoc.authUids) {
      if (typeof u === 'string' && u.trim()) set.add(u.trim());
    }
  }
  return Array.from(set);
}

export function preferHighQualityOpusInSdp(sdp: string): string {
  if (!sdp || typeof sdp !== 'string') return sdp;
  const lines = sdp.split('\r\n');
  let opusPayload: string | null = null;
  for (const line of lines) {
    const match = line.match(/^a=rtpmap:(\d+)\s+opus\/48000\/2/i);
    if (match) {
      opusPayload = match[1];
      break;
    }
  }
  if (!opusPayload) return sdp;

  const fmtpPrefix = `a=fmtp:${opusPayload} `;
  let foundFmtp = false;
  const nextLines = lines.map((line) => {
    if (!line.startsWith(fmtpPrefix)) return line;
    foundFmtp = true;
    const params = line.slice(fmtpPrefix.length);
    const additions: string[] = [];
    if (!/maxaveragebitrate=/i.test(params)) additions.push('maxaveragebitrate=64000');
    if (!/useinbandfec=/i.test(params)) additions.push('useinbandfec=1');
    if (!/usedtx=/i.test(params)) additions.push('usedtx=1');
    if (additions.length === 0) return line;
    const sep = params.trim().endsWith(';') || params.trim().length === 0 ? '' : ';';
    return `${fmtpPrefix}${params}${sep}${additions.join(';')}`;
  });

  if (!foundFmtp) {
    const rtpmapIdx = nextLines.findIndex((l) => l.startsWith(`a=rtpmap:${opusPayload} `));
    if (rtpmapIdx >= 0) {
      nextLines.splice(
        rtpmapIdx + 1,
        0,
        `${fmtpPrefix}minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=64000`
      );
    }
  }
  return nextLines.join('\r\n');
}

export function createRingtoneController(): {
  start: (pattern: 'incoming' | 'outgoing') => void;
  stop: () => void;
} {
  let ctx: AudioContext | null = null;
  let timer: number | null = null;

  const stop = () => {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearInterval(timer);
      timer = null;
    }
    if (ctx) {
      try {
        void ctx.close();
      } catch {}
      ctx = null;
    }
  };

  const playChime = (audioCtx: AudioContext, pattern: 'incoming' | 'outgoing') => {
    try {
      const now = audioCtx.currentTime;
      const tones =
        pattern === 'incoming'
          ? [
              { freq: 659.25, offset: 0, dur: 0.22 },
              { freq: 880, offset: 0.24, dur: 0.28 },
            ]
          : [{ freq: 440, offset: 0, dur: 0.45 }];

      for (const tone of tones) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(tone.freq, now + tone.offset);
        gain.gain.setValueAtTime(0.0001, now + tone.offset);
        gain.gain.exponentialRampToValueAtTime(pattern === 'incoming' ? 0.08 : 0.04, now + tone.offset + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.offset + tone.dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + tone.offset);
        osc.stop(now + tone.offset + tone.dur + 0.02);
      }
    } catch {}
  };

  const start = (pattern: 'incoming' | 'outgoing') => {
    stop();
    if (typeof window === 'undefined') return;
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      playChime(ctx, pattern);
      timer = window.setInterval(() => {
        if (!ctx) return;
        playChime(ctx, pattern);
      }, pattern === 'incoming' ? 2200 : 3000);
    } catch {
      stop();
    }
  };

  return { start, stop };
}
