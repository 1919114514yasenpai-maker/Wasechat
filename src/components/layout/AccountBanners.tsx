import React from 'react';
import Icon from '../common/Icon';
import { GoogleIcon } from '../common/UserIdentity';
import { safeStorage } from '../../lib/storage/storage';
import { useI18n } from '../../lib/i18n/useI18n';
import { formatTimeoutRemaining, isUserTimedOut, type TimeoutRecord } from '../../lib/admin/timeoutHelpers';

export interface AccountBannersProps {
  selectedHashTag: string;
  setSelectedHashTag: (tag: string) => void;
  loginUser: any;
  isDbReady: boolean;
  hasActiveFirebaseOwnership: boolean;
  activeKnownUids: string[];
  isPending: boolean;
  handleLinkCurrentAccountWithGoogle: () => void;
  handleLogout: () => void;
  dbUsers: Record<string, any>;
  dismissedAvatarResetAt: number;
  handleAcknowledgeAvatarReset: (resetAt: number) => void;
  e2eeAutoSyncStatus: string;
  e2eeVaultBusy: boolean;
  handleDeleteKeyVaultFromCloud: () => void;
  onOpenSettingsModal: () => void;
  isLinkPromptDismissed: boolean;
  setIsLinkPromptDismissed: (v: boolean) => void;
  activeTimeout?: TimeoutRecord | null;
}

export const AccountBanners: React.FC<AccountBannersProps> = ({
  selectedHashTag,
  setSelectedHashTag,
  loginUser,
  isDbReady,
  hasActiveFirebaseOwnership,
  activeKnownUids,
  isPending,
  handleLinkCurrentAccountWithGoogle,
  handleLogout,
  dbUsers,
  dismissedAvatarResetAt,
  handleAcknowledgeAvatarReset,
  e2eeAutoSyncStatus,
  e2eeVaultBusy,
  handleDeleteKeyVaultFromCloud,
  onOpenSettingsModal,
  isLinkPromptDismissed,
  setIsLinkPromptDismissed,
  activeTimeout = null,
}) => {
  const { t } = useI18n();
  const [timeoutTick, setTimeoutTick] = React.useState(0);
  const isTimedOut = isUserTimedOut(activeTimeout, Date.now());
  React.useEffect(() => {
    if (!isTimedOut) return;
    const timer = setInterval(() => setTimeoutTick((v) => v + 1), 1000);
    return () => clearInterval(timer);
  }, [isTimedOut]);
  void timeoutTick;
  const liveSelf = loginUser?.id ? dbUsers?.[loginUser.id] || loginUser : null;
  const resetAt = Number(liveSelf?.avatarResetAt || 0);
  const localAck = loginUser?.id ? Number(safeStorage.getItem('wase_avatar_reset_ack_' + loginUser.id) || 0) : 0;
  const ackAt = Math.max(Number(liveSelf?.avatarResetAckAt || 0), localAck, dismissedAvatarResetAt);
  const showAvatarResetBanner = Boolean(loginUser?.id && resetAt && resetAt > ackAt);

  return (
    <>
      {isTimedOut && activeTimeout && (
        <div
          role="alert"
          className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40 animate-fadeIn"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="Clock" size={15} className="text-amber-500 shrink-0" />
            <span className="font-bold text-amber-700 dark:text-amber-300 leading-snug">
              一時ミュート中のため、投稿・送信が制限されています（残り {formatTimeoutRemaining(activeTimeout.mutedUntil)}）
              {activeTimeout.reason ? ` — 理由: ${activeTimeout.reason}` : ''}
            </span>
          </div>
        </div>
      )}
      {selectedHashTag && (
        <div className="bg-cyan-500/10 border-b border-cyan-500/20 px-4 py-2 flex items-center justify-between text-xs font-bold text-cyan-600 dark:text-cyan-400 shrink-0">
          <span className="flex items-center gap-1.5">
            <Icon name="Hash" size={14} />
            {t('banner.hashtagFiltering', { tag: selectedHashTag })}
          </span>
          <button
            onClick={() => setSelectedHashTag('')}
            className="px-2 py-1 bg-cyan-600 text-white rounded-md text-[10px]"
          >
            {t('banner.clearFilter')}
          </button>
        </div>
      )}

      {loginUser &&
        isDbReady &&
        !hasActiveFirebaseOwnership &&
        (loginUser.authProvider === 'google' || loginUser.authProvider === 'password' || activeKnownUids.length > 0) && (
          <div className="bg-gradient-to-r from-rose-900/95 via-amber-900/90 to-rose-950/95 text-white px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shadow border-b border-rose-500/40 shrink-0 z-40 animate-fadeIn">
            <div className="flex items-center gap-2 min-w-0">
              <span className="p-1 bg-amber-400 text-slate-900 rounded-lg font-black text-[10px] shrink-0">
                <Icon name="Shield" size={13} />
              </span>
              <span className="leading-snug">
                <strong>{t('banner.reauthRequiredTitle')}</strong>{' '}
                {t('banner.reauthRequiredBody', { id: loginUser.id })}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleLinkCurrentAccountWithGoogle}
                disabled={isPending}
                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 rounded-lg font-black text-[11px] flex items-center gap-1.5 shadow cursor-pointer transition border-0"
              >
                <GoogleIcon size={13} /> {isPending ? t('banner.processing') : t('banner.reauthGoogle')}
              </button>
              <button
                onClick={handleLogout}
                className="px-2.5 py-1.5 bg-black/35 hover:bg-black/50 text-white rounded-lg font-bold text-[11px] cursor-pointer transition border border-white/20"
              >
                {t('banner.goRelogin')}
              </button>
            </div>
          </div>
        )}

      {showAvatarResetBanner && (
        <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40 animate-fadeIn">
          <div className="flex items-start gap-2 min-w-0">
            <Icon name="AlertTriangle" size={16} className="text-amber-500 shrink-0 mt-0.5" />
            <div className="min-w-0 leading-relaxed">
              <div className="font-black text-amber-700 dark:text-amber-300">
                {t('banner.avatarResetTitle', { admin: liveSelf?.avatarResetBy || 'admin' })}
              </div>
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                {liveSelf?.avatarResetReason
                  ? t('banner.avatarResetReason', { reason: liveSelf.avatarResetReason })
                  : t('banner.avatarResetNoReason')}
              </div>
            </div>
          </div>
          <button
            onClick={() => handleAcknowledgeAvatarReset(resetAt)}
            className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[11px] font-black shadow-sm cursor-pointer border-0 shrink-0"
          >
            {t('banner.ackClose')}
          </button>
        </div>
      )}

      {loginUser?.id && e2eeAutoSyncStatus === 'legacy_auto_detected' && (
        <div className="bg-rose-500/15 border-b border-rose-500/40 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40 animate-fadeIn">
          <div className="flex items-start gap-2 min-w-0">
            <Icon name="Shield" size={16} className="text-rose-500 shrink-0 mt-0.5" />
            <div className="min-w-0 leading-relaxed">
              <div className="font-black text-rose-600 dark:text-rose-300">
                {t('banner.e2eeLegacyTitle')}
              </div>
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                {t('banner.e2eeLegacyBody')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={e2eeVaultBusy}
              onClick={handleDeleteKeyVaultFromCloud}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white rounded-lg text-[11px] font-black shadow-sm cursor-pointer border-0"
            >
              {e2eeVaultBusy ? t('banner.deleting') : t('banner.deleteOldKey')}
            </button>
            <button
              type="button"
              onClick={onOpenSettingsModal}
              className="px-2.5 py-1.5 bg-slate-800/80 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold cursor-pointer border-0"
            >
              {t('banner.setPassphrase')}
            </button>
          </div>
        </div>
      )}

      {loginUser && (!loginUser.authProvider || loginUser.authProvider === 'anonymous') && !isLinkPromptDismissed && (
        <div className="bg-gradient-to-r from-purple-900/90 via-indigo-900/90 to-purple-950/90 text-white px-4 py-2 text-xs flex items-center justify-between shadow border-b border-purple-500/30 shrink-0 z-40 animate-fadeIn">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <span className="p-1 bg-amber-400 text-slate-900 rounded-lg font-black text-[10px] shrink-0">
              <Icon name="Shield" size={13} />
            </span>
            <span className="truncate">
              <strong>{t('banner.linkPromptTitle')}</strong> {t('banner.linkPromptBody')}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleLinkCurrentAccountWithGoogle}
              disabled={isPending}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 rounded-lg font-black text-[11px] flex items-center gap-1.5 shadow cursor-pointer transition border-0"
            >
              <GoogleIcon size={13} /> {isPending ? t('banner.processing') : t('banner.linkGoogle')}
            </button>
            <button
              onClick={() => setIsLinkPromptDismissed(true)}
              className="p-1 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
              title={t('common.close')}
            >
              <Icon name="X" size={14} />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default React.memo(AccountBanners);
