import React from 'react';
import Icon from '../common/Icon';
import { GoogleIcon } from '../common/UserIdentity';
import { AppThemeStyles } from '../../lib/constants/themeStyles';
import { type PasskeyInfo } from '../../lib/security/passkey';
import { hasLocalPqPasskeyIdentity } from '../../lib/security/quantumCrypto';
import { getAppVersionLabel } from '../../lib/constants/appVersion';
import { useI18n } from '../../lib/i18n/useI18n';
import { LanguageSelector } from '../common/LanguageSelector';

export interface LoginViewProps {
  theme: string;
  styles: AppThemeStyles;
  toggleTheme: () => void;
  authTab: 'google' | 'email' | 'passkey';
  setAuthTab: (t: 'google' | 'email' | 'passkey') => void;
  uiError: string;
  setUiError: (v: string) => void;
  isPending: boolean;
  firebaseStatus: string;
  handleGoogleSignIn: () => void;
  isEmailRegister: boolean;
  setIsEmailRegister: (v: boolean) => void;
  emailInput: string;
  setEmailInput: (v: string) => void;
  emailPassInput: string;
  setEmailPassInput: (v: string) => void;
  handleEmailAuthSubmit: () => void;
  hybridKemReady: boolean;
  savedPasskeys: PasskeyInfo[];
  setSavedPasskeys: (v: PasskeyInfo[]) => void;
  handlePasskeyLogin: (allowCredentialIds?: string[]) => void;
  removeLocalPasskey: (id: string) => void;
  getLocalPasskeys: () => PasskeyInfo[];
  showToast: (msg: string) => void;
  setActivePolicyDoc: (doc: 'terms' | 'privacy') => void;
  onOpenNetworkTest?: () => void;
  modals: React.ReactNode;
}

export const LoginView: React.FC<LoginViewProps> = ({
  theme,
  styles,
  toggleTheme,
  authTab,
  setAuthTab,
  uiError,
  setUiError,
  isPending,
  firebaseStatus,
  handleGoogleSignIn,
  isEmailRegister,
  setIsEmailRegister,
  emailInput,
  setEmailInput,
  emailPassInput,
  setEmailPassInput,
  handleEmailAuthSubmit,
  hybridKemReady,
  savedPasskeys,
  setSavedPasskeys,
  handlePasskeyLogin,
  removeLocalPasskey,
  getLocalPasskeys,
  showToast,
  setActivePolicyDoc,
  onOpenNetworkTest,
  modals,
}) => {
  const { t, locale } = useI18n();
  return (
    <div className={`w-full h-full ${styles.bgMain} flex flex-col items-center p-3 overflow-y-auto animate-fadeIn relative`}>
      <div className="absolute pwa-top-offset right-3 flex items-center gap-2 z-50">
        <LanguageSelector variant="compact" theme={theme} />
        <button
          onClick={toggleTheme}
          className={`p-2 rounded-full border transition ${
            theme === 'dark'
              ? 'bg-[#1e152f]/80 border-[#581c87]/40 text-amber-400'
              : 'bg-white border-slate-200 text-amber-500 shadow-md'
          }`}
        >
          <Icon name={theme === 'dark' ? 'Sun' : 'Moon'} size={16} />
        </button>
      </div>

      <div
        className={`w-full max-w-[420px] ${
          theme === 'dark' ? 'bg-[#101622] text-white border-none' : 'bg-white border text-slate-800'
        } p-6 rounded-3xl shadow-2xl mt-auto shrink-0`}
      >
        <div className="flex items-center gap-2.5 mb-3">
          <span className="p-1.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg text-white shadow shrink-0">
            <Icon name="Zap" size={16} />
          </span>
          <div>
            <h1 className="font-black text-lg leading-tight m-0">Wasechat</h1>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 m-0">
              {t('login.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex bg-slate-100 dark:bg-slate-800/90 p-1 rounded-2xl mb-4 border border-slate-200 dark:border-slate-700/60">
          <button
            onClick={() => {
              setAuthTab('google');
              setUiError('');
            }}
            className={`flex-1 py-1.5 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1.5 ${
              authTab === 'google'
                ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'
            }`}
          >
            <GoogleIcon size={14} /> {t('login.tabGoogle')}
          </button>
          <button
            onClick={() => {
              setAuthTab('email');
              setUiError('');
            }}
            className={`flex-1 py-1.5 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1 ${
              authTab === 'email'
                ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'
            }`}
          >
            <Icon name="Mail" size={13} /> {t('login.tabEmail')}
          </button>
          <button
            onClick={() => {
              setAuthTab('passkey');
              setUiError('');
            }}
            className={`flex-1 py-1.5 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1 ${
              authTab === 'passkey'
                ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'
            }`}
          >
            <Icon name="Key" size={13} /> {t('login.tabPasskey')}
          </button>
        </div>

        {uiError && (
          <div className="mb-4 p-3 bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded-xl text-[11px] font-bold">
            {uiError}
          </div>
        )}

        {authTab === 'google' && (
          <div className="space-y-4 animate-fadeIn">
            <div className="text-center py-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-purple-500/10 flex items-center justify-center mb-2">
                <GoogleIcon size={24} />
              </div>
              <h3 className="font-extrabold text-sm mb-1">{t('login.googleHeading')}</h3>
            </div>

            <button
              onClick={handleGoogleSignIn}
              disabled={isPending || firebaseStatus !== 'ready'}
              className="w-full py-3 bg-white hover:bg-slate-50 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white font-extrabold text-xs rounded-xl shadow-md border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <GoogleIcon size={18} />
              {isPending
                ? t('login.authenticating')
                : firebaseStatus !== 'ready'
                ? t('login.connectingServer')
                : t('login.googleButton')}
            </button>
          </div>
        )}

        {authTab === 'email' && (
          <div className="space-y-3 animate-fadeIn">
            <div className="flex justify-between items-center mb-1">
              <h3 className="text-xs font-black text-purple-600 dark:text-purple-400 flex items-center gap-1">
                <Icon name="Mail" size={14} />{' '}
                {isEmailRegister ? t('login.emailRegisterTitle') : t('login.emailLoginTitle')}
              </h3>
              <button
                onClick={() => {
                  setIsEmailRegister(!isEmailRegister);
                  setUiError('');
                }}
                className="text-[10px] text-purple-500 hover:underline font-bold bg-transparent border-0 cursor-pointer"
              >
                {isEmailRegister ? t('login.switchToLogin') : t('login.switchToRegister')}
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-600 dark:text-white mb-1 uppercase">
                {t('login.emailLabel')}
              </label>
              <input
                type="email"
                className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="name@example.com"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-600 dark:text-white mb-1 uppercase">
                {t('login.passwordLabel')}
              </label>
              <input
                type="password"
                className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                value={emailPassInput}
                onChange={(e) => setEmailPassInput(e.target.value)}
                placeholder={
                  isEmailRegister ? t('login.passwordPlaceholderRegister') : t('login.passwordPlaceholderLogin')
                }
              />
            </div>

            <button
              onClick={handleEmailAuthSubmit}
              disabled={isPending || firebaseStatus !== 'ready'}
              className="w-full py-2.5 bg-[#7c3aed] hover:bg-purple-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer transition border-0 mt-1"
            >
              {isPending
                ? t('login.emailProcessing')
                : isEmailRegister
                ? t('login.emailRegisterSubmit')
                : t('login.emailLoginSubmit')}
            </button>
          </div>
        )}

        {authTab === 'passkey' && (
          <div className="space-y-4 animate-fadeIn">
            <div className="text-center py-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center mb-2 text-white shadow-lg shadow-purple-500/20">
                <Icon name="Key" size={24} />
              </div>
              <h3 className="font-extrabold text-sm mb-1">{t('login.passkeyHeading')}</h3>
              <div className="mt-2 flex items-center justify-center gap-1.5 flex-wrap text-[9px] font-mono font-bold">
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  ML-DSA-65 PQC
                </span>
                <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                  FIDO2 / WebAuthn
                </span>
                {hybridKemReady && (
                  <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-400 border border-purple-500/30">
                    ML-KEM-768+X25519
                  </span>
                )}
              </div>
            </div>

            {savedPasskeys.length > 0 && (
              <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-2xl text-[11px] space-y-1.5">
                <span className="text-[10px] font-black text-purple-600 dark:text-purple-400 uppercase block">
                  {t('login.savedPasskeys')}
                </span>
                {savedPasskeys.map((pk) => (
                  <div key={pk.id} className="flex items-center justify-between font-bold text-slate-700 dark:text-slate-200 gap-2">
                    <span className="flex items-center gap-1.5 truncate">
                      <Icon name="CheckCircle2" size={13} className="text-emerald-500 shrink-0" />
                      <span className="truncate">
                        @{pk.userId} ({pk.label || t('login.deviceBiometrics')})
                      </span>
                      {pk.pqPublicKey && hasLocalPqPasskeyIdentity(pk.id) && (
                        <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-500 shrink-0">
                          PQC
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[9px] opacity-60">{new Date(pk.createdAt).toLocaleDateString(locale)}</span>
                      <button
                        type="button"
                        onClick={() => handlePasskeyLogin([pk.id])}
                        disabled={isPending}
                        className="text-[10px] font-black text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 cursor-pointer px-1"
                        title={t('login.usePasskeyTitle')}
                      >
                        {t('login.usePasskey')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          removeLocalPasskey(pk.id);
                          setSavedPasskeys(getLocalPasskeys());
                          setUiError('');
                          showToast(t('login.deletedPasskeyToast'));
                        }}
                        className="text-[10px] font-black text-rose-500 hover:underline bg-transparent border-0 cursor-pointer px-1"
                        title={t('login.deletePasskeyTitle')}
                      >
                        {t('common.delete')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={() => handlePasskeyLogin()}
              disabled={isPending}
              className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition border-0"
            >
              <Icon name="Key" size={16} />
              {isPending ? t('login.passkeyWaiting') : t('login.passkeyLoginButton')}
            </button>
          </div>
        )}

        <div className="text-[10.5px] text-slate-550 dark:text-slate-400 mt-4 leading-normal text-center font-bold">
          {t('login.termsPrefix')}
          <a
            href="/terms.html"
            onClick={(e) => {
              e.preventDefault();
              setActivePolicyDoc('terms');
            }}
            className="text-[#7c3aed] dark:text-purple-400 hover:underline font-black mx-0.5 cursor-pointer"
          >
            {t('login.termsLink')}
          </a>
          {t('login.termsAnd')}
          <a
            href="/privacy.html"
            onClick={(e) => {
              e.preventDefault();
              setActivePolicyDoc('privacy');
            }}
            className="text-[#7c3aed] dark:text-purple-400 hover:underline font-black mx-0.5 cursor-pointer"
          >
            {t('login.privacyLink')}
          </a>
          {t('login.termsSuffix')}
        </div>

        {onOpenNetworkTest && (
          <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-700/60 flex justify-center">
            <button
              type="button"
              onClick={onOpenNetworkTest}
              className={`px-3.5 py-1.5 rounded-xl border text-[11px] font-black cursor-pointer flex items-center gap-1.5 transition ${
                theme === 'dark'
                  ? 'bg-slate-800/80 hover:bg-slate-700/90 border-slate-700 text-sky-400'
                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-sky-700'
              }`}
            >
              <Icon name="Wifi" size={13} />
              <span>{t('netTest.launcherTitle')}</span>
            </button>
          </div>
        )}
      </div>

      <section
        aria-label={t('login.aboutAria')}
        className={`w-full max-w-[420px] mt-3 mb-auto shrink-0 px-4 py-3 rounded-2xl text-[11px] leading-relaxed ${
          theme === 'dark' ? 'bg-[#101622]/75 text-slate-300' : 'bg-white/85 text-slate-600 border border-slate-200/80'
        }`}
      >
        <h2 className="text-xs font-extrabold mb-1.5 text-slate-800 dark:text-slate-100">
          {t('login.aboutHeading')}
        </h2>
        <p className="m-0 mb-1.5">
          {t('login.aboutBody')}
        </p>
        <ul className="m-0 pl-4 space-y-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
          <li>{t('login.aboutFeature1')}</li>
          <li>{t('login.aboutFeature2')}</li>
          <li>{t('login.aboutFeature3')}</li>
        </ul>
      </section>

      <div className="fixed bottom-3 right-4 text-[10px] font-mono font-semibold text-slate-400 dark:text-slate-500 select-none opacity-80 z-50 pointer-events-none">
        Wasechat {getAppVersionLabel()}
      </div>

      {modals}
    </div>
  );
};

export default LoginView;
