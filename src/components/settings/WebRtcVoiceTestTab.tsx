import React from 'react';
import Icon from '../common/Icon';
import {
  buildMediaConstraints,
  buildRtcConfig,
  preferHighQualityOpusInSdp,
} from '../../lib/chat/webrtcHelpers';
import {
  extractWebRtcAudioStats,
  parseIceCandidateSummary,
  sanitizeIceServerSummary,
  summarizeIceCandidates,
  summarizeLatencySamples,
  type AudioStatsPrevSample,
  type ExtractedAudioStats,
  type IceCandidateSummary,
  type ParsedIceCandidate,
} from '../../lib/chat/webrtcDiagnostics';
import { useI18n } from '../../lib/i18n/useI18n';
import { LatencyHistoryCard, getQualityBadgeClasses } from './ConnectionTestShared';

export interface WebRtcVoiceTestTabProps {
  theme: string;
  styles: any;
  onCopyText: (text: string, label: string) => void;
}

type TestPhase = 'idle' | 'running' | 'completed' | 'error';

const AUTO_STOP_MS = 10_000;
const PING_INTERVAL_MS = 250;
const STATS_INTERVAL_MS = 500;
const MAX_HISTORY_BARS = 32;

export const WebRtcVoiceTestTab: React.FC<WebRtcVoiceTestTabProps> = ({
  theme,
  styles,
  onCopyText,
}) => {
  const { t } = useI18n();
  const [phase, setPhase] = React.useState<TestPhase>('idle');
  const [includeMic, setIncludeMic] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState('');
  const [errorMessage, setErrorMessage] = React.useState('');
  const [elapsedSec, setElapsedSec] = React.useState(0);
  const [connectionState, setConnectionState] = React.useState<string>('new');
  const [iceSummary, setIceSummary] = React.useState<IceCandidateSummary | null>(null);
  const [audioStats, setAudioStats] = React.useState<ExtractedAudioStats | null>(null);
  const [latencySamples, setLatencySamples] = React.useState<number[]>([]);
  const [micLevel, setMicLevel] = React.useState<number>(0);
  const [micInfo, setMicInfo] = React.useState<string>('');
  const [setupTimeMs, setSetupTimeMs] = React.useState<number | null>(null);

  const pc1Ref = React.useRef<RTCPeerConnection | null>(null);
  const pc2Ref = React.useRef<RTCPeerConnection | null>(null);
  const dcRef = React.useRef<RTCDataChannel | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const timersRef = React.useRef<Array<ReturnType<typeof setInterval> | ReturnType<typeof setTimeout>>>([]);
  const prevAudioSampleRef = React.useRef<AudioStatsPrevSample | null>(null);
  const pingSeqRef = React.useRef(0);
  const pendingPingsRef = React.useRef<Map<number, number>>(new Map());
  const runIdRef = React.useRef(0);

  const serverConfigSummary = React.useMemo(() => {
    const cfg = buildRtcConfig();
    return sanitizeIceServerSummary(cfg.iceServers || []);
  }, []);

  const hasWebRtcSupport =
    typeof window !== 'undefined' && typeof window.RTCPeerConnection !== 'undefined';
  const hasMediaSupport =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';

  const cleanupResources = React.useCallback(() => {
    for (const timer of timersRef.current) {
      clearInterval(timer as ReturnType<typeof setInterval>);
      clearTimeout(timer as ReturnType<typeof setTimeout>);
    }
    timersRef.current = [];
    if (rafRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (dcRef.current) {
      try {
        dcRef.current.close();
      } catch {}
      dcRef.current = null;
    }
    if (pc1Ref.current) {
      try {
        pc1Ref.current.close();
      } catch {}
      pc1Ref.current = null;
    }
    if (pc2Ref.current) {
      try {
        pc2Ref.current.close();
      } catch {}
      pc2Ref.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {}
      audioCtxRef.current = null;
    }
    pendingPingsRef.current.clear();
    prevAudioSampleRef.current = null;
  }, []);

  React.useEffect(() => {
    return () => {
      runIdRef.current += 1;
      cleanupResources();
    };
  }, [cleanupResources]);

  const stopTest = React.useCallback(
    (nextPhase: TestPhase = 'completed') => {
      runIdRef.current += 1;
      cleanupResources();
      setMicLevel(0);
      setPhase(nextPhase);
      if (nextPhase === 'completed') {
        setStatusMessage(t('rtcTest.statusCompleted'));
      }
    },
    [cleanupResources, t]
  );

  const startTest = React.useCallback(async () => {
    if (!hasWebRtcSupport) {
      setPhase('error');
      setErrorMessage(t('rtcTest.errUnsupported'));
      return;
    }

    cleanupResources();
    const myRunId = ++runIdRef.current;
    const startedAt = performance.now();

    setPhase('running');
    setErrorMessage('');
    setStatusMessage(t('rtcTest.statusGathering'));
    setElapsedSec(0);
    setConnectionState('connecting');
    setIceSummary(null);
    setAudioStats(null);
    setLatencySamples([]);
    setMicLevel(0);
    setMicInfo('');
    setSetupTimeMs(null);

    try {
      const rtcConfig = buildRtcConfig();
      const gatheredCandidates: ParsedIceCandidate[] = [];
      let gatheringStartMs = performance.now();
      let gatheringDoneMs: number | null = null;

      let localStream: MediaStream | null = null;
      if (includeMic) {
        if (!hasMediaSupport) {
          setMicInfo(t('rtcTest.micUnavailable'));
        } else {
          try {
            localStream = await navigator.mediaDevices.getUserMedia(buildMediaConstraints('audio'));
            if (runIdRef.current !== myRunId) {
              localStream.getTracks().forEach((tr) => tr.stop());
              return;
            }
            streamRef.current = localStream;
            const audioTrack = localStream.getAudioTracks()[0];
            if (audioTrack) {
              const settings = audioTrack.getSettings?.() || {};
              const rate = settings.sampleRate ? `${Math.round(settings.sampleRate / 1000)}kHz` : 'audio';
              const aec = settings.echoCancellation ? 'AEC:ON' : 'AEC:OFF';
              setMicInfo(`${rate} / ${aec}`);
            }

            const AudioCtx =
              (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
                .AudioContext ||
              (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (AudioCtx) {
              const audioCtx = new AudioCtx();
              audioCtxRef.current = audioCtx;
              const src = audioCtx.createMediaStreamSource(localStream);
              const analyser = audioCtx.createAnalyser();
              analyser.fftSize = 256;
              src.connect(analyser);
              const buf = new Uint8Array(analyser.frequencyBinCount);
              const sampleMic = () => {
                if (runIdRef.current !== myRunId) return;
                analyser.getByteTimeDomainData(buf);
                let sumSq = 0;
                for (let i = 0; i < buf.length; i++) {
                  const norm = (buf[i] - 128) / 128;
                  sumSq += norm * norm;
                }
                const rms = Math.sqrt(sumSq / buf.length);
                setMicLevel(Math.min(100, Math.round(rms * 240)));
                rafRef.current = window.requestAnimationFrame(sampleMic);
              };
              rafRef.current = window.requestAnimationFrame(sampleMic);
            }
          } catch {
            setMicInfo(t('rtcTest.micDenied'));
          }
        }
      }

      const pc1 = new RTCPeerConnection(rtcConfig);
      const pc2 = new RTCPeerConnection(rtcConfig);
      pc1Ref.current = pc1;
      pc2Ref.current = pc2;

      if (localStream) {
        for (const track of localStream.getTracks()) {
          pc1.addTrack(track, localStream);
        }
      } else {
        pc1.addTransceiver('audio', { direction: 'sendrecv' });
      }

      const probeChannel = pc1.createDataChannel('wasechat-diag', { ordered: false, maxRetransmits: 0 });
      dcRef.current = probeChannel;

      pc2.ondatachannel = (ev) => {
        const ch = ev.channel;
        ch.onmessage = (msgEv) => {
          if (typeof msgEv.data === 'string' && msgEv.data.startsWith('ping:')) {
            try {
              ch.send(`pong:${msgEv.data.slice(5)}`);
            } catch {}
          }
        };
      };

      probeChannel.onmessage = (msgEv) => {
        if (runIdRef.current !== myRunId) return;
        if (typeof msgEv.data === 'string' && msgEv.data.startsWith('pong:')) {
          const seq = Number(msgEv.data.slice(5));
          const sentAt = pendingPingsRef.current.get(seq);
          if (typeof sentAt === 'number') {
            pendingPingsRef.current.delete(seq);
            const rtt = Math.max(0, performance.now() - sentAt);
            setLatencySamples((prev) => [...prev.slice(-(MAX_HISTORY_BARS - 1)), rtt]);
          }
        }
      };

      const handleCandidate = (peer: RTCPeerConnection, target: RTCPeerConnection) => {
        peer.onicecandidate = (ev) => {
          if (runIdRef.current !== myRunId) return;
          if (ev.candidate) {
            const parsed = parseIceCandidateSummary(ev.candidate.candidate);
            if (parsed) {
              gatheredCandidates.push(parsed);
              setIceSummary(summarizeIceCandidates(gatheredCandidates, gatheringDoneMs));
            }
            void target.addIceCandidate(ev.candidate).catch(() => {});
          } else if (peer === pc1 && gatheringDoneMs === null) {
            gatheringDoneMs = performance.now() - gatheringStartMs;
            setIceSummary(summarizeIceCandidates(gatheredCandidates, gatheringDoneMs));
          }
        };
      };

      handleCandidate(pc1, pc2);
      handleCandidate(pc2, pc1);

      pc1.onconnectionstatechange = () => {
        if (runIdRef.current !== myRunId) return;
        const st = pc1.connectionState || 'unknown';
        setConnectionState(st);
        if (st === 'connected') {
          setSetupTimeMs(Math.round(performance.now() - startedAt));
          setStatusMessage(t('rtcTest.statusMeasuring'));
        } else if (st === 'failed') {
          setErrorMessage(t('rtcTest.errConnectionFailed'));
          stopTest('error');
        }
      };

      gatheringStartMs = performance.now();
      const offer = await pc1.createOffer({ offerToReceiveAudio: true });
      const tunedOfferSdp = offer.sdp ? preferHighQualityOpusInSdp(offer.sdp) : offer.sdp;
      await pc1.setLocalDescription({ type: 'offer', sdp: tunedOfferSdp });
      await pc2.setRemoteDescription(pc1.localDescription!);

      const answer = await pc2.createAnswer();
      const tunedAnswerSdp = answer.sdp ? preferHighQualityOpusInSdp(answer.sdp) : answer.sdp;
      await pc2.setLocalDescription({ type: 'answer', sdp: tunedAnswerSdp });
      await pc1.setRemoteDescription(pc2.localDescription!);

      const pingTimer = setInterval(() => {
        if (runIdRef.current !== myRunId) return;
        if (probeChannel.readyState !== 'open') return;
        const seq = ++pingSeqRef.current;
        pendingPingsRef.current.set(seq, performance.now());
        if (pendingPingsRef.current.size > 40) {
          const oldest = pendingPingsRef.current.keys().next().value;
          if (typeof oldest === 'number') pendingPingsRef.current.delete(oldest);
        }
        try {
          probeChannel.send(`ping:${seq}`);
        } catch {}
      }, PING_INTERVAL_MS);

      const statsTimer = setInterval(() => {
        if (runIdRef.current !== myRunId) return;
        void pc2
          .getStats()
          .then((report) => {
            if (runIdRef.current !== myRunId) return;
            const rows: Record<string, any>[] = [];
            report.forEach((val) => rows.push(val as Record<string, any>));
            const extracted = extractWebRtcAudioStats(rows, prevAudioSampleRef.current);
            if (extracted.nextPrevSample) {
              prevAudioSampleRef.current = extracted.nextPrevSample;
            }
            setAudioStats(extracted);
          })
          .catch(() => {});
      }, STATS_INTERVAL_MS);

      const elapsedTimer = setInterval(() => {
        if (runIdRef.current !== myRunId) return;
        setElapsedSec((prev) => prev + 1);
      }, 1000);

      const autoStopTimer = setTimeout(() => {
        if (runIdRef.current !== myRunId) return;
        stopTest('completed');
      }, AUTO_STOP_MS);

      timersRef.current.push(pingTimer, statsTimer, elapsedTimer, autoStopTimer);
    } catch {
      if (runIdRef.current !== myRunId) return;
      cleanupResources();
      setPhase('error');
      setErrorMessage(t('rtcTest.errStartFailed'));
    }
  }, [cleanupResources, hasMediaSupport, hasWebRtcSupport, includeMic, stopTest, t]);

  const latencySummary = React.useMemo(() => summarizeLatencySamples(latencySamples), [latencySamples]);

  const handleCopyReport = () => {
    const report = {
      type: 'wasechat_webrtc_audio_diag',
      testedAt: new Date().toISOString(),
      connectionState,
      setupTimeMs,
      servers: serverConfigSummary,
      ice: iceSummary,
      audioStats: audioStats
        ? {
            quality: audioStats.quality,
            jitterMs: audioStats.jitterMs,
            codec: audioStats.codec,
            localCandidateType: audioStats.localCandidateType,
            remoteCandidateType: audioStats.remoteCandidateType,
            protocol: audioStats.protocol,
          }
        : null,
      latencyProbe: latencySummary,
    };
    onCopyText(JSON.stringify(report, null, 2), t('rtcTest.reportLabel'));
  };

  const natLabel = !iceSummary
    ? '—'
    : iceSummary.natStatus === 'relay_ready'
      ? t('rtcTest.natRelay')
      : iceSummary.natStatus === 'stun_ready'
        ? t('rtcTest.natStun')
        : iceSummary.natStatus === 'host_only'
          ? t('rtcTest.natHostOnly')
          : t('rtcTest.natNone');

  return (
    <>
      <div
        className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
          theme === 'dark' ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <label className="flex items-center gap-2 font-bold cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeMic}
            disabled={phase === 'running'}
            onChange={(e) => setIncludeMic(e.target.checked)}
            className="w-4 h-4 accent-sky-600"
          />
          <span>{t('rtcTest.includeMic')}</span>
        </label>
        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
          STUN:{serverConfigSummary.stunCount} / TURN:{serverConfigSummary.turnCount}
        </div>
      </div>

      <div className="flex gap-2">
        {phase === 'running' ? (
          <button
            type="button"
            onClick={() => stopTest('completed')}
            className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-1.5 transition"
          >
            <Icon name="PhoneOff" size={14} />
            <span>{t('rtcTest.stopBtn')} ({elapsedSec}s)</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void startTest()}
            className="flex-1 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-1.5 transition"
          >
            <Icon name="Activity" size={14} />
            <span>{t('rtcTest.startBtn')}</span>
          </button>
        )}
        <button
          type="button"
          disabled={!iceSummary && latencySamples.length === 0}
          onClick={handleCopyReport}
          className={`py-2.5 px-3 rounded-xl border text-xs font-black cursor-pointer disabled:opacity-40 flex items-center gap-1.5 shrink-0 ${styles.bgInput} ${styles.borderMain}`}
        >
          <Icon name="Copy" size={14} />
          <span>{t('rtcTest.copyBtn')}</span>
        </button>
      </div>

      {(statusMessage || errorMessage) && (
        <div
          className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
            errorMessage
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-300'
              : 'bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300'
          }`}
        >
          <span>{errorMessage || statusMessage}</span>
          <span className="font-mono text-[10px] opacity-80 shrink-0">{connectionState}</span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className={`p-3 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] font-bold text-slate-400">{t('rtcTest.metricQuality')}</div>
          <div
            className={`mt-1 inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-black ${getQualityBadgeClasses(
              audioStats?.quality.level
            )}`}
          >
            {audioStats?.quality.label || '—'}
          </div>
        </div>
        <div className={`p-3 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] font-bold text-slate-400">{t('rtcTest.metricAvgRtt')}</div>
          <div className="mt-1 text-base font-mono font-black">
            {latencySummary.avgMs !== null
              ? `${latencySummary.avgMs} ms`
              : audioStats?.quality.rttMs !== null && audioStats?.quality.rttMs !== undefined
                ? `${audioStats.quality.rttMs} ms`
                : '—'}
          </div>
        </div>
        <div className={`p-3 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] font-bold text-slate-400">{t('rtcTest.metricJitter')}</div>
          <div className="mt-1 text-base font-mono font-black">
            {audioStats?.jitterMs !== null && audioStats?.jitterMs !== undefined
              ? `${audioStats.jitterMs} ms`
              : latencySummary.jitterMs !== null
                ? `${latencySummary.jitterMs} ms`
                : '—'}
          </div>
        </div>
        <div className={`p-3 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] font-bold text-slate-400">{t('rtcTest.metricLoss')}</div>
          <div className="mt-1 text-base font-mono font-black">
            {audioStats?.quality.packetLossPct !== null && audioStats?.quality.packetLossPct !== undefined
              ? `${audioStats.quality.packetLossPct}%`
              : '—'}
          </div>
        </div>
      </div>

      <LatencyHistoryCard
        theme={theme}
        samples={latencySamples}
        minBarFloorMs={10}
        keyPrefix="rtc"
        thresholds={{ good: 50, fair: 120, poor: 250 }}
        summaryText={`min:${latencySummary.minMs ?? '—'} / p95:${latencySummary.p95Ms ?? '—'} / max:${latencySummary.maxMs ?? '—'} ms`}
      />

      <div
        className={`p-3.5 rounded-2xl border space-y-2 text-[11px] ${
          theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2 font-black">
          <span>{t('rtcTest.iceTitle')}</span>
          <span className="font-mono text-[10px] text-slate-400">
            {iceSummary?.gatheringMs !== null && iceSummary?.gatheringMs !== undefined
              ? `${iceSummary.gatheringMs} ms`
              : '—'}
          </span>
        </div>
        <div className="font-bold text-slate-600 dark:text-slate-300">{natLabel}</div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 font-mono text-[10px]">
          <div className="px-2 py-1 rounded-lg bg-slate-500/10 text-center">
            <div className="text-[9px] text-slate-400">host</div>
            <div className="font-black">{iceSummary?.host ?? 0}</div>
          </div>
          <div className="px-2 py-1 rounded-lg bg-sky-500/10 text-center text-sky-600 dark:text-sky-300">
            <div className="text-[9px] opacity-80">srflx</div>
            <div className="font-black">{iceSummary?.srflx ?? 0}</div>
          </div>
          <div className="px-2 py-1 rounded-lg bg-emerald-500/10 text-center text-emerald-600 dark:text-emerald-300">
            <div className="text-[9px] opacity-80">relay</div>
            <div className="font-black">{iceSummary?.relay ?? 0}</div>
          </div>
          <div className="px-2 py-1 rounded-lg bg-slate-500/10 text-center">
            <div className="text-[9px] text-slate-400">UDP</div>
            <div className="font-black">{iceSummary?.udp ?? 0}</div>
          </div>
          <div className="px-2 py-1 rounded-lg bg-slate-500/10 text-center">
            <div className="text-[9px] text-slate-400">TCP</div>
            <div className="font-black">{iceSummary?.tcp ?? 0}</div>
          </div>
          <div className="px-2 py-1 rounded-lg bg-slate-500/10 text-center">
            <div className="text-[9px] text-slate-400">setup</div>
            <div className="font-black">{setupTimeMs !== null ? `${setupTimeMs}ms` : '—'}</div>
          </div>
        </div>
        {(audioStats?.codec || audioStats?.localCandidateType || audioStats?.quality.kbps !== null) && (
          <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {audioStats?.codec && <span>codec:{audioStats.codec}</span>}
            {audioStats?.protocol && <span>proto:{audioStats.protocol}</span>}
            {audioStats?.localCandidateType && (
              <span>
                pair:{audioStats.localCandidateType}→{audioStats.remoteCandidateType || '?'}
              </span>
            )}
            {audioStats?.quality.kbps !== null && audioStats?.quality.kbps !== undefined && (
              <span>rate:{audioStats.quality.kbps} kbps</span>
            )}
          </div>
        )}
      </div>

      {includeMic && (
        <div
          className={`p-3.5 rounded-2xl border space-y-2 text-[11px] ${
            theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-black">
            <span className="flex items-center gap-1.5">
              <Icon name="Mic" size={13} className="text-sky-500" />
              {t('rtcTest.micTitle')}
            </span>
            <span className="font-mono text-[10px] text-slate-400">{micInfo || '—'}</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-500/15 overflow-hidden">
            <div
              style={{ width: `${micLevel}%` }}
              className="h-full bg-gradient-to-r from-emerald-500 via-sky-500 to-amber-500 transition-all duration-75"
            />
          </div>
        </div>
      )}

      <p className="text-[10px] font-semibold text-slate-400 leading-relaxed px-1">
        {t('rtcTest.note')}
      </p>
    </>
  );
};

export default WebRtcVoiceTestTab;
