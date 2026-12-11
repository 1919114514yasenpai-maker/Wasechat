import React from 'react';
import Icon from '../common/Icon';
import { fb } from '../../firebase/firebase';
import { safeStorage } from '../../lib/storage/storage';
import { safeCookie } from '../../lib/storage/cookie';
import { sealLocalJson } from '../../lib/security/quantumCrypto';
import { checkAnswer, hashNewInput, isSHA256 } from '../../lib/security/passwordHash';

const GoogleIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24Z" />
    <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.58H1.25C.45 8.17 0 9.99 0 12s.45 3.83 1.25 5.42l4.03-3.15Z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z" />
  </svg>
);

// Refs #25: first a11y step for the auth modals below. Escape closes the
// dialog the same way its existing close button does; focus trapping and
// a shared Modal component are intentionally left for a later step.
const useEscapeToClose = (onClose: () => void) => {
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);
};

const renderPolicyText = (text: string) => {
  return text.split('\n').map((line, idx) => {
    if (line.startsWith('【') || line.startsWith('第')) {
      return (
        <h4 key={idx} className="font-black text-sm text-[#7c3aed] dark:text-purple-400 mt-4 mb-2 first:mt-0">
          {line}
        </h4>
      );
    }
    if (line.match(/^\d+\./)) {
      return (
        <h5 key={idx} className="font-extrabold text-xs text-slate-800 dark:text-slate-200 mt-3 mb-1">
          {line}
        </h5>
      );
    }
    return (
      <p key={idx} className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed min-h-[0.75rem]">
        {line}
      </p>
    );
  });
};

export interface PolicyModalProps {
  activePolicyDoc: 'terms' | 'privacy';
  policyTerms: string;
  policyPrivacy: string;
  styles: any;
  customCardStyle: React.CSSProperties;
  onClose: () => void;
}

export const PolicyModal: React.FC<PolicyModalProps> = ({
  activePolicyDoc,
  policyTerms,
  policyPrivacy,
  styles,
  customCardStyle,
  onClose,
}) => {
  const standaloneHref = activePolicyDoc === 'terms' ? '/terms.html' : '/privacy.html';
  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[300] p-4 animate-fadeIn" onClick={onClose}>
      <div className={`p-6 rounded-3xl w-full max-w-2xl max-h-[82dvh] flex flex-col shadow-2xl border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle} onClick={(e) => e.stopPropagation()}>
        <div className={`flex justify-between items-center border-b pb-3 shrink-0 ${styles.borderMain}`}>
          <h3 className="font-extrabold text-base flex items-center gap-2">
            <Icon name="FileText" size={18} /> {activePolicyDoc === 'terms' ? '利用規約' : 'プライバシーポリシー'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-2.5 pr-1 text-left select-text">
          {renderPolicyText(activePolicyDoc === 'terms' ? (policyTerms || '利用規約を読み込み中...') : (policyPrivacy || 'プライバシーポリシーを読み込み中...'))}
        </div>

        <div className={`flex items-center justify-between gap-2 pt-3 border-t shrink-0 ${styles.borderMain}`}>
          <a
            href={standaloneHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline"
          >
            別ページで開く
          </a>
          <button onClick={onClose} className="px-5 py-2 bg-[#7c3aed] hover:bg-purple-700 text-white rounded-xl text-xs font-black shadow transition cursor-pointer border-0">
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};

export interface ResetPassModalProps {
  appId: string;
  styles: any;
  customCardStyle: React.CSSProperties;
  uiError: string;
  setUiError: (v: string) => void;
  isPending: boolean;
  setIsPending: (v: boolean) => void;
  isMasterKeyMode: boolean;
  setIsMasterKeyMode: (v: boolean) => void;
  resetPassId: string;
  setResetPassId: (v: string) => void;
  resetMasterKey: string;
  setResetMasterKey: (v: string) => void;
  resetPassNewPass: string;
  setResetPassNewPass: (v: string) => void;
  secretQuestionInput: string;
  setSecretQuestionInput: (v: string) => void;
  resetPassAnswer: string;
  setResetPassAnswer: (v: string) => void;
  showResetPassAnswer: boolean;
  setShowResetPassAnswer: React.Dispatch<React.SetStateAction<boolean>>;
  authFailureRef: React.MutableRefObject<{ count: number; lockedUntil: number }>;
  showToast: (msg: string) => void;
  onClose: () => void;
}

export const ResetPassModal: React.FC<ResetPassModalProps> = ({
  appId,
  styles,
  customCardStyle,
  uiError,
  setUiError,
  isPending,
  setIsPending,
  isMasterKeyMode,
  setIsMasterKeyMode,
  resetPassId,
  setResetPassId,
  resetMasterKey,
  setResetMasterKey,
  resetPassNewPass,
  setResetPassNewPass,
  secretQuestionInput,
  setSecretQuestionInput,
  resetPassAnswer,
  setResetPassAnswer,
  showResetPassAnswer,
  setShowResetPassAnswer,
  authFailureRef,
  showToast,
  onClose,
}) => {
  const getDocRef = (colName: string, docId: string) => fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);
  useEscapeToClose(onClose);

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-[500] p-4 animate-fadeIn">
      <div role="dialog" aria-modal="true" aria-label="パスワードの再設定" className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
        <div className={`flex justify-between items-center border-b pb-2 ${styles.borderMain}`}>
          <h3 className="font-black text-sm flex items-center gap-1.5"><Icon name="Key" /> パスワードの再設定</h3>
          <button type="button" aria-label="閉じる" onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
        </div>

        {uiError && <div className="p-3 bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded-xl text-[11px] font-bold">{uiError}</div>}

        {isMasterKeyMode ? (
          <div className="space-y-3 animate-fadeIn">
            <div>
              <label htmlFor="reset-pass-id" className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">復旧したいID</label>
              <input id="reset-pass-id" className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} value={resetPassId} onChange={(e) => setResetPassId(e.target.value)} placeholder="アカウントID" />
            </div>
            <div>
              <label htmlFor="reset-pass-master-key" className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">マスターキー</label>
              <input id="reset-pass-master-key" className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} type="password" value={resetMasterKey} onChange={(e) => setResetMasterKey(e.target.value)} placeholder="管理者から発行されたキー" />
            </div>
            <div>
              <label htmlFor="reset-pass-new-password" className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">新しいパスワード</label>
              <input id="reset-pass-new-password" className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} type="password" value={resetPassNewPass} onChange={(e) => setResetPassNewPass(e.target.value)} placeholder="新しいパスワード" />
            </div>
            <button
              onClick={async () => {
                const now = Date.now();
                if (authFailureRef.current.lockedUntil > now) {
                  const waitSec = Math.ceil((authFailureRef.current.lockedUntil - now) / 1000);
                  return setUiError(`ブルートフォース保護が作動しています。${waitSec}秒後に再試行してください。`);
                }
                if (!resetPassId.trim() || !resetMasterKey.trim() || !resetPassNewPass.trim()) return setUiError('全ての項目を入力してください');
                setUiError(''); setIsPending(true);
                try {
                  const snap = await fb.getDoc(getDocRef('users', resetPassId.trim()));
                  if (snap.exists()) {
                    const secretSnap = await fb.getDoc(getDocRef('users_secrets', resetPassId.trim())).catch(() => null);
                    const uData = snap.data();
                    let masterKey = uData.masterKey;
                    let hasSecrets = false;
                    if (secretSnap && secretSnap.exists()) {
                      masterKey = secretSnap.data().masterKey;
                      hasSecrets = true;
                    }
                    if (!masterKey || !checkAnswer(resetMasterKey, masterKey)) {
                      const nextCount = authFailureRef.current.count + 1;
                      authFailureRef.current = {
                        count: nextCount,
                        lockedUntil: nextCount >= 5 ? Date.now() + 30000 : 0,
                      };
                      setUiError(nextCount >= 5
                        ? '試行回数が上限に達しました。30秒後に再試行してください。'
                        : 'マスターキーが無効です');
                    } else {
                      authFailureRef.current = { count: 0, lockedUntil: 0 };
                      try {
                        if (hasSecrets) {
                          await fb.upd(getDocRef('users_secrets', resetPassId.trim()), { pass: hashNewInput(resetPassNewPass), masterKey: fb.delField() });
                        } else {
                          const legacyAns = uData.secretAnswer || '';
                          const hashedAns = (legacyAns && !isSHA256(legacyAns)) ? hashNewInput(legacyAns) : legacyAns;
                          await fb.setDoc(getDocRef('users_secrets', resetPassId.trim()), { pass: hashNewInput(resetPassNewPass), masterKey: '', secretQuestion: uData.secretQuestion || '', secretAnswer: hashedAns }, { merge: true });
                          await fb.upd(getDocRef('users', resetPassId.trim()), { pass: fb.delField(), masterKey: fb.delField(), secretQuestion: fb.delField(), secretAnswer: fb.delField() }).catch(() => {});
                        }
                        showToast('パスワードを再設定しました');
                        setResetPassId(''); setResetMasterKey(''); setResetPassNewPass(''); setUiError(''); setIsMasterKeyMode(false);
                        onClose();
                      } catch {
                        setUiError('セキュリティ強化により他端末からのパスワード直接上書きが制限されています。連携済みメール/Googleでログインするか、管理者へ再設定をご依頼ください。');
                      }
                    }
                  } else { setUiError('IDが存在しません'); }
                } catch { setUiError('エラーが発生しました'); } finally { setIsPending(false); }
              }}
              disabled={isPending}
              className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer mt-2 border-0"
            >
              {isPending ? '処理中...' : 'マスターキーで再設定する'}
            </button>
            <button onClick={() => { setIsMasterKeyMode(false); setUiError(''); }} className="w-full mt-2 py-2 text-[10px] text-slate-500 hover:text-slate-700 bg-transparent border-0 cursor-pointer text-center font-bold">質問での再設定へ戻る</button>
          </div>
        ) : (
          <div className="space-y-3 animate-fadeIn">
            <div className="flex gap-2 items-end">
              <div className="flex-1"><label htmlFor="reset-pass-id" className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">復旧したいID</label><input id="reset-pass-id" className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} value={resetPassId} onChange={(e) => { setResetPassId(e.target.value); setSecretQuestionInput(''); }} placeholder="アカウントID" /></div>
              <button onClick={async () => {
                if (!resetPassId.trim()) return;
                setIsPending(true); setUiError('');
                try {
                  const snap = await fb.getDoc(getDocRef('users', resetPassId.trim()));
                  if (snap.exists()) {
                    const secretSnap = await fb.getDoc(getDocRef('users_secrets', resetPassId.trim())).catch(() => null);
                    let q = '';
                    if (secretSnap && secretSnap.exists()) {
                      q = secretSnap.data().secretQuestion;
                    } else {
                      q = snap.data().secretQuestion;
                    }
                    if (q) {
                      setSecretQuestionInput(q);
                      showToast('質問を取得しました');
                    } else {
                      setUiError('質問が設定されていないか、IDが存在しません');
                    }
                  } else {
                    setUiError('質問が設定されていないか、IDが存在しません');
                  }
                } catch { setUiError('取得エラー'); } finally { setIsPending(false); }
              }} className="py-2.5 px-4 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded-xl text-xs font-black cursor-pointer border-0">確認</button>
            </div>

            {secretQuestionInput && (
              <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl space-y-3 animate-fadeIn">
                <div>
                  <div className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">秘密の質問</div>
                  <div className="text-sm font-black text-purple-600 dark:text-purple-400 mb-2">{secretQuestionInput}</div>
                </div>
                <div>
                  <label htmlFor="reset-pass-secret-answer" className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">秘密の回答</label>
                  <div className="relative flex items-center">
                    <input
                      id="reset-pass-secret-answer"
                      className={`w-full p-2.5 pr-9 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                      type={showResetPassAnswer ? 'text' : 'password'}
                      autoComplete="off"
                      value={resetPassAnswer}
                      onChange={(e) => setResetPassAnswer(e.target.value)}
                      placeholder="回答を入力（すべての文字に対応）"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassAnswer((v) => !v)}
                      className="absolute right-2.5 text-slate-400 hover:text-purple-500 bg-transparent border-0 cursor-pointer p-1"
                      title={showResetPassAnswer ? '回答を隠す' : '回答を表示する'}
                    >
                      <Icon name={showResetPassAnswer ? 'EyeOff' : 'Eye'} size={14} />
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="reset-pass-new-password" className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">新しいパスワード</label>
                  <input id="reset-pass-new-password" className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} type="password" value={resetPassNewPass} onChange={(e) => setResetPassNewPass(e.target.value)} placeholder="新しいパスワード" />
                </div>
                <button
                  onClick={async () => {
                    const now = Date.now();
                    if (authFailureRef.current.lockedUntil > now) {
                      const waitSec = Math.ceil((authFailureRef.current.lockedUntil - now) / 1000);
                      return setUiError(`ブルートフォース保護が作動しています。${waitSec}秒後に再試行してください。`);
                    }
                    if (!resetPassId.trim() || !resetPassAnswer.trim() || !resetPassNewPass.trim()) return setUiError('全ての項目を入力してください');
                    setUiError('');
                    setIsPending(true);
                    try {
                      const snap = await fb.getDoc(getDocRef('users', resetPassId.trim()));
                      if (snap.exists()) {
                        const secretSnap = await fb.getDoc(getDocRef('users_secrets', resetPassId.trim())).catch(() => null);
                        let ans = '';
                        let hasSecrets = false;
                        if (secretSnap && secretSnap.exists()) {
                          ans = secretSnap.data().secretAnswer;
                          hasSecrets = true;
                        } else {
                          ans = snap.data().secretAnswer;
                        }
                        if (!checkAnswer(resetPassAnswer, ans)) {
                          const nextCount = authFailureRef.current.count + 1;
                          authFailureRef.current = {
                            count: nextCount,
                            lockedUntil: nextCount >= 5 ? Date.now() + 30000 : 0,
                          };
                          setUiError(nextCount >= 5
                            ? '試行回数が上限に達しました。30秒後に再試行してください。'
                            : '秘密の回答が間違っています');
                        } else {
                          authFailureRef.current = { count: 0, lockedUntil: 0 };
                          try {
                            if (hasSecrets) {
                              await fb.upd(getDocRef('users_secrets', resetPassId.trim()), { pass: hashNewInput(resetPassNewPass) });
                            } else {
                              const hashedAns = (ans && !isSHA256(ans)) ? hashNewInput(ans) : ans;
                              await fb.setDoc(getDocRef('users_secrets', resetPassId.trim()), { pass: hashNewInput(resetPassNewPass), secretQuestion: snap.data().secretQuestion || '', secretAnswer: hashedAns }, { merge: true });
                              await fb.upd(getDocRef('users', resetPassId.trim()), { pass: fb.delField(), secretQuestion: fb.delField(), secretAnswer: fb.delField() }).catch(() => {});
                            }
                            showToast('パスワードを再設定しました');
                            setResetPassId('');
                            setResetPassAnswer('');
                            setResetPassNewPass('');
                            setSecretQuestionInput('');
                            setUiError('');
                            onClose();
                          } catch {
                            setUiError('セキュリティ強化により未所有端末からの直接パスワード変更が制限されています。連携済みメール/Googleまたは管理者へご依頼ください。');
                          }
                        }
                      }
                    } catch {
                      setUiError('再設定に失敗しました');
                    } finally {
                      setIsPending(false);
                    }
                  }}
                  disabled={isPending}
                  className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer mt-2 border-0"
                >
                  {isPending ? '処理中...' : 'パスワードを再設定する'}
                </button>
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <button onClick={() => { setIsMasterKeyMode(true); setUiError(''); }} className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-black shadow-sm flex items-center justify-center gap-1.5 cursor-pointer border-0">
                <Icon name="Key" size={12} /> マスターキーで再設定
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export interface LinkAccountModalProps {
  pendingAuthUser: any;
  styles: any;
  customCardStyle: React.CSSProperties;
  transferMode: 'link' | 'create';
  setTransferMode: (m: 'link' | 'create') => void;
  uiError: string;
  setUiError: (v: string) => void;
  transferIdInput: string;
  setTransferIdInput: (v: string) => void;
  newWaseIdInput: string;
  setNewWaseIdInput: (v: string) => void;
  isPending: boolean;
  handleConfirmLinkAccount: () => void;
  handleConfirmCreateNewWaseId: () => void;
  onClose: () => void;
}

export const LinkAccountModal: React.FC<LinkAccountModalProps> = ({
  pendingAuthUser,
  styles,
  customCardStyle,
  transferMode,
  setTransferMode,
  uiError,
  setUiError,
  transferIdInput,
  setTransferIdInput,
  newWaseIdInput,
  setNewWaseIdInput,
  isPending,
  handleConfirmLinkAccount,
  handleConfirmCreateNewWaseId,
  onClose,
}) => {
  const authType = pendingAuthUser.providerData?.[0]?.providerId === 'google.com' ? 'Google' : 'メールアドレス';
  const identifier = pendingAuthUser.email || '認証済みアカウント';
  useEscapeToClose(onClose);

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-[500] p-4 animate-fadeIn">
      <div role="dialog" aria-modal="true" aria-label={`${authType}認証が完了しました`} className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
        <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
          <h3 className="font-black text-sm flex items-center gap-2">
            <Icon name="ShieldCheck" className="text-emerald-500" />
            {authType}認証が完了しました
          </h3>
          <button
            type="button"
            aria-label="閉じる"
            onClick={onClose}
            className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" />
          </button>
        </div>

        <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-2xl text-[11px] font-bold text-purple-600 dark:text-purple-300 flex items-center gap-2">
          <Icon name="CheckCircle" size={16} className="text-purple-500 shrink-0" />
          <div className="truncate">ログイン中: <span className="underline">{identifier}</span></div>
        </div>

        <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-2xl border border-slate-200 dark:border-slate-700/60">
          <button
            onClick={() => { setTransferMode('link'); setUiError(''); }}
            className={`flex-1 py-2 text-xs font-black rounded-xl transition cursor-pointer border-0 ${transferMode === 'link' ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'}`}
          >
            以前のIDを引き継ぐ
          </button>
          <button
            onClick={() => { setTransferMode('create'); setUiError(''); }}
            className={`flex-1 py-2 text-xs font-black rounded-xl transition cursor-pointer border-0 ${transferMode === 'create' ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'}`}
          >
            新しいIDを作る
          </button>
        </div>

        {uiError && (
          <div className="p-3 bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded-xl text-[11px] font-bold">
            {uiError}
          </div>
        )}

        {transferMode === 'link' ? (
          <div className="space-y-3 pt-1">
            <div>
              <label htmlFor="link-account-transfer-id" className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">これまでのWasechat ID</label>
              <input
                id="link-account-transfer-id"
                className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                value={transferIdInput}
                onChange={(e) => setTransferIdInput(e.target.value)}
                placeholder="例: mutsu_0120"
              />
            </div>
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[10px] font-bold text-amber-600 dark:text-amber-400 leading-relaxed">
              旧Wase IDのパスワード認証は廃止されました。以前のIDに登録済みのメールアドレス、またはGoogleアカウントと一致する場合のみ引き継げます。
            </div>
            <button
              onClick={handleConfirmLinkAccount}
              disabled={isPending}
              className="w-full py-3 bg-[#7c3aed] hover:bg-purple-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer transition border-0 mt-2"
            >
              {isPending ? '引き継ぎ処理中...' : '引き継ぎを完了する'}
            </button>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div>
              <label htmlFor="link-account-new-id" className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">新しいWasechat ID</label>
              <input
                id="link-account-new-id"
                className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                value={newWaseIdInput}
                onChange={(e) => setNewWaseIdInput(e.target.value)}
                placeholder="半角英数字（例: taro_2026）"
              />
            </div>
            <button
              onClick={handleConfirmCreateNewWaseId}
              disabled={isPending}
              className="w-full py-3 bg-[#7c3aed] hover:bg-purple-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer transition border-0 mt-2"
            >
              {isPending ? 'アカウント作成中...' : 'このIDで新しく始める（50コインGET）'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export interface EnforcedLegacyLinkModalProps {
  loginUser: any;
  styles: any;
  customCardStyle: React.CSSProperties;
  legacyLinkTab: 'google' | 'email';
  setLegacyLinkTab: (t: 'google' | 'email') => void;
  uiError: string;
  setUiError: (v: string) => void;
  legacyEmailInput: string;
  setLegacyEmailInput: (v: string) => void;
  legacyEmailPassInput: string;
  setLegacyEmailPassInput: (v: string) => void;
  isPending: boolean;
  handleLinkCurrentAccountWithGoogle: () => void;
  handleLinkCurrentAccountWithEmail: (email: string, pass: string) => void;
  onLogout: () => void;
}

export const EnforcedLegacyLinkModal: React.FC<EnforcedLegacyLinkModalProps> = ({
  loginUser,
  styles,
  customCardStyle,
  legacyLinkTab,
  setLegacyLinkTab,
  uiError,
  setUiError,
  legacyEmailInput,
  setLegacyEmailInput,
  legacyEmailPassInput,
  setLegacyEmailPassInput,
  isPending,
  handleLinkCurrentAccountWithGoogle,
  handleLinkCurrentAccountWithEmail,
  onLogout,
}) => {
  return (
    <div className="fixed inset-0 bg-black/95 backdrop-blur-md flex items-center justify-center z-[600] p-4 animate-fadeIn">
      <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
        <div className="flex justify-between items-center border-b pb-3 border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-purple-500/20 rounded-2xl text-purple-600 dark:text-purple-400">
              <Icon name="ShieldCheck" size={20} />
            </div>
            <div>
              <h3 className="font-black text-sm text-slate-800 dark:text-white">アカウント引き継ぎ（連携）</h3>
              <p className="text-[10px] text-slate-400 font-bold">Wasechat ID: @{loginUser.id}</p>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="text-xs text-slate-400 hover:text-red-500 font-bold bg-transparent border-0 cursor-pointer flex items-center gap-1"
            title="ログアウトして戻る"
          >
            <Icon name="LogOut" size={14} /> ログアウト
          </button>
        </div>

        <div className="flex bg-slate-100 dark:bg-slate-800/90 p-1 rounded-2xl border border-slate-200 dark:border-slate-700">
          <button
            onClick={() => { setLegacyLinkTab('google'); setUiError(''); }}
            className={`flex-1 py-2 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1.5 ${legacyLinkTab === 'google' ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'}`}
          >
            <GoogleIcon size={14} /> Googleで引き継ぐ
          </button>
          <button
            onClick={() => { setLegacyLinkTab('email'); setUiError(''); }}
            className={`flex-1 py-2 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1.5 ${legacyLinkTab === 'email' ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'}`}
          >
            <Icon name="Mail" size={14} /> メールで引き継ぐ
          </button>
        </div>

        {uiError && (
          <div className="p-3 bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded-xl text-[11px] font-bold">
            {uiError}
          </div>
        )}

        {legacyLinkTab === 'google' ? (
          <div className="space-y-4 pt-2 text-center">
            <button
              onClick={handleLinkCurrentAccountWithGoogle}
              disabled={isPending}
              className="w-full py-3.5 bg-white hover:bg-slate-50 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white font-extrabold text-xs rounded-2xl shadow-md border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <GoogleIcon size={18} />
              {isPending ? '連携処理中...' : 'Googleアカウントと連携して引き継ぎ完了'}
            </button>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div>
              <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1 uppercase">連携するメールアドレス</label>
              <input
                type="email"
                className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                value={legacyEmailInput}
                onChange={(e) => setLegacyEmailInput(e.target.value)}
                placeholder="name@example.com"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1 uppercase">パスワード（新規設定または既存）</label>
              <input
                type="password"
                className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                value={legacyEmailPassInput}
                onChange={(e) => setLegacyEmailPassInput(e.target.value)}
                placeholder="6文字以上"
              />
            </div>
            <button
              onClick={() => handleLinkCurrentAccountWithEmail(legacyEmailInput, legacyEmailPassInput)}
              disabled={isPending}
              className="w-full py-3 bg-[#7c3aed] hover:bg-purple-700 text-white font-extrabold text-xs rounded-2xl shadow-md cursor-pointer transition border-0 mt-2"
            >
              {isPending ? '連携処理中...' : 'メールアドレスと連携して引き継ぎ完了'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export interface CookieModalProps {
  loginUser: any;
  theme: string;
  styles: any;
  customCardStyle: React.CSSProperties;
  setIsCookieConsentAccepted: (v: boolean) => void;
  showToast: (msg: string) => void;
  onClose: () => void;
}

export const CookieModal: React.FC<CookieModalProps> = ({
  loginUser,
  theme,
  styles,
  customCardStyle,
  setIsCookieConsentAccepted,
  showToast,
  onClose,
}) => {
  const userCookie = safeCookie.getItem('wase_login_user');
  const themeCookie = safeCookie.getItem('wasechat_theme');
  const consentCookie = safeCookie.getItem('wase_cookie_consent');
  const hasSavedSession = Boolean(userCookie || (loginUser && loginUser.id));

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[800] p-4 animate-fadeIn">
      <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
        <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
          <h3 className="font-black text-sm flex items-center gap-2 text-amber-500">
            <span className="text-base">🍪</span> Cookie設定とデータ保管状況
          </h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="p-3 bg-slate-100 dark:bg-slate-800/80 rounded-2xl space-y-2 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
            <div className="flex justify-between border-b pb-1 border-slate-200 dark:border-slate-700">
              <span className="text-slate-500">同意状態 (wase_cookie_consent):</span>
              <span className="font-bold text-emerald-500">{consentCookie || '未設定'}</span>
            </div>
            <div className="flex justify-between border-b pb-1 border-slate-200 dark:border-slate-700">
              <span className="text-slate-500">ログインセッション (wase_login_user):</span>
              <span className={`font-bold ${hasSavedSession ? 'text-purple-500' : 'text-slate-400'}`}>
                {hasSavedSession ? `保存済み (@${loginUser?.id || 'User'}) ✓` : 'なし'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">テーマ設定 (wasechat_theme):</span>
              <span className="font-bold text-indigo-500">{themeCookie || theme || 'デフォルト'}</span>
            </div>
          </div>

          <div className="pt-2 flex flex-col gap-2">
            {loginUser && (
              <button
                onClick={() => {
                  const cleanToSave = { ...loginUser };
                  delete cleanToSave.pass;
                  delete cleanToSave.secretQuestion;
                  delete cleanToSave.secretAnswer;
                  delete cleanToSave.masterKey;
                  safeStorage.setItem('wase_login_user', sealLocalJson(cleanToSave));
                  safeStorage.setItem('wase_cookie_consent', 'accepted');
                  setIsCookieConsentAccepted(true);
                  showToast('現在のログインセッションをCookieに保存・同期しました 🍪');
                }}
                className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black rounded-xl cursor-pointer border-0 transition text-xs shadow-sm"
              >
                現在のログイン情報をCookieに保存・保護する
              </button>
            )}
            <button
              onClick={() => {
                safeStorage.setItem('wase_cookie_consent', 'accepted');
                setIsCookieConsentAccepted(true);
                onClose();
                showToast('Cookieの使用に同意しました 🍪');
              }}
              className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl cursor-pointer border-0 transition text-xs shadow-sm"
            >
              Cookieの使用に同意する
            </button>
            <button
              onClick={() => {
                safeStorage.removeItem('wase_login_user');
                safeStorage.removeItem('wasechat_theme');
                safeStorage.removeItem('wase_cookie_consent');
                setIsCookieConsentAccepted(false);
                showToast('Cookieをクリアしました 🧹');
              }}
              className="w-full py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl cursor-pointer border-0 transition text-xs"
            >
              保存されているすべてのCookieをクリア
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
