import React, { Suspense } from 'react';
import { safeStorage } from '../../lib/storage/storage';
import type { AppThemeStyles } from '../../lib/constants/themeStyles';

const PolicyModal = React.lazy(() => import('./AuthModals').then((m) => ({ default: m.PolicyModal })));
const ResetPassModal = React.lazy(() => import('./AuthModals').then((m) => ({ default: m.ResetPassModal })));
const LinkAccountModal = React.lazy(() => import('./AuthModals').then((m) => ({ default: m.LinkAccountModal })));
const EnforcedLegacyLinkModal = React.lazy(() =>
  import('./AuthModals').then((m) => ({ default: m.EnforcedLegacyLinkModal }))
);
const CookieModal = React.lazy(() => import('./AuthModals').then((m) => ({ default: m.CookieModal })));

export interface AuthOverlaysProps {
  appId: string;
  theme: string;
  styles: AppThemeStyles;
  getCustomInlineStyle: (type: string) => React.CSSProperties;
  loginUser: any;
  isPending: boolean;
  setIsPending: (v: boolean) => void;
  uiError: string;
  setUiError: (v: string) => void;
  showToast: (msg: string) => void;

  // Policy modal
  activePolicyDoc: 'privacy' | 'terms' | null;
  policyTerms: string;
  policyPrivacy: string;
  onClosePolicy: () => void;

  // Reset password modal
  isResetPassModalOpen: boolean;
  onCloseResetPass: () => void;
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
  setShowResetPassAnswer: (v: boolean) => void;
  authFailureRef: React.MutableRefObject<{ count: number; lockedUntil: number }>;

  // Link account modal (post Google/Email login)
  isLinkModalOpen: boolean;
  pendingAuthUser: any;
  onCloseLinkModal: () => void;
  transferMode: 'link' | 'create';
  setTransferMode: React.Dispatch<React.SetStateAction<'link' | 'create'>>;
  transferIdInput: string;
  setTransferIdInput: (v: string) => void;
  transferPassInput: string;
  setTransferPassInput: (v: string) => void;
  newWaseIdInput: string;
  setNewWaseIdInput: (v: string) => void;
  handleConfirmLinkAccount: () => Promise<void>;
  handleConfirmCreateNewWaseId: () => Promise<void>;

  // Enforced legacy link modal
  isEnforcedLegacyLinkModalOpen: boolean;
  legacyLinkTab: 'google' | 'email';
  setLegacyLinkTab: (t: 'google' | 'email') => void;
  legacyEmailInput: string;
  setLegacyEmailInput: (v: string) => void;
  legacyEmailPassInput: string;
  setLegacyEmailPassInput: (v: string) => void;
  handleLinkCurrentAccountWithGoogle: () => Promise<void>;
  handleLinkCurrentAccountWithEmail: (email: string, pass: string) => Promise<void>;
  onLegacyLinkLogout: () => void;

  // Cookie banner & modal
  isCookieConsentAccepted: boolean;
  setIsCookieConsentAccepted: (v: boolean) => void;
  isCookieModalOpen: boolean;
  setIsCookieModalOpen: (v: boolean) => void;
}

export const AuthOverlays: React.FC<AuthOverlaysProps> = ({
  appId,
  theme,
  styles,
  getCustomInlineStyle,
  loginUser,
  isPending,
  setIsPending,
  uiError,
  setUiError,
  showToast,
  activePolicyDoc,
  policyTerms,
  policyPrivacy,
  onClosePolicy,
  isResetPassModalOpen,
  onCloseResetPass,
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
  isLinkModalOpen,
  pendingAuthUser,
  onCloseLinkModal,
  transferMode,
  setTransferMode,
  transferIdInput,
  setTransferIdInput,
  transferPassInput,
  setTransferPassInput,
  newWaseIdInput,
  setNewWaseIdInput,
  handleConfirmLinkAccount,
  handleConfirmCreateNewWaseId,
  isEnforcedLegacyLinkModalOpen,
  legacyLinkTab,
  setLegacyLinkTab,
  legacyEmailInput,
  setLegacyEmailInput,
  legacyEmailPassInput,
  setLegacyEmailPassInput,
  handleLinkCurrentAccountWithGoogle,
  handleLinkCurrentAccountWithEmail,
  onLegacyLinkLogout,
  isCookieConsentAccepted,
  setIsCookieConsentAccepted,
  isCookieModalOpen,
  setIsCookieModalOpen,
}) => {
  return (
    <>
      {activePolicyDoc && (
        <Suspense fallback={null}>
          <PolicyModal
            activePolicyDoc={activePolicyDoc}
            policyTerms={policyTerms}
            policyPrivacy={policyPrivacy}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            onClose={onClosePolicy}
          />
        </Suspense>
      )}

      {isResetPassModalOpen && (
        <Suspense fallback={null}>
          <ResetPassModal
            appId={appId}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            uiError={uiError}
            setUiError={setUiError}
            isPending={isPending}
            setIsPending={setIsPending}
            isMasterKeyMode={isMasterKeyMode}
            setIsMasterKeyMode={setIsMasterKeyMode}
            resetPassId={resetPassId}
            setResetPassId={setResetPassId}
            resetMasterKey={resetMasterKey}
            setResetMasterKey={setResetMasterKey}
            resetPassNewPass={resetPassNewPass}
            setResetPassNewPass={setResetPassNewPass}
            secretQuestionInput={secretQuestionInput}
            setSecretQuestionInput={setSecretQuestionInput}
            resetPassAnswer={resetPassAnswer}
            setResetPassAnswer={setResetPassAnswer}
            showResetPassAnswer={showResetPassAnswer}
            setShowResetPassAnswer={setShowResetPassAnswer}
            authFailureRef={authFailureRef}
            showToast={showToast}
            onClose={onCloseResetPass}
          />
        </Suspense>
      )}

      {isLinkModalOpen && pendingAuthUser && (
        <Suspense fallback={null}>
          <LinkAccountModal
            pendingAuthUser={pendingAuthUser}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            transferMode={transferMode}
            setTransferMode={setTransferMode}
            uiError={uiError}
            setUiError={setUiError}
            transferIdInput={transferIdInput}
            setTransferIdInput={setTransferIdInput}
            transferPassInput={transferPassInput}
            setTransferPassInput={setTransferPassInput}
            newWaseIdInput={newWaseIdInput}
            setNewWaseIdInput={setNewWaseIdInput}
            isPending={isPending}
            handleConfirmLinkAccount={handleConfirmLinkAccount}
            handleConfirmCreateNewWaseId={handleConfirmCreateNewWaseId}
            onClose={onCloseLinkModal}
          />
        </Suspense>
      )}

      {isEnforcedLegacyLinkModalOpen && loginUser && (
        <Suspense fallback={null}>
          <EnforcedLegacyLinkModal
            loginUser={loginUser}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            legacyLinkTab={legacyLinkTab}
            setLegacyLinkTab={setLegacyLinkTab}
            uiError={uiError}
            setUiError={setUiError}
            legacyEmailInput={legacyEmailInput}
            setLegacyEmailInput={setLegacyEmailInput}
            legacyEmailPassInput={legacyEmailPassInput}
            setLegacyEmailPassInput={setLegacyEmailPassInput}
            isPending={isPending}
            handleLinkCurrentAccountWithGoogle={handleLinkCurrentAccountWithGoogle}
            handleLinkCurrentAccountWithEmail={handleLinkCurrentAccountWithEmail}
            onLogout={onLegacyLinkLogout}
          />
        </Suspense>
      )}

      {!isCookieConsentAccepted && (
        <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:max-w-md bg-slate-900/95 text-white p-4 rounded-2xl shadow-2xl border border-slate-700/80 z-[700] backdrop-blur-md animate-fadeIn flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <div className="text-2xl p-1 shrink-0">🍪</div>
            <div className="text-xs space-y-1">
              <h4 className="font-extrabold text-amber-300 flex items-center gap-1.5">
                <span>Cookieの使用について</span>
                <span className="text-[9px] bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded font-mono">Lax/Secure</span>
              </h4>
            </div>
          </div>
          <div className="flex items-center gap-2 justify-end pt-2 border-t border-slate-800">
            <button
              onClick={() => setIsCookieModalOpen(true)}
              className="px-3 py-1.5 text-[11px] font-bold text-slate-400 hover:text-white bg-transparent border-0 cursor-pointer transition"
            >
              Cookie設定
            </button>
            <button
              onClick={() => {
                safeStorage.setItem('wase_cookie_consent', 'accepted');
                setIsCookieConsentAccepted(true);
                showToast('Cookieの使用に同意しました 🍪');
              }}
              className="px-4 py-1.5 text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 rounded-xl shadow cursor-pointer border-0 transition"
            >
              同意して利用する
            </button>
          </div>
        </div>
      )}

      {isCookieModalOpen && (
        <Suspense fallback={null}>
          <CookieModal
            loginUser={loginUser}
            theme={theme}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            setIsCookieConsentAccepted={setIsCookieConsentAccepted}
            showToast={showToast}
            onClose={() => setIsCookieModalOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
};

export default AuthOverlays;
