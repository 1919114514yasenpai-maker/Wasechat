import React from 'react';
import Icon from '../common/Icon';
import { GoogleIcon } from '../common/UserIdentity';
import { safeStorage } from '../../lib/storage/storage';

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
}) => {
  const liveSelf = loginUser?.id ? dbUsers?.[loginUser.id] || loginUser : null;
  const resetAt = Number(liveSelf?.avatarResetAt || 0);
  const localAck = loginUser?.id ? Number(safeStorage.getItem('wase_avatar_reset_ack_' + loginUser.id) || 0) : 0;
  const ackAt = Math.max(Number(liveSelf?.avatarResetAckAt || 0), localAck, dismissedAvatarResetAt);
  const showAvatarResetBanner = Boolean(loginUser?.id && resetAt && resetAt > ackAt);

  return (
    <>
      {selectedHashTag && (
        <div className="bg-cyan-500/10 border-b border-cyan-500/20 px-4 py-2 flex items-center justify-between text-xs font-bold text-cyan-600 dark:text-cyan-400 shrink-0">
          <span className="flex items-center gap-1.5">
            <Icon name="Hash" size={14} />
            タグ「{selectedHashTag}」で絞り込み中
          </span>
          <button
            onClick={() => setSelectedHashTag('')}
            className="px-2 py-1 bg-cyan-600 text-white rounded-md text-[10px]"
          >
            解除
          </button>
        </div>
      )}

      {/* Firebase Auth UID未一致 / ゲスト状態での再認証バナー */}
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
                <strong>再認証が必要です:</strong> 現在この端末はゲスト状態のため、<strong>@{loginUser.id}</strong>{' '}
                の友達追加・送信操作が制限されています。
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleLinkCurrentAccountWithGoogle}
                disabled={isPending}
                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 rounded-lg font-black text-[11px] flex items-center gap-1.5 shadow cursor-pointer transition border-0"
              >
                <GoogleIcon size={13} /> {isPending ? '処理中...' : 'Googleで再認証'}
              </button>
              <button
                onClick={handleLogout}
                className="px-2.5 py-1.5 bg-black/35 hover:bg-black/50 text-white rounded-lg font-bold text-[11px] cursor-pointer transition border border-white/20"
              >
                再ログイン画面へ
              </button>
            </div>
          </div>
        )}

      {/* 管理者によるプロフィール画像初期化の通知バナー */}
      {showAvatarResetBanner && (
        <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40 animate-fadeIn">
          <div className="flex items-start gap-2 min-w-0">
            <Icon name="AlertTriangle" size={16} className="text-amber-500 shrink-0 mt-0.5" />
            <div className="min-w-0 leading-relaxed">
              <div className="font-black text-amber-700 dark:text-amber-300">
                管理者（@{liveSelf?.avatarResetBy || '管理者'}）によりプロフィール画像が初期状態に戻されました
              </div>
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                理由: {liveSelf?.avatarResetReason ? liveSelf.avatarResetReason : '記載なし（管理者判断による初期化）'}
              </div>
            </div>
          </div>
          <button
            onClick={() => handleAcknowledgeAvatarReset(resetAt)}
            className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[11px] font-black shadow-sm cursor-pointer border-0 shrink-0"
          >
            確認して閉じる
          </button>
        </div>
      )}

      {/* 旧バージョン自動同期E2EE鍵の検出・セキュリティ強化案内バナー */}
      {loginUser?.id && e2eeAutoSyncStatus === 'legacy_auto_detected' && (
        <div className="bg-rose-500/15 border-b border-rose-500/40 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40 animate-fadeIn">
          <div className="flex items-start gap-2 min-w-0">
            <Icon name="Shield" size={16} className="text-rose-500 shrink-0 mt-0.5" />
            <div className="min-w-0 leading-relaxed">
              <div className="font-black text-rose-600 dark:text-rose-300">
                E2EEセキュリティ強化のお知らせ（旧自動同期鍵がクラウドに残っています）
              </div>
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                コード解析リスクを完全に断つため、クラウド上の旧鍵を削除（端末内のみ保管）またはあなた専用のパスフレーズで再暗号化してください。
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
              {e2eeVaultBusy ? '削除中...' : '旧鍵をクラウドから削除'}
            </button>
            <button
              type="button"
              onClick={onOpenSettingsModal}
              className="px-2.5 py-1.5 bg-slate-800/80 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold cursor-pointer border-0"
            >
              独自パスを設定
            </button>
          </div>
        </div>
      )}

      {/* 未連携アカウントに対する引き継ぎ・保護バナー */}
      {loginUser && (!loginUser.authProvider || loginUser.authProvider === 'anonymous') && !isLinkPromptDismissed && (
        <div className="bg-gradient-to-r from-purple-900/90 via-indigo-900/90 to-purple-950/90 text-white px-4 py-2 text-xs flex items-center justify-between shadow border-b border-purple-500/30 shrink-0 z-40 animate-fadeIn">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <span className="p-1 bg-amber-400 text-slate-900 rounded-lg font-black text-[10px] shrink-0">
              <Icon name="Shield" size={13} />
            </span>
            <span className="truncate">
              <strong>アカウント保護のお願い:</strong>{' '}
              Googleアカウントと連携するとパスワード紛失時も復旧でき、次回からワンタップでログインできます。
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleLinkCurrentAccountWithGoogle}
              disabled={isPending}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 rounded-lg font-black text-[11px] flex items-center gap-1.5 shadow cursor-pointer transition border-0"
            >
              <GoogleIcon size={13} /> {isPending ? '処理中...' : 'Googleと連携'}
            </button>
            <button
              onClick={() => setIsLinkPromptDismissed(true)}
              className="p-1 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
              title="閉じる"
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
