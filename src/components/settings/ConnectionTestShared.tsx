import React from 'react';
import { useI18n } from '../../lib/i18n/useI18n';

export function getQualityBadgeClasses(level?: string): string {
  if (level === 'excellent') {
    return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30';
  }
  if (level === 'good') {
    return 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30';
  }
  if (level === 'fair') {
    return 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30';
  }
  if (level === 'poor') {
    return 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30';
  }
  return 'bg-slate-500/15 text-slate-500 dark:text-slate-300 border-slate-500/30';
}

export interface LatencyHistoryCardProps {
  theme: string;
  samples: number[];
  minBarFloorMs: number;
  summaryText: string;
  keyPrefix: string;
  thresholds: { good: number; fair: number; poor: number };
}

export const LatencyHistoryCard: React.FC<LatencyHistoryCardProps> = ({
  theme,
  samples,
  minBarFloorMs,
  summaryText,
  keyPrefix,
  thresholds,
}) => {
  const { t } = useI18n();
  const maxBarMs = React.useMemo(() => Math.max(minBarFloorMs, ...samples), [minBarFloorMs, samples]);

  return (
    <div
      className={`p-3.5 rounded-2xl border space-y-2 ${
        theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'
      }`}
    >
      <div className="flex items-center justify-between text-[11px] font-black">
        <span>{t('rtcTest.latencyHistory')}</span>
        <span className="font-mono text-[10px] text-slate-400">{summaryText}</span>
      </div>
      <div className="h-20 flex items-end gap-1 pt-2 px-1 rounded-xl bg-slate-500/5">
        {samples.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center text-[10.5px] font-bold text-slate-400">
            {t('rtcTest.noSamples')}
          </div>
        ) : (
          samples.map((val, idx) => {
            const pct = Math.max(8, Math.min(100, Math.round((val / maxBarMs) * 100)));
            const color =
              val <= thresholds.good
                ? 'bg-emerald-500'
                : val <= thresholds.fair
                  ? 'bg-sky-500'
                  : val <= thresholds.poor
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
            return (
              <div
                key={`${keyPrefix}-${idx}-${val}`}
                title={`${val.toFixed(1)} ms`}
                style={{ height: `${pct}%` }}
                className={`flex-1 rounded-t-sm transition-all ${color}`}
              />
            );
          })
        )}
      </div>
    </div>
  );
};
