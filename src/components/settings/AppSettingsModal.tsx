import React from 'react';
import Icon from '../common/Icon';
import {
  TimelineLockBadge,
  TIMELINE_VISIBILITY_OPTIONS,
  getTimelineVisibilityMeta,
  getUserTimelineVisibility,
  type TimelineVisibility,
} from '../../lib/social/timelinePrivacyHelpers';
import { type PasskeyInfo, type PasskeyAttachmentMode } from '../../lib/security/passkey';
import { hasLocalPqPasskeyIdentity } from '../../lib/security/quantumCrypto';
import {
  generateRecoveryPassphrase,
  type StoredE2eeKeyPair,
  type E2eeKeyVaultRecord,
} from '../../lib/security/e2ee';
import { DEFAULT_THEMES } from '../../lib/constants/appDefaults';
import { getBlockedUserIds, type BlockedUsersMap } from '../../lib/social/blockHelpers';
import { type QaQuestionRow, type QaWorkspaceConfig } from '../../lib/workspace/googleWorkspaceQa';
import {
  APP_VERSION_BETA,
  APP_VERSION_LTS,
  getAppVersionLabel,
  getBetaOnlyFeatures,
  isBetaChannel,
  isBetaFeatureEnabled,
} from '../../lib/constants/appVersion';
import { parseChangelogMarkdown } from '../../lib/constants/changelogParser';
import changelogMarkdown from '../../../CHANGELOG.md?raw';
import {
  formatSessionRelativeTime,
  type UserSessionRecord,
} from '../../lib/security/sessionManager';
import { confirmDialog } from '../../lib/ui/appDialog';
import { switchAppChannel, type AppChannelPath } from '../../lib/network/channelSwitch';
import SafetyFaqSection from './SafetyFaqSection';
import { LanguageSelector } from '../common/LanguageSelector';
import { useI18n } from '../../lib/i18n/useI18n';
import type { TranslationKey } from '../../lib/i18n';
import type { DeveloperSettings } from '../../lib/dev/developerMode';

const GoogleIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24Z" />
    <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.58H1.25C.45 8.17 0 9.99 0 12s.45 3.83 1.25 5.42l4.03-3.15Z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z" />
  </svg>
);

export interface AppSettingsModalProps {
  theme: string;
  styles: any;
  customCardStyle: React.CSSProperties;
  onClose: () => void;
  handleShareApp: () => void;
  notificationDuration: number;
  onChangeNotificationDuration: (durationMs: number) => void;
  loginUser: any;
  activeUserAuthRecord: any;
  isPending: boolean;
  handleUpdateTimelineVisibility: (vis: TimelineVisibility) => void;
  currentUser: any;
  settingsEmailInput: string;
  setSettingsEmailInput: (v: string) => void;
  settingsEmailPassInput: string;
  setSettingsEmailPassInput: (v: string) => void;
  settingsLinkError: string;
  settingsLinkSuccess: string;
  handleLinkCurrentAccountWithEmail: (email: string, pass: string) => void;
  handleLinkCurrentAccountWithGoogle: () => void;
  onSendVerifyEmail: () => void;
  savedSecretQuestionLabel: string;
  settingsSecretQuestion: string;
  setSettingsSecretQuestion: (v: string) => void;
  settingsSecretAnswer: string;
  setSettingsSecretAnswer: (v: string) => void;
  showSettingsSecretAnswer: boolean;
  setShowSettingsSecretAnswer: React.Dispatch<React.SetStateAction<boolean>>;
  onSaveSecretQuestion: () => void;
  savedPasskeys: PasskeyInfo[];
  passkeyAttachmentMode: PasskeyAttachmentMode;
  setPasskeyAttachmentMode: (m: PasskeyAttachmentMode) => void;
  handleRegisterPasskey: () => void;
  handleDeletePasskey: (credentialId: string) => void;
  shopThemes: any[];
  activeCustomTheme: any;
  onToggleCustomTheme: (themeItem: any, isApplied: boolean) => void;
  toggleTheme: () => void;
  lowDataMode: boolean;
  toggleLowDataMode: () => void;
  myE2eeKeyPair: StoredE2eeKeyPair | null;
  e2eeAutoSyncStatus: 'idle' | 'local_only' | 'syncing' | 'zero_knowledge_synced' | 'needs_passphrase' | 'legacy_auto_detected' | 'rules_pending';
  e2eeCloudVault: E2eeKeyVaultRecord | null;
  e2eeVaultBusy: boolean;
  e2eeVaultPassphrase: string;
  setE2eeVaultPassphrase: (v: string) => void;
  showE2eeVaultPass: boolean;
  setShowE2eeVaultPass: React.Dispatch<React.SetStateAction<boolean>>;
  e2eeBackupImportInput: string;
  setE2eeBackupImportInput: (v: string) => void;
  handleDeleteKeyVaultFromCloud: () => void;
  handleCheckCloudVaultStatus: () => void;
  handleCopyE2eeText: (text: string, label: string) => void;
  handleBackupKeyVaultToCloud: () => void;
  handleRestoreKeyVaultFromCloud: () => void;
  handleExportE2eeBackup: () => void;
  handleImportE2eeBackup: () => void;
  onOpenProfile: () => void;
  onOpenBugReport: () => void;
  onOpenPolicyDoc: (doc: 'terms' | 'privacy') => void;
  blockedUsersMap?: BlockedUsersMap;
  onUnblockUser?: (userId: string) => void;
  qaWorkspaceConfig?: QaWorkspaceConfig | null;
  myQaQuestions?: QaQuestionRow[];
  onSubmitQaQuestion?: (payload: {
    email: string;
    category: string;
    questionBody: string;
  }) => Promise<boolean>;
  mode?: 'modal' | 'page';
  initialTab?: 'general' | 'notifications' | 'faq';
  notificationTestSection?: React.ReactNode;
  hideLastActive?: boolean;
  onToggleHideLastActive?: (next: boolean) => Promise<void> | void;
  activeSessions?: UserSessionRecord[];
  currentSessionId?: string;
  sessionsLoading?: boolean;
  revokingSessionId?: string | null;
  isRevokingAllOthers?: boolean;
  onRevokeSession?: (sessionId: string) => Promise<boolean>;
  onRevokeAllOtherSessions?: () => Promise<number>;
  devSettings?: DeveloperSettings;
  onUpdateDevSettings?: (patch: Partial<DeveloperSettings>) => void;
  onResetDevSettings?: () => void;
  onOpenDevPanel?: () => void;
  onCopyDevSnapshot?: () => void;
  onOpenVoiceCallTest?: (tab?: 'network' | 'webrtc') => void;
}

export const AppSettingsModal: React.FC<AppSettingsModalProps> = ({
  theme,
  styles,
  customCardStyle,
  onClose,
  handleShareApp,
  notificationDuration,
  onChangeNotificationDuration,
  loginUser,
  activeUserAuthRecord,
  isPending,
  handleUpdateTimelineVisibility,
  currentUser,
  settingsEmailInput,
  setSettingsEmailInput,
  settingsEmailPassInput,
  setSettingsEmailPassInput,
  settingsLinkError,
  settingsLinkSuccess,
  handleLinkCurrentAccountWithEmail,
  handleLinkCurrentAccountWithGoogle,
  onSendVerifyEmail,
  savedSecretQuestionLabel,
  settingsSecretQuestion,
  setSettingsSecretQuestion,
  settingsSecretAnswer,
  setSettingsSecretAnswer,
  showSettingsSecretAnswer,
  setShowSettingsSecretAnswer,
  onSaveSecretQuestion,
  savedPasskeys,
  passkeyAttachmentMode,
  setPasskeyAttachmentMode,
  handleRegisterPasskey,
  handleDeletePasskey,
  shopThemes,
  activeCustomTheme,
  onToggleCustomTheme,
  toggleTheme,
  lowDataMode,
  toggleLowDataMode,
  myE2eeKeyPair,
  e2eeAutoSyncStatus,
  e2eeCloudVault,
  e2eeVaultBusy,
  e2eeVaultPassphrase,
  setE2eeVaultPassphrase,
  showE2eeVaultPass,
  setShowE2eeVaultPass,
  e2eeBackupImportInput,
  setE2eeBackupImportInput,
  handleDeleteKeyVaultFromCloud,
  handleCheckCloudVaultStatus,
  handleCopyE2eeText,
  handleBackupKeyVaultToCloud,
  handleRestoreKeyVaultFromCloud,
  handleExportE2eeBackup,
  handleImportE2eeBackup,
  onOpenProfile,
  onOpenBugReport,
  onOpenPolicyDoc,
  blockedUsersMap = {},
  onUnblockUser,
  qaWorkspaceConfig = null,
  myQaQuestions = [],
  onSubmitQaQuestion,
  mode = 'modal',
  initialTab = 'general',
  notificationTestSection,
  hideLastActive = false,
  onToggleHideLastActive,
  activeSessions = [],
  currentSessionId = '',
  sessionsLoading = false,
  revokingSessionId = null,
  isRevokingAllOthers = false,
  onRevokeSession,
  onRevokeAllOtherSessions,
  devSettings,
  onUpdateDevSettings,
  onResetDevSettings,
  onOpenDevPanel,
  onCopyDevSnapshot,
  onOpenVoiceCallTest,
}) => {
  const { t, locale } = useI18n();
  const blockedIds = React.useMemo(() => getBlockedUserIds(blockedUsersMap), [blockedUsersMap]);
  const [activeSettingsTab, setActiveSettingsTab] = React.useState<'general' | 'notifications' | 'faq'>(initialTab);
  const currentAppVersion = getAppVersionLabel();
  const onBetaEntry = isBetaChannel();
  const betaOnlyFeatures = React.useMemo(() => getBetaOnlyFeatures(), []);
  const changelogSections = React.useMemo(() => parseChangelogMarkdown(changelogMarkdown), []);
  const [showAllChangelog, setShowAllChangelog] = React.useState(false);
  const [switchingChannel, setSwitchingChannel] = React.useState<AppChannelPath | null>(null);
  const handleChannelSwitch = React.useCallback((targetPath: AppChannelPath) => {
    if (switchingChannel) return;
    setSwitchingChannel(targetPath);
    void switchAppChannel(targetPath);
  }, [switchingChannel]);
  const hideLastActiveBetaEnabled = isBetaFeatureEnabled('privacy_hide_last_active');
  const sessionMgmtBetaEnabled = isBetaFeatureEnabled('session_management');
  const otherSessionsCount = React.useMemo(
    () => activeSessions.filter((s) => s.id !== currentSessionId).length,
    [activeSessions, currentSessionId]
  );
  React.useEffect(() => {
    setActiveSettingsTab(initialTab);
  }, [initialTab]);

  const knownUids = Array.from(
    new Set(
      [
        ...(loginUser?.authUid ? [loginUser.authUid] : []),
        ...(Array.isArray(loginUser?.authUids) ? loginUser.authUids : []),
      ].filter(Boolean)
    )
  );
  const fbUid = currentUser?.uid || '';
  const isUidLinked = Boolean(fbUid && knownUids.includes(fbUid));
  const isAnon = Boolean(!currentUser || currentUser.isAnonymous);
  const registeredEmail = loginUser?.email || currentUser?.email || '';
  const needsSessionSync = Boolean(!isUidLinked || (isAnon && knownUids.length > 0 && !knownUids.includes(fbUid)));
  const hasEmailProvider = Boolean(currentUser?.providerData?.some((p: any) => p.providerId === 'password'));

  const availableThemes = shopThemes.length > 0 ? shopThemes : DEFAULT_THEMES;
  const isPageMode = mode === 'page';

  const cardInner = (
    <>
        <div className={`flex justify-between items-center border-b pb-3 mb-4 shrink-0 ${styles.borderMain}`}>
          <h3 className="font-extrabold text-base sm:text-lg flex items-center gap-2"><Icon name="Settings" /> {t('settings.modalTitle')}</h3>
          {!isPageMode && (
            <button onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
          )}
        </div>

        <div className={`grid ${notificationTestSection ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5 p-1 rounded-2xl mb-4 shrink-0 border ${styles.borderMain} ${theme === 'dark' ? 'bg-slate-800/70' : 'bg-slate-100'}`}>
          <button
            type="button"
            onClick={() => setActiveSettingsTab('general')}
            className={`py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
              activeSettingsTab === 'general'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-transparent text-slate-500 dark:text-slate-300 hover:text-purple-500'
            }`}
          >
            <Icon name="Settings" size={14} /> <span className="truncate">{t('settings.tabGeneral')}</span>
          </button>
          {notificationTestSection && (
            <button
              type="button"
              onClick={() => setActiveSettingsTab('notifications')}
              className={`py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
                activeSettingsTab === 'notifications'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-transparent text-slate-500 dark:text-slate-300 hover:text-purple-500'
              }`}
            >
              <Icon name="BellRing" size={14} /> <span className="truncate">{t('settings.tabNotifications')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveSettingsTab('faq')}
            className={`py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
              activeSettingsTab === 'faq'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-transparent text-slate-500 dark:text-slate-300 hover:text-emerald-500'
            }`}
          >
            <Icon name="HelpCircle" size={14} /> <span className="truncate">{t('settings.tabFaq')}</span>
          </button>
        </div>

        <div className={`space-y-4 ${isPageMode ? '' : 'overflow-y-auto pr-2 flex-1 min-h-0'}`}>
          {activeSettingsTab === 'notifications' && notificationTestSection ? (
            notificationTestSection
          ) : activeSettingsTab === 'faq' ? (
            <SafetyFaqSection
              theme={theme}
              styles={styles}
              onOpenPolicyDoc={onOpenPolicyDoc}
              onOpenBugReport={onOpenBugReport}
              onBackToGeneral={() => setActiveSettingsTab('general')}
              qaWorkspaceConfig={qaWorkspaceConfig}
              myQaQuestions={myQaQuestions}
              loginUserId={loginUser?.id || ''}
              registeredEmail={registeredEmail}
              onCopyText={handleCopyE2eeText}
              onSubmitQaQuestion={onSubmitQaQuestion}
            />
          ) : (
            <>
          <LanguageSelector variant="settings" theme={theme} />

          <div className="p-4 bg-purple-500/10 border border-purple-500/20 rounded-2xl flex flex-col items-center text-center space-y-2">
            <div className="w-12 h-12 bg-purple-600 rounded-full flex items-center justify-center text-white mb-1">
              <Icon name="Share2" size={24} />
            </div>
            <h4 className="font-black text-sm text-purple-600 dark:text-purple-400">{t('settings.shareHeading')}</h4>
            <button onClick={handleShareApp} className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-full text-xs font-black shadow-lg cursor-pointer border-0 flex items-center gap-1.5 transition">
              <Icon name="Share" size={14} /> {t('settings.shareButton')}
            </button>
          </div>

          <div className="space-y-2">
            <div className={`w-full p-4 rounded-2xl flex flex-col justify-between text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
              <span className="flex items-center gap-2 mb-3 text-blue-500">
                <Icon name="Bell" size={16} /> {t('settings.notifDurationLabel')}
              </span>
              <select
                value={notificationDuration}
                onChange={(e) => onChangeNotificationDuration(parseInt(e.target.value, 10))}
                className={`w-full p-2.5 text-xs font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-blue-500 appearance-none`}
              >
                <option value={1500}>{t('settings.durShort')}</option>
                <option value={3000}>{t('settings.durNormal')}</option>
                <option value={5000}>{t('settings.durLong')}</option>
                <option value={10000}>{t('settings.durVeryLong')}</option>
              </select>
            </div>

            {loginUser && (
              <div className={`w-full p-4 rounded-2xl flex flex-col justify-between text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="flex items-center gap-2 text-amber-500">
                    <Icon name="Lock" size={16} /> {t('settings.timelineVisibilityLabel')}
                  </span>
                  <TimelineLockBadge visibility={getUserTimelineVisibility(activeUserAuthRecord)} size={11} showLabel />
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {TIMELINE_VISIBILITY_OPTIONS.map((opt) => {
                    const currentVis = getUserTimelineVisibility(activeUserAuthRecord);
                    const isSelected = currentVis === opt.id;
                    const visMeta = getTimelineVisibilityMeta(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isPending}
                        onClick={() => handleUpdateTimelineVisibility(opt.id)}
                        className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? opt.isLocked
                              ? 'bg-amber-500/15 border-amber-500 text-amber-600 dark:text-amber-300'
                              : 'bg-purple-500/15 border-purple-500 text-purple-600 dark:text-purple-300'
                            : `${styles.bgInput} ${styles.borderMain} hover:border-purple-400`
                        } disabled:opacity-50`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon name={opt.icon} size={14} />
                          <div className="min-w-0">
                            <div className="text-xs font-black truncate">{visMeta.label}</div>
                          </div>
                        </div>
                        {isSelected && <Icon name="Check" size={14} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {loginUser && hideLastActiveBetaEnabled && onToggleHideLastActive && (
              <div className={`w-full p-4 rounded-2xl flex flex-col gap-2.5 text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="flex items-center gap-2 text-cyan-500">
                      <Icon name="EyeOff" size={16} /> {t('settings.hideLastActiveLabel')}
                    </span>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      {t('settings.hideLastActiveDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hideLastActive}
                    disabled={isPending}
                    onClick={() => void onToggleHideLastActive(!hideLastActive)}
                    className={`w-12 h-7 rounded-full border-0 cursor-pointer relative transition shrink-0 disabled:opacity-50 ${
                      hideLastActive ? 'bg-cyan-600' : 'bg-slate-400/50 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        hideLastActive ? 'left-6' : 'left-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {loginUser && sessionMgmtBetaEnabled && (
              <div className={`w-full p-4 rounded-2xl flex flex-col gap-3 text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-indigo-500">
                    <Icon name="ShieldCheck" size={16} /> {t('session.title')}
                  </span>
                  <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                    {sessionsLoading ? t('session.syncing') : t('session.deviceCount', { count: activeSessions.length })}
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t('session.description')}
                </p>

                {sessionsLoading && activeSessions.length === 0 ? (
                  <div className="text-[11px] font-bold text-slate-400 py-3 text-center">
                    {t('session.loadingRealtime')}
                  </div>
                ) : activeSessions.length === 0 ? (
                  <div className="text-[11px] font-bold text-slate-400 py-3 text-center">
                    {t('session.empty')}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                    {activeSessions.map((sess) => {
                      const isCurrent = sess.id === currentSessionId;
                      const isMobileOrTablet = sess.deviceType === 'mobile' || sess.deviceType === 'tablet';
                      const isRevokingThis = revokingSessionId === sess.id;
                      const channelLabel = sess.channel === 'beta' ? 'Beta' : 'LTS';
                      return (
                        <div
                          key={sess.id}
                          className={`flex items-center justify-between gap-2.5 p-3 rounded-xl border ${
                            isCurrent
                              ? theme === 'dark'
                                ? 'bg-emerald-500/10 border-emerald-500/40'
                                : 'bg-emerald-50 border-emerald-300'
                              : theme === 'dark'
                                ? 'bg-slate-900/75 border-slate-700'
                                : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                isCurrent
                                  ? 'bg-emerald-500/20 text-emerald-500'
                                  : theme === 'dark'
                                    ? 'bg-slate-800 text-slate-300'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <Icon name={isMobileOrTablet ? 'Smartphone' : 'Laptop'} size={17} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-black truncate flex items-center gap-1.5">
                                <span className="truncate">{sess.deviceLabel}</span>
                                {isCurrent && (
                                  <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                                    {t('session.thisDevice')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-semibold text-slate-400 truncate mt-0.5 tabular-nums">
                                {channelLabel}
                                {sess.appVersion ? ` (${sess.appVersion})` : ''} ·{' '}
                                {t('session.lastSynced', {
                                  time: formatSessionRelativeTime(sess.lastActiveAt || sess.createdAt),
                                })}
                              </div>
                            </div>
                          </div>

                          {!isCurrent && onRevokeSession && (
                            <button
                              type="button"
                              disabled={isRevokingThis || isRevokingAllOthers}
                              onClick={async () => {
                                const ok = await confirmDialog({
                                  title: t('session.revokeTitle'),
                                  message: t('session.revokeConfirm', { device: sess.deviceLabel }),
                                  confirmLabel: t('session.revokeAction'),
                                  cancelLabel: t('common.cancel'),
                                  danger: true,
                                });
                                if (ok) {
                                  await onRevokeSession(sess.id);
                                }
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-600 dark:text-rose-300 hover:text-white text-[11px] font-black border-0 cursor-pointer shrink-0 flex items-center gap-1 transition disabled:opacity-40"
                            >
                              <Icon name="LogOut" size={13} />
                              <span>{isRevokingThis ? t('session.revokingBtn') : t('session.revokeBtn')}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {otherSessionsCount > 0 && onRevokeAllOtherSessions && (
                  <button
                    type="button"
                    disabled={isRevokingAllOthers || Boolean(revokingSessionId)}
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: t('session.revokeAllTitle'),
                        message: t('session.revokeAllConfirm', { count: otherSessionsCount }),
                        confirmLabel: t('session.revokeAllAction'),
                        cancelLabel: t('common.cancel'),
                        danger: true,
                      });
                      if (ok) {
                        await onRevokeAllOtherSessions();
                      }
                    }}
                    className="w-full min-h-[40px] py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-1.5 transition"
                  >
                    <Icon name="LogOut" size={14} />
                    <span>
                      {isRevokingAllOthers
                        ? t('session.revokingAll')
                        : t('session.revokeAllButton', { count: otherSessionsCount })}
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className={`w-full p-4 rounded-2xl flex flex-col justify-between text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="flex items-center gap-2 text-emerald-500">
                  <Icon name="Mail" size={16} /> {t('settings.accountLinkLabel')}
                </span>
                <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${needsSessionSync ? 'bg-amber-500/20 text-amber-500' : 'bg-emerald-500/20 text-emerald-500'}`}>
                  {needsSessionSync ? t('settings.sessionPending') : t('settings.sessionValid')}
                </span>
              </div>

              <div className="text-[11px] font-bold space-y-1.5 mb-3 text-slate-500 dark:text-slate-300">
                <div className="flex items-center justify-between gap-2">
                  <span>{t('settings.registeredEmail')}</span>
                  <span className="font-mono text-slate-700 dark:text-slate-100 truncate max-w-[200px]">
                    {registeredEmail || t('settings.noneRegistered')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>{t('settings.authState')}</span>
                  <span className="text-[10px] font-mono">
                    {currentUser?.providerData?.some((p: any) => p.providerId === 'google.com')
                      ? t('settings.authGoogle')
                      : hasEmailProvider
                        ? (currentUser?.emailVerified ? t('settings.authEmailVerified') : t('settings.authEmailUnverified'))
                        : t('settings.authPasskeyAnon')}
                  </span>
                </div>
              </div>

              {settingsLinkError && (
                <div className="p-2.5 mb-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[11px] font-bold text-rose-600 dark:text-rose-300 leading-relaxed">
                  {settingsLinkError}
                </div>
              )}

              {settingsLinkSuccess && (
                <div className="p-2.5 mb-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-bold text-emerald-600 dark:text-emerald-300 leading-relaxed">
                  {settingsLinkSuccess}
                </div>
              )}

              <div className="space-y-2">
                <input
                  type="email"
                  value={settingsEmailInput}
                  onChange={(e) => setSettingsEmailInput(e.target.value)}
                  placeholder={t('settings.emailPlaceholder')}
                  className={`w-full p-2.5 text-xs font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-emerald-500`}
                />
                <input
                  type="password"
                  value={settingsEmailPassInput}
                  onChange={(e) => setSettingsEmailPassInput(e.target.value)}
                  placeholder={t('settings.passPlaceholder')}
                  className={`w-full p-2.5 text-xs font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-emerald-500`}
                />
                <button
                  type="button"
                  onClick={() => handleLinkCurrentAccountWithEmail(settingsEmailInput, settingsEmailPassInput)}
                  disabled={isPending || !settingsEmailInput.trim() || settingsEmailPassInput.length < 6}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl text-xs font-black cursor-pointer border-0 transition"
                >
                  {isPending ? t('settings.linking') : (hasEmailProvider ? t('settings.updateEmail') : t('settings.linkEmail'))}
                </button>

                <button
                  type="button"
                  onClick={handleLinkCurrentAccountWithGoogle}
                  disabled={isPending}
                  className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-800 dark:bg-slate-900 dark:hover:bg-slate-700 dark:text-white rounded-xl text-xs font-black border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <GoogleIcon size={15} />
                  {isPending ? t('settings.linking') : t('settings.linkGoogleBtn')}
                </button>

                {currentUser && currentUser.email && !currentUser.emailVerified && (
                  <button
                    type="button"
                    onClick={onSendVerifyEmail}
                    className="w-full py-1.5 text-[11px] font-bold text-indigo-500 hover:underline bg-transparent border-0 cursor-pointer"
                  >
                    {t('settings.resendVerify', { email: currentUser.email })}
                  </button>
                )}
              </div>
            </div>

            <div className={`w-full p-4 rounded-2xl flex flex-col justify-between text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
              <span className="flex items-center gap-2 mb-3 text-rose-500">
                <Icon name="Key" size={16} /> {t('settings.secretQTitle')}
              </span>
              {savedSecretQuestionLabel && (
                <div className="mb-3 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
                  {t('settings.secretQSaved', { question: savedSecretQuestionLabel })}
                </div>
              )}
              <div className="space-y-2">
                <input
                  type="text"
                  maxLength={150}
                  value={settingsSecretQuestion}
                  onChange={(e) => setSettingsSecretQuestion(e.target.value)}
                  placeholder={t('settings.secretQPlaceholder')}
                  className={`w-full p-2.5 text-xs font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-purple-500`}
                />
                <div className="relative flex items-center">
                  <input
                    type={showSettingsSecretAnswer ? "text" : "password"}
                    autoComplete="off"
                    value={settingsSecretAnswer}
                    onChange={(e) => setSettingsSecretAnswer(e.target.value)}
                    placeholder={t('settings.secretAPlaceholder')}
                    className={`w-full p-2.5 pr-9 text-xs font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-purple-500`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSettingsSecretAnswer((v) => !v)}
                    className="absolute right-2.5 text-slate-400 hover:text-purple-500 bg-transparent border-0 cursor-pointer p-1"
                    title={showSettingsSecretAnswer ? t('settings.hideAnswer') : t('settings.showAnswer')}
                  >
                    <Icon name={showSettingsSecretAnswer ? "EyeOff" : "Eye"} size={14} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onSaveSecretQuestion}
                  disabled={isPending || !settingsSecretQuestion.trim() || !settingsSecretAnswer.trim()}
                  className="w-full py-2 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer border-0 mt-1"
                >
                  {isPending ? t('common.saving') : t('settings.saveSettings')}
                </button>
              </div>
            </div>

            <div className={`w-full p-4 rounded-2xl flex flex-col justify-between text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
              <span className="flex items-center gap-2 mb-2 text-indigo-500">
                <Icon name="Key" size={16} /> {t('settings.passkeyTitle')}
              </span>
              <div className="flex flex-wrap gap-1.5 mb-3 text-[9px] font-mono">
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">ML-DSA-65</span>
                <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">HMAC-SHA-512</span>
                <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-400 border border-purple-500/30">SHA3-512 Seal</span>
              </div>

              {savedPasskeys.length > 0 && (
                <div className="mb-3 space-y-2">
                  <span className="text-[10px] font-black text-slate-400 uppercase">{t('settings.registeredPasskeys')}</span>
                  {savedPasskeys.map((pk) => (
                    <div key={pk.id} className="flex items-center justify-between p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs">
                      <div className="flex items-center gap-2 truncate">
                        <span className="p-1 bg-purple-600 text-white rounded-lg"><Icon name="Key" size={12} /></span>
                        <div className="truncate">
                          <div className="font-extrabold truncate flex items-center gap-1.5">
                            <span className="truncate">{pk.label || t('settings.devicePasskey')}</span>
                            {pk.pqPublicKey && hasLocalPqPasskeyIdentity(pk.id) && (
                              <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-500 shrink-0">ML-DSA-65</span>
                            )}
                          </div>
                          <div className="text-[9px] text-slate-400 font-mono truncate">
                            {new Date(pk.createdAt).toLocaleString(locale)}{pk.issuer ? ` ・ ${pk.issuer}` : ''}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => handleDeletePasskey(pk.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
                        title={t('common.delete')}
                      >
                        <Icon name="Trash2" size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mb-3">
                <span className="text-[10px] font-black text-slate-400 uppercase block mb-1.5">{t('settings.storageMethod')}</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { id: 'all' as PasskeyAttachmentMode, label: t('settings.storageAll'), desc: t('settings.storageAllDesc') },
                    { id: 'cross-platform' as PasskeyAttachmentMode, label: t('settings.storageCross'), desc: t('settings.storageCrossDesc') },
                    { id: 'platform' as PasskeyAttachmentMode, label: t('settings.storagePlatform'), desc: t('settings.storagePlatformDesc') }
                  ]).map((opt) => {
                    const active = passkeyAttachmentMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPasskeyAttachmentMode(opt.id)}
                        className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                            : theme === 'dark'
                              ? 'bg-slate-900/60 text-slate-300 border-slate-700 hover:border-slate-500'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-[10.5px] font-extrabold leading-tight">{opt.label}</div>
                        <div className={`text-[9px] mt-0.5 ${active ? 'text-indigo-100' : 'text-slate-400'}`}>{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={handleRegisterPasskey}
                disabled={isPending}
                className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 cursor-pointer transition border-0"
              >
                <Icon name="Key" size={14} />
                {isPending ? t('settings.waitingAuthenticator') : t('settings.issuePasskey')}
              </button>
            </div>

            <div className={`w-full p-4 rounded-2xl flex flex-col justify-between text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
              <span className="flex items-center gap-2 mb-2 text-purple-500">
                <Icon name="Palette" size={16} /> {t('settings.themesOwned')}
              </span>
              <div className="flex flex-wrap gap-2 mt-1">
                {availableThemes.filter((tItem) => loginUser?.unlockedThemes?.[tItem.id]).map((themeItem: any) => {
                  const isApplied = activeCustomTheme?.id === themeItem.id;
                  return (
                    <button
                      key={themeItem.id}
                      onClick={() => onToggleCustomTheme(themeItem, isApplied)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${isApplied ? 'bg-purple-600 text-white shadow-md' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600'}`}
                    >
                      {isApplied && <Icon name="Check" size={12} />}
                      {themeItem.name}
                    </button>
                  );
                })}
                {Object.keys(loginUser?.unlockedThemes || {}).length === 0 && (
                  <span className="text-xs text-slate-400 font-bold">{t('settings.noThemesOwned')}</span>
                )}
              </div>
            </div>

            <button onClick={toggleTheme} className={`w-full p-3.5 rounded-2xl flex justify-between items-center text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'} cursor-pointer`}>
              <span className="flex items-center gap-2">
                <Icon name={theme === "dark" ? "Sun" : "Moon"} size={16} /> {t('settings.themeChange')}
              </span>
              <span className="text-xs text-slate-400">{theme === 'dark' ? t('settings.darkMode') : t('settings.lightMode')}</span>
            </button>

            <button onClick={toggleLowDataMode} className={`w-full p-3.5 rounded-2xl flex justify-between items-center text-sm font-black border transition ${lowDataMode ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300' : theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'} cursor-pointer`}>
              <span className="flex items-center gap-2">
                <Icon name="Zap" size={16} /> {t('settings.lowDataLabel')}
              </span>
              <span className={`text-xs font-black ${lowDataMode ? 'text-emerald-500' : 'text-slate-400'}`}>{lowDataMode ? t('settings.lowDataActive') : 'OFF'}</span>
            </button>

            <div className={`w-full p-3.5 rounded-2xl border space-y-2.5 ${theme === 'dark' ? 'bg-emerald-950/20 border-emerald-800/40' : 'bg-emerald-50/70 border-emerald-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-black text-emerald-700 dark:text-emerald-300">
                  <Icon name="ShieldCheck" size={16} /> {t('settings.e2eeTitle')}
                </span>
                <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {myE2eeKeyPair?.pubB64 ? `ID:${myE2eeKeyPair.pubB64.slice(0, 8)}` : t('settings.notGenerated')}
                </span>
              </div>

              <div className={`text-[11px] font-bold px-2.5 py-2 rounded-xl border leading-relaxed ${
                e2eeAutoSyncStatus === 'local_only' || e2eeAutoSyncStatus === 'zero_knowledge_synced'
                  ? (theme === 'dark' ? 'bg-emerald-900/30 border-emerald-700/50 text-emerald-300' : 'bg-emerald-100/80 border-emerald-300 text-emerald-800')
                  : e2eeAutoSyncStatus === 'legacy_auto_detected'
                    ? (theme === 'dark' ? 'bg-rose-950/50 border-rose-700/60 text-rose-300' : 'bg-rose-50 border-rose-300 text-rose-800')
                    : e2eeAutoSyncStatus === 'needs_passphrase' || e2eeAutoSyncStatus === 'rules_pending'
                      ? (theme === 'dark' ? 'bg-amber-950/40 border-amber-700/60 text-amber-300' : 'bg-amber-50 border-amber-300 text-amber-800')
                      : (theme === 'dark' ? 'bg-slate-900/60 border-slate-700 text-slate-300' : 'bg-white border-slate-200 text-slate-600')
              }`}>
                {e2eeAutoSyncStatus === 'local_only'
                  ? t('settings.e2eeLocalOnly')
                  : e2eeAutoSyncStatus === 'zero_knowledge_synced'
                    ? t('settings.e2eeZeroKnowledge')
                    : e2eeAutoSyncStatus === 'legacy_auto_detected'
                      ? t('settings.e2eeLegacy')
                      : e2eeAutoSyncStatus === 'syncing'
                        ? t('settings.e2eeSyncing')
                        : e2eeAutoSyncStatus === 'rules_pending'
                          ? t('settings.e2eeRulesPending')
                          : e2eeAutoSyncStatus === 'needs_passphrase'
                            ? t('settings.e2eeNeedsPass')
                            : t('settings.e2eeDefault')}
              </div>

              {e2eeAutoSyncStatus === 'legacy_auto_detected' && e2eeCloudVault && (
                <button
                  type="button"
                  disabled={e2eeVaultBusy}
                  onClick={handleDeleteKeyVaultFromCloud}
                  className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5"
                >
                  <Icon name="Trash2" size={14} />
                  {e2eeVaultBusy ? t('banner.deleting') : t('settings.deleteOldKeyNow')}
                </button>
              )}

              <button
                type="button"
                disabled={e2eeVaultBusy}
                onClick={handleCheckCloudVaultStatus}
                className={`w-full py-1.5 px-3 rounded-xl text-[11px] font-black border cursor-pointer transition flex items-center justify-center gap-1.5 ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-emerald-300 hover:bg-slate-700' : 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50'}`}
              >
                <Icon name="RefreshCw" size={13} />
                {e2eeVaultBusy ? t('settings.checking') : t('settings.recheckCloudKey')}
              </button>

              <details
                className="pt-1 border-t border-emerald-500/20"
                open={e2eeAutoSyncStatus === 'needs_passphrase' || e2eeAutoSyncStatus === 'legacy_auto_detected'}
              >
                <summary className="text-[11px] font-bold text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                  {t('settings.migrationSummary')}
                </summary>
                <div className="mt-2.5 space-y-2.5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (e2eeAutoSyncStatus === 'needs_passphrase') {
                        handleRestoreKeyVaultFromCloud();
                      } else {
                        handleBackupKeyVaultToCloud();
                      }
                    }}
                    className="space-y-1.5"
                  >
                    <input
                      type="text"
                      name="username"
                      autoComplete="username"
                      value={loginUser?.id ? `wasechat-e2ee:${loginUser.id}` : ''}
                      readOnly
                      tabIndex={-1}
                      aria-hidden="true"
                      className="hidden"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10.5px] font-extrabold text-slate-600 dark:text-slate-300">
                        {t('settings.passphraseLabel')}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const gen = generateRecoveryPassphrase();
                          setE2eeVaultPassphrase(gen);
                          setShowE2eeVaultPass(true);
                          handleCopyE2eeText(gen, t('settings.randomCopyLabel'));
                        }}
                        className="text-[10px] font-black text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 p-0 cursor-pointer shrink-0"
                      >
                        {t('settings.randomCopy')}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {t('settings.passphraseManagerHint')}
                    </p>
                    <div className="flex gap-1.5">
                      <input
                        type={showE2eeVaultPass ? 'text' : 'password'}
                        name="e2ee-vault-passphrase"
                        autoComplete={e2eeAutoSyncStatus === 'needs_passphrase' ? 'current-password' : 'new-password'}
                        value={e2eeVaultPassphrase}
                        onChange={(e) => setE2eeVaultPassphrase(e.target.value)}
                        placeholder={t('settings.passphrasePlaceholder')}
                        className={`flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs font-mono border outline-none ${theme === 'dark' ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowE2eeVaultPass((v) => !v)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer shrink-0 ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'}`}
                      >
                        {showE2eeVaultPass ? t('settings.hide') : t('settings.show')}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={e2eeVaultBusy || e2eeVaultPassphrase.trim().length < 8}
                        onClick={handleBackupKeyVaultToCloud}
                        className="py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-black border-0 cursor-pointer transition"
                      >
                        {t('settings.backupZeroKnowledge')}
                      </button>
                      <button
                        type="button"
                        disabled={e2eeVaultBusy || !e2eeVaultPassphrase.trim()}
                        onClick={handleRestoreKeyVaultFromCloud}
                        className="py-1.5 px-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-[11px] font-black border-0 cursor-pointer transition"
                      >
                        {t('settings.restoreWithPass')}
                      </button>
                    </div>
                  </form>

                  <div className="pt-2 border-t border-emerald-500/15 space-y-1.5">
                    <button
                      type="button"
                      onClick={handleExportE2eeBackup}
                      className={`w-full py-1.5 px-3 rounded-xl text-[11px] font-black border cursor-pointer transition flex items-center justify-center gap-1.5 ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-emerald-300 hover:bg-slate-700' : 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50'}`}
                    >
                      <Icon name="Copy" size={13} />
                      {t('settings.copyManualCode')}
                    </button>
                    <div className="flex gap-1.5">
                      <input
                        type="password"
                        value={e2eeBackupImportInput}
                        onChange={(e) => setE2eeBackupImportInput(e.target.value)}
                        placeholder={t('settings.pasteManualCode')}
                        className={`flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs border outline-none ${theme === 'dark' ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'}`}
                      />
                      <button
                        type="button"
                        disabled={!e2eeBackupImportInput.trim()}
                        onClick={handleImportE2eeBackup}
                        className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-xs font-black border-0 cursor-pointer shrink-0 transition"
                      >
                        {t('settings.restore')}
                      </button>
                    </div>
                  </div>

                  {e2eeCloudVault && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={e2eeVaultBusy}
                        onClick={handleDeleteKeyVaultFromCloud}
                        className="text-[10.5px] font-bold text-rose-500 hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      >
                        {t('settings.deleteCloudBackup')}
                      </button>
                    </div>
                  )}
                </div>
              </details>
            </div>

            {onUnblockUser && (
              <div className={`p-4 rounded-2xl border space-y-2.5 ${theme === 'dark' ? 'bg-slate-800/40 border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-slate-800'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-black">
                    <Icon name="Ban" size={16} className="text-rose-500" />
                    <span>{t('settings.blockedUsersTitle')}</span>
                  </div>
                  <span className="text-[11px] font-black text-slate-400 tabular-nums">
                    {t('settings.blockedCount', { count: blockedIds.length })}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t('settings.blockedDesc')}
                </p>
                {blockedIds.length === 0 ? (
                  <div className="text-[11px] font-bold text-slate-400 py-2 text-center">
                    {t('settings.noBlockedUsers')}
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {blockedIds.map((bUid) => {
                      const entry = blockedUsersMap?.[bUid];
                      return (
                        <div
                          key={bUid}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                            theme === 'dark' ? 'bg-slate-900/80 border-slate-700' : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black truncate">@{bUid}</div>
                            {entry?.blockedAt && (
                              <div className="text-[10px] text-slate-400 font-bold">
                                {t('settings.blockedOn', { date: new Date(entry.blockedAt).toLocaleDateString(locale) })}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onUnblockUser(bUid)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-300 hover:text-white text-[11px] font-black border-0 cursor-pointer shrink-0 transition"
                          >
                            {t('settings.unblock')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button onClick={onOpenProfile} className={`w-full p-3.5 rounded-2xl flex justify-between items-center text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'} cursor-pointer`}>
              <span className="flex items-center gap-2">
                <Icon name="User" size={16} /> {t('settings.editProfile')}
              </span>
              <Icon name="ChevronRight" size={16} className="text-slate-400" />
            </button>

            <button onClick={() => setActiveSettingsTab('faq')} className={`w-full p-3.5 rounded-2xl flex justify-between items-center text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-emerald-400 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-emerald-700 hover:bg-slate-200'} cursor-pointer`}>
              <span className="flex items-center gap-2">
                <Icon name="HelpCircle" size={16} /> {t('settings.faqButton')}
              </span>
              <Icon name="ChevronRight" size={16} className="text-slate-400" />
            </button>

            <button onClick={onOpenBugReport} className={`w-full p-3.5 rounded-2xl flex justify-between items-center text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-rose-400 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-rose-500 hover:bg-slate-200'} cursor-pointer`}>
              <span className="flex items-center gap-2">
                <Icon name="Bug" size={16} /> {t('settings.bugReport')}
              </span>
              <Icon name="ChevronRight" size={16} className="text-slate-400" />
            </button>

            {onOpenVoiceCallTest && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenVoiceCallTest('network')}
                  className={`w-full p-3.5 rounded-2xl flex justify-between items-center text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-sky-400 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-sky-700 hover:bg-slate-200'} cursor-pointer`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon name="Wifi" size={16} /> {t('netTest.launcherTitle')}
                  </span>
                  <Icon name="ChevronRight" size={16} className="text-slate-400 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenVoiceCallTest('webrtc')}
                  className={`w-full p-3.5 rounded-2xl flex justify-between items-center text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800 border-slate-700 text-emerald-400 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-emerald-700 hover:bg-slate-200'} cursor-pointer`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon name="PhoneCall" size={16} /> {t('netTest.tabWebrtc')}
                  </span>
                  <Icon name="ChevronRight" size={16} className="text-slate-400 shrink-0" />
                </button>
              </div>
            )}

            {devSettings && onUpdateDevSettings && (
              <div className={`w-full p-4 rounded-2xl flex flex-col gap-3 text-sm font-black border transition ${theme === 'dark' ? 'bg-slate-800/70 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                      <Icon name="Terminal" size={16} /> {t('dev.settingsTitle')}
                    </span>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      {t('dev.settingsDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={devSettings.enabled}
                    aria-label={t('dev.settingsTitle')}
                    onClick={() => onUpdateDevSettings({ enabled: !devSettings.enabled })}
                    className={`w-12 h-7 rounded-full border-0 cursor-pointer relative transition shrink-0 ${
                      devSettings.enabled ? 'bg-emerald-600' : 'bg-slate-400/50 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        devSettings.enabled ? 'left-6' : 'left-1'
                      }`}
                    />
                  </button>
                </div>

                {devSettings.enabled && (
                  <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-black">{t('dev.showMessageIds')}</div>
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {t('dev.showMessageIdsDesc')}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={devSettings.showMessageIds}
                        onClick={() => onUpdateDevSettings({ showMessageIds: !devSettings.showMessageIds })}
                        className={`w-10 h-6 rounded-full border-0 cursor-pointer relative transition shrink-0 ${
                          devSettings.showMessageIds ? 'bg-emerald-600' : 'bg-slate-400/50 dark:bg-slate-600'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            devSettings.showMessageIds ? 'left-[18px]' : 'left-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-black">{t('dev.showRoomInfo')}</div>
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {t('dev.showRoomInfoDesc')}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={devSettings.showRoomInfo}
                        onClick={() => onUpdateDevSettings({ showRoomInfo: !devSettings.showRoomInfo })}
                        className={`w-10 h-6 rounded-full border-0 cursor-pointer relative transition shrink-0 ${
                          devSettings.showRoomInfo ? 'bg-emerald-600' : 'bg-slate-400/50 dark:bg-slate-600'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            devSettings.showRoomInfo ? 'left-[18px]' : 'left-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-black">{t('dev.showPerfOverlay')}</div>
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {t('dev.showPerfOverlayDesc')}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={devSettings.showPerfOverlay}
                        onClick={() => onUpdateDevSettings({ showPerfOverlay: !devSettings.showPerfOverlay })}
                        className={`w-10 h-6 rounded-full border-0 cursor-pointer relative transition shrink-0 ${
                          devSettings.showPerfOverlay ? 'bg-emerald-600' : 'bg-slate-400/50 dark:bg-slate-600'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            devSettings.showPerfOverlay ? 'left-[18px]' : 'left-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {onOpenDevPanel && (
                        <button
                          type="button"
                          onClick={onOpenDevPanel}
                          className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black border-0 cursor-pointer flex items-center justify-center gap-1.5 transition"
                        >
                          <Icon name="Code2" size={13} />
                          <span>{t('dev.openPanel')}</span>
                        </button>
                      )}
                      {onCopyDevSnapshot && (
                        <button
                          type="button"
                          onClick={onCopyDevSnapshot}
                          className={`py-2 px-3 rounded-xl border text-[11px] font-black cursor-pointer flex items-center justify-center gap-1.5 transition ${styles.bgInput} ${styles.borderMain}`}
                        >
                          <Icon name="Copy" size={13} />
                          <span>{t('dev.copySnapshot')}</span>
                        </button>
                      )}
                    </div>

                    {onResetDevSettings && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={onResetDevSettings}
                          className="text-[10px] font-bold text-slate-400 hover:text-rose-500 bg-transparent border-0 p-0 cursor-pointer"
                        >
                          {t('dev.resetSettings')}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className={`w-full p-4 rounded-2xl flex flex-col gap-3 text-sm font-black border ${theme === 'dark' ? 'bg-slate-800/70 border-slate-700 text-white' : 'bg-slate-100 border-slate-200 text-slate-800'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-purple-500 dark:text-purple-400">
                  <Icon name="Info" size={16} /> {t('settings.appVersionTitle')}
                </span>
                <span className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full ${onBetaEntry ? 'bg-purple-500/20 text-purple-500 dark:text-purple-300' : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'}`}>
                  {onBetaEntry ? t('settings.betaLabel') : t('settings.ltsLabel')}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-300">
                <span>{t('settings.currentVersion')}</span>
                <span className="font-mono font-black text-slate-800 dark:text-white">
                  Wasechat {currentAppVersion}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onBetaEntry) {
                      handleChannelSwitch('/');
                    }
                  }}
                  disabled={!onBetaEntry || switchingChannel !== null}
                  className={`py-2 px-3 rounded-xl border text-xs font-black transition flex flex-col items-center gap-0.5 ${
                    !onBetaEntry
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm cursor-default'
                      : switchingChannel !== null
                        ? `${styles.bgInput} ${styles.borderMain} text-slate-400 opacity-70 cursor-wait`
                        : `${styles.bgInput} ${styles.borderMain} text-slate-600 dark:text-slate-300 hover:border-emerald-400 cursor-pointer`
                  }`}
                >
                  <span className="text-[11px]">
                    {switchingChannel === '/' ? '切り替え中...' : t('settings.ltsStable')}
                  </span>
                  <span className="text-[9px] opacity-80">{APP_VERSION_LTS} (/)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!onBetaEntry) {
                      handleChannelSwitch('/beta.html');
                    }
                  }}
                  disabled={onBetaEntry || switchingChannel !== null}
                  className={`py-2 px-3 rounded-xl border text-xs font-black transition flex flex-col items-center gap-0.5 ${
                    onBetaEntry
                      ? 'bg-purple-600 text-white border-purple-500 shadow-sm cursor-default'
                      : switchingChannel !== null
                        ? `${styles.bgInput} ${styles.borderMain} text-slate-400 opacity-70 cursor-wait`
                        : `${styles.bgInput} ${styles.borderMain} text-slate-600 dark:text-slate-300 hover:border-purple-400 cursor-pointer`
                  }`}
                >
                  <span className="text-[11px]">
                    {switchingChannel === '/beta.html' ? '切り替え中...' : t('settings.betaLabel')}
                  </span>
                  <span className="text-[9px] opacity-80">{APP_VERSION_BETA} (/beta.html)</span>
                </button>
              </div>
              <div className="pt-1 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  <span>{t('settings.betaOnlyFeatures')}</span>
                  <span className="font-mono">{t('settings.featureCount', { count: betaOnlyFeatures.length })}</span>
                </div>
                {betaOnlyFeatures.length > 0 ? (
                  <ul className="space-y-1">
                    {betaOnlyFeatures.map((feature) => (
                      <li
                        key={feature.id}
                        className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-600 dark:text-slate-300"
                      >
                        <span className="truncate">{t(`betaFeature.${feature.id}` as TranslationKey)}</span>
                        <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-300 shrink-0">
                          {feature.sinceVersion}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t('settings.betaChannelNote', { version: APP_VERSION_BETA })}
                  </p>
                )}
              </div>
              {changelogSections.length > 0 && (
                <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span>{t('settings.releaseNotesTitle')}</span>
                      <span className="font-mono text-[9px] text-slate-400 dark:text-slate-500">
                        CHANGELOG.md
                      </span>
                    </div>
                    {changelogSections.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setShowAllChangelog((prev) => !prev)}
                        className="text-[10px] font-bold text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 p-0 cursor-pointer shrink-0"
                      >
                        {showAllChangelog
                          ? t('settings.changelogCollapse')
                          : t('settings.changelogShowAll', { count: changelogSections.length })}
                      </button>
                    )}
                  </div>
                  <div
                    className={`space-y-2 ${
                      showAllChangelog ? 'max-h-48 overflow-y-auto pr-1' : ''
                    }`}
                  >
                    {(showAllChangelog ? changelogSections : changelogSections.slice(0, 1)).map((section) => (
                      <div key={section.heading} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-black text-purple-600 dark:text-purple-300">
                            {section.version}
                          </span>
                          {section.date && (
                            <span className="font-mono text-[9px] text-slate-400 dark:text-slate-500">
                              {section.date}
                            </span>
                          )}
                        </div>
                        <ul className="space-y-0.5 pl-3 list-disc text-[10px] font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
                          {section.items.map((item, idx) => (
                            <li key={`${section.heading}-${idx}`}>
                              {item.lead ? (
                                <>
                                  <span className="font-extrabold text-slate-700 dark:text-slate-200">
                                    {item.lead}:{' '}
                                  </span>
                                  {item.text}
                                </>
                              ) : (
                                item.text
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-center gap-4 text-xs font-bold pt-4 border-t border-slate-150 dark:border-slate-800">
            <a
              href="/terms.html"
              onClick={(e) => { e.preventDefault(); onOpenPolicyDoc('terms'); }}
              className="text-[#7c3aed] dark:text-purple-400 hover:underline hover:opacity-90 cursor-pointer"
            >
              {t('login.termsLink')}
            </a>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <a
              href="/privacy.html"
              onClick={(e) => { e.preventDefault(); onOpenPolicyDoc('privacy'); }}
              className="text-[#7c3aed] dark:text-purple-400 hover:underline hover:opacity-90 cursor-pointer"
            >
              {t('login.privacyLink')}
            </a>
          </div>
            </>
          )}
        </div>
    </>
  );

  if (isPageMode) {
    return (
      <div className="flex-1 overflow-y-auto animate-fadeIn p-3 sm:p-5 md:p-8 w-full min-h-0">
        <div className={`max-w-3xl mx-auto p-5 sm:p-6 rounded-3xl shadow-xl border flex flex-col ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
          {cardInner}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[250] p-4 animate-fadeIn">
      <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl flex flex-col max-h-[90dvh] border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
        {cardInner}
      </div>
    </div>
  );
};

export default AppSettingsModal;
