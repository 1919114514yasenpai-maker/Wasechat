import React from 'react';
import Icon from './Icon';

export interface MaintenanceConfig {
  enabled: boolean;
  message?: string;
  updatedAt?: number;
  updatedBy?: string;
}

interface MaintenanceScreenProps {
  config: MaintenanceConfig;
  isSignedIn: boolean;
  onRetry: () => void;
  onOpenAdminLogin: () => void;
  onLogout?: () => void;
}

const DEFAULT_MAINTENANCE_MESSAGE =
  'ただいまシステムメンテナンスを実施しています。完了までしばらくお待ちください。';

export const MaintenanceScreen: React.FC<MaintenanceScreenProps> = ({
  config,
  isSignedIn,
  onRetry,
  onOpenAdminLogin,
  onLogout,
}) => {
  const displayMessage = (config.message || '').trim() || DEFAULT_MAINTENANCE_MESSAGE;
  const updatedText =
    typeof config.updatedAt === 'number' && Number.isFinite(config.updatedAt) && config.updatedAt > 0
      ? new Date(config.updatedAt).toLocaleString('ja-JP')
      : '';

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center p-5 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white">
      <div className="w-full max-w-md rounded-3xl border border-amber-400/25 bg-slate-900/85 backdrop-blur-xl shadow-2xl p-6 sm:p-8 text-center space-y-5">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-400">
          <Icon name="ShieldAlert" size={32} />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-amber-300">
            <span>MAINTENANCE</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">メンテナンス中です</h1>
          <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
            {displayMessage}
          </p>
          {updatedText && (
            <p className="text-[11px] text-slate-500 font-bold pt-1">最終更新: {updatedText}</p>
          )}
        </div>

        <div className="pt-2 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRetry}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-black transition cursor-pointer border-0 flex items-center justify-center gap-2"
          >
            <Icon name="RefreshCw" size={16} /> 再確認する
          </button>
          <button
            type="button"
            onClick={onOpenAdminLogin}
            className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-bold transition cursor-pointer border border-white/15 flex items-center justify-center gap-1.5"
          >
            <Icon name="Lock" size={14} /> 管理者ログイン
          </button>
          {isSignedIn && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2 rounded-xl bg-transparent hover:bg-white/5 text-slate-400 text-xs font-bold transition cursor-pointer border-0"
            >
              ログアウト
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default MaintenanceScreen;
