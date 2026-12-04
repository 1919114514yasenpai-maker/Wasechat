import React from 'react';
import Icon from './Icon';
import type { PolicyViolationResult } from '../../lib/security/policyViolationDetector';

export interface PolicyViolationModalState {
  evaluation: PolicyViolationResult;
  targetLabel: string;
  canProceed: boolean;
  isConfidential?: boolean;
  onProceed?: () => void;
}

export interface PolicyViolationModalProps {
  state: PolicyViolationModalState;
  styles: any;
  customCardStyle?: React.CSSProperties;
  onClose: () => void;
  onOpenTerms?: () => void;
}

export const PolicyViolationModal: React.FC<PolicyViolationModalProps> = ({
  state,
  styles,
  customCardStyle,
  onClose,
  onOpenTerms,
}) => {
  const { evaluation, targetLabel, canProceed, isConfidential, onProceed } = state;
  const isBlocked = evaluation.shouldBlock || !canProceed;

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-[290] p-4 animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="policy-violation-title"
    >
      <div
        className={`w-full max-w-md rounded-3xl border shadow-2xl p-5 sm:p-6 space-y-4 ${styles.bgCard} ${styles.borderMain}`}
        style={customCardStyle}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2.5 rounded-2xl text-white shrink-0 ${
                isBlocked ? 'bg-rose-600' : 'bg-amber-500'
              }`}
            >
              <Icon name={isBlocked ? 'ShieldAlert' : 'AlertTriangle'} size={20} />
            </div>
            <div>
              <h3
                id="policy-violation-title"
                className={`font-black text-base ${
                  isBlocked ? 'text-rose-500' : 'text-amber-500'
                }`}
              >
                {isBlocked ? '利用規約違反を検知（送信停止）' : '利用規約に関する注意喚起'}
              </h3>
              <p className="text-[11px] font-bold text-slate-400">対象: {targetLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold leading-relaxed ${
            isBlocked
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-200'
          }`}
        >
          {isBlocked
            ? '入力内容に Wasechat 利用規約の禁止事項に該当する可能性が高い表現が含まれているため、送信をブロックしました。表現を修正してから再度お試しください。'
            : '入力内容に利用規約への抵触または誤解・情報流出のおそれがある表現が含まれています。送信前に内容をご確認ください。'}
        </div>

        <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
          {evaluation.matches.map((m) => (
            <div
              key={m.ruleId}
              className={`p-3 rounded-xl border ${styles.bgInput} ${styles.borderMain} space-y-1`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-slate-800 dark:text-slate-100">
                  {m.categoryLabel}
                </span>
                <span
                  className={`text-[9px] font-black px-2 py-0.5 rounded-md ${
                    m.severity === 'block'
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                  }`}
                >
                  {m.severity === 'block' ? '重大・ブロック' : '警告'}
                </span>
              </div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
                {m.reason}
              </p>
              <p className="text-[10px] font-bold text-slate-400">{m.termsClause}</p>
            </div>
          ))}
        </div>

        {isConfidential && (
          <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
            <Icon name="ShieldCheck" size={13} />
            <span>この判定はE2EE保護のためお使いの端末内のみで実行され、内容は外部送信されません。</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer transition"
          >
            内容を修正する
          </button>
          {!isBlocked && onProceed && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onProceed();
              }}
              className={`py-2.5 px-4 rounded-xl text-xs font-black border cursor-pointer transition ${styles.bgInput} ${styles.borderMain} text-slate-700 dark:text-slate-200 hover:border-amber-500`}
            >
              確認の上で続行
            </button>
          )}
        </div>

        {onOpenTerms && (
          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTerms();
              }}
              className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 cursor-pointer"
            >
              Wasechat 利用規約を確認する
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default PolicyViolationModal;
