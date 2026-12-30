import React from 'react';
import Icon from '../common/Icon';
import { summarizeLatencySamples } from '../../lib/chat/webrtcDiagnostics';
import { useI18n } from '../../lib/i18n/useI18n';
import {
  classifyNetworkSpeedGrade,
  measureRealDownloadSpeed,
  measureRealHttpPing,
  measureRealUploadSpeed,
  readBrowserConnectionHint,
  type NetworkSpeedGrade,
  type NetworkTestResult,
} from '../../lib/network/networkSpeedTest';
import { LatencyHistoryCard, getQualityBadgeClasses } from './ConnectionTestShared';

export interface NetworkSpeedTestTabProps {
  theme: string;
  styles: any;
  onCopyText: (text: string, label: string) => void;
}

type NetTestPhase = 'idle' | 'ping' | 'download' | 'upload' | 'completed' | 'error';

export const NetworkSpeedTestTab: React.FC<NetworkSpeedTestTabProps> = ({
  theme,
  styles,
  onCopyText,
}) => {
  const { t } = useI18n();
  const [netPhase, setNetPhase] = React.useState<NetTestPhase>('idle');
  const [netError, setNetError] = React.useState('');
  const [netPingSamples, setNetPingSamples] = React.useState<number[]>([]);
  const [netDownloadProgress, setNetDownloadProgress] = React.useState(0);
  const [netLiveDownloadMbps, setNetLiveDownloadMbps] = React.useState<number | null>(null);
  const [netResult, setNetResult] = React.useState<NetworkTestResult | null>(null);
  const [netUsedFallback, setNetUsedFallback] = React.useState(false);

  const netAbortRef = React.useRef<AbortController | null>(null);
  const netRunIdRef = React.useRef(0);
  const connectionHint = React.useMemo(() => readBrowserConnectionHint(), []);

  const stopNetworkTest = React.useCallback(() => {
    netRunIdRef.current += 1;
    if (netAbortRef.current) {
      try {
        netAbortRef.current.abort();
      } catch {}
      netAbortRef.current = null;
    }
    setNetPhase((prev) => (prev === 'ping' || prev === 'download' || prev === 'upload' ? 'idle' : prev));
  }, []);

  React.useEffect(() => {
    return () => {
      netRunIdRef.current += 1;
      if (netAbortRef.current) {
        try {
          netAbortRef.current.abort();
        } catch {}
        netAbortRef.current = null;
      }
    };
  }, []);

  const startNetworkTest = React.useCallback(async () => {
    stopNetworkTest();
    const myRunId = ++netRunIdRef.current;
    const controller = new AbortController();
    netAbortRef.current = controller;

    setNetError('');
    setNetPingSamples([]);
    setNetDownloadProgress(0);
    setNetLiveDownloadMbps(null);
    setNetResult(null);
    setNetUsedFallback(false);
    setNetPhase('ping');

    try {
      const pingOut = await measureRealHttpPing({
        samples: 6,
        signal: controller.signal,
        onSample: (samples) => {
          if (netRunIdRef.current !== myRunId) return;
          setNetPingSamples(samples);
        },
      });
      if (netRunIdRef.current !== myRunId || controller.signal.aborted) return;

      setNetUsedFallback(pingOut.usedFallback);

      let downloadMbps: number | null = null;
      let downloadBytes = 0;
      let downloadMs: number | null = null;
      let uploadMbps: number | null = null;
      let uploadBytes = 0;
      let uploadMs: number | null = null;

      if (!pingOut.usedFallback) {
        setNetPhase('download');
        const dlOut = await measureRealDownloadSpeed({
          bytes: 1536 * 1024,
          signal: controller.signal,
          onProgress: (loaded, total, liveMbps) => {
            if (netRunIdRef.current !== myRunId) return;
            setNetDownloadProgress(Math.min(100, Math.round((loaded / Math.max(1, total)) * 100)));
            setNetLiveDownloadMbps(liveMbps);
          },
        });
        if (netRunIdRef.current !== myRunId || controller.signal.aborted) return;
        downloadMbps = dlOut.mbps;
        downloadBytes = dlOut.bytes;
        downloadMs = dlOut.durationMs;
        setNetDownloadProgress(100);

        setNetPhase('upload');
        const ulOut = await measureRealUploadSpeed({
          bytes: 512 * 1024,
          signal: controller.signal,
        });
        if (netRunIdRef.current !== myRunId || controller.signal.aborted) return;
        uploadMbps = ulOut.mbps;
        uploadBytes = ulOut.bytes;
        uploadMs = ulOut.durationMs;
      }

      const grade: NetworkSpeedGrade = classifyNetworkSpeedGrade({
        avgPingMs: pingOut.summary.avgMs,
        downloadMbps,
        uploadMbps,
      });

      setNetResult({
        testedAt: new Date().toISOString(),
        ping: pingOut.summary,
        downloadMbps,
        downloadBytes,
        downloadMs,
        uploadMbps,
        uploadBytes,
        uploadMs,
        grade,
        connectionHint,
        usedFallback: pingOut.usedFallback,
      });
      setNetPhase('completed');
    } catch (err) {
      if (netRunIdRef.current !== myRunId || controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : t('netTest.errFailed');
      setNetError(msg);
      setNetPhase('error');
    } finally {
      if (netAbortRef.current === controller) {
        netAbortRef.current = null;
      }
    }
  }, [connectionHint, stopNetworkTest, t]);

  const netPingSummary = React.useMemo(() => summarizeLatencySamples(netPingSamples), [netPingSamples]);
  const isNetRunning = netPhase === 'ping' || netPhase === 'download' || netPhase === 'upload';

  const handleCopyNetworkReport = () => {
    if (!netResult) return;
    onCopyText(
      JSON.stringify({ type: 'wasechat_network_speed_diag', ...netResult }, null, 2),
      t('netTest.reportLabel')
    );
  };

  const getNetGradeLabel = (grade?: NetworkSpeedGrade): string => {
    if (grade === 'excellent') return t('netTest.gradeExcellent');
    if (grade === 'good') return t('netTest.gradeGood');
    if (grade === 'fair') return t('netTest.gradeFair');
    if (grade === 'poor') return t('netTest.gradePoor');
    return '—';
  };

  const netPhaseLabel =
    netPhase === 'ping'
      ? t('netTest.phasePing')
      : netPhase === 'download'
        ? t('netTest.phaseDownload')
        : netPhase === 'upload'
          ? t('netTest.phaseUpload')
          : netPhase === 'completed'
            ? t('netTest.phaseDone')
            : '';

  return (
    <>
      <div className="flex gap-2">
        {isNetRunning ? (
          <button
            type="button"
            onClick={stopNetworkTest}
            className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-1.5 transition"
          >
            <Icon name="X" size={14} />
            <span>{t('netTest.stopBtn')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void startNetworkTest()}
            className="flex-1 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-1.5 transition"
          >
            <Icon name="Zap" size={14} />
            <span>{t('netTest.startBtn')}</span>
          </button>
        )}
        <button
          type="button"
          disabled={!netResult}
          onClick={handleCopyNetworkReport}
          className={`py-2.5 px-3 rounded-xl border text-xs font-black cursor-pointer disabled:opacity-40 flex items-center gap-1.5 shrink-0 ${styles.bgInput} ${styles.borderMain}`}
        >
          <Icon name="Copy" size={14} />
          <span>{t('netTest.copyBtn')}</span>
        </button>
      </div>

      {(netPhaseLabel || netError) && (
        <div
          className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
            netError
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-300'
              : 'bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300'
          }`}
        >
          <span>{netError || netPhaseLabel}</span>
          {netPhase === 'download' && (
            <span className="font-mono text-[10px] shrink-0">{netDownloadProgress}%</span>
          )}
        </div>
      )}

      {(netPhase === 'download' || (netResult && !netUsedFallback)) && (
        <div className="h-2 rounded-full bg-slate-500/15 overflow-hidden">
          <div
            style={{ width: `${netPhase === 'download' ? netDownloadProgress : 100}%` }}
            className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-150"
          />
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className={`p-3 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] font-bold text-slate-400">{t('netTest.metricGrade')}</div>
          <div
            className={`mt-1 inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-black ${getQualityBadgeClasses(
              netResult?.grade
            )}`}
          >
            {getNetGradeLabel(netResult?.grade)}
          </div>
        </div>
        <div className={`p-3 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] font-bold text-slate-400">{t('netTest.metricPing')}</div>
          <div className="mt-1 text-base font-mono font-black">
            {netPingSummary.avgMs !== null ? `${netPingSummary.avgMs} ms` : '—'}
          </div>
        </div>
        <div className={`p-3 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] font-bold text-slate-400">{t('netTest.metricDownload')}</div>
          <div className="mt-1 text-base font-mono font-black">
            {netResult?.downloadMbps !== null && netResult?.downloadMbps !== undefined
              ? `${netResult.downloadMbps} Mbps`
              : netPhase === 'download' && netLiveDownloadMbps !== null
                ? `${netLiveDownloadMbps} Mbps`
                : '—'}
          </div>
        </div>
        <div className={`p-3 rounded-2xl border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] font-bold text-slate-400">{t('netTest.metricUpload')}</div>
          <div className="mt-1 text-base font-mono font-black">
            {netResult?.uploadMbps !== null && netResult?.uploadMbps !== undefined
              ? `${netResult.uploadMbps} Mbps`
              : '—'}
          </div>
        </div>
      </div>

      <LatencyHistoryCard
        theme={theme}
        samples={netPingSamples}
        minBarFloorMs={20}
        keyPrefix="net"
        thresholds={{ good: 60, fair: 150, poor: 300 }}
        summaryText={`min:${netPingSummary.minMs ?? '—'} / p95:${netPingSummary.p95Ms ?? '—'} / max:${netPingSummary.maxMs ?? '—'} / jitter:${netPingSummary.jitterMs ?? '—'} ms`}
      />

      {connectionHint && (
        <div
          className={`p-3 rounded-2xl border flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] font-mono text-slate-500 dark:text-slate-400 ${
            theme === 'dark' ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
          }`}
        >
          {connectionHint.effectiveType && <span>type:{connectionHint.effectiveType}</span>}
          {connectionHint.downlinkMbps !== undefined && <span>hint-dl:{connectionHint.downlinkMbps} Mbps</span>}
          {connectionHint.rttMs !== undefined && <span>hint-rtt:{connectionHint.rttMs} ms</span>}
        </div>
      )}

      {netUsedFallback && (
        <div className="px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold leading-relaxed">
          {t('netTest.fallbackNote')}
        </div>
      )}

      <p className="text-[10px] font-semibold text-slate-400 leading-relaxed px-1">
        {t('netTest.note')}
      </p>
    </>
  );
};

export default NetworkSpeedTestTab;
