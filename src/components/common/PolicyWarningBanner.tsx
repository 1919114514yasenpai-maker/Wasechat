import React, { useMemo } from 'react';
import Icon from './Icon';
import {
  detectPolicyViolation,
  type ViolationDetectionOptions,
} from '../../lib/security/policyViolationDetector';

export interface PolicyWarningBannerProps {
  text: string;
  options?: ViolationDetectionOptions;
  compact?: boolean;
  className?: string;
}

export const PolicyWarningBanner: React.FC<PolicyWarningBannerProps> = ({
  text,
  options,
  compact = false,
  className = '',
}) => {
  const result = useMemo(() => {
    if (!text || !text.trim()) return null;
    const res = detectPolicyViolation(text, options);
    return res.severity === 'none' ? null : res;
  }, [text, options]);

  if (!result) return null;

  const isBlock = result.shouldBlock;

  return (
    <div
      role="alert"
      className={`rounded-xl border flex items-start gap-2 ${
        compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
      } font-bold ${
        isBlock
          ? 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-300'
          : 'bg-amber-500/10 border-amber-500/35 text-amber-700 dark:text-amber-300'
      } ${className}`}
    >
      <Icon
        name={isBlock ? 'ShieldAlert' : 'AlertTriangle'}
        size={compact ? 14 : 15}
        className="mt-0.5 shrink-0"
      />
      <div className="min-w-0 leading-snug">
        <span className="font-black mr-1.5">
          {isBlock ? '規約違反検知（送信制限対象）:' : '規約チェック注意:'}
        </span>
        <span>{result.primaryReason}</span>
      </div>
    </div>
  );
};

export default PolicyWarningBanner;
