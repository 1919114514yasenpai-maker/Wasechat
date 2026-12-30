import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from 'react';
import { fb, getAppCheckToken } from './firebase/firebase';
import { getAppVersionLabel, isBetaChannel, isBetaFeatureEnabled } from './lib/constants/appVersion';
import {
  buildMessageExpiresAt,
  computeUpdatedMessageExpiresAt,
  formatDisappearingTtlLabel,
  isDisappearingEligibleRoom,
  isMessageExpired,
  normalizeDisappearingTtlMs,
  resolveMessageTtlMs,
} from './lib/chat/disappearingMessages';
import Icon from './components/common/Icon';
import AppDialogHost from './components/common/AppDialogHost';
import { confirmDialog } from './lib/ui/appDialog';
import { safeStorage, initIdbCacheRestore } from './lib/storage/storage';
import { isSlowConnectionInfo, scheduleIdleTask } from './lib/network/speedGate';
import { installPageHideIdbCleanup, subscribeChannelNavigation } from './lib/network/channelSwitch';
import { appId, getColRef, getDocRef, sanitizePublicUserRecord, stripSensitiveUserFields } from './lib/firebase/refs';
import {
  VAPID_PUBLIC_KEY,
  extractCleanSubFromBrowser,
  extractValidPushSubscriptions,
  postPushPayloadWithFailover,
} from './lib/network/webPushHelpers';
import { renderRichTextWithLinksAndTags } from './lib/renderers/textHighlight';
import { useFirestoreListeners } from './hooks/useFirestoreListeners';
import { useE2eeSync } from './hooks/useE2eeSync';
import { usePushNotifications } from './hooks/usePushNotifications';
import { useAuthHandlers } from './hooks/useAuthHandlers';
import { useSessionManager } from './hooks/useSessionManager';
import { useCreatorEconomy } from './hooks/useCreatorEconomy';
import { useGlobalErrorHandlers } from './hooks/useGlobalErrorHandlers';
import { useWebRtcCall } from './hooks/useWebRtcCall';
import WebRtcCallOverlay from './components/chat/modals/WebRtcCallOverlay';
import {
  QA_QUESTION_DOC_PREFIX,
  formatQaBugPayload,
  isQaSubmissionDoc,
  parseQaBugDoc,
  type QaQuestionRow,
  type QaWorkspaceConfig,
} from './lib/workspace/googleWorkspaceQa';
import { lazyWithRetry } from './lib/network/lazyWithRetry';
import {
  buildDeveloperSnapshot,
  detectRoomTypeLabel,
  inspectLocalStorageKeys,
  loadDeveloperSettings,
  recordDevEvent,
  resetDeveloperSettings,
  saveDeveloperSettings,
  type DeveloperSettings,
} from './lib/dev/developerMode';
const AppSettingsModal = lazyWithRetry(() => import('./components/settings/AppSettingsModal'));
const DeveloperPanelModal = lazyWithRetry(() => import('./components/settings/DeveloperPanelModal'));
const VoiceCallTestModal = lazyWithRetry(() => import('./components/settings/VoiceCallTestModal'));
const DevPerfOverlay = lazyWithRetry(() => import('./components/common/DevPerfOverlay'));
const AdminControlPanel = lazyWithRetry(() => import('./components/admin/AdminControlPanel'));
const ShopView = lazyWithRetry(() => import('./components/social/ShopView'));
const BlogWriteView = lazyWithRetry(() =>
  import('./components/social/BlogAndNewsViews').then((m) => ({ default: m.BlogWriteView }))
);
const BlogView = lazyWithRetry(() =>
  import('./components/social/BlogAndNewsViews').then((m) => ({ default: m.BlogView }))
);
const NewsView = lazyWithRetry(() =>
  import('./components/social/BlogAndNewsViews').then((m) => ({ default: m.NewsView }))
);
const NotificationTestView = lazyWithRetry(() => import('./components/settings/NotificationTestView'));
const ReelsView = lazyWithRetry(() => import('./components/social/ReelsView'));
const TalksHubView = lazyWithRetry(() => import('./components/chat/TalksHubView'));
const WaseStickerMaker = lazyWithRetry(() => import('./components/studio/WaseStickerMaker'));
const LoginView = lazyWithRetry(() => import('./components/auth/LoginView'));
const AuthOverlays = lazyWithRetry(() => import('./components/auth/AuthOverlays'));
const AppModals = lazyWithRetry(() => import('./components/layout/AppModals'));
const TimelineView = lazyWithRetry(() => import('./components/social/TimelineView'));
const ChatRoomView = lazyWithRetry(() => import('./components/chat/ChatRoomView'));
import {
  hashNewInput,
} from './lib/security/passwordHash';
import {
  checkAndRecordSpamBurst,
  detectPolicyViolation,
  mergeViolationResults,
  type PolicyScanFinding,
} from './lib/security/policyViolationDetector';
import type { PolicyViolationModalState } from './components/common/PolicyViolationModal';
import { callEconomyApi, isEconomyBackendEnabled } from './lib/social/economyApi';
import {
  loadBlogDrafts,
  saveBlogDrafts,
  loadBlogAutosave,
  saveBlogAutosave,
  clearBlogAutosave,
  loadScheduledPosts,
  saveScheduledPosts,
  formatDateTimeLocalInput,
  scheduleCoalescedStorageWrite,
  type BlogDraftItem,
  type ScheduledPostItem,
} from './lib/social/draftsAndSchedule';
import {
  isPasskeySupported,
  getLocalPasskeys,
  removeLocalPasskey,
  type PasskeyInfo,
  type PasskeyAttachmentMode,
} from './lib/security/passkey';
import {
  generateSecureId,
  pqHashSecret,
  constantTimeStringEqual,
  sealLocalJson,
  unsealLocalJson,
  sanitizeMessageText,
  sanitizeImageSrc,
  getOrCreateHybridKemKeypair,
} from './lib/security/quantumCrypto';
import {
  isE2eeText,
  isE2eeImage,
  loadPrivateRoomE2eeKeys,
  hydratePrivateRoomE2eeKeys,
  getOrCreateUserE2eeKeyPair,
  getUserE2eeKeyPairHistory,
  deriveSharedScopeAesKey,
  derivePersonalAesKey,
  encryptE2eeText,
  encryptE2eeImage,
  generateRandomRoomPassphrase,
  extractUserE2eePubKey,
  extractUserE2eePubKeyList,
  encryptTextWithinLimit,
  encryptImageWithinLimit,
  decryptE2eeText,
  type StoredE2eeKeyPair,
  type E2eeKeyVaultRecord,
} from './lib/security/e2ee';
import {
  isRoomMutedForUser,
  formatMuteRemainingLabel,
  pruneExpiredMutedRooms,
  extractSingleReactionEmoji,
  parseQuotedReplyMessage,
  resolveMemberRoomPermissions,
  sanitizeCustomRoomRoles,
  sanitizeRoomPermissions,
  resolvePresetPermissions,
  ROOM_PERMISSION_ITEMS,
  type MutedRoomsMap,
  type GroupRoleColor,
  type GroupRoleBadge,
  type GroupRolesMap,
  type RoomPermissions,
  type CustomRoomRole,
  type CustomRolesMap,
} from './lib/chat/roomHelpers';
import {
  getLatestRoomMessageTime,
  getMessageReadEntries,
  getMessagesNeedingReadReceipt,
  isSyncableChatRoom,
  MAX_LAST_READ_ROOMS,
  mergeMonotonicReadTimes,
  trimReadTimesMap,
} from './lib/chat/readReceiptHelpers';
import {
  extractDmPeerFromRoomId,
  isUserBlocked,
  loadBlockedUsersLocal,
  MAX_BLOCKED_USERS,
  normalizeBlockedUsersMap,
  saveBlockedUsersLocal,
  type BlockedUsersMap,
} from './lib/social/blockHelpers';
import {
  type PollItem,
  type CoinGiftItem,
  type CreatePollInput,
  type SendGiftInput,
} from './components/chat/modals/PollsGiftsModals';
import {
  computeBookmarkDocId,
  formatBookmarkShareText,
  MAX_BOOKMARKS,
  MAX_BOOKMARK_LISTS,
  MAX_LISTS_PER_BOOKMARK,
  type BookmarkItem,
  type BookmarkListItem,
  type BookmarkTargetType,
  type ShareTargetRoomOption,
} from './lib/social/bookmarkHelpers';
import {
  extractMentionUserIds,
  textMentionsUser,
  computeDeterministicNotifId,
  MAX_INBOX_NOTIFICATIONS,
  type InboxNotificationItem,
  type InboxNotificationType,
  type MentionCandidate,
} from './lib/chat/mentionHelpers';
import OfficialBadge, { isOfficialUserVerified } from './components/common/OfficialBadge';
import {
  canViewByVisibility,
  canViewTweet,
  canViewUserTimeline,
  getEffectiveTweetVisibility,
  getFollowerIds,
  getFollowingIds,
  getMutualFollowIds,
  getTimelineVisibilityMeta,
  getUserTimelineVisibility,
  type TimelineVisibility,
} from './lib/social/timelinePrivacyHelpers';
import {
  isSpotlightActive,
  getMissionCooldownRemainingMs,
  MISSION_DEFINITIONS,
  type ShopFrameItem,
} from './lib/social/creatorEconomy';
import type { PublicCheerTarget } from './components/social/modals/EcosystemModals';
import { ADMIN_USERS, DEFAULT_NEWS_LIST } from './lib/constants/appDefaults';
import { buildThemeStyles, getCustomThemeInlineStyle } from './lib/constants/themeStyles';
import { compressImage, compressStickerForLimit, estimateDataUrlKb } from './lib/media/imageCompress';
import { persistListLight, persistMessagesLight, persistUsersLight } from './lib/storage/persistLight';
import {
  canManageBlogCollaborators,
  getBlogCollaborators,
  hasRemoteBlogUpdate,
  normalizeCollaboratorIds,
  resolveCollaboratorUids,
} from './lib/social/collaborativeBlog';
import {
  isViewOnceMessage,
  VIEW_ONCE_CONSUMED_MARKER,
} from './lib/chat/viewOnceMessage';
import { sealSenderEnvelope } from './lib/security/sealedSender';
import { sendSealedEnvelopeToRelay } from './lib/security/sealedSenderApi';
import { useSealedInbox } from './hooks/useSealedInbox';
import { useBots } from './hooks/useBots';
import { isBotEligibleRoom } from './lib/bots/botEngine';
import {
  formatBlogWebhookCardMessage,
  type BlogWebhookAction,
  type BlogWebhookCardPayload,
} from './lib/social/blogWebhookCard';
import { buildBlogOgpShareUrl } from './lib/social/blogExportAndOgp';
import { inspectImageMetadata } from './lib/media/exifStrip';
import { useTypingIndicator } from './hooks/useTypingIndicator';
import {
  encodeTimeoutReason,
  formatTimeoutDurationLabel,
  formatTimeoutRemaining,
  isUserTimedOut,
  type TimeoutRecord,
} from './lib/admin/timeoutHelpers';
import {
  formatSubThreadMessage,
  getSubThreadRootIdFromMessage,
  groupSubThreadReplies,
} from './lib/chat/subThread';
import {
  encodeSpoilerImageText,
  formatSpoilerPreview,
  parseSpoilerImageText,
} from './lib/chat/spoiler';
const BotManagerModal = lazyWithRetry(() => import('./components/chat/BotManagerModal'));
const BlogShareOgpModal = lazyWithRetry(() => import('./components/social/modals/BlogShareOgpModal'));
const ProfileCardExportModal = lazyWithRetry(() => import('./components/social/modals/ProfileCardExportModal'));
import { UserAvatarComponent, UserLabel } from './components/common/UserIdentity';
import Sidebar from './components/layout/Sidebar';
import TopHeader from './components/layout/TopHeader';
import AccountBanners from './components/layout/AccountBanners';
import MobileBottomNav from './components/layout/MobileBottomNav';
import TweetCard from './components/social/TweetCard';
import MaintenanceScreen, { type MaintenanceConfig } from './components/common/MaintenanceScreen';
import { useI18n } from './lib/i18n/useI18n';

const detectInitialLowDataMode = (): boolean => {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('wase_low_data_mode') : null;
    if (saved === 'true') return true;
    if (saved === 'false') return false;
    const conn = (navigator as any)?.connection || (navigator as any)?.mozConnection || (navigator as any)?.webkitConnection;
    if (isSlowConnectionInfo(conn)) return true;
  } catch {}
  return false;
};

export default function App() {
  const { t, locale } = useI18n();
  const [isDbReady, setIsDbReady] = useState(false);
  const [bootTier2Ready, setBootTier2Ready] = useState(false);
  const [initialLoadSettled, setInitialLoadSettled] = useState(false);
  const [measuredBootLatencyMs, setMeasuredBootLatencyMs] = useState<number | null>(null);
  const [speedVerifyTrigger, setSpeedVerifyTrigger] = useState(0);
  const [firebaseStatus, setFirebaseStatus] = useState("connecting");
  const [firebaseError, setFirebaseError] = useState("");
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authStateSettled, setAuthStateSettled] = useState(false);
  
  const [loginUser, setLoginUser] = useState<any>(() => {
    try {
      const s = safeStorage.getItem('wase_login_user');
      const res = unsealLocalJson(s);
      if (res.tampered) {
        console.warn('Tampered local session detected and cleared.');
        safeStorage.removeItem('wase_login_user');
        return null;
      }
      return res.valid ? res.data : null;
    } catch(e) {
      return null;
    }
  });
  const [room, setRoom] = useState('timeline');
  const [theme, setTheme] = useState(() => safeStorage.getItem('wasechat_theme') || 'dark');
  const [activeCustomTheme, setActiveCustomTheme] = useState<any>(() => { try { const s = safeStorage.getItem('wasechat_custom_theme'); return s ? JSON.parse(s) : null; } catch(e) { return null; } });
  const [isDesktopSidebarCollapsed, setIsDesktopSidebarCollapsed] = useState<boolean>(() => safeStorage.getItem('wase_sidebar_collapsed') === 'true');
  const [isMenuSectionCollapsed, setIsMenuSectionCollapsed] = useState<boolean>(() => safeStorage.getItem('wase_menu_section_collapsed') === 'true');
  const [isPrivateSectionCollapsed, setIsPrivateSectionCollapsed] = useState<boolean>(() => safeStorage.getItem('wase_private_section_collapsed') === 'true');
  const [talksHubTab, setTalksHubTab] = useState<'dm' | 'private' | 'public' | 'thread'>('dm');

  const [isSwitchingChannel, setIsSwitchingChannel] = useState(false);

  useEffect(() => {
    initIdbCacheRestore().catch(() => {});
    const unsubPageHide = installPageHideIdbCleanup();
    const unsubNav = subscribeChannelNavigation(setIsSwitchingChannel);
    return () => {
      unsubPageHide();
      unsubNav();
    };
  }, []);

  useEffect(() => {
    if (room === 'public_rooms') {
      setTalksHubTab('public');
      setRoom('messages');
    } else if (room === 'private_rooms') {
      setTalksHubTab('private');
      setRoom('messages');
    } else if (room === 'thread_rooms') {
      setTalksHubTab('thread');
      setRoom('messages');
    }
  }, [room]);

  const [roomLastRead, setRoomLastRead] = useState<Record<string, number>>(() => {
    try {
      const raw = safeStorage.getItem('wase_room_last_read');
      return raw ? JSON.parse(raw) : {};
    } catch(e) {
      return {};
    }
  });

  const [blockedUsers, setBlockedUsers] = useState<BlockedUsersMap>({});
  const blockedUsersRef = useRef<BlockedUsersMap>({});
  const lastLocalBlockMutationAtRef = useRef<number>(0);

  useEffect(() => {
    blockedUsersRef.current = blockedUsers;
  }, [blockedUsers]);

  useEffect(() => {
    if (!loginUser?.id) {
      setBlockedUsers({});
      blockedUsersRef.current = {};
      lastLocalBlockMutationAtRef.current = 0;
      return;
    }
    const localMap = loadBlockedUsersLocal(safeStorage, loginUser.id);
    setBlockedUsers(localMap);
    blockedUsersRef.current = localMap;
  }, [loginUser?.id]);

  useEffect(() => {
    if (!loginUser?.id) return;
    if (loginUser.blockedUsers && typeof loginUser.blockedUsers === 'object') {
      const serverTs = typeof loginUser.updatedAt === 'number' ? loginUser.updatedAt : 0;
      if (lastLocalBlockMutationAtRef.current === 0 || serverTs > lastLocalBlockMutationAtRef.current) {
        const normalized = normalizeBlockedUsersMap(loginUser.blockedUsers);
        setBlockedUsers(normalized);
        blockedUsersRef.current = normalized;
        saveBlockedUsersLocal(safeStorage, loginUser.id, normalized);
      }
    }
  }, [loginUser?.id, loginUser?.blockedUsers, loginUser?.updatedAt]);

  const [isPasskeyAvail, setIsPasskeyAvail] = useState(false);
  const [savedPasskeys, setSavedPasskeys] = useState<PasskeyInfo[]>(() => getLocalPasskeys());
  const [passkeyAttachmentMode, setPasskeyAttachmentMode] = useState<PasskeyAttachmentMode>('all');
  const [hybridKemReady, setHybridKemReady] = useState(false);
  const authFailureRef = useRef<{ count: number; lockedUntil: number }>({ count: 0, lockedUntil: 0 });

  useEffect(() => {
    isPasskeySupported().then(supported => setIsPasskeyAvail(supported));
  }, []);


  useEffect(() => {
    if (loginUser) {
      try {
        const cleanToSave = { ...loginUser };
        delete cleanToSave.pass;
        delete cleanToSave.secretQuestion;
        delete cleanToSave.secretAnswer;
        delete cleanToSave.masterKey;
        safeStorage.setItem('wase_login_user', sealLocalJson(cleanToSave));
      } catch(e) {}
    } else {
      safeStorage.removeItem('wase_login_user');
    }
  }, [loginUser]);

  useEffect(() => {
    if (theme) {
      safeStorage.setItem('wasechat_theme', theme);
    }
  }, [theme]);

  useEffect(() => {
    if (loginUser && activeCustomTheme) {
      if (!loginUser.unlockedThemes?.[activeCustomTheme.id]) {
        setActiveCustomTheme(null);
        safeStorage.removeItem('wasechat_custom_theme');
      }
    } else if (!loginUser && activeCustomTheme) {
      setActiveCustomTheme(null);
      safeStorage.removeItem('wasechat_custom_theme');
    }
  }, [loginUser, activeCustomTheme]);

  const { globalError, setGlobalError } = useGlobalErrorHandlers();

  const [allMessages, setAllMessages] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_all_messages'); const arr = s ? JSON.parse(s) : []; return (Array.isArray(arr) && arr.length > 0) ? arr.filter((m: any) => Boolean(m) && m.viewOnce !== true) : []; } catch(e) { return []; } });
  const [lowDataMode, setLowDataMode] = useState<boolean>(() => detectInitialLowDataMode());
  const [devSettings, setDevSettings] = useState<DeveloperSettings>(() => loadDeveloperSettings());
  const [isDevPanelOpen, setIsDevPanelOpen] = useState<boolean>(false);
  const [voiceCallTestTab, setVoiceCallTestTab] = useState<'network' | 'webrtc' | null>(null);
  const handleUpdateDevSettings = useCallback((patch: Partial<DeveloperSettings>) => {
    setDevSettings((prev) => {
      const next = saveDeveloperSettings({ ...prev, ...patch });
      if (!next.enabled) {
        setIsDevPanelOpen(false);
      }
      if (patch.enabled !== undefined) {
        recordDevEvent('dev', `Developer mode ${next.enabled ? 'ON' : 'OFF'}`);
      } else {
        recordDevEvent('dev', `Updated dev options: ${Object.keys(patch).join(', ')}`);
      }
      return next;
    });
  }, []);
  const handleResetDevSettings = useCallback(() => {
    const next = resetDeveloperSettings();
    setDevSettings(next);
    setIsDevPanelOpen(false);
    recordDevEvent('dev', 'Developer settings reset');
    showToast('開発者向け設定を初期化しました');
  }, []);
  useEffect(() => {
    if (!devSettings.enabled) return;
    recordDevEvent('room', `View → ${room}`);
  }, [room, devSettings.enabled]);
  useEffect(() => {
    if (!initialLoadSettled || lowDataMode) return;
    let cancelled = false;
    const cancelIdle = scheduleIdleTask(() => {
      if (!cancelled) {
        void import('./components/settings/AppSettingsModal').catch(() => {});
      }
    }, 3000);
    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, [initialLoadSettled, lowDataMode]);
  const [timelineLimitBoost, setTimelineLimitBoost] = useState<number>(0);
  const [revealedImageIds, setRevealedImageIds] = useState<Record<string, boolean>>({});
  const [chatSearchQuery, setChatSearchQuery] = useState<string>('');
  const [isMobileChatSearchOpen, setIsMobileChatSearchOpen] = useState<boolean>(false);
  const [isMobileAttachTrayOpen, setIsMobileAttachTrayOpen] = useState<boolean>(false);
  const [isSearchingOlderMessages, setIsSearchingOlderMessages] = useState<boolean>(false);
  const [loadedOlderRoomIds, setLoadedOlderRoomIds] = useState<Record<string, boolean>>({});
  const [myE2eeKeyPair, setMyE2eeKeyPair] = useState<StoredE2eeKeyPair | null>(null);
  const myE2eeKeyPairHistoryRef = useRef<StoredE2eeKeyPair[]>([]);
  const [e2eeKeyHistoryVersion, setE2eeKeyHistoryVersion] = useState<number>(0);
  const [privateRoomE2eeKeys, setPrivateRoomE2eeKeys] = useState<Record<string, string>>({});
  const [decryptedMessages, setDecryptedMessages] = useState<Record<string, { t?: string; img?: string; failed?: boolean; legacyWeak?: boolean; cipherSig?: string }>>({});
  const decryptedMessagesRef = useRef(decryptedMessages);
  useEffect(() => { decryptedMessagesRef.current = decryptedMessages; }, [decryptedMessages]);
  const rawBookmarksRef = useRef<BookmarkItem[]>([]);
  const [rawBookmarksVersion, setRawBookmarksVersion] = useState<number>(0);
  const myE2eeKeyPairRef = useRef<StoredE2eeKeyPair | null>(myE2eeKeyPair);
  useEffect(() => { myE2eeKeyPairRef.current = myE2eeKeyPair; }, [myE2eeKeyPair]);
  const e2eePubSyncedRef = useRef<string>('');
  const [e2eeCloudVault, setE2eeCloudVault] = useState<E2eeKeyVaultRecord | null>(null);
  const [e2eeCloudVaultChecked, setE2eeCloudVaultChecked] = useState<boolean>(false);
  const [e2eeAutoSyncStatus, setE2eeAutoSyncStatus] = useState<'idle' | 'local_only' | 'syncing' | 'zero_knowledge_synced' | 'needs_passphrase' | 'legacy_auto_detected' | 'rules_pending'>('idle');
  const [tweets, setTweets] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_tweets'); const arr = s ? JSON.parse(s) : []; return (Array.isArray(arr) && arr.length > 0) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [blogs, setBlogs] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_blogs'); const arr = s ? JSON.parse(s) : []; return (Array.isArray(arr) && arr.length > 0) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [allReplies, setAllReplies] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_all_replies'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [allFriends, setAllFriends] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_all_friends'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [banList, setBanList] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_ban_list'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [activeTimeouts, setActiveTimeouts] = useState<Record<string, TimeoutRecord>>({});
  const [profileCardTarget, setProfileCardTarget] = useState<any | null>(null);
  const [hasAdminUidDoc, setHasAdminUidDoc] = useState<boolean>(false);
  const [adminRecords, setAdminRecords] = useState<Array<{ id: string; userId?: string; role?: string; time?: number }>>([]);
  const adminSyncAttemptedUidRef = useRef<string>('');
  const [publicRooms, setPublicRooms] = useState<any>(() => { try { const s = safeStorage.getItem('wase_public_rooms'); const p = s ? JSON.parse(s) : null; return (p && typeof p === 'object') ? p : { 'public': '公開チャット部屋', 'public_24h': 'スレッド' }; } catch(e) { return { 'public': '公開チャット部屋', 'public_24h': 'スレッド' }; } });
  const [allRoomsList, setAllRoomsList] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_stories'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch(e) { return []; } }); 
  const [dbUsers, setDbUsers] = useState<any>(() => { 
    try { 
      const u = safeStorage.getItem('wase_db_users'); 
      const p = u ? JSON.parse(u) : {}; 
      if (p && typeof p === 'object') {
        Object.keys(p).forEach(k => {
          if (p[k]) {
            delete p[k].pass;
            delete p[k].secretAnswer;
            delete p[k].secretQuestion;
            delete p[k].masterKey;
          }
        });
        return p;
      }
      return {}; 
    } catch(e) { return {}; } 
  });
  const [newsList, setNewsList] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_news_list'); const arr = s ? JSON.parse(s) : []; return (Array.isArray(arr) && arr.length > 0) ? arr.filter(Boolean) : DEFAULT_NEWS_LIST; } catch(e) { return DEFAULT_NEWS_LIST; } });
  
  const [policyTerms, setPolicyTerms] = useState<string>(() => safeStorage.getItem('wase_policy_terms') || '');
  const [policyPrivacy, setPolicyPrivacy] = useState<string>(() => safeStorage.getItem('wase_policy_privacy') || '');
  const [activePolicyDoc, setActivePolicyDoc] = useState<'privacy' | 'terms' | null>(() => {
    try {
      const p = window.location.pathname.replace(/\/+$/, '');
      if (p === '/terms') return 'terms';
      if (p === '/privacy') return 'privacy';
    } catch {}
    return null;
  });
  const [adminTermsInput, setAdminTermsInput] = useState<string>('');
  const [adminPrivacyInput, setAdminPrivacyInput] = useState<string>('');
  const [qaWorkspaceConfig, setQaWorkspaceConfig] = useState<QaWorkspaceConfig | null>(null);
  const [maintenanceConfig, setMaintenanceConfig] = useState<MaintenanceConfig>({ enabled: false, message: '' });
  const [showAdminLoginDuringMaintenance, setShowAdminLoginDuringMaintenance] = useState(false);
  
  const [shopStickerPacks, setShopStickerPacks] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_shop_stickers'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr : []; } catch(e) { return []; } });
  const [shopThemes, setShopThemes] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_shop_themes'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr : []; } catch(e) { return []; } });
  const [shopFrames, setShopFrames] = useState<ShopFrameItem[]>(() => { try { const s = safeStorage.getItem('wase_shop_frames'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr : []; } catch(e) { return []; } });
  const [publicCheers, setPublicCheers] = useState<any[]>([]);
  const [spotlightBoosts, setSpotlightBoosts] = useState<any[]>([]);
  const [shopTab, setShopTab] = useState('featured');
  const [activeTweetFrameId, setActiveTweetFrameId] = useState<string | null>(() => safeStorage.getItem('wase_tweet_frame') || null);
  const [activeBlogFrameId, setActiveBlogFrameId] = useState<string | null>(() => safeStorage.getItem('wase_blog_frame') || null);
  const [tweetChallengeTag, setTweetChallengeTag] = useState<string | null>(null);
  const [blogChallengeTag, setBlogChallengeTag] = useState<string | null>(null);
  const [stickerReactTarget, setStickerReactTarget] = useState<{ type: 'tweet' | 'blog'; doc: any } | null>(null);
  const [cheerSheetTarget, setCheerSheetTarget] = useState<PublicCheerTarget | null>(null);
  const [shopItemPreview, setShopItemPreview] = useState<{ kind: 'sticker' | 'theme' | 'frame'; item: any } | null>(null);
  const [creatorShowcaseId, setCreatorShowcaseId] = useState<string | null>(null);
  const [isMissionsModalOpen, setIsMissionsModalOpen] = useState(false);
  const [isFrameCreatorOpen, setIsFrameCreatorOpen] = useState(false);
  const [sessionMissionProgress, setSessionMissionProgress] = useState<{ tweeted: boolean; blogged: boolean; reacted: boolean }>({ tweeted: false, blogged: false, reacted: false });

  const [polls, setPolls] = useState<PollItem[]>([]);
  const [coinGifts, setCoinGifts] = useState<CoinGiftItem[]>([]);
  const [isQuickPollModalOpen, setIsQuickPollModalOpen] = useState(false);
  const [isQuickGiftModalOpen, setIsQuickGiftModalOpen] = useState(false);
  const [isPollGiftBusy, setIsPollGiftBusy] = useState(false);
  const fetchedEmbedIdsRef = useRef<Set<string>>(new Set());

  const [speedMbps, setSpeedMbps] = useState<any>(null);
  const [pingMs, setPingMs] = useState<any>(null);
  const [speedStatus, setSpeedStatus] = useState('untested');
  const [speedVerdict, setSpeedVerdict] = useState('');
  const [verdictColor, setVerdictColor] = useState('text-slate-404');

  const [input, setInput] = useState('');
  const [tweetInput, setTweetInput] = useState('');
  const [tweetHashtagInput, setTweetHashtagInput] = useState('');
  const [tweetHashtags, setTweetHashtags] = useState<string[]>([]);

  const handleAddHashtag = (tagStr: string) => {
    const clean = tagStr.trim().replace(/^#/, '');
    if (clean && !tweetHashtags.includes(clean)) {
      setTweetHashtags([...tweetHashtags, clean]);
    }
    setTweetHashtagInput('');
  };

  const handleHashtagInputChange = (val: string) => {
    const delimiterRegex = /[,，、\s]+/;
    if (delimiterRegex.test(val)) {
      const parts = val.split(delimiterRegex);
      const newTags = parts
        .map(t => t.trim().replace(/^#/, ''))
        .filter(t => t.length > 0);
      
      if (newTags.length > 0) {
        setTweetHashtags(prev => {
          const updated = [...prev];
          newTags.forEach(t => {
            if (!updated.includes(t)) {
              updated.push(t);
            }
          });
          return updated;
        });
      }
      setTweetHashtagInput('');
    } else {
      setTweetHashtagInput(val);
    }
  };

  const handleHashtagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddHashtag(tweetHashtagInput);
    } else if (e.key === 'Backspace' && !tweetHashtagInput && tweetHashtags.length > 0) {
      setTweetHashtags(prev => prev.slice(0, prev.length - 1));
    }
  };

  const handleRemoveHashtag = (indexToRemove: number) => {
    setTweetHashtags(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const [selectedImage, setSelectedImage] = useState<any>(null);
  const [mediaUploadStatus] = useState<string>('');
  const [uiError, setUiError] = useState('');
  const [isPending, setIsPending] = useState(false);

  const handleMediaFileSelect = async (file: File | undefined | null, target: 'chat' | 'timeline') => {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      showToast('動画の投稿機能は廃止されました（画像のみ添付できます）');
      return;
    }
    const applyTarget = (val: string | null) => {
      if (target === 'chat') setChatSelectedImage(val);
      else setSelectedImage(val);
    };
    const reader = new FileReader();
    reader.onload = async (ev: any) => {
      const rawDataUrl = ev.target.result;
      try {
        const meta = inspectImageMetadata(rawDataUrl);
        if (meta.stripped) {
          showToast('画像のEXIF・メタデータを自動削除しました');
        }
      } catch {}
      const comp = await compressImage(rawDataUrl, lowDataMode);
      applyTarget(comp);
    };
    reader.readAsDataURL(file);
  };
  
  const [authTab, setAuthTab] = useState<'google' | 'email' | 'passkey'>('google');

  useEffect(() => {
    if (loginUser || hybridKemReady || authTab !== 'passkey') return;
    const timer = setTimeout(() => {
      getOrCreateHybridKemKeypair()
        .then(() => setHybridKemReady(true))
        .catch(() => setHybridKemReady(false));
    }, 600);
    return () => clearTimeout(timer);
  }, [loginUser, hybridKemReady, authTab]);
  const [emailInput, setEmailInput] = useState('');
  const [emailPassInput, setEmailPassInput] = useState('');
  const [isEmailRegister, setIsEmailRegister] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [pendingAuthUser, setPendingAuthUser] = useState<any>(null);
  const [transferIdInput, setTransferIdInput] = useState('');
  const [newWaseIdInput, setNewWaseIdInput] = useState('');
  const [transferMode, setTransferMode] = useState<'link' | 'create'>('link');
  const [isLinkPromptDismissed, setIsLinkPromptDismissed] = useState(false);
  
  const [isEnforcedLegacyLinkModalOpen, setIsEnforcedLegacyLinkModalOpen] = useState(false);
  const [legacyLinkTab, setLegacyLinkTab] = useState<'google' | 'email'>('google');
  const [legacyEmailInput, setLegacyEmailInput] = useState('');
  const [legacyEmailPassInput, setLegacyEmailPassInput] = useState('');
  const [settingsEmailInput, setSettingsEmailInput] = useState('');
  const [settingsEmailPassInput, setSettingsEmailPassInput] = useState('');
  const [settingsLinkError, setSettingsLinkError] = useState('');
  const [settingsLinkSuccess, setSettingsLinkSuccess] = useState('');
  
  const [isCookieConsentAccepted, setIsCookieConsentAccepted] = useState<boolean>(() => safeStorage.getItem('wase_cookie_consent') === 'accepted');
  const [isCookieModalOpen, setIsCookieModalOpen] = useState(false);
  
  const [privatePass, setPrivatePass] = useState('');
  const [joinedPrivateRooms, setJoinedPrivateRooms] = useState<string[]>(() => { try { const s = safeStorage.getItem('wasechat_private_rooms'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr : []; } catch(e) { return []; } });
  const [leftPrivateRooms, setLeftPrivateRooms] = useState<string[]>(() => { try { const s = safeStorage.getItem('wasechat_left_private_rooms'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr : []; } catch(e) { return []; } });
  
  const [isPrivateMode, setIsPrivateMode] = useState(false);
  const [isPublicRoomModalOpen, setIsPublicRoomModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState(false);
  const [isTweetFormOpen, setIsTweetFormOpen] = useState(false); 
  const [isTweetStickerMenuOpen, setIsTweetStickerMenuOpen] = useState(false);
  const [tweetPostVisibility, setTweetPostVisibility] = useState<TimelineVisibility>('public');
  const [tweetPrivacyTarget, setTweetPrivacyTarget] = useState<'composer' | any | null>(null);

  const handlePostTweetSticker = async (sticker: string) => {
    if (!loginUser) return;
    setIsTweetStickerMenuOpen(false);
    setIsPending(true);
    const tweetId = generateSecureId('tweet');
    const resolvedVisibility: TimelineVisibility = isAnonymousPost ? 'public' : tweetPostVisibility;
    const isImgSticker = typeof sticker === 'string' && (sticker.startsWith('data:image/') || sticker.startsWith('https://'));
    let newTweet: any;
    if (isImgSticker) {
      const compactSticker = sticker.startsWith('data:image/')
        ? await compressStickerForLimit(sticker, 92000)
        : sticker;
      newTweet = { id: tweetId, u: loginUser.id, t: '__custom_sticker__', img: compactSticker, isSticker: true, time: Date.now(), isAnonymous: isAnonymousPost, visibility: resolvedVisibility };
    } else {
      newTweet = { id: tweetId, u: loginUser.id, t: sticker, isSticker: true, time: Date.now(), isAnonymous: isAnonymousPost, visibility: resolvedVisibility };
    }
    try { 
      await fb.setDoc(getDocRef('timeline', newTweet.id), newTweet);
      setIsTweetFormOpen(false);
      showToast("スタンプを投稿しました！");
    } catch (e: any) {
      console.warn("Firestore error on tweet sticker post", e);
      const updatedTweets = [newTweet, ...tweets];
      setTweets(updatedTweets);
      persistListLight('wase_tweets', updatedTweets, 30, safeStorage);
      setIsTweetFormOpen(false);
      showToast("⚠️データベース一時制限のため、ローカルに投稿しました");
    } finally { setIsPending(false); }
  };
  const [timelineTab, setTimelineTab] = useState<'all' | 'recommended' | 'following' | 'media' | 'bookmarks'>('all'); 
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [bookmarkLists, setBookmarkLists] = useState<BookmarkListItem[]>([]);
  const [activeBookmarkFilter, setActiveBookmarkFilter] = useState<string>('all');
  const [bookmarkPickerTarget, setBookmarkPickerTarget] = useState<BookmarkItem | null>(null);
  const [isBookmarkListEditOpen, setIsBookmarkListEditOpen] = useState(false);
  const [editingBookmarkList, setEditingBookmarkList] = useState<BookmarkListItem | null>(null);
  const [isRoomBookmarksOpen, setIsRoomBookmarksOpen] = useState(false);
  const [isRoomSettingsOpen, setIsRoomSettingsOpen] = useState(false);
  const [isRoomMembersOpen, setIsRoomMembersOpen] = useState(false);
  const [isBotManagerOpen, setIsBotManagerOpen] = useState(false);
  const [presenceTick, setPresenceTick] = useState(() => Date.now());
  const [isMuteSaving, setIsMuteSaving] = useState(false);
  const [muteClockTick, setMuteClockTick] = useState(() => Date.now());
  const [localMutedRooms, setLocalMutedRooms] = useState<MutedRoomsMap>({});
  const [hiddenRooms, setHiddenRooms] = useState<Record<string, number>>({});
  const [clearedRooms, setClearedRooms] = useState<Record<string, number>>({});
  const [showHiddenDms, setShowHiddenDms] = useState(false);
  const [showHiddenPrivateRooms, setShowHiddenPrivateRooms] = useState(false);
  const [chatActionSheetTarget, setChatActionSheetTarget] = useState<{
    roomId: string;
    name: string;
    isPrivate?: boolean;
    isPrivateAdmin?: boolean;
    isHidden: boolean;
  } | null>(null);
  const [chatDeleteConfirmTarget, setChatDeleteConfirmTarget] = useState<{
    roomId: string;
    name: string;
  } | null>(null);
  const [isDeletingPrivateRoom, setIsDeletingPrivateRoom] = useState(false);
  const [privateRoomDeleteConfirmTarget, setPrivateRoomDeleteConfirmTarget] = useState<{
    roomId: string;
    name: string;
  } | null>(null);
  const [sharingBookmarkList, setSharingBookmarkList] = useState<BookmarkListItem | null>(null);
  const [isBookmarkBusy, setIsBookmarkBusy] = useState(false);
  const [recentSavedBookmark, setRecentSavedBookmark] = useState<BookmarkItem | null>(null);
  const [reelsTab, setReelsTab] = useState('all');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [isStoryFormOpen, setIsStoryFormOpen] = useState(false);
  const [storyInput, setStoryInput] = useState('');
  const [storyImage, setStoryImage] = useState<any>(null);
  const [activeStoryUser, setActiveStoryUser] = useState<any>(null);
  const [currentStoryIndex, setCurrentStoryIndex] = useState(0);

  const [profileTarget, setProfileTarget] = useState<any>(null);
  const [pinnedTweetId, setPinnedTweetId] = useState<any>(null); 
  const [timelineSearchQuery, setTimelineSearchQuery] = useState('');
  const [roomSearchQuery, setRoomSearchQuery] = useState('');
  
  const [friendIdInput, setFriendIdInput] = useState('');
  const [isFriendQrModalOpen, setIsFriendQrModalOpen] = useState(false);
  const [friendQrTab, setFriendQrTab] = useState<'my_qr' | 'scan'>('my_qr');
  const [pendingQrToken, setPendingQrToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      const tokenRaw = (params.get('addFriendToken') || params.get('qrToken') || '').trim();
      const legacyRaw = (params.get('addFriend') || '').trim();
      if (tokenRaw || legacyRaw) {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, '', cleanUrl || '/');
      }
      if (tokenRaw && /^[a-zA-Z0-9_\-]{16,64}$/.test(tokenRaw)) {
        return tokenRaw;
      }
    } catch {}
    return null;
  });
  const [newRoomNameInput, setNewRoomNameInput] = useState('');
  const [newsTitleInput, setNewsTitleInput] = useState('');
  const [newsContentInput, setNewsContentInput] = useState('');
  
  const [replyInputs, setReplyInputs] = useState<any>({});
  const [expandedReplies, setExpandedReplies] = useState<any>({});

  const [adminBonusAmount, setAdminBonusAmount] = useState('50');
  const [selectedHashTag, setSelectedHashTag] = useState('');

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [blogTitleInput, setBlogTitleInput] = useState('');
  const [blogContentInput, setBlogContentInput] = useState('');
  const [blogListInput, setBlogListInput] = useState('');
  const [blogSearchQuery, setBlogSearchQuery] = useState('');
  const [blogCommentInput, setBlogCommentInput] = useState('');
  const [blogTab, setBlogTab] = useState<'latest'|'recommended'|'lists'|'collab'>('latest');
  const [blogIsCollaborative, setBlogIsCollaborative] = useState(false);
  const [blogCollaborators, setBlogCollaborators] = useState<string[]>([]);
  const [blogNotifyRoomId, setBlogNotifyRoomId] = useState<string>('');
  const [editBlogNotifyRoomId, setEditBlogNotifyRoomId] = useState<string>('');
  const [blogShareOgpTarget, setBlogShareOgpTarget] = useState<any | null>(null);
  const [activeSubThreadRootId, setActiveSubThreadRootId] = useState<string | null>(null);
  const [selectedBlogList, setSelectedBlogList] = useState('');
  const [selectedBlog, setSelectedBlog] = useState<any>(null);
  const [blogDrafts, setBlogDrafts] = useState<BlogDraftItem[]>([]);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [hasAutosaveDraft, setHasAutosaveDraft] = useState(false);
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPostItem[]>([]);
  const [isScheduledModalOpen, setIsScheduledModalOpen] = useState(false);
  const [isChatScheduleOpen, setIsChatScheduleOpen] = useState(false);
  const [chatScheduleInput, setChatScheduleInput] = useState(() =>
    formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000)
  );
  const [isTweetScheduleOpen, setIsTweetScheduleOpen] = useState(false);
  const [tweetScheduleInput, setTweetScheduleInput] = useState(() =>
    formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000)
  );
  const dispatchingScheduleIdsRef = useRef<Set<string>>(new Set());
  const [profileStatusMsgInput, setProfileStatusMsgInput] = useState('');
  const [profileAvatarUrlInput, setProfileAvatarUrlInput] = useState('');
  const [profilePasswordInput, setProfilePasswordInput] = useState('');
  const [profileSubIntroInput, setProfileSubIntroInput] = useState('');

  const scrollRef = useRef<any>(null);
  const fileInputRef = useRef<any>(null);
  const chatFileInputRef = useRef<any>(null);
  const chatMessageInputRef = useRef<HTMLInputElement | null>(null);
  const tweetTextAreaRef = useRef<any>(null);
  const replyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const timelineScrollContainerRef = useRef<any>(null);
  const profileAvatarInputRef = useRef<any>(null);

  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<any>(null); 
  const [confirmTweetDeleteTarget, setConfirmTweetDeleteTarget] = useState<any>(null); 
  const [confirmReplyDeleteTarget, setConfirmReplyDeleteTarget] = useState<any>(null); 
  const [editingPostTarget, setEditingPostTarget] = useState<
    | { kind: 'message'; item: any }
    | { kind: 'tweet'; item: any }
    | { kind: 'reply'; item: any }
    | { kind: 'blog'; item: any }
    | null
  >(null);
  const [editPostText, setEditPostText] = useState<string>('');
  const [editPostVisibility, setEditPostVisibility] = useState<'public' | 'mutual' | 'followers' | 'following'>('public');
  const [editBlogTitle, setEditBlogTitle] = useState<string>('');
  const [editBlogList, setEditBlogList] = useState<string>('');
  const [editBlogContent, setEditBlogContent] = useState<string>('');
  const [editBlogIsCollaborative, setEditBlogIsCollaborative] = useState(false);
  const [editBlogCollaborators, setEditBlogCollaborators] = useState<string[]>([]);
  const [editBlogOpenedAt, setEditBlogOpenedAt] = useState<number>(0); 
  const [confirmNewsDeleteTarget, setConfirmNewsDeleteTarget] = useState<any>(null);
  const [customNotification, setCustomNotification] = useState<any>(null); 
  const [customNotificationRoom, setCustomNotificationRoom] = useState<string | null>(null);
  const [replyingToMsg, setReplyingToMsg] = useState<{ id?: string; u: string; preview: string; roomId: string } | null>(null);
  const [notificationDuration, setNotificationDuration] = useState<number>(() => {
    try {
      const s = safeStorage.getItem('wase_toast_duration');
      return s ? parseInt(s, 10) : 3000;
    } catch(e) { return 3000; }
  });
  const [chatSelectedImage, setChatSelectedImage] = useState<string | null>(null);
  const [chatImageSpoiler, setChatImageSpoiler] = useState(false);
  const [tweetImageSpoiler, setTweetImageSpoiler] = useState(false);
  useEffect(() => {
    if (!chatSelectedImage && chatImageSpoiler) setChatImageSpoiler(false);
  }, [chatSelectedImage, chatImageSpoiler]);
  useEffect(() => {
    if (!selectedImage && tweetImageSpoiler) setTweetImageSpoiler(false);
  }, [selectedImage, tweetImageSpoiler]);
  const [selectedReelTweet, setSelectedReelTweet] = useState<any | null>(null); 
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const [isAnonymousPost, setIsAnonymousPost] = useState(false);
  const [isViewOncePost, setIsViewOncePost] = useState(false);
  useEffect(() => {
    if (!room.startsWith('dm_') && isViewOncePost) setIsViewOncePost(false);
  }, [room, isViewOncePost]);
  const [isStickerMenuOpen, setIsStickerMenuOpen] = useState(false);
  const [myCustomStickers, setMyCustomStickers] = useState<any[]>(() => {
    try {
      const saved = safeStorage.getItem('wase_sticker_maker_my_stickers');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [activeStickerTab, setActiveStickerTab] = useState('basic_emoji');

  const [newPrivateName, setNewPrivateName] = useState('');
  const [newPrivatePass, setNewPrivatePass] = useState('');
  const [joinPrivateId, setJoinPrivateId] = useState('');
  const [joinPrivatePass, setJoinPrivatePass] = useState('');

  const [notifications, setNotifications] = useState<any[]>(() => {
    try {
      const s = safeStorage.getItem('wasechat_notifications');
      const parsed = s ? JSON.parse(s) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch(e) { return []; }
  });
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [inboxNotifications, setInboxNotifications] = useState<InboxNotificationItem[]>([]);
  const [focusedTweetId, setFocusedTweetId] = useState<string | null>(null);
  const [mentionContext, setMentionContext] = useState<{
    target: string;
    query: string;
    caret: number;
  } | null>(null);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [profileFollowTab, setProfileFollowTab] = useState<'none' | 'following' | 'followers' | 'mutual'>('none');

  const prevTweetsRef = useRef<any[]>([]);
  const prevMessagesRef = useRef<any[]>([]);
  const seenMessageIdsRef = useRef<Set<string> | null>(null);
  const prevInboxIdsRef = useRef<Set<string> | null>(null);
  const appStartTimeRef = useRef(Date.now());
  const markedReadRef = useRef<Set<string>>(new Set());

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'general' | 'faq'>('general');
  const [threadRooms, setThreadRooms] = useState<any>({});
  const [lineContextMenuMsg, setLineContextMenuMsg] = useState<any | null>(null);
  const [isThreadRoomModalOpen, setIsThreadRoomModalOpen] = useState(false);
  const [isBugReportModalOpen, setIsBugReportModalOpen] = useState(false);
  const [bugReportText, setBugReportText] = useState('');
  const [bugReportImage, setBugReportImage] = useState<string | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<any>(null);
  const [reportReason, setReportReason] = useState('');
  const [reports, setReports] = useState<any[]>([]);
  const [bugs, setBugs] = useState<any[]>([]);
  const [managingRolesForUser, setManagingRolesForUser] = useState<string | null>(null);
  const [tempRoles, setTempRoles] = useState<{name:string, color:string}[]>([]);
  const [isResetPassModalOpen, setIsResetPassModalOpen] = useState(false);
  const [resetPassId, setResetPassId] = useState('');
  const [resetPassAnswer, setResetPassAnswer] = useState('');
  const [showResetPassAnswer, setShowResetPassAnswer] = useState(true);
  const [resetPassNewPass, setResetPassNewPass] = useState('');
  const [resetMasterKey, setResetMasterKey] = useState('');
  const [isMasterKeyMode, setIsMasterKeyMode] = useState(false);
  const [secretQuestionInput, setSecretQuestionInput] = useState('');
  const [settingsSecretQuestion, setSettingsSecretQuestion] = useState('');
  const [settingsSecretAnswer, setSettingsSecretAnswer] = useState('');
  const [savedSecretQuestionLabel, setSavedSecretQuestionLabel] = useState('');
  const [showSettingsSecretAnswer, setShowSettingsSecretAnswer] = useState(true);
  const [banUserIdInput, setBanUserIdInput] = useState('');
  const [avatarResetTarget, setAvatarResetTarget] = useState<string | null>(null);
  const [avatarResetReasonInput, setAvatarResetReasonInput] = useState('');
  const [dismissedAvatarResetAt, setDismissedAvatarResetAt] = useState<number>(0);
  const [policyViolationModal, setPolicyViolationModal] = useState<PolicyViolationModalState | null>(null);
  const lastAutoViolationReportAtRef = useRef<number>(0);
  const [notifPermission, setNotifPermission] = useState(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default');

  const guardPolicyViolation = (
    text: string,
    opts: {
      context: 'tweet' | 'message' | 'reply' | 'blog' | 'blog_comment' | 'story' | 'profile';
      targetLabel: string;
      isConfidential?: boolean;
      scopeKey?: string;
      bypassWarning?: boolean;
    },
    onProceedAfterWarning: () => void
  ): boolean => {
    const baseResult = detectPolicyViolation(text, {
      context: opts.context,
      isConfidential: opts.isConfidential,
    });
    const spamScope = opts.scopeKey || `${opts.context}:${loginUser?.id || 'anon'}`;
    const burstResult = !opts.bypassWarning
      ? checkAndRecordSpamBurst(spamScope, text, Date.now(), baseResult.severity !== 'block')
      : null;
    const evaluation = mergeViolationResults(baseResult, burstResult);

    if (evaluation.severity === 'none') return true;

    if (evaluation.shouldBlock) {
      setPolicyViolationModal({
        evaluation,
        targetLabel: opts.targetLabel,
        canProceed: false,
        isConfidential: opts.isConfidential,
      });
      if (!opts.isConfidential && loginUser?.id && currentUser?.uid) {
        const nowMs = Date.now();
        if (nowMs - lastAutoViolationReportAtRef.current > 30_000) {
          lastAutoViolationReportAtRef.current = nowMs;
          const autoRepId = generateSecureId('rep_auto');
          fb.setDoc(getDocRef('reports', autoRepId), {
            reporter: loginUser.id,
            targetId: `${opts.context}_${nowMs}`,
            targetType: `auto_${opts.context}`,
            targetUser: loginUser.id,
            targetContent: String(text || '').slice(0, 500),
            reason: `[自動検知] ${evaluation.summaryText}`.slice(0, 950),
            time: nowMs,
            status: 'pending',
          }).catch(() => {});
        }
      }
      return false;
    }

    if (evaluation.shouldWarn && !opts.bypassWarning) {
      setPolicyViolationModal({
        evaluation,
        targetLabel: opts.targetLabel,
        canProceed: true,
        isConfidential: opts.isConfidential,
        onProceed: onProceedAfterWarning,
      });
      return false;
    }

    return true;
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const updatePermission = () => {
      setNotifPermission(Notification.permission);
    };
    updatePermission();
    window.addEventListener('focus', updatePermission);
    document.addEventListener('visibilitychange', updatePermission);
    let permStatus: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'notifications' as PermissionName }).then((status) => {
        permStatus = status;
        status.addEventListener('change', updatePermission);
      }).catch(() => {});
    }
    return () => {
      window.removeEventListener('focus', updatePermission);
      document.removeEventListener('visibilitychange', updatePermission);
      if (permStatus) {
        try { permStatus.removeEventListener('change', updatePermission); } catch {}
      }
    };
  }, []);

  useEffect(() => {
    if ((isSettingsOpen || room === 'notification_test') && typeof window !== 'undefined' && 'Notification' in window) {
      setNotifPermission(Notification.permission);
    }
  }, [isSettingsOpen, room]);

  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);
  const [deletedDocIds, setDeletedDocIds] = useState<string[]>(() => { try { const s = safeStorage.getItem('wase_deleted_docs'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr : []; } catch(e) { return []; } });
  const deletedDocIdSet = useMemo(() => new Set<string>(deletedDocIds), [deletedDocIds]);
  useEffect(() => {
    const handleResize = () => {
      setWindowWidth(window.innerWidth);
      if (window.innerWidth >= 768) {
        setIsMobileSidebarOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const getReadUsers = useCallback(
    (m: any) => {
      if (!m) return [];
      return getMessageReadEntries(m, { excludeUserId: m.u, dbUsers });
    },
    [dbUsers]
  );

  const getReadCount = useCallback(
    (m: any) => {
      if (!loginUser || !m || m.u !== loginUser.id) return 0;
      return getMessageReadEntries(m, { excludeUserId: loginUser.id, dbUsers }).length;
    },
    [loginUser, dbUsers]
  );

  const handleShareApp = async () => {
    const handleSuccess = async () => {
      if (!loginUser || !hasActiveFirebaseOwnership) return;
      const today = new Date().toDateString();
      const lastShareDate = safeStorage.getItem(`wase_last_share_date_${loginUser.id}`);
      if (today === lastShareDate || loginUser.lastShareBonusTime === today) {
        showToast('シェアありがとうございます！ (コイン獲得は1日1回までになります)');
        return;
      }
      try {
        const res = await callEconomyApi('bonus/share', { userId: loginUser.id });
        safeStorage.setItem(`wase_last_share_date_${loginUser.id}`, res.lastShareBonusTime || today);
        if (typeof res?.coins === 'number' && Number.isFinite(res.coins)) {
          const nextCoins = res.coins;
          const nextShareDate = res.lastShareBonusTime || today;
          setLoginUser((prev: any) => {
            if (!prev) return prev;
            const nextUser = {
              ...prev,
              coins: nextCoins,
              lastShareBonusTime: nextShareDate,
            };
            try {
              safeStorage.setItem('wase_login_user', sealLocalJson(nextUser));
              const s = safeStorage.getItem('wase_db_users');
              if (s) {
                const dict = JSON.parse(s);
                dict[nextUser.id] = sanitizePublicUserRecord(nextUser);
                persistUsersLight(dict, safeStorage);
              }
            } catch {}
            return nextUser;
          });
          setDbUsers((prev: any) =>
            prev?.[loginUser.id]
              ? {
                  ...prev,
                  [loginUser.id]: {
                    ...prev[loginUser.id],
                    coins: nextCoins,
                    lastShareBonusTime: nextShareDate,
                  },
                }
              : prev
          );
        }
        const reward = typeof res?.reward === 'number' ? res.reward : 100;
        showToast(`シェアありがとうございます！ボーナス${reward}コインが付与されました！🎉`);
      } catch (err: any) {
        if (err?.status === 429) {
          safeStorage.setItem(`wase_last_share_date_${loginUser.id}`, today);
          showToast('シェアありがとうございます！ (コイン獲得は1日1回までになります)');
        } else {
          console.warn('[ShareBonus] backend claim failed:', err);
          showToast(err?.message || 'シェアボーナスの受け取りに失敗しました');
        }
      }
    };

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Wasechat',
          text: '話題のチャットアプリ Wasechat を始めよう！',
          url: window.location.href,
        });
        await handleSuccess();
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast('URLをコピーしました！どこかへ貼り付けてシェアしましょう！');
        await handleSuccess();
      } catch {
        showToast('URLのコピーに失敗しました');
      }
    }
  };

  const currentFbUid = fb.auth.currentUser?.uid || currentUser?.uid || '';
  const isAdmin = Boolean(isDbReady && loginUser && currentFbUid && hasAdminUidDoc);
  const activeUserAuthRecord = loginUser?.id ? (dbUsers?.[loginUser.id] || loginUser) : null;
  useEffect(() => {
    if (isTweetFormOpen) {
      setTweetPostVisibility(getUserTimelineVisibility(activeUserAuthRecord));
    }
  }, [isTweetFormOpen]);
  const activeKnownUids = activeUserAuthRecord
    ? Array.from(
        new Set([
          ...(activeUserAuthRecord.authUid ? [activeUserAuthRecord.authUid] : []),
          ...(Array.isArray(activeUserAuthRecord.authUids) ? activeUserAuthRecord.authUids : []),
        ].filter(Boolean))
      )
    : [];
  const isCurrentFbAnon = Boolean(
    currentUser ? currentUser.isAnonymous : fb.auth.currentUser?.isAnonymous
  );
  const hasActiveFirebaseOwnership = Boolean(
    isDbReady &&
      loginUser?.id &&
      currentFbUid &&
      (activeKnownUids.length > 0 ? activeKnownUids.includes(currentFbUid) : !isCurrentFbAnon)
  );

  useEffect(() => {
    if (typeof window !== 'undefined' && dbUsers) {
      const safeDict: any = {};
      Object.keys(dbUsers).forEach((k) => {
        safeDict[k] = sanitizePublicUserRecord(dbUsers[k]);
      });
      (window as any).wase_db_users = safeDict;
    }
  }, [dbUsers]);

  useEffect(() => {
    if (pendingQrToken && loginUser?.id && isDbReady && !isEnforcedLegacyLinkModalOpen) {
      setFriendQrTab('scan');
      setIsFriendQrModalOpen(true);
    }
  }, [pendingQrToken, loginUser?.id, isDbReady, isEnforcedLegacyLinkModalOpen]);

  useEffect(() => {
    if (!isSettingsOpen || !loginUser?.id || !isDbReady || !hasActiveFirebaseOwnership) return;
    let cancelled = false;
    fb.getDoc(getDocRef('users_secrets', loginUser.id))
      .then((snap: any) => {
        if (cancelled) return;
        const q = snap?.exists?.() ? (snap.data()?.secretQuestion || '') : '';
        setSavedSecretQuestionLabel(q);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isSettingsOpen, loginUser?.id, isDbReady, hasActiveFirebaseOwnership]);

  useEffect(() => {
    if (!isDbReady || !currentFbUid) {
      setHasAdminUidDoc(false);
      return;
    }
    const unsubAdminDoc = fb.onSnap(
      getDocRef('admins', currentFbUid),
      (snap: any) => {
        setHasAdminUidDoc(Boolean(snap && snap.exists() && snap.data()?.role === 'admin'));
      },
      () => {
        setHasAdminUidDoc(false);
      }
    );
    return () => {
      unsubAdminDoc();
    };
  }, [isDbReady, currentFbUid]);

  useEffect(() => {
    if (!isDbReady || !currentFbUid || hasAdminUidDoc || isCurrentFbAnon) return;
    if (adminSyncAttemptedUidRef.current === currentFbUid) return;
    adminSyncAttemptedUidRef.current = currentFbUid;
    let cancelled = false;
    (async () => {
      try {
        const token = await fb.auth.currentUser?.getIdToken().catch(() => '');
        if (!token || cancelled) return;
        await fetch('/api/admin/sync-uid', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ userId: loginUser?.id || '' }),
        });
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [isDbReady, currentFbUid, hasAdminUidDoc, isCurrentFbAnon, loginUser?.id]);

  useEffect(() => {
    if (!isDbReady || !isAdmin) {
      setAdminRecords([]);
      return;
    }
    const unsubAdminsList = fb.onSnap(
      getColRef('admins'),
      (snap: any) => {
        const list: Array<{ id: string; userId?: string; role?: string; time?: number }> = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        setAdminRecords(list);
      },
      () => setAdminRecords([])
    );
    return () => unsubAdminsList();
  }, [isDbReady, isAdmin]);

  const toastTimerRef = useRef<any>(null);
  const newsBonusClaimedRef = useRef<string>('');
  const showToast = (msg: string, targetRoomId?: string) => { 
    setCustomNotification(msg);
    setCustomNotificationRoom(targetRoomId || null);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setCustomNotification(null);
      setCustomNotificationRoom(null);
    // @ts-ignore
    }, window._wase_toast_duration || 3000); 
  };
  
  useEffect(() => {
    // @ts-ignore
    window._wase_toast_duration = notificationDuration;
  }, [notificationDuration]);

  const hideLastActiveBetaEnabled = isBetaFeatureEnabled('privacy_hide_last_active');
  const disappearingBetaEnabled = isBetaFeatureEnabled('disappearing_messages');
  const webrtcCallsBetaEnabled = isBetaFeatureEnabled('webrtc_calls');
  const sessionMgmtBetaEnabled = isBetaFeatureEnabled('session_management');
  const viewOnceBetaEnabled = isBetaFeatureEnabled('view_once_dm');
  const sealedSenderBetaEnabled = isBetaFeatureEnabled('sealed_sender_dm');
  const botsBetaEnabled = isBetaFeatureEnabled('bots_private');
  const collaborativeBlogBetaEnabled = isBetaFeatureEnabled('collaborative_blog');
  const hideLastActive = Boolean(hideLastActiveBetaEnabled && loginUser?.hideLastActive);
  const [dmDisappearingMap, setDmDisappearingMap] = useState<Record<string, number>>({});
  const [isSavingDisappearing, setIsSavingDisappearing] = useState(false);
  const [msgDisappearingOverrideMs, setMsgDisappearingOverrideMs] = useState<number | null>(null);
  const [disappearingClockTick, setDisappearingClockTick] = useState<number>(() => Date.now());
  const expiredCleanupSentRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (loginUser && hasActiveFirebaseOwnership && !hideLastActive) {
      const updatePresence = () => fb.upd(getDocRef('users', loginUser.id), { lastActive: Date.now() }).catch(()=>{});
      const bootTimer = setTimeout(updatePresence, 3500);
      const interval = setInterval(updatePresence, 3 * 60 * 1000);
      return () => {
        clearTimeout(bootTimer);
        clearInterval(interval);
      };
    }
  }, [loginUser?.id, hasActiveFirebaseOwnership, hideLastActive]);

  const handleToggleHideLastActive = useCallback(
    async (next: boolean) => {
      const uid = loginUser?.id;
      if (!uid || !hasActiveFirebaseOwnership) return;
      setIsPending(true);
      try {
        await fb.setDoc(
          getDocRef('users_private', uid),
          { id: uid, hideLastActive: next, updatedAt: Date.now() },
          { merge: true }
        );
        if (next) {
          await fb.upd(getDocRef('users', uid), { lastActive: fb.delField() }).catch(() => {});
        } else {
          await fb.upd(getDocRef('users', uid), { lastActive: Date.now() }).catch(() => {});
        }
        setLoginUser((prev: any) =>
          prev && prev.id === uid
            ? { ...prev, hideLastActive: next, ...(next ? { lastActive: undefined } : { lastActive: Date.now() }) }
            : prev
        );
        setDbUsers((prev: any) => {
          if (!prev?.[uid]) return prev;
          const updated = { ...prev[uid], hideLastActive: next };
          if (next) delete updated.lastActive;
          else updated.lastActive = Date.now();
          return { ...prev, [uid]: updated };
        });
        showToast(
          next
            ? '最終アクティブ時刻の記録を停止し、既存記録を消去しました'
            : '最終アクティブ時刻の記録を再開しました'
        );
      } catch (err: any) {
        showToast('設定の保存に失敗しました: ' + (err?.message || '権限エラー'));
      } finally {
        setIsPending(false);
      }
    },
    [loginUser?.id, hasActiveFirebaseOwnership]
  );

  const dbUsersRef = useRef<any>(dbUsers);
  const lastReadSyncMapRef = useRef<Record<string, number>>({});
  const readReceiptMarkedIdsRef = useRef<Set<string>>(new Set());
  const prevReadSyncUserIdRef = useRef<string>('');
  useEffect(() => {
    dbUsersRef.current = dbUsers;
  }, [dbUsers]);

  useEffect(() => {
    const uid = loginUser?.id || '';
    if (!uid) {
      prevReadSyncUserIdRef.current = '';
      lastReadSyncMapRef.current = {};
      readReceiptMarkedIdsRef.current = new Set();
      setRoomLastRead({});
      return;
    }

    const isAccountSwitch = prevReadSyncUserIdRef.current !== uid;
    if (isAccountSwitch) {
      prevReadSyncUserIdRef.current = uid;
      lastReadSyncMapRef.current = {};
      readReceiptMarkedIdsRef.current = new Set();
    }

    let localUserRead: Record<string, number> = {};
    try {
      const userScopedRaw = safeStorage.getItem(`wase_room_last_read_${uid}`);
      if (userScopedRaw) {
        localUserRead = JSON.parse(userScopedRaw) || {};
      } else if (isAccountSwitch) {
        const legacyGlobalRaw = safeStorage.getItem('wase_room_last_read');
        const legacyUserRaw = safeStorage.getItem(`wase_last_read_${uid}`);
        const legacyGlobal = legacyGlobalRaw ? JSON.parse(legacyGlobalRaw) || {} : {};
        const legacyUser = legacyUserRaw ? JSON.parse(legacyUserRaw) || {} : {};
        localUserRead = mergeMonotonicReadTimes(legacyGlobal, legacyUser).merged;
      }
    } catch {
      localUserRead = {};
    }

    const remoteRead =
      loginUser?.lastReadTimes && typeof loginUser.lastReadTimes === 'object'
        ? loginUser.lastReadTimes
        : {};
    const syncRefMerged = mergeMonotonicReadTimes(lastReadSyncMapRef.current, remoteRead);
    lastReadSyncMapRef.current = syncRefMerged.merged;

    setRoomLastRead((prev) => {
      const base = isAccountSwitch ? localUserRead : prev;
      const mergedLocalAndPrev = mergeMonotonicReadTimes(base, localUserRead).merged;
      const res = mergeMonotonicReadTimes(mergedLocalAndPrev, remoteRead);
      const nextMap = trimReadTimesMap(res.merged, MAX_LAST_READ_ROOMS);
      if (isAccountSwitch || res.changed) {
        try {
          safeStorage.setItem(`wase_room_last_read_${uid}`, JSON.stringify(nextMap));
        } catch {}
        return nextMap;
      }
      return prev;
    });
  }, [loginUser?.id, loginUser?.lastReadTimes]);

  const persistRoomLastReadToDb = useCallback(
    async (targetRoom: string, minTs?: number, forcePresence: boolean = false) => {
      const uid = loginUser?.id;
      if (!uid || !hasActiveFirebaseOwnership || !isSyncableChatRoom(targetRoom)) return;
      const now = Date.now();
      const latestMap = mergeMonotonicReadTimes(
        mergeMonotonicReadTimes(dbUsersRef.current?.[uid]?.lastReadTimes, loginUser?.lastReadTimes).merged,
        lastReadSyncMapRef.current
      ).merged;
      const currentLast = typeof latestMap[targetRoom] === 'number' ? latestMap[targetRoom] : 0;
      const targetTs = Math.max(now, typeof minTs === 'number' && Number.isFinite(minTs) ? minTs : 0);
      const hasNewerMsg = typeof minTs === 'number' && minTs > currentLast;
      const needsWrite = forcePresence || currentLast === 0 || hasNewerMsg || now - currentLast > 18 * 1000;
      if (!needsWrite) return;

      const nextTs = Math.max(currentLast, targetTs);
      lastReadSyncMapRef.current = { ...lastReadSyncMapRef.current, [targetRoom]: nextTs };
      const nextFullMap = { ...latestMap, [targetRoom]: nextTs };
      const exceedsCap = Object.keys(nextFullMap).length > MAX_LAST_READ_ROOMS;

      const payload: Record<string, any> = exceedsCap
        ? {
            id: uid,
            lastReadTimes: trimReadTimesMap(nextFullMap, MAX_LAST_READ_ROOMS),
            updatedAt: nextTs,
          }
        : {
            id: uid,
            lastReadTimes: { [targetRoom]: nextTs },
            updatedAt: nextTs,
          };

      setRoomLastRead((prev) => {
        if ((prev[targetRoom] || 0) >= nextTs) return prev;
        const next = { ...prev, [targetRoom]: nextTs };
        try {
          safeStorage.setItem(`wase_room_last_read_${uid}`, JSON.stringify(next));
        } catch {}
        return next;
      });

      fb.setDoc(getDocRef('users_private', uid), payload, { merge: true }).catch((err) =>
        console.warn('[lastReadTimes] private sync failed:', err)
      );
      if (!hideLastActive && (forcePresence || now - currentLast > 18 * 1000)) {
        fb.upd(getDocRef('users', uid), { lastActive: nextTs }).catch(() => {});
      }
    },
    [loginUser?.id, loginUser?.lastReadTimes, hasActiveFirebaseOwnership, hideLastActive]
  );

  const latestActiveRoomMsgTime = useMemo(
    () => (isSyncableChatRoom(room) ? getLatestRoomMessageTime(allMessages, room) : 0),
    [allMessages, room]
  );

  useEffect(() => {
    if (!loginUser?.id || !hasActiveFirebaseOwnership || !isSyncableChatRoom(room)) return;
    const syncIfVisible = (force: boolean) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void persistRoomLastReadToDb(room, latestActiveRoomMsgTime, force);
    };
    const bootTimer = setTimeout(() => syncIfVisible(true), 350);
    const interval = setInterval(() => syncIfVisible(false), 20 * 1000);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') syncIfVisible(true);
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearTimeout(bootTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [room, loginUser?.id, hasActiveFirebaseOwnership, latestActiveRoomMsgTime, persistRoomLastReadToDb]);

  useEffect(() => {
    if (!loginUser?.id || !hasActiveFirebaseOwnership || !isSyncableChatRoom(room)) {
      return;
    }
    const uid = loginUser.id;
    const timer = setTimeout(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const pending = getMessagesNeedingReadReceipt(allMessages, room, uid, readReceiptMarkedIdsRef.current, 20);
      if (pending.length === 0) return;
      const now = Date.now();
      for (const msg of pending) {
        if (Array.isArray(msg.readBy)) continue;
        readReceiptMarkedIdsRef.current.add(msg.id);
        fb.upd(getDocRef('messages', msg.id), {
          [`readBy.${uid}`]: now,
        }).catch((err) => {
          console.warn('[readBy] sync failed:', err?.message || err);
          readReceiptMarkedIdsRef.current.delete(msg.id);
        });
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [room, allMessages, loginUser?.id, hasActiveFirebaseOwnership]);

  useEffect(() => {
    if (!loginUser?.id) return;
    setPresenceTick(Date.now());
    const timer = window.setInterval(() => {
      setPresenceTick(Date.now());
    }, 20000);
    return () => window.clearInterval(timer);
  }, [loginUser?.id, room, isRoomMembersOpen]);

  const currentRoomMembersInfo = useMemo(() => {
    const isPrivate = room.startsWith('pri_') && room !== 'private_rooms';
    const ONLINE_WINDOW_MS = 90 * 1000;
    const now = presenceTick;

    let privateRoomDoc: any = null;
    const privateMemberSet = new Set<string>();
    if (isPrivate) {
      privateRoomDoc = allRoomsList.find((r) => r.id === room) || null;
      if (privateRoomDoc) {
        if (Array.isArray(privateRoomDoc.members)) {
          privateRoomDoc.members.forEach((uid: string) => {
            if (uid && typeof uid === 'string') privateMemberSet.add(uid);
          });
        }
        if (privateRoomDoc.creator && typeof privateRoomDoc.creator === 'string') {
          privateMemberSet.add(privateRoomDoc.creator);
        }
      }
      if (loginUser?.id) privateMemberSet.add(loginUser.id);
    }

    const connectedSet = new Set<string>();
    if (loginUser?.id) connectedSet.add(loginUser.id);

    Object.entries(dbUsers || {}).forEach(([uId, uData]: [string, any]) => {
      if (!uId || !uData) return;
      const roomTs = uData?.lastReadTimes?.[room];
      if (typeof roomTs === 'number' && now - roomTs <= ONLINE_WINDOW_MS) {
        if (!isPrivate || privateMemberSet.size === 0 || privateMemberSet.has(uId)) {
          connectedSet.add(uId);
        }
      }
    });

    if (isPrivate) {
      connectedSet.forEach((uid) => privateMemberSet.add(uid));
    }

    const connectedUserIds = Array.from(connectedSet);
    const allMemberIds = isPrivate ? Array.from(privateMemberSet) : connectedUserIds;

    return {
      isPrivate,
      creatorId: privateRoomDoc?.creator as string | undefined,
      connectedUserIds,
      allMemberIds,
    };
  }, [room, allRoomsList, dbUsers, loginUser?.id, presenceTick]);

  useEffect(() => {
    if (!loginUser) return;
    if (prevTweetsRef.current.length === 0) {
      prevTweetsRef.current = tweets;
      return;
    }
    const myFollowing = dbUsers[loginUser.id]?.following ? Object.keys(dbUsers[loginUser.id].following) : [];
    tweets.forEach(t => {
      if (!prevTweetsRef.current.find(pt => pt.id === t.id)) {
        if (!t.isAnonymous && isUserBlocked(blockedUsersRef.current, t.u, loginUser.id)) return;
        if (myFollowing.includes(t.u) && t.u !== loginUser.id && canViewTweet(t, loginUser.id, dbUsers)) {
          setNotifications(prev => {
            const updated = [{ id: 'tweet_' + t.id, type: 'tweet', u: t.u, t: t.t, time: Date.now(), room: 'timeline' }, ...prev.slice(0, 19)];
            safeStorage.setItem('wasechat_notifications', JSON.stringify(updated));
            return updated;
          });
          if (t.time > appStartTimeRef.current - 5000) {
            showToast(`🔔 @${t.u} が新しい投稿をしました`);
          }
        }
      }
    });
    prevTweetsRef.current = tweets;
  }, [tweets, dbUsers, loginUser]);

  useEffect(() => {
    setProfileFollowTab('none');
  }, [profileTarget]);

  const resolveDmPeerId = (roomId?: string, myId?: string, participants?: string[]): string => {
    if (!roomId || !roomId.startsWith('dm_') || !myId) return '';
    if (Array.isArray(participants)) {
      const fromPart = participants.find((p) => typeof p === 'string' && p.length > 0 && p !== myId);
      if (fromPart) return fromPart;
    }
    if (dbUsers) {
      const fromUsers = Object.keys(dbUsers).find(
        (uid) => uid && uid !== myId && 'dm_' + [myId, uid].sort().join('_') === roomId
      );
      if (fromUsers) return fromUsers;
    }
    if (Array.isArray(allFriends)) {
      for (const f of allFriends) {
        const fId = f?.user === myId ? f?.friend : f?.friend === myId ? f?.user : '';
        if (fId && 'dm_' + [myId, fId].sort().join('_') === roomId) return fId;
      }
    }
    const body = roomId.slice(3);
    if (body.startsWith(myId + '_')) return body.slice(myId.length + 1);
    if (body.endsWith('_' + myId)) return body.slice(0, -(myId.length + 1));
    return '';
  };

  const webrtcCall = useWebRtcCall({
    enabled: webrtcCallsBetaEnabled,
    lowDataMode,
    activeRoomId: room,
    loginUser,
    currentFbUid,
    hasActiveFirebaseOwnership,
    dbUsers,
    blockedUsers,
    resolveDmPeerId,
    showToast,
  });

  const {
    currentRoomSafetyNumber,
    currentPeerTrust,
    markPeerSafetyVerified,
    clearPeerSafetyVerified,
    e2eeBackupImportInput,
    setE2eeBackupImportInput,
    e2eeVaultPassphrase,
    setE2eeVaultPassphrase,
    showE2eeVaultPass,
    setShowE2eeVaultPass,
    e2eeVaultBusy,
    isMandatoryE2eeModalOpen,
    setIsMandatoryE2eeModalOpen,
    currentRoomE2eeState,
    deriveAesKeyForRoom,
    decryptRoomTextWithCompat,
    handleSavePrivateRoomE2eeKey,
    handleCopyE2eeText,
    handleExportE2eeBackup,
    handleImportE2eeBackup,
    handleBackupKeyVaultToCloud,
    handleRestoreKeyVaultFromCloud,
    handleDeleteKeyVaultFromCloud,
    handleCheckCloudVaultStatus,
    getDisplayMessageText,
    getDisplayMessageImage,
  } = useE2eeSync({
    isDbReady,
    bootTier2Ready,
    loginUser,
    currentUser,
    hasActiveFirebaseOwnership,
    room,
    dbUsers,
    dbUsersRef,
    allMessages,
    resolveDmPeerId,
    showToast,
    myE2eeKeyPair,
    setMyE2eeKeyPair,
    myE2eeKeyPairHistoryRef,
    e2eeKeyHistoryVersion,
    setE2eeKeyHistoryVersion,
    privateRoomE2eeKeys,
    setPrivateRoomE2eeKeys,
    decryptedMessages,
    setDecryptedMessages,
    decryptedMessagesRef,
    e2eeCloudVault,
    setE2eeCloudVault,
    e2eeCloudVaultChecked,
    setE2eeCloudVaultChecked,
    e2eeAutoSyncStatus,
    setE2eeAutoSyncStatus,
    e2eePubSyncedRef,
  });

  const {
    hasActiveWebPushSubRef,
    notifiedMessageIdsRef,
    requestNotificationPermissionSafely,
    showOsNotificationSafely,
    subscribeToWebPush,
    triggerPushForMessage,
  } = usePushNotifications({
    isDbReady,
    bootTier2Ready,
    loginUser,
    isAdmin,
    hasActiveFirebaseOwnership,
    currentFbUid,
    dbUsers,
    dbUsersRef,
    allRoomsList,
    notifPermission,
    setNotifPermission,
    setRoom,
    setIsMobileSidebarOpen,
    showToast,
    resolveDmPeerId,
    decryptRoomTextWithCompat,
  });

  useSealedInbox({
    isDbReady,
    currentUserUid: currentUser?.uid,
    loginUserId: loginUser?.id,
    myE2eeKeyPair,
    myE2eeKeyPairRef,
    myE2eeKeyPairHistoryRef,
    e2eeKeyHistoryVersion,
    dbUsersRef,
    blockedUsersRef,
    setAllMessages,
    setDecryptedMessages,
  });

  const bots = useBots({
    isDbReady: isDbReady && botsBetaEnabled,
    currentUserUid: currentUser?.uid,
    loginUserId: loginUser?.id,
  });

  useFirestoreListeners({
    isDbReady,
    currentUser,
    loginUser,
    setLoginUser,
    isAdmin,
    room,
    lowDataMode,
    setLowDataMode,
    bootTier2Ready,
    setBootTier2Ready,
    initialLoadSettled,
    setInitialLoadSettled,
    measuredBootLatencyMs,
    setMeasuredBootLatencyMs,
    speedVerifyTrigger,
    setSpeedVerifyTrigger,
    hasActiveFirebaseOwnership,
    hybridKemReady,
    setHybridKemReady,
    timelineLimitBoost,
    dbUsers,
    dbUsersRef,
    blockedUsersRef,
    setDbUsers,
    setBanList,
    setActiveTimeouts,
    setPinnedTweetId,
    setRoom,
    showToast,
    myE2eeKeyPair,
    setMyE2eeKeyPair,
    myE2eeKeyPairRef,
    myE2eeKeyPairHistoryRef,
    e2eeKeyHistoryVersion,
    setE2eeKeyHistoryVersion,
    setPrivateRoomE2eeKeys,
    setDecryptedMessages,
    e2eePubSyncedRef,
    setE2eeCloudVault,
    setE2eeCloudVaultChecked,
    setE2eeAutoSyncStatus,
    setAllRoomsList,
    setPublicRooms,
    setThreadRooms,
    setStories,
    setAllReplies,
    setNewsList,
    policyTerms,
    setPolicyTerms,
    policyPrivacy,
    setPolicyPrivacy,
    setQaWorkspaceConfig,
    setMaintenanceConfig,
    activePolicyDoc,
    setTweets,
    setBlogs,
    setShopFrames,
    shopStickerPacks,
    setShopStickerPacks,
    setShopThemes,
    isStickerMenuOpen,
    isTweetStickerMenuOpen,
    isSettingsOpen,
    isTweetFormOpen,
    stickerReactTarget,
    creatorShowcaseId,
    setPublicCheers,
    setSpotlightBoosts,
    allMessages,
    setAllMessages,
    setAllFriends,
    polls,
    setPolls,
    coinGifts,
    setCoinGifts,
    fetchedEmbedIdsRef,
    rawBookmarksRef,
    rawBookmarksVersion,
    setRawBookmarksVersion,
    setBookmarks,
    setBookmarkLists,
    setInboxNotifications,
    prevInboxIdsRef,
    appStartTimeRef,
    focusedTweetId,
    setFocusedTweetId,
    joinedPrivateRooms,
    setReports,
    setBugs,
  });

  const isTypingEligibleRoom =
    room !== 'public_rooms' &&
    room !== 'thread_rooms' &&
    room !== 'private_rooms' &&
    (room === 'public' ||
      room === 'public_24h' ||
      room.startsWith('room_') ||
      (room.startsWith('pri_') && room !== 'private_rooms') ||
      room.startsWith('dm_') ||
      (!!publicRooms[room] && room !== 'public_rooms') ||
      (!!threadRooms[room] && room !== 'thread_rooms'));

  const blockedUserIdList = useMemo(
    () =>
      Object.entries(blockedUsers || {})
        .filter(([, v]) => Boolean(v))
        .map(([k]) => k),
    [blockedUsers]
  );

  const typingIndicator = useTypingIndicator({
    roomId: room,
    enabled: Boolean(isDbReady && loginUser?.id && isTypingEligibleRoom),
    firebaseUid: fb.auth.currentUser?.uid || currentUser?.uid || null,
    loginUser,
    isAnonymousPost,
    blockedUsers: blockedUserIdList,
    dbUsers,
  });

  const checkActiveTimeoutGuard = (): boolean => {
    if (!loginUser?.id) return false;
    const rec = activeTimeouts[loginUser.id];
    if (rec && isUserTimedOut(rec, Date.now())) {
      const remain = formatTimeoutRemaining(rec.mutedUntil, Date.now());
      showToast(`一時ミュート中のため発言できません（残り ${remain}）`);
      return true;
    }
    return false;
  };

  const beforeSignOutRef = useRef<(() => Promise<void> | void) | null>(null);

  const {
    checkBanStatus,
    handleGoogleSignIn,
    handleEmailAuthSubmit,
    handleRegisterPasskey,
    handleDeletePasskey,
    handlePasskeyLogin,
    handleConfirmLinkAccount,
    handleConfirmCreateNewWaseId,
    handleLinkCurrentAccountWithGoogle,
    handleLinkCurrentAccountWithEmail,
    handleLogout,
  } = useAuthHandlers({
    loginUser,
    setLoginUser,
    setCurrentUser,
    dbUsers,
    setDbUsers,
    banList,
    setPinnedTweetId,
    setUiError,
    setIsPending,
    showToast,
    emailInput,
    emailPassInput,
    isEmailRegister,
    pendingAuthUser,
    setPendingAuthUser,
    setTransferMode,
    setIsLinkModalOpen,
    transferIdInput,
    setTransferIdInput,
    newWaseIdInput,
    setNewWaseIdInput,
    passkeyAttachmentMode,
    setSavedPasskeys,
    settingsEmailInput,
    setSettingsEmailInput,
    setSettingsEmailPassInput,
    setSettingsLinkError,
    setSettingsLinkSuccess,
    setIsEnforcedLegacyLinkModalOpen,
    setBookmarks,
    setBookmarkLists,
    setBookmarkPickerTarget,
    setIsRoomBookmarksOpen,
    setRecentSavedBookmark,
    setInboxNotifications,
    setFocusedTweetId,
    setMentionContext,
    prevInboxIdsRef,
    onBeforeSignOut: () => beforeSignOutRef.current?.(),
    onClearSessionCache: () => {
      [
        'wase_all_messages',
        'wasechat_private_rooms',
        'wasechat_left_private_rooms',
        'wase_notified_msg_ids',
        'wasechat_notifications',
        'wase_deleted_docs',
        'wase_ban_list',
        'wase_public_rooms',
      ].forEach((k) => safeStorage.removeItem(k));
      setAllMessages([]);
      setDecryptedMessages({});
      setJoinedPrivateRooms([]);
      setLeftPrivateRooms([]);
      setAllRoomsList([]);
      setNotifications([]);
      setRoom('timeline');
    },
  });

  const sessionManager = useSessionManager({
    enabled: sessionMgmtBetaEnabled,
    isDbReady,
    currentUser,
    loginUser,
    hasActiveFirebaseOwnership,
    onRemoteRevoked: async (reasonToast) => {
      await handleLogout({ reasonToast, skipBeforeSignOut: true });
    },
    showToast,
  });

  useEffect(() => {
    beforeSignOutRef.current = sessionManager.cleanupCurrentSessionOnLogout;
  }, [sessionManager.cleanupCurrentSessionOnLogout]);

  const pendingInviteRoomRef = useRef<string>('');
  useEffect(() => {
    if (!loginUser?.id || typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const targetRoom = (params.get('room') || '').trim();
      const inviteRoom = (params.get('inviteRoom') || '').trim();
      let changed = false;
      if (inviteRoom && /^pri_[a-zA-Z0-9_\-]{1,120}$/.test(inviteRoom)) {
        pendingInviteRoomRef.current = inviteRoom;
        params.delete('inviteRoom');
        changed = true;
      } else if (targetRoom && /^[a-zA-Z0-9_\-]{1,128}$/.test(targetRoom)) {
        setRoom(targetRoom);
        setIsMobileSidebarOpen(false);
        params.delete('room');
        changed = true;
      }
      if (changed) {
        const nextSearch = params.toString();
        const nextUrl = window.location.pathname + (nextSearch ? `?${nextSearch}` : '') + window.location.hash;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {}
  }, [loginUser?.id]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data;
      if (payload && payload.type === 'OPEN_ROOM' && typeof payload.roomId === 'string') {
        const targetRoom = payload.roomId.trim();
        if (targetRoom && /^[a-zA-Z0-9_\-]{1,128}$/.test(targetRoom)) {
          setRoom(targetRoom);
          setIsMobileSidebarOpen(false);
          setNotificationsOpen(false);
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  useEffect(() => {
    if (!loginUser?.id || !Array.isArray(allRoomsList) || allRoomsList.length === 0) return;
    const myUid = fb.auth.currentUser?.uid || currentUser?.uid || '';
    const discoveredIds = allRoomsList
      .filter((r) => {
        if (!r || !r.isPrivate || !r.id || !String(r.id).startsWith('pri_')) return false;
        if (leftPrivateRooms.includes(r.id)) return false;
        const inMembers = Array.isArray(r.members) && r.members.includes(loginUser.id);
        const inUids = myUid && Array.isArray(r.memberUids) && r.memberUids.includes(myUid);
        const isCreator = r.creator === loginUser.id;
        return inMembers || inUids || isCreator;
      })
      .map((r) => r.id);

    if (discoveredIds.length === 0) return;
    setJoinedPrivateRooms((prev) => {
      const missing = discoveredIds.filter((id) => !prev.includes(id));
      if (missing.length === 0) return prev;
      const next = [...prev, ...missing];
      safeStorage.setItem('wasechat_private_rooms', JSON.stringify(next));
      return next;
    });
  }, [allRoomsList, loginUser?.id, currentUser?.uid, leftPrivateRooms]);

  useEffect(() => {
    if (!loginUser?.id) {
      setLocalMutedRooms({});
      return;
    }
    const remoteMuted = dbUsers?.[loginUser.id]?.mutedRooms;
    if (remoteMuted && typeof remoteMuted === 'object') {
      const cleaned = pruneExpiredMutedRooms(remoteMuted);
      setLocalMutedRooms(cleaned);
      safeStorage.setItem('wase_muted_rooms_' + loginUser.id, JSON.stringify(cleaned));
      return;
    }
    try {
      const saved = safeStorage.getItem('wase_muted_rooms_' + loginUser.id);
      if (saved) {
        setLocalMutedRooms(pruneExpiredMutedRooms(JSON.parse(saved)));
      }
    } catch {}
  }, [loginUser?.id, dbUsers?.[loginUser?.id]?.mutedRooms]);

  const effectiveMutedRooms = useMemo<MutedRoomsMap>(() => {
    const remoteMuted = loginUser?.id ? dbUsers?.[loginUser.id]?.mutedRooms : undefined;
    if (remoteMuted && typeof remoteMuted === 'object') {
      return remoteMuted;
    }
    return localMutedRooms;
  }, [loginUser?.id, dbUsers, localMutedRooms]);

  useEffect(() => {
    const hasTimedMute = Object.values(effectiveMutedRooms || {}).some(
      (v) => typeof v === 'number' && v > 0
    );
    if (!hasTimedMute && !isRoomSettingsOpen) return;
    setMuteClockTick(Date.now());
    const timer = window.setInterval(() => {
      setMuteClockTick(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, [effectiveMutedRooms, isRoomSettingsOpen]);

  const handleSetRoomMute = async (targetRoomId: string, durationMs: number) => {
    if (!loginUser?.id || !targetRoomId || isMuteSaving) return;
    setIsMuteSaving(true);
    try {
      const now = Date.now();
      const nextMuted = pruneExpiredMutedRooms(effectiveMutedRooms, now);
      nextMuted[targetRoomId] = durationMs === -1 ? -1 : now + durationMs;
      setLocalMutedRooms(nextMuted);
      setMuteClockTick(now);
      safeStorage.setItem('wase_muted_rooms_' + loginUser.id, JSON.stringify(nextMuted));
      setDbUsers((prev: any) =>
        prev?.[loginUser.id]
          ? { ...prev, [loginUser.id]: { ...prev[loginUser.id], mutedRooms: nextMuted } }
          : prev
      );
      if (isDbReady && hasActiveFirebaseOwnership) {
        await fb.setDoc(
          getDocRef('users_private', loginUser.id),
          { id: loginUser.id, mutedRooms: nextMuted, updatedAt: now },
          { merge: true }
        );
      }
      const label = formatMuteRemainingLabel(nextMuted[targetRoomId], now);
      showToast(`🔕 通知をミュートしました（${label}）`);
    } catch (e) {
      console.error('Failed to mute room:', e);
      showToast('⚠️ ミュート設定の保存に失敗しました');
    } finally {
      setIsMuteSaving(false);
    }
  };

  const handleUnmuteRoom = async (targetRoomId: string) => {
    if (!loginUser?.id || !targetRoomId || isMuteSaving) return;
    setIsMuteSaving(true);
    try {
      const now = Date.now();
      const nextMuted = pruneExpiredMutedRooms(effectiveMutedRooms, now);
      delete nextMuted[targetRoomId];
      setLocalMutedRooms(nextMuted);
      setMuteClockTick(now);
      safeStorage.setItem('wase_muted_rooms_' + loginUser.id, JSON.stringify(nextMuted));
      setDbUsers((prev: any) =>
        prev?.[loginUser.id]
          ? { ...prev, [loginUser.id]: { ...prev[loginUser.id], mutedRooms: nextMuted } }
          : prev
      );
      if (isDbReady && hasActiveFirebaseOwnership) {
        await fb.setDoc(
          getDocRef('users_private', loginUser.id),
          { id: loginUser.id, mutedRooms: nextMuted, updatedAt: now },
          { merge: true }
        );
      }
      showToast('🔔 通知ミュートを解除しました');
    } catch (e) {
      console.error('Failed to unmute room:', e);
      showToast('⚠️ ミュート解除の保存に失敗しました');
    } finally {
      setIsMuteSaving(false);
    }
  };

  useEffect(() => {
    if (!loginUser?.id) {
      setHiddenRooms({});
      setClearedRooms({});
      return;
    }
    try {
      const savedHidden = safeStorage.getItem('wase_hidden_rooms_' + loginUser.id);
      setHiddenRooms(savedHidden ? JSON.parse(savedHidden) : {});
    } catch {
      setHiddenRooms({});
    }
    try {
      const savedCleared = safeStorage.getItem('wase_cleared_rooms_' + loginUser.id);
      setClearedRooms(savedCleared ? JSON.parse(savedCleared) : {});
    } catch {
      setClearedRooms({});
    }
  }, [loginUser?.id]);

  const persistHiddenRooms = (next: Record<string, number>) => {
    setHiddenRooms(next);
    if (loginUser?.id) {
      try { safeStorage.setItem('wase_hidden_rooms_' + loginUser.id, JSON.stringify(next)); } catch {}
    }
  };

  const persistClearedRooms = (next: Record<string, number>) => {
    setClearedRooms(next);
    if (loginUser?.id) {
      try { safeStorage.setItem('wase_cleared_rooms_' + loginUser.id, JSON.stringify(next)); } catch {}
    }
  };

  const hiddenRoomSet = useMemo(() => {
    const set = new Set<string>();
    const hiddenKeys = Object.keys(hiddenRooms);
    if (hiddenKeys.length === 0) return set;
    const latestByRoom = new Map<string, number>();
    for (const m of allMessages) {
      if (!m || !m.roomId || deletedDocIdSet.has(m.id)) continue;
      const t = m.time || 0;
      if (t > (latestByRoom.get(m.roomId) || 0)) {
        latestByRoom.set(m.roomId, t);
      }
    }
    for (const rId of hiddenKeys) {
      const hiddenAt = hiddenRooms[rId];
      if (!hiddenAt) continue;
      if ((latestByRoom.get(rId) || 0) <= hiddenAt) {
        set.add(rId);
      }
    }
    return set;
  }, [hiddenRooms, allMessages, deletedDocIdSet]);

  const isRoomHiddenInList = useCallback((targetRoomId: string): boolean => {
    return hiddenRoomSet.has(targetRoomId);
  }, [hiddenRoomSet]);

  const handleHideRoom = (targetRoomId: string, displayName?: string) => {
    if (!loginUser?.id || !targetRoomId) return;
    const now = Date.now();
    const next = { ...hiddenRooms, [targetRoomId]: now };
    persistHiddenRooms(next);
    if (room === targetRoomId) {
      setRoom(targetRoomId.startsWith('pri_') ? 'private_rooms' : targetRoomId.startsWith('dm_') ? 'messages' : 'timeline');
    }
    const label = displayName || resolveRoomDisplayName(targetRoomId);
    showToast(`🙈 「${label}」を非表示にしました（履歴は残ります）`);
  };

  const handleUnhideRoom = (targetRoomId: string, displayName?: string) => {
    if (!loginUser?.id || !targetRoomId) return;
    const next = { ...hiddenRooms };
    delete next[targetRoomId];
    persistHiddenRooms(next);
    const label = displayName || resolveRoomDisplayName(targetRoomId);
    showToast(`👁️ 「${label}」を再表示しました`);
  };

  const handleDeleteChatLocal = (targetRoomId: string, displayName?: string) => {
    if (!loginUser?.id || !targetRoomId) return;
    const now = Date.now();
    const nextCleared = { ...clearedRooms, [targetRoomId]: now };
    const nextHidden = { ...hiddenRooms, [targetRoomId]: now };
    persistClearedRooms(nextCleared);
    persistHiddenRooms(nextHidden);
    setRoomLastRead((prev) => {
      const nextTs = Math.max(prev[targetRoomId] || 0, now);
      const updated = { ...prev, [targetRoomId]: nextTs };
      try {
        safeStorage.setItem(`wase_room_last_read_${loginUser.id}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
    void persistRoomLastReadToDb(targetRoomId, now, true);
    if (room === targetRoomId) {
      setRoom(targetRoomId.startsWith('pri_') ? 'private_rooms' : targetRoomId.startsWith('dm_') ? 'messages' : 'timeline');
    }
    const label = displayName || resolveRoomDisplayName(targetRoomId);
    showToast(`🗑️ 「${label}」のトークを自分側から削除しました（相手側には残ります）`);
  };

  useEffect(() => {
    if (!loginUser?.id) {
      seenMessageIdsRef.current = null;
      return;
    }
    if (seenMessageIdsRef.current === null) {
      seenMessageIdsRef.current = new Set(allMessages.map((m) => m?.id).filter(Boolean));
      prevMessagesRef.current = allMessages;
      return;
    }

    const newlyArrived = allMessages.filter((m) => m && m.id && !seenMessageIdsRef.current!.has(m.id));
    if (newlyArrived.length === 0) {
      prevMessagesRef.current = allMessages;
      return;
    }

    newlyArrived.forEach((m) => {
      seenMessageIdsRef.current!.add(m.id);
      if (seenMessageIdsRef.current!.size > 1500) {
        seenMessageIdsRef.current = new Set(Array.from(seenMessageIdsRef.current!).slice(-1000));
      }
      if (m.u === loginUser.id) return;
      if (notifiedMessageIdsRef.current.has(m.id)) return;
      const isFreshMessage = typeof m.time === 'number' && m.time > appStartTimeRef.current - 5000;
      if (!isFreshMessage) return;

      if (isRoomMutedForUser(effectiveMutedRooms, m.roomId)) return;
      if (!m.isAnonymous && isUserBlocked(blockedUsersRef.current, m.u, loginUser.id)) return;
      const dmPeerForNotif =
        typeof m.roomId === 'string' && m.roomId.startsWith('dm_')
          ? resolveDmPeerId(m.roomId, loginUser.id, m.participants)
          : '';
      if (dmPeerForNotif && isUserBlocked(blockedUsersRef.current, dmPeerForNotif, loginUser.id)) return;

      const isDM =
        typeof m.roomId === 'string' &&
        m.roomId.startsWith('dm_') &&
        Boolean(dmPeerForNotif);
      const isPrivateJoined =
        typeof m.roomId === 'string' &&
        m.roomId.startsWith('pri_') &&
        joinedPrivateRooms.includes(m.roomId);
      const isMentioned = Boolean(m.t && m.t.includes('@' + loginUser.id));

      if (isDM || isPrivateJoined || isMentioned) {
        notifiedMessageIdsRef.current.add(m.id);
        try {
          const recentIds = Array.from(notifiedMessageIdsRef.current).slice(-80);
          notifiedMessageIdsRef.current = new Set(recentIds);
          safeStorage.setItem('wase_notified_msg_ids', JSON.stringify(recentIds));
        } catch {}

        const priRoom = isPrivateJoined ? allRoomsList.find((r) => r.id === m.roomId) : null;
        const label = isDM ? 'DM' : isPrivateJoined ? (priRoom?.name || 'プライベート') : 'メンション';
        const senderDisplay = m.isAnonymous ? '匿名' : `@${m.u}`;

        (async () => {
          let resolvedText = String(m.t || '');
          if (isE2eeText(resolvedText)) {
            const decRes = await decryptRoomTextWithCompat(m.roomId, resolvedText, m.participants);
            if (decRes.text !== null) resolvedText = decRes.text;
          }
          const bodyText = m.isSticker
            ? 'スタンプを送信しました 🎨'
            : (resolvedText && !isE2eeText(resolvedText) ? resolvedText : '画像を送信しました 📷');

          setNotifications((prev) => {
            const updated = [
              { id: 'msg_' + m.id, type: 'message', u: m.u, t: bodyText, time: Date.now(), room: m.roomId, label },
              ...prev.filter((x) => x.id !== 'msg_' + m.id).slice(0, 19)
            ];
            safeStorage.setItem('wasechat_notifications', JSON.stringify(updated));
            return updated;
          });

          const isAppVisible =
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible';

          if (!isAppVisible && !hasActiveWebPushSubRef.current) {
            const osTitle = isDM
              ? `💬 ${senderDisplay} (DM)`
              : isPrivateJoined
              ? `🔒 ${label} (${senderDisplay})`
              : `🔔 ${senderDisplay} からのメンション`;
            showOsNotificationSafely(osTitle, bodyText, 'msg_' + m.id, { roomId: m.roomId });
          }
        })();
      }
    });

    prevMessagesRef.current = allMessages;
  }, [allMessages, loginUser?.id, joinedPrivateRooms, allRoomsList, dbUsers, allFriends, effectiveMutedRooms, room]);

  useEffect(() => {
    if (!room || !loginUser?.id || !isSyncableChatRoom(room)) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const nextTs = Math.max(Date.now(), latestActiveRoomMsgTime || 0);
    setRoomLastRead((prev) => {
      const cur = prev[room] || 0;
      if (cur >= nextTs || (cur > 0 && nextTs - cur < 800)) return prev;
      const next = { ...prev, [room]: nextTs };
      safeStorage.setItem(`wase_room_last_read_${loginUser.id}`, JSON.stringify(next));
      return next;
    });
  }, [room, allMessages.length, latestActiveRoomMsgTime, loginUser?.id]);

  useEffect(() => {
    const bg = activeCustomTheme 
      ? (theme === 'dark' ? activeCustomTheme.themeConfig.bgDark : activeCustomTheme.themeConfig.bgLight)
      : (theme === 'dark' ? '#080c14' : '#f1f5f9');
    document.body.style.backgroundColor = bg;
    document.documentElement.style.backgroundColor = bg;
    const rootEl = document.getElementById('root');
    if (rootEl) rootEl.style.backgroundColor = bg;
    if (theme === 'dark') document.documentElement.classList.add('dark'); else document.documentElement.classList.remove('dark');
  }, [theme, activeCustomTheme]);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    const initAndAuth = async () => {
      try {
        fb.getGoogleRedirectResult?.().catch(() => null);

        if (typeof (fb.auth as any)?.authStateReady === 'function') {
          await (fb.auth as any).authStateReady().catch(() => {});
        }

        unsub = fb.onAuth(fb.auth, async (user) => {
          setAuthStateSettled(true);
          if (user) { 
            setCurrentUser(user); 
            setFirebaseStatus("ready"); 
            setIsDbReady(true); 
            console.log(`Wasechat ${getAppVersionLabel()} - PWA Ready`);

            if (!user.isAnonymous) {
              try {
                let uSnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
                if (!uSnap || uSnap.empty) {
                  try {
                    uSnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
                  } catch(e) {}
                }
                if (uSnap && !uSnap.empty) {
                  const uData: any = { id: uSnap.docs[0].id, ...uSnap.docs[0].data() };
                  if (user.displayName && uData.name === user.displayName && uData.name !== uData.id) {
                    uData.name = uData.id;
                    fb.upd(getDocRef('users', uData.id), { name: uData.id }).catch(() => {});
                  }
                  delete uData.pass;
                  delete uData.secretQuestion;
                  delete uData.secretAnswer;
                  delete uData.masterKey;
                  setLoginUser((prev: any) => prev || uData);
                  if (uData.pinnedTweet) setPinnedTweetId(uData.pinnedTweet);
                } else {
                  let restoredDoc: any = null;
                  const localId = safeStorage.getItem('wase_linked_account_' + user.uid);
                  if (localId) {
                    const d = await fb.getDoc(getDocRef('users', localId)).catch(() => null);
                    if (d && d.exists()) {
                      const dData: any = d.data() || {};
                      const known = [dData.authUid, ...(Array.isArray(dData.authUids) ? dData.authUids : [])];
                      if (known.includes(user.uid)) {
                        restoredDoc = d;
                      }
                    }
                  }
                  if (!restoredDoc && user.email && user.emailVerified) {
                    try {
                      const idToken = await user.getIdToken();
                      const resp = await fetch('/api/account/link-sync', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${idToken}`,
                        },
                        body: JSON.stringify({ mode: 'email_sync' }),
                      });
                      const contentType = String(resp.headers.get('content-type') || '');
                      if (resp.ok && contentType.includes('application/json')) {
                        const syncData = await resp.json().catch(() => ({}));
                        if (syncData?.linked && syncData?.userId) {
                          const d = await fb.getDoc(getDocRef('users', syncData.userId)).catch(() => null);
                          if (d && d.exists()) restoredDoc = d;
                        }
                      }
                    } catch {}
                  }
                  if (restoredDoc) {
                    const uData: any = { id: restoredDoc.id, ...restoredDoc.data() };
                    if (user.displayName && uData.name === user.displayName && uData.name !== uData.id) {
                      uData.name = uData.id;
                      fb.upd(getDocRef('users', uData.id), { name: uData.id }).catch(() => {});
                    }
                    delete uData.pass;
                    delete uData.secretQuestion;
                    delete uData.secretAnswer;
                    delete uData.masterKey;
                    setLoginUser((prev: any) => prev || uData);
                    if (uData.pinnedTweet) setPinnedTweetId(uData.pinnedTweet);
                  }
                }
              } catch(fetchErr) {
                console.warn("Auto profile restore error:", fetchErr);
              }
            }
          } 
          else { 
            setCurrentUser(null);
            setFirebaseStatus("ready");
            let cachedUser: any = null;
            try {
              const rawCached = safeStorage.getItem('wase_login_user');
              if (rawCached) {
                const res = unsealLocalJson(rawCached);
                if (res.valid && res.data && typeof res.data === 'object') {
                  cachedUser = res.data;
                }
              }
            } catch {}
            const isLinkedAccount = Boolean(
              cachedUser &&
                (cachedUser.authProvider === 'google' ||
                  cachedUser.authProvider === 'password' ||
                  cachedUser.authProvider === 'passkey' ||
                  cachedUser.authUid ||
                  (Array.isArray(cachedUser.authUids) && cachedUser.authUids.length > 0))
            );
            if (cachedUser && !isLinkedAccount) {
              try {
                await fb.signAnon(fb.auth);
              } catch (anonErr: any) {
                console.warn("Anonymous auth skipped/failed:", anonErr?.code || anonErr?.message || anonErr);
              }
            }
          }
        });
      } catch (e:any) { setFirebaseStatus("error"); setFirebaseError(e.message); }
    };
    initAndAuth();

    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target && target.tagName === 'IMG') {
        e.preventDefault();
      }
    };
    document.addEventListener('contextmenu', handleContextMenu);

    return () => {
      if (unsub) unsub();
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, []);

  useEffect(() => {
    if (!authStateSettled || !loginUser?.id || currentUser || fb.auth.currentUser) return;
    const isLinkedAccount = Boolean(
      loginUser.authProvider === 'google' ||
        loginUser.authProvider === 'password' ||
        loginUser.authProvider === 'passkey' ||
        loginUser.authUid ||
        (Array.isArray(loginUser.authUids) && loginUser.authUids.length > 0)
    );
    if (isLinkedAccount) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled || fb.auth.currentUser) return;
      try {
        await fb.signAnon(fb.auth);
      } catch (anonErr: any) {
        console.warn("Session Firebase auth bridge failed:", anonErr?.code || anonErr?.message || anonErr);
      }
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authStateSettled, loginUser, currentUser]);

  useEffect(() => {
    if (isSettingsOpen) {
      setSettingsLinkError('');
      setSettingsLinkSuccess('');
      if (!settingsEmailInput && (loginUser?.email || currentUser?.email)) {
        setSettingsEmailInput(loginUser?.email || currentUser?.email || '');
      }
    }
  }, [isSettingsOpen]);

  useEffect(() => {
    const uid = loginUser?.id;
    if (!uid) {
      setBlogDrafts([]);
      setEditingDraftId(null);
      setHasAutosaveDraft(false);
      setScheduledPosts([]);
      return;
    }
    setBlogDrafts(loadBlogDrafts(uid));
    setHasAutosaveDraft(Boolean(loadBlogAutosave(uid)));
    setScheduledPosts(loadScheduledPosts(uid));
  }, [loginUser?.id]);

  useEffect(() => {
    if (!loginUser?.id || room !== 'blog_write') return;
    saveBlogAutosave(loginUser.id, {
      title: blogTitleInput,
      listName: blogListInput,
      content: blogContentInput,
    });
    const hasAnyText = Boolean(blogTitleInput.trim() || blogContentInput.trim() || blogListInput.trim());
    setHasAutosaveDraft(hasAnyText);
  }, [loginUser?.id, room, blogTitleInput, blogListInput, blogContentInput]);

  const removeMatchingDraft = (draftId?: string | null) => {
    if (!loginUser?.id) return;
    if (draftId) {
      setBlogDrafts((prev) => {
        const next = prev.filter((d) => d.id !== draftId);
        saveBlogDrafts(loginUser.id, next);
        return next;
      });
    }
    if (draftId && editingDraftId === draftId) {
      setEditingDraftId(null);
    }
    clearBlogAutosave(loginUser.id);
    setHasAutosaveDraft(false);
  };

  const publishBlogRecord = async (params: {
    title: string;
    listName?: string;
    content: string;
    draftId?: string;
    frameId?: string | null;
    challengeTag?: string | null;
    isCollaborative?: boolean;
    collaborators?: string[];
  }) => {
    if (!loginUser?.id) throw new Error('ログインが必要です');
    const blogKey = await deriveSharedScopeAesKey('blogs');
    const encTitle = await encryptTextWithinLimit(blogKey, params.title, 'blogs', 120);
    const encContent = await encryptTextWithinLimit(blogKey, params.content, 'blogs', 30000);
    const allowCollab = collaborativeBlogBetaEnabled && Boolean(params.isCollaborative);
    const normalizedCollabs = allowCollab
      ? normalizeCollaboratorIds(params.collaborators, loginUser.id)
      : [];
    const collabUids = allowCollab && normalizedCollabs.length > 0
      ? resolveCollaboratorUids(normalizedCollabs, dbUsers)
      : [];
    const createdRef = await fb.addDoc(getColRef('blogs'), {
      title: encTitle.value,
      content: encContent.value,
      listName: (params.listName || '').trim() || null,
      likes: {},
      comments: [],
      time: Date.now(),
      u: loginUser.id,
      ...(params.frameId ? { frameId: params.frameId.slice(0, 64) } : {}),
      ...(params.challengeTag ? { challengeTag: params.challengeTag.slice(0, 48) } : {}),
      ...(allowCollab
        ? {
            isCollaborative: true,
            collaborators: normalizedCollabs,
            collaboratorUids: collabUids,
          }
        : {}),
    });
    setSessionMissionProgress((p) => ({ ...p, blogged: true }));
    removeMatchingDraft(params.draftId || null);
    return String(createdRef?.id || '');
  };

  const publishTweetRecord = async (params: {
    text: string;
    img?: string | null;
    visibility: TimelineVisibility;
    isAnonymous: boolean;
    frameId?: string | null;
    challengeTag?: string | null;
  }) => {
    if (!loginUser?.id) throw new Error('ログインが必要です');
    const tweetId = generateSecureId('tweet');
    const resolvedVisibility: TimelineVisibility = params.isAnonymous ? 'public' : params.visibility;
    const newTweet: any = {
      id: tweetId,
      u: loginUser.id,
      t: params.text,
      time: Date.now(),
      isAnonymous: params.isAnonymous,
      visibility: resolvedVisibility,
      ...(params.frameId ? { frameId: params.frameId.slice(0, 64) } : {}),
      ...(params.challengeTag ? { challengeTag: params.challengeTag.slice(0, 48) } : {}),
    };
    if (params.img) {
      const safeImg = sanitizeImageSrc(params.img);
      if (safeImg) newTweet.img = safeImg;
    }
    const tlKey = await deriveSharedScopeAesKey('timeline');
    const encTweetText = await encryptTextWithinLimit(tlKey, params.text, 'timeline', 200);
    const encTweetImg = newTweet.img
      ? await encryptImageWithinLimit(tlKey, newTweet.img, 'timeline', 100000)
      : { value: null, encrypted: false };
    const tweetDocToSave: any = {
      ...newTweet,
      t: encTweetText.value,
    };
    if (encTweetImg.value) {
      tweetDocToSave.img = encTweetImg.value;
    }
    await fb.setDoc(getDocRef('timeline', newTweet.id), tweetDocToSave);
    setSessionMissionProgress((p) => ({ ...p, tweeted: true }));
    setTweets((prev) => {
      const next = prev.some((t) => t.id === newTweet.id) ? prev : [newTweet, ...prev];
      persistListLight('wase_tweets', next, 30, safeStorage);
      return next;
    });
    const mentionedIds = extractMentionUserIds(params.text).filter((targetId) =>
      canViewByVisibility(resolvedVisibility, loginUser.id, targetId, dbUsers)
    );
    if (mentionedIds.length > 0) {
      dispatchInboxNotifications({
        recipientIds: mentionedIds,
        type: 'mention_tweet',
        sourceId: newTweet.id,
        excerpt: formatSpoilerPreview(params.text, t('spoiler.previewLabel')),
        isAnonymous: params.isAnonymous,
      });
    }
  };

  const isE2eeRequiredRoom = (targetRoomId: string): boolean => {
    if (!targetRoomId) return false;
    if (targetRoomId.startsWith('dm_')) return true;
    if (targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms') {
      return Boolean(privateRoomE2eeKeys[targetRoomId]?.trim());
    }
    return false;
  };

  const sendSealedDmEnvelope = async (params: {
    roomId: string;
    msgId: string;
    text: string;
    img?: string | null;
    isSticker?: boolean;
    viewOnce?: boolean;
    dmMeta?: Record<string, any>;
    time?: number;
  }): Promise<any> => {
    if (!loginUser?.id) throw new Error('ログインが必要です');
    const dmMeta = params.dmMeta || (await resolveDmParticipantsAsync(params.roomId));
    const myUidSet = new Set<string>(
      [
        currentUser?.uid,
        (loginUser as any)?.authUid,
        ...((Array.isArray((loginUser as any)?.authUids) ? (loginUser as any).authUids : []) as string[]),
      ].filter(Boolean)
    );
    const dmUids = Array.isArray((dmMeta as any)?.participantUids) ? ((dmMeta as any).participantUids as string[]) : [];
    const peerId = resolveDmPeerId(params.roomId, loginUser.id);
    const peerUid = dmUids.find((u) => u && !myUidSet.has(u)) || '';
    const peerRec = peerId ? dbUsersRef.current?.[peerId] : null;
    const peerPubB64 = extractUserE2eePubKey(peerRec);
    const senderKp = myE2eeKeyPairRef.current || myE2eeKeyPair;
    if (!peerId || !peerUid || !peerPubB64 || !senderKp?.privJwk) {
      throw new Error(t('chat.sealedNoPeerKey'));
    }

    let sealedImg = params.img ? sanitizeImageSrc(params.img) || null : null;
    if (sealedImg && sealedImg.length > 90000) {
      try {
        sealedImg = await compressImage(sealedImg, true);
      } catch {}
    }
    const sendTime = params.time || Date.now();
    const envelope = await sealSenderEnvelope({
      senderId: loginUser.id,
      recipientId: peerId,
      dmRoomId: params.roomId,
      msgId: params.msgId,
      time: sendTime,
      text: params.text,
      img: sealedImg,
      isSticker: Boolean(params.isSticker),
      viewOnce: Boolean(params.viewOnce),
      senderKeyPair: senderKp,
      recipientPubB64: peerPubB64,
    });
    await sendSealedEnvelopeToRelay({ recipientUid: peerUid, envelope });

    const localMsg: any = {
      id: params.msgId,
      roomId: params.roomId,
      u: loginUser.id,
      t: params.text,
      time: sendTime,
      isAnonymous: false,
      sealed: true,
      ...(params.isSticker ? { isSticker: true } : {}),
      ...(sealedImg ? { img: sealedImg } : {}),
      ...(params.viewOnce ? { viewOnce: true, viewOnceOpenedBy: {} } : {}),
    };
    setAllMessages((prev) => {
      if (prev.some((m) => m && m.id === localMsg.id)) return prev;
      const next = [...prev, localMsg];
      if (!localMsg.viewOnce) persistMessagesLight(next, safeStorage);
      return next;
    });
    setDecryptedMessages((prev) => ({
      ...prev,
      [params.msgId]: { t: params.text || undefined, img: sealedImg || undefined, failed: false },
    }));
    return localMsg;
  };

  const publishMessageRecord = async (params: {
    roomId: string;
    text: string;
    img?: string | null;
    isAnonymous: boolean;
  }) => {
    if (!loginUser?.id) throw new Error('ログインが必要です');
    const targetRoomId = params.roomId;
    const plainTextToSave = sanitizeMessageText((params.text || '').trim()).slice(0, 1000);
    const plainImageToSave = params.img ? sanitizeImageSrc(params.img) || null : null;
    if (!plainTextToSave && !plainImageToSave) return;

    const msgId = generateSecureId('msg');
    const dmMeta = await resolveDmParticipantsAsync(targetRoomId);
    if (sealedSenderBetaEnabled && targetRoomId.startsWith('dm_')) {
      await sendSealedDmEnvelope({
        roomId: targetRoomId,
        msgId,
        text: plainTextToSave,
        img: plainImageToSave,
        dmMeta,
      });
      return;
    }
    const requiresE2ee = isE2eeRequiredRoom(targetRoomId);
    const isConfidentialRoom =
      targetRoomId.startsWith('dm_') || (targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms');

    let finalText = plainTextToSave;
    let finalImage: string | null = plainImageToSave;
    let didEncrypt = false;
    const aesKey = await deriveAesKeyForRoom(
      targetRoomId,
      Array.isArray((dmMeta as any)?.participants) ? ((dmMeta as any).participants as string[]) : undefined
    );
    if (requiresE2ee && !aesKey) {
      throw new Error('E2EE暗号鍵が準備されていないため、非公開チャットへは送信できません');
    }
    if (aesKey) {
      if (plainTextToSave) {
        const encRes = await encryptTextWithinLimit(aesKey, plainTextToSave, targetRoomId, 1000, {
          failClosed: requiresE2ee,
        });
        if (requiresE2ee && !encRes.encrypted) {
          throw new Error('本文のE2EE暗号化に失敗したため送信を中止しました');
        }
        finalText = encRes.value;
        didEncrypt = didEncrypt || encRes.encrypted;
      }
      if (plainImageToSave) {
        let candidateImg = plainImageToSave;
        let encRes = await encryptImageWithinLimit(aesKey, candidateImg, targetRoomId, 100000, {
          failClosed: requiresE2ee,
        });
        if (!encRes.value) {
          candidateImg = await compressImage(plainImageToSave, true);
          encRes = await encryptImageWithinLimit(aesKey, candidateImg, targetRoomId, 100000, {
            failClosed: requiresE2ee,
          });
        }
        if (requiresE2ee && (!encRes.encrypted || !encRes.value)) {
          throw new Error('画像のE2EE暗号化に失敗したため送信を中止しました');
        }
        if (encRes.value) {
          finalImage = encRes.value;
          didEncrypt = didEncrypt || encRes.encrypted;
        } else {
          finalImage = null;
        }
      }
    }

    const msgDoc: any = {
      id: msgId,
      roomId: targetRoomId,
      u: loginUser.id,
      t: finalText,
      time: Date.now(),
      isAnonymous: params.isAnonymous,
      ...dmMeta,
    };
    if (finalImage) {
      msgDoc.img = finalImage;
    }

    if (didEncrypt) {
      setDecryptedMessages((prev) => ({
        ...prev,
        [msgId]: {
          t: isE2eeText(finalText) ? plainTextToSave : undefined,
          img: isE2eeImage(finalImage) ? plainImageToSave || undefined : undefined,
          failed: false,
        },
      }));
    }

    await fb.setDoc(getDocRef('messages', msgDoc.id), msgDoc);
    setAllMessages((prev) => {
      const next = prev.some((m) => m.id === msgDoc.id) ? prev : [...prev, msgDoc];
      persistMessagesLight(next, safeStorage);
      return next;
    });
    const spoilerSafePreview = formatSpoilerPreview(plainTextToSave, t('spoiler.previewLabel'));
    triggerPushForMessage(msgDoc, isConfidentialRoom ? undefined : spoilerSafePreview);
    const mentionedIds = extractMentionUserIds(plainTextToSave);
    if (mentionedIds.length > 0) {
      const allowedRecipients = mentionedIds.filter((targetId) => {
        if (targetRoomId.startsWith('dm_')) {
          const participants =
            'participants' in dmMeta && Array.isArray(dmMeta.participants) ? dmMeta.participants : [];
          return participants.includes(targetId);
        }
        if (targetRoomId.startsWith('pri_')) {
          const priRoom = allRoomsList.find((r) => r.id === targetRoomId);
          if (priRoom && Array.isArray(priRoom.members) && priRoom.members.length > 0) {
            return priRoom.members.includes(targetId);
          }
        }
        return true;
      });
      if (allowedRecipients.length > 0) {
        dispatchInboxNotifications({
          recipientIds: allowedRecipients,
          type: 'mention_message',
          sourceId: msgDoc.id,
          roomId: targetRoomId,
          roomName: resolveRoomDisplayName(targetRoomId),
          excerpt: isConfidentialRoom ? '🔒 新着の非公開メッセージ' : spoilerSafePreview,
          isAnonymous: params.isAnonymous,
        });
      }
    }
  };

  const executeScheduledItem = async (item: ScheduledPostItem) => {
    if (!loginUser?.id || dispatchingScheduleIdsRef.current.has(item.id)) return;
    dispatchingScheduleIdsRef.current.add(item.id);

    setScheduledPosts((prev) => {
      const next = prev.map((it) => (it.id === item.id ? { ...it, status: 'sending' as const, errorMsg: undefined } : it));
      saveScheduledPosts(loginUser.id, next);
      return next;
    });

    try {
      if (item.kind === 'blog') {
        await publishBlogRecord({
          title: item.title,
          listName: item.listName,
          content: item.content,
          draftId: item.draftId,
          isCollaborative: item.isCollaborative,
          collaborators: item.collaborators,
        });
      } else if (item.kind === 'tweet') {
        await publishTweetRecord({
          text: item.text,
          img: item.img,
          visibility: item.visibility,
          isAnonymous: item.isAnonymous,
        });
      } else {
        await publishMessageRecord({
          roomId: item.roomId,
          text: item.text,
          img: item.img,
          isAnonymous: item.isAnonymous,
        });
      }

      setScheduledPosts((prev) => {
        const next = prev.filter((it) => it.id !== item.id);
        saveScheduledPosts(loginUser.id, next);
        return next;
      });
      const kindLabel =
        item.kind === 'blog'
          ? 'ブログ'
          : item.kind === 'tweet'
          ? 'タイムライン投稿'
          : `${item.roomLabel || 'トーク'}へのメッセージ`;
      showToast(`⏰ 予約していた${kindLabel}を送信しました！`);
    } catch (err: any) {
      setScheduledPosts((prev) => {
        const next = prev.map((it) =>
          it.id === item.id
            ? { ...it, status: 'failed' as const, errorMsg: err?.message || '送信に失敗しました' }
            : it
        );
        saveScheduledPosts(loginUser.id, next);
        return next;
      });
    } finally {
      dispatchingScheduleIdsRef.current.delete(item.id);
    }
  };

  const executeScheduledItemRef = useRef(executeScheduledItem);
  executeScheduledItemRef.current = executeScheduledItem;

  useEffect(() => {
    if (!isDbReady || !currentUser || !loginUser?.id || !bootTier2Ready) return;
    const pendingItems = scheduledPosts.filter((it) => it.status === 'pending');
    if (pendingItems.length === 0) return;

    const flushDue = () => {
      const now = Date.now();
      const due = pendingItems.filter((it) => it.scheduledAt <= now + 1500);
      due.forEach((it) => {
        void executeScheduledItemRef.current(it);
      });
      return due.length;
    };

    const firedCount = flushDue();
    const upcoming = pendingItems.filter((it) => it.scheduledAt > Date.now() + 1500);
    if (firedCount > 0 && upcoming.length === 0) return;

    const nextAt = upcoming.reduce((min, it) => Math.min(min, it.scheduledAt), Infinity);
    const delay = Number.isFinite(nextAt)
      ? Math.max(1000, Math.min(nextAt - Date.now() + 200, 2147483647))
      : null;

    const timer = delay !== null ? setTimeout(() => { flushDue(); }, delay) : null;
    const onResume = () => {
      if (document.visibilityState !== 'hidden') flushDue();
    };
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [isDbReady, currentUser?.uid, loginUser?.id, bootTier2Ready, scheduledPosts]);

  useEffect(() => {
    if (!loginUser?.id) {
      setBlogNotifyRoomId('');
      return;
    }
    try {
      const saved = safeStorage.getItem(`wase_blog_notify_room:${loginUser.id}`);
      setBlogNotifyRoomId(typeof saved === 'string' ? saved : '');
    } catch {
      setBlogNotifyRoomId('');
    }
  }, [loginUser?.id]);

  const handleSetBlogNotifyRoomId = useCallback(
    (nextRoomId: string) => {
      setBlogNotifyRoomId(nextRoomId);
      if (!loginUser?.id) return;
      try {
        if (nextRoomId) {
          safeStorage.setItem(`wase_blog_notify_room:${loginUser.id}`, nextRoomId);
        } else {
          safeStorage.removeItem(`wase_blog_notify_room:${loginUser.id}`);
        }
      } catch {}
    },
    [loginUser?.id]
  );

  const notifyRoomOfBlog = async (params: {
    targetRoomId: string;
    blogId: string;
    action: BlogWebhookAction;
    title: string;
    content: string;
    listName?: string | null;
    authorId: string;
    collaborators?: string[];
  }) => {
    const targetRoomId = params.targetRoomId.trim();
    if (!targetRoomId || !params.blogId) return false;
    const cardText = formatBlogWebhookCardMessage({
      id: params.blogId,
      action: params.action,
      title: params.title,
      author: params.authorId,
      coauthors: params.collaborators || [],
      category: params.listName || undefined,
      content: params.content,
      ts: Date.now(),
    });
    await publishMessageRecord({
      roomId: targetRoomId,
      text: cardText,
      isAnonymous: false,
    });
    return true;
  };

  const handleOpenBlogFromCard = async (blogId: string) => {
    if (!blogId) return;
    const existing = blogs.find((b) => b?.id === blogId);
    if (existing) {
      setSelectedBlog(existing);
      setRoom('blog_view');
      return;
    }
    try {
      const snap = await fb.getDoc(getDocRef('blogs', blogId));
      if (!snap.exists()) {
        showToast('記事が見つかりませんでした（削除された可能性があります）');
        return;
      }
      const data: any = { id: snap.id, ...(snap.data() || {}) };
      const blogKey = await deriveSharedScopeAesKey('blogs');
      const decTitle = isE2eeText(data.title)
        ? (await decryptE2eeText(blogKey, data.title, 'blogs')) || data.title
        : data.title;
      const decContent = isE2eeText(data.content)
        ? (await decryptE2eeText(blogKey, data.content, 'blogs')) || data.content
        : data.content;
      setSelectedBlog({ ...data, title: decTitle, content: decContent });
      setRoom('blog_view');
    } catch {
      showToast('記事の読み込みに失敗しました');
    }
  };

  const handledBlogQueryRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isDbReady || !loginUser?.id || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const blogIdParam = params.get('blog')?.trim();
    if (!blogIdParam || handledBlogQueryRef.current === blogIdParam) return;
    handledBlogQueryRef.current = blogIdParam;
    void handleOpenBlogFromCard(blogIdParam);
  }, [isDbReady, loginUser?.id, blogs.length]);

  const handledProfileQueryRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isDbReady || !loginUser?.id || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const profileIdParam = params.get('profile')?.trim().replace(/^@+/, '');
    if (!profileIdParam || !/^[a-zA-Z0-9_.-]{1,40}$/.test(profileIdParam)) return;
    if (handledProfileQueryRef.current === profileIdParam) return;
    handledProfileQueryRef.current = profileIdParam;
    setProfileTarget(profileIdParam);
  }, [isDbReady, loginUser?.id]);

  const handleSendSubThreadReply = async (rootMsg: any, text: string) => {
    if (checkActiveTimeoutGuard()) return;
    const trimmed = text.trim();
    if (!rootMsg?.id || !trimmed) return;
    const targetRoomId = rootMsg.roomId || room;
    await publishMessageRecord({
      roomId: targetRoomId,
      text: formatSubThreadMessage(rootMsg.id, trimmed),
      isAnonymous: false,
    });
  };

  const handleBlogSubmit = async (bypassPolicyWarning: unknown = false) => {
    if (checkActiveTimeoutGuard()) return;
    const skipPolicyWarn = bypassPolicyWarning === true;
    if (!blogTitleInput.trim() || !blogContentInput.trim()) {
      showToast("タイトルと内容を入力してください");
      return;
    }
    if (blogContentInput.length > 30000) {
      showToast("内容は30,000文字以内で入力してください");
      return;
    }
    if (
      !guardPolicyViolation(
        `${blogTitleInput}\n${blogContentInput}`,
        { context: 'blog', targetLabel: 'ブログ記事', bypassWarning: skipPolicyWarn },
        () => { void handleBlogSubmit(true); }
      )
    ) {
      return;
    }
    const pendingTitle = blogTitleInput;
    const pendingContent = blogContentInput;
    const pendingList = blogListInput;
    const pendingCollabs = collaborativeBlogBetaEnabled && blogIsCollaborative ? blogCollaborators : [];
    const pendingNotifyRoom = blogNotifyRoomId;
    try {
      const createdBlogId = await publishBlogRecord({
        title: pendingTitle,
        listName: pendingList,
        content: pendingContent,
        draftId: editingDraftId || undefined,
        frameId: activeBlogFrameId,
        challengeTag: blogChallengeTag,
        isCollaborative: collaborativeBlogBetaEnabled && blogIsCollaborative,
        collaborators: collaborativeBlogBetaEnabled ? blogCollaborators : [],
      });
      setBlogTitleInput('');
      setBlogContentInput('');
      setBlogListInput('');
      setBlogChallengeTag(null);
      setBlogIsCollaborative(false);
      setBlogCollaborators([]);
      setEditingDraftId(null);
      setRoom('blog_view');
      if (pendingNotifyRoom && createdBlogId) {
        try {
          await notifyRoomOfBlog({
            targetRoomId: pendingNotifyRoom,
            blogId: createdBlogId,
            action: 'publish',
            title: pendingTitle,
            content: pendingContent,
            listName: pendingList,
            authorId: loginUser?.id || '',
            collaborators: pendingCollabs,
          });
          showToast('ブログを公開し、ルームへ通知カードを送信しました');
        } catch {
          showToast('ブログは公開しましたが、ルーム通知の送信に失敗しました');
        }
      } else {
        showToast("ブログを暗号化して投稿しました 🔒");
      }
    } catch {
      showToast("投稿に失敗しました");
    }
  };

  const handleSaveBlogDraft = () => {
    if (!loginUser?.id) return;
    if (!blogTitleInput.trim() && !blogContentInput.trim()) {
      showToast("下書きとして保存する内容を入力してください");
      return;
    }
    const targetId = editingDraftId || generateSecureId('draft');
    const draftItem: BlogDraftItem = {
      id: targetId,
      title: blogTitleInput.slice(0, 120),
      listName: blogListInput.slice(0, 64),
      content: blogContentInput.slice(0, 30000),
      updatedAt: Date.now(),
      ...(collaborativeBlogBetaEnabled && blogIsCollaborative ? { isCollaborative: true, collaborators: blogCollaborators } : {}),
    };
    setBlogDrafts((prev) => {
      const next = [draftItem, ...prev.filter((d) => d.id !== targetId)].slice(0, 30);
      saveBlogDrafts(loginUser.id, next);
      return next;
    });
    setEditingDraftId(targetId);
    showToast(editingDraftId ? "下書きを更新しました" : "下書きを保存しました");
  };

  const handleLoadBlogDraft = (draft: BlogDraftItem) => {
    setBlogTitleInput(draft.title || '');
    setBlogListInput(draft.listName || '');
    setBlogContentInput(draft.content || '');
    setBlogIsCollaborative(collaborativeBlogBetaEnabled && Boolean(draft.isCollaborative));
    setBlogCollaborators(collaborativeBlogBetaEnabled && Array.isArray(draft.collaborators) ? draft.collaborators : []);
    setEditingDraftId(draft.id);
    showToast("下書きを読み込みました");
  };

  const handleDeleteBlogDraft = (draftId: string) => {
    if (!loginUser?.id) return;
    setBlogDrafts((prev) => {
      const next = prev.filter((d) => d.id !== draftId);
      saveBlogDrafts(loginUser.id, next);
      return next;
    });
    if (editingDraftId === draftId) setEditingDraftId(null);
    showToast("下書きを削除しました");
  };

  const handleClearBlogComposer = () => {
    setBlogTitleInput('');
    setBlogListInput('');
    setBlogContentInput('');
    setBlogIsCollaborative(false);
    setBlogCollaborators([]);
    setEditingDraftId(null);
    if (loginUser?.id) clearBlogAutosave(loginUser.id);
    setHasAutosaveDraft(false);
  };

  const handleRestoreBlogAutosave = () => {
    if (!loginUser?.id) return;
    const saved = loadBlogAutosave(loginUser.id);
    if (!saved) {
      setHasAutosaveDraft(false);
      return;
    }
    setBlogTitleInput(saved.title || '');
    setBlogListInput(saved.listName || '');
    setBlogContentInput(saved.content || '');
    setBlogIsCollaborative(collaborativeBlogBetaEnabled && Boolean(saved.isCollaborative));
    setBlogCollaborators(collaborativeBlogBetaEnabled && Array.isArray(saved.collaborators) ? saved.collaborators : []);
    showToast("書きかけのブログを復元しました");
  };

  const handleDiscardBlogAutosave = () => {
    if (!loginUser?.id) return;
    clearBlogAutosave(loginUser.id);
    setHasAutosaveDraft(false);
  };

  const handleScheduleBlog = (scheduledAt: number, bypassPolicyWarning = false) => {
    if (!loginUser?.id) return;
    if (!blogTitleInput.trim() || !blogContentInput.trim()) {
      showToast("タイトルと内容を入力してください");
      return;
    }
    if (blogContentInput.length > 30000) {
      showToast("内容は30,000文字以内で入力してください");
      return;
    }
    if (scheduledAt <= Date.now() + 15000) {
      showToast("現在時刻より未来の日時を指定してください");
      return;
    }
    if (
      !guardPolicyViolation(
        `${blogTitleInput}\n${blogContentInput}`,
        { context: 'blog', targetLabel: 'ブログ予約投稿', bypassWarning: bypassPolicyWarning === true },
        () => handleScheduleBlog(scheduledAt, true)
      )
    ) {
      return;
    }
    const item: ScheduledPostItem = {
      id: generateSecureId('sched'),
      kind: 'blog',
      scheduledAt,
      createdAt: Date.now(),
      status: 'pending',
      title: blogTitleInput.slice(0, 120),
      listName: blogListInput.slice(0, 64),
      content: blogContentInput.slice(0, 30000),
      draftId: editingDraftId || undefined,
      ...(collaborativeBlogBetaEnabled && blogIsCollaborative ? { isCollaborative: true, collaborators: blogCollaborators } : {}),
    };
    setScheduledPosts((prev) => {
      const next = [...prev, item].sort((a, b) => a.scheduledAt - b.scheduledAt);
      saveScheduledPosts(loginUser.id, next);
      return next;
    });
    if (editingDraftId) removeMatchingDraft(editingDraftId);
    else {
      clearBlogAutosave(loginUser.id);
      setHasAutosaveDraft(false);
    }
    setBlogTitleInput('');
    setBlogListInput('');
    setBlogContentInput('');
    setBlogIsCollaborative(false);
    setBlogCollaborators([]);
    setEditingDraftId(null);
    setRoom('blog_view');
    showToast(`⏰ ${new Date(scheduledAt).toLocaleString('ja-JP')} にブログを予約しました`);
  };

  const handleScheduleTweet = (scheduledAt: number, bypassPolicyWarning = false) => {
    if (!loginUser?.id) return;
    if (checkNeedsLinkGuard()) return;
    let textToPost = tweetInput;
    const tags = [...tweetHashtags];
    if (tweetHashtagInput.trim()) {
      tweetHashtagInput.split(/[,，、]+/).forEach((t) => {
        const clean = t.trim().replace(/^#/, '');
        if (clean && !tags.includes(clean)) tags.push(clean);
      });
    }
    if (tags.length > 0) textToPost += ` ${tags.map((t) => `#${t}`).join(' ')}`;
    const rawTweetBody = sanitizeMessageText(textToPost);
    if (!rawTweetBody.trim() && !selectedImage) {
      showToast("投稿内容または画像を入力してください");
      return;
    }
    const encodedTweetText = encodeSpoilerImageText(
      rawTweetBody,
      Boolean(selectedImage && tweetImageSpoiler)
    );
    if (encodedTweetText.length > 200) {
      showToast("文字数が多すぎます");
      return;
    }
    if (scheduledAt <= Date.now() + 15000) {
      showToast("現在時刻より未来の日時を指定してください");
      return;
    }
    if (
      rawTweetBody.trim() &&
      !guardPolicyViolation(
        rawTweetBody,
        { context: 'tweet', targetLabel: 'つぶやき予約投稿', bypassWarning: bypassPolicyWarning === true },
        () => handleScheduleTweet(scheduledAt, true)
      )
    ) {
      return;
    }
    const item: ScheduledPostItem = {
      id: generateSecureId('sched'),
      kind: 'tweet',
      scheduledAt,
      createdAt: Date.now(),
      status: 'pending',
      text: encodedTweetText,
      img: selectedImage ? sanitizeImageSrc(selectedImage) : null,
      visibility: isAnonymousPost ? 'public' : tweetPostVisibility,
      isAnonymous: isAnonymousPost,
    };
    setScheduledPosts((prev) => {
      const next = [...prev, item].sort((a, b) => a.scheduledAt - b.scheduledAt);
      saveScheduledPosts(loginUser.id, next);
      return next;
    });
    setTweetInput('');
    setTweetHashtagInput('');
    setTweetHashtags([]);
    setSelectedImage(null);
    setTweetImageSpoiler(false);
    setIsTweetScheduleOpen(false);
    setIsTweetFormOpen(false);
    showToast(`⏰ ${new Date(scheduledAt).toLocaleString('ja-JP')} に投稿を予約しました`);
  };

  const handleScheduleMessage = (scheduledAt: number, bypassPolicyWarning = false) => {
    if (!loginUser?.id || !isChatRoom) return;
    if (checkNeedsLinkGuard()) return;
    if (room.startsWith('dm_')) {
      const dmPeer = resolveDmPeerId(room, loginUser.id);
      if (dmPeer && isUserBlocked(blockedUsers, dmPeer, loginUser.id)) {
        showToast('🚫 ブロック中のユーザーにはDMを予約送信できません（ブロック解除後に送信できます）');
        return;
      }
    }
    if (room.startsWith('pri_') && room !== 'private_rooms' && !getRoomPermissionsForUser(room).sendMessages) {
      showToast('このプライベートルームではメッセージ送信が制限されています');
      return;
    }
    if (!input.trim() && !chatSelectedImage) {
      showToast("送信するメッセージまたは画像を入力してください");
      return;
    }
    if (scheduledAt <= Date.now() + 15000) {
      showToast("現在時刻より未来の日時を指定してください");
      return;
    }
    const rawBody = sanitizeMessageText(input.trim());
    const isConfRoom = room.startsWith('dm_') || (room.startsWith('pri_') && room !== 'private_rooms');
    if (
      rawBody &&
      !guardPolicyViolation(
        rawBody,
        {
          context: 'message',
          targetLabel: 'チャット予約メッセージ',
          isConfidential: isConfRoom,
          scopeKey: `sched_msg:${room}:${loginUser.id}`,
          bypassWarning: bypassPolicyWarning === true,
        },
        () => handleScheduleMessage(scheduledAt, true)
      )
    ) {
      return;
    }
    const activeReply = replyingToMsg && replyingToMsg.roomId === room ? replyingToMsg : null;
    const safeReplyPreview = activeReply
      ? formatSpoilerPreview(activeReply.preview, t('spoiler.previewLabel')).replace(/[「」\r\n]/g, ' ').slice(0, 40)
      : '';
    const replyPrefix = activeReply
      ? `>> @${activeReply.u}「${safeReplyPreview}」\n`
      : '';
    const schedImg = chatSelectedImage ? sanitizeImageSrc(chatSelectedImage) : null;
    const isSpoilerImg = Boolean(schedImg && chatImageSpoiler);
    const plainTextToSave = encodeSpoilerImageText(
      (replyPrefix + rawBody).slice(0, isSpoilerImg ? 984 : 1000),
      isSpoilerImg
    );
    const roomLabel = resolveRoomDisplayName(room);
    const item: ScheduledPostItem = {
      id: generateSecureId('sched'),
      kind: 'message',
      scheduledAt,
      createdAt: Date.now(),
      status: 'pending',
      roomId: room,
      roomLabel,
      text: plainTextToSave,
      img: schedImg,
      isAnonymous: isAnonymousPost,
    };
    setScheduledPosts((prev) => {
      const next = [...prev, item].sort((a, b) => a.scheduledAt - b.scheduledAt);
      saveScheduledPosts(loginUser.id, next);
      return next;
    });
    setInput('');
    setChatSelectedImage(null);
    setChatImageSpoiler(false);
    setReplyingToMsg(null);
    setIsChatScheduleOpen(false);
    showToast(`⏰ ${new Date(scheduledAt).toLocaleString('ja-JP')} に「${roomLabel}」へ予約しました`);
  };

  const handleRescheduleItem = (id: string, nextScheduledAt: number) => {
    if (!loginUser?.id) return;
    setScheduledPosts((prev) => {
      const next = prev
        .map((it) =>
          it.id === id ? { ...it, scheduledAt: nextScheduledAt, status: 'pending' as const, errorMsg: undefined } : it
        )
        .sort((a, b) => a.scheduledAt - b.scheduledAt);
      saveScheduledPosts(loginUser.id, next);
      return next;
    });
    showToast("予約日時を変更しました");
  };

  const handleCancelScheduledItem = (id: string) => {
    if (!loginUser?.id) return;
    setScheduledPosts((prev) => {
      const next = prev.filter((it) => it.id !== id);
      saveScheduledPosts(loginUser.id, next);
      return next;
    });
    showToast("予約を取り消しました");
  };

  const handleSendScheduledNow = (id: string) => {
    const target = scheduledPosts.find((it) => it.id === id);
    if (target) void executeScheduledItem(target);
  };

  const handleCreatePublicOrThreadRoom = async (rawName: string, isThread: boolean) => {
    const name = rawName.trim();
    if (!name || !loginUser) return;
    try {
      const newId = 'room_' + Date.now();
      await fb.setDoc(fb.doc(getColRef('rooms'), newId), {
        id: newId,
        name: sanitizeMessageText(name).slice(0, 64),
        isPrivate: false,
        ...(isThread ? { isThread: true } : {}),
        creator: loginUser.id,
        time: Date.now(),
      });
      setNewRoomNameInput('');
      showToast(`「${name}」を作成しました！`);
    } catch {
      showToast("作成に失敗しました");
    }
  };

  const handleDeleteBlog = async (blogId: string) => {
    const targetBlog = blogs.find((b: any) => b.id === blogId) || selectedBlog;
    if (!isAdmin && targetBlog?.u !== loginUser?.id) {
      showToast("ブログの削除は投稿者本人または管理者のみ実行できます");
      return;
    }
    if (!(await confirmDialog({ title: 'ブログを削除', message: '本当にこのブログをFirestoreから完全に削除しますか？', confirmLabel: '削除する', danger: true }))) return;
    try {
      await fb.del(getDocRef('blogs', blogId));
      setSelectedBlog(null);
      showToast("ブログをFirestoreから完全に削除しました 🗑️");
    } catch (e: any) {
      showToast("削除に失敗しました: " + (e?.message || "権限エラー"));
    }
  };

  const handleLikeBlog = async (blogId: string, currentLikes: any) => {
    if (!loginUser) return;
    const isLiked = currentLikes && currentLikes[loginUser.id];
    try {
      await fb.upd(getDocRef('blogs', blogId), {
        [`likes.${loginUser.id}`]: isLiked ? fb.delField() : true
      });
    } catch (e) {
      showToast("エラーが発生しました");
    }
  };

  const handleAddBlogComment = async (blogId: string, currentComments: any[], bypassPolicyWarning = false) => {
    if (!loginUser || !blogCommentInput.trim()) return;
    const commentText = sanitizeMessageText(blogCommentInput.trim());
    if (
      !guardPolicyViolation(
        commentText,
        {
          context: 'blog_comment',
          targetLabel: 'ブログコメント',
          scopeKey: `blog_comment:${blogId}:${loginUser.id}`,
          bypassWarning: bypassPolicyWarning === true,
        },
        () => { void handleAddBlogComment(blogId, currentComments, true); }
      )
    ) {
      return;
    }
    const newComment = {
      id: Date.now().toString(),
      u: loginUser.id,
      text: commentText,
      time: Date.now()
    };
    try {
      await fb.upd(getDocRef('blogs', blogId), {
        comments: [...(currentComments || []), newComment]
      });
      setBlogCommentInput('');
    } catch (e) {
      showToast("コメントに失敗しました");
    }
  };

  const handleDeleteBlogComment = async (blogId: string, currentComments: any[], commentId: string) => {
    const targetBlog = blogs.find((b: any) => b.id === blogId) || selectedBlog;
    const targetComment = (currentComments || []).find((c: any) => c.id === commentId);
    if (!isAdmin && targetComment?.u !== loginUser?.id && targetBlog?.u !== loginUser?.id) {
      showToast("コメントの削除は投稿者または管理者のみ実行できます");
      return;
    }
    if (!(await confirmDialog({ title: 'コメントを削除', message: 'コメントを完全に削除しますか？', confirmLabel: '削除する', danger: true }))) return;
    try {
      await fb.upd(getDocRef('blogs', blogId), {
        comments: (currentComments || []).filter((c: any) => c.id !== commentId)
      });
      showToast("コメントを削除しました 🗑️");
    } catch (e: any) {
      showToast("削除に失敗しました: " + (e?.message || "権限エラー"));
    }
  };

  useEffect(() => {
    setAdminTermsInput(policyTerms);
    setAdminPrivacyInput(policyPrivacy);
  }, [policyTerms, policyPrivacy]);

  useEffect(() => {
    if (!activeStoryUser) return;
    const userStories = stories.filter(
      (s: any) =>
        s.u === activeStoryUser &&
        !deletedDocIdSet.has(s.id) &&
        Date.now() - (s.time || 0) < 24 * 60 * 60 * 1000
    );
    if (userStories.length === 0) return;
    const timer = setTimeout(() => { if (currentStoryIndex < userStories.length - 1) setCurrentStoryIndex(prev => prev + 1); else setActiveStoryUser(null); }, 5000);
    return () => clearTimeout(timer);
  }, [activeStoryUser, currentStoryIndex, stories, deletedDocIdSet]);

  const prevScrollRoomRef = useRef<string>(room);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const roomChanged = prevScrollRoomRef.current !== room;
    prevScrollRoomRef.current = room;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (roomChanged || distanceFromBottom < 160) {
      el.scrollTop = el.scrollHeight;
    }
  }, [allMessages, room]);
  useEffect(() => { setSelectedHashTag(''); setReplyingToMsg(null); setMsgDisappearingOverrideMs(null); }, [room]);

  useEffect(() => {
    if (!disappearingBetaEnabled || !loginUser?.id || !hasActiveFirebaseOwnership || !room.startsWith('dm_')) {
      return;
    }
    const unsub = fb.onSnap(
      getDocRef('dm_settings', room),
      (snap: any) => {
        const ttl = snap?.exists?.() ? normalizeDisappearingTtlMs(snap.data()?.disappearingTtlMs) : 0;
        setDmDisappearingMap((prev) => (prev[room] === ttl ? prev : { ...prev, [room]: ttl }));
      },
      () => {}
    );
    return () => {
      try {
        unsub?.();
      } catch {}
    };
  }, [disappearingBetaEnabled, loginUser?.id, hasActiveFirebaseOwnership, room]);

  const handleUpdateMessageDisappearingTtl = useCallback(
    async (msg: any, ttlMs: number) => {
      if (!disappearingBetaEnabled || !loginUser?.id || !hasActiveFirebaseOwnership || !msg?.id) return;
      if (msg.u !== loginUser.id) return;
      const targetRoomId = String(msg.roomId || room);
      if (!isDisappearingEligibleRoom(targetRoomId)) return;
      const nextExpiresAt = computeUpdatedMessageExpiresAt(ttlMs, msg.time, Date.now());
      try {
        await fb.upd(getDocRef('messages', msg.id), {
          expiresAt: nextExpiresAt === null ? fb.delField() : nextExpiresAt,
        });
        setAllMessages((prev) => {
          const next = prev.map((item) => {
            if (item?.id !== msg.id) return item;
            const copy = { ...item };
            if (nextExpiresAt === null) delete copy.expiresAt;
            else copy.expiresAt = nextExpiresAt;
            return copy;
          });
          persistMessagesLight(next, safeStorage);
          return next;
        });
        showToast(
          nextExpiresAt === null
            ? 'このメッセージの消滅タイマーを解除しました'
            : `このメッセージを「${formatDisappearingTtlLabel(ttlMs)}後」に自動消滅するよう設定しました`
        );
      } catch (err: any) {
        showToast('消滅タイマーの更新に失敗しました: ' + (err?.message || '権限エラー'));
      }
    },
    [disappearingBetaEnabled, loginUser?.id, hasActiveFirebaseOwnership, room]
  );

  const activeDisappearingTtlMs = useMemo(() => {
    if (!disappearingBetaEnabled || !isDisappearingEligibleRoom(room)) return 0;
    if (room.startsWith('dm_')) return normalizeDisappearingTtlMs(dmDisappearingMap[room]);
    const priRoom = allRoomsList.find((r) => r?.id === room);
    return normalizeDisappearingTtlMs(priRoom?.disappearingTtlMs);
  }, [disappearingBetaEnabled, room, dmDisappearingMap, allRoomsList]);

  const activeRoomHasExpiringMsg = useMemo(() => {
    if (!disappearingBetaEnabled) return false;
    return allMessages.some(
      (m) => m && m.roomId === room && typeof m.expiresAt === 'number' && m.expiresAt > 0
    );
  }, [disappearingBetaEnabled, allMessages, room]);

  useEffect(() => {
    if (!disappearingBetaEnabled || !activeRoomHasExpiringMsg) return;
    setDisappearingClockTick(Date.now());
    const timer = setInterval(() => {
      setDisappearingClockTick(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [disappearingBetaEnabled, activeRoomHasExpiringMsg]);

  useEffect(() => {
    const cleanup = () => {
      const nowTs = Date.now();
      setAllMessages(prev => {
        const expiredMessages = prev.filter((m) => {
          if (!m) return false;
          if (m.roomId && threadRooms[m.roomId] && nowTs - (m.time || 0) >= 24 * 60 * 60 * 1000) return true;
          if (disappearingBetaEnabled && isMessageExpired(m, nowTs)) return true;
          return false;
        });
        if (expiredMessages.length > 0) {
          expiredMessages.forEach((m) => {
            if (!expiredCleanupSentRef.current.has(m.id)) {
              expiredCleanupSentRef.current.add(m.id);
              fb.del(getDocRef('messages', m.id)).catch(() => {
                expiredCleanupSentRef.current.delete(m.id);
              });
            }
          });
          const expiredIdSet = new Set(expiredMessages.map((em) => em.id));
          const next = prev.filter((m) => !expiredIdSet.has(m.id));
          persistMessagesLight(next, safeStorage);
          return next;
        }
        return prev;
      });

      setStories(prev => {
        const expiredStories = prev.filter(s => nowTs - (s.time || 0) >= 24 * 60 * 60 * 1000);
        if (expiredStories.length > 0) {
          expiredStories.forEach(s => fb.del(getDocRef('stories', s.id)).catch(() => {}));
          const next = prev.filter(s => !expiredStories.some(es => es.id === s.id));
          persistListLight('wase_stories', next, 15, safeStorage);
          return next;
        }
        return prev;
      });
    };

    const bootTimer = setTimeout(cleanup, 3000);
    const interval = setInterval(cleanup, disappearingBetaEnabled ? 10000 : 60000);
    return () => {
      clearTimeout(bootTimer);
      clearInterval(interval);
    };
  }, [threadRooms, disappearingBetaEnabled]);

  useEffect(() => {
    if (room === 'news' && loginUser?.id) {
      const today = new Date().toLocaleDateString('ja-JP');
      const bonusKey = `${loginUser.id}_${today}`;
      const localClaimedDate = safeStorage.getItem(`wase_news_bonus_date_${loginUser.id}`);
      if (
        newsBonusClaimedRef.current !== bonusKey &&
        localClaimedDate !== today &&
        loginUser.lastNewsBonusTime !== today
      ) {
        newsBonusClaimedRef.current = bonusKey;

        if (!hasActiveFirebaseOwnership) return;

        callEconomyApi('bonus/news', { userId: loginUser.id })
          .then((res) => {
            safeStorage.setItem(`wase_news_bonus_date_${loginUser.id}`, today);
            if (typeof res?.coins === 'number' && Number.isFinite(res.coins)) {
              setLoginUser((prev: any) => {
                if (!prev) return prev;
                const nextUser = {
                  ...prev,
                  coins: res.coins,
                  lastNewsBonusTime: res.lastNewsBonusTime || today,
                };
                try {
                  safeStorage.setItem('wase_login_user', sealLocalJson(nextUser));
                  const s = safeStorage.getItem('wase_db_users');
                  if (s) {
                    const dict = JSON.parse(s);
                    dict[nextUser.id] = sanitizePublicUserRecord(nextUser);
                    persistUsersLight(dict, safeStorage);
                  }
                } catch {}
                return nextUser;
              });
            }
            showToast("ニュース閲覧ボーナス！ 🪙 10コインを獲得しました🎉");
          })
          .catch((err: any) => {
            if (err?.status === 429) {
              safeStorage.setItem(`wase_news_bonus_date_${loginUser.id}`, today);
            } else {
              console.warn('[NewsBonus] backend claim failed:', err);
            }
          });
      }
    }
  }, [room, loginUser?.id, hasActiveFirebaseOwnership]);

  const styles = useMemo(() => buildThemeStyles(theme, activeCustomTheme), [activeCustomTheme, theme]);

  const getCustomInlineStyle = useCallback(
    (type: string) => getCustomThemeInlineStyle(theme, activeCustomTheme, type),
    [activeCustomTheme, theme]
  );

  const toggleTheme = () => { const next = theme === 'dark' ? 'light' : 'dark'; setTheme(next); safeStorage.setItem('wasechat_theme', next); };

  const toggleLowDataMode = () => {
    const next = !lowDataMode;
    setLowDataMode(next);
    safeStorage.setItem('wase_low_data_mode', String(next));
    showToast(next ? '⚡ 通信節約（軽量）モードをONにしました' : '通信節約モードをOFFにしました');
  };

  useEffect(() => {
    if (!loginUser?.id) {
      setMyE2eeKeyPair(null);
      myE2eeKeyPairHistoryRef.current = [];
      setE2eeKeyHistoryVersion((v) => v + 1);
      setPrivateRoomE2eeKeys({});
      setDecryptedMessages({});
      return;
    }
    let cancelled = false;
    let retryTimer: any = null;
    setPrivateRoomE2eeKeys(loadPrivateRoomE2eeKeys(loginUser.id));
    myE2eeKeyPairHistoryRef.current = [];
    const loadKeys = async (allowRetry: boolean) => {
      const [kp, hydratedRoomKeys, hist] = await Promise.all([
        getOrCreateUserE2eeKeyPair(loginUser.id),
        hydratePrivateRoomE2eeKeys(loginUser.id),
        getUserE2eeKeyPairHistory(loginUser.id),
      ]);
      if (cancelled) return;
      setPrivateRoomE2eeKeys((prev) => ({ ...prev, ...hydratedRoomKeys }));
      myE2eeKeyPairHistoryRef.current = hist;
      setE2eeKeyHistoryVersion((v) => v + 1);
      if (kp) {
        setMyE2eeKeyPair(kp);
      }
      if (allowRetry && kp?.ephemeral) {
        retryTimer = setTimeout(() => {
          if (!cancelled) void loadKeys(false);
        }, 2500);
      }
    };
    void loadKeys(true);
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [loginUser?.id]);

  useEffect(() => {
    if (!loginUser?.id) return;
    if (loginUser.appliedTweetFrameId !== undefined) {
      const next = loginUser.appliedTweetFrameId || null;
      setActiveTweetFrameId(next);
      if (next) safeStorage.setItem('wase_tweet_frame', next);
      else safeStorage.removeItem('wase_tweet_frame');
    }
    if (loginUser.appliedBlogFrameId !== undefined) {
      const next = loginUser.appliedBlogFrameId || null;
      setActiveBlogFrameId(next);
      if (next) safeStorage.setItem('wase_blog_frame', next);
      else safeStorage.removeItem('wase_blog_frame');
    }
  }, [loginUser?.id, loginUser?.appliedTweetFrameId, loginUser?.appliedBlogFrameId]);

  useEffect(() => {
    const uid = fb.auth.currentUser?.uid || currentUser?.uid;
    if (!isDbReady || !loginUser?.id || !uid || !bootTier2Ready) return;
    try {
      const colRef = fb.col(fb.db, 'artifacts', appId, 'public', 'data', `my_stickers_${uid}`);
      const unsub = fb.onSnap(
        colRef,
        (snap: any) => {
          const remoteList: any[] = [];
          snap.forEach((d: any) => remoteList.push({ id: d.id, ...d.data() }));
          setMyCustomStickers((prev) => {
            const merged = new Map<string, any>();
            prev.forEach((s) => { if (s?.id) merged.set(s.id, s); });
            remoteList.forEach((s) => { if (s?.id) merged.set(s.id, s); });
            const sorted = Array.from(merged.values()).sort((a, b) => (b.time || 0) - (a.time || 0));
            try { safeStorage.setItem('wase_sticker_maker_my_stickers', JSON.stringify(sorted)); } catch {}
            return sorted;
          });
        },
        () => {}
      );
      return () => unsub();
    } catch {}
  }, [isDbReady, loginUser?.id, currentUser?.uid, bootTier2Ready]);

  useEffect(() => {
    setChatSearchQuery('');
    setIsMobileChatSearchOpen(false);
    setIsMobileAttachTrayOpen(false);
    setActiveSubThreadRootId(null);
  }, [room]);

  const blogNotifyRoomOptions = useMemo(() => {
    if (!loginUser?.id) return [] as Array<{ id: string; label: string; group: string }>;
    const options: Array<{ id: string; label: string; group: string }> = [];
    const seen = new Set<string>();
    Object.entries(publicRooms || {}).forEach(([rId, rName]) => {
      if (!rId || seen.has(rId)) return;
      seen.add(rId);
      options.push({ id: rId, label: String(rName || rId), group: '公開ルーム' });
    });
    Object.entries(threadRooms || {}).forEach(([rId, rName]) => {
      if (!rId || seen.has(rId)) return;
      seen.add(rId);
      options.push({ id: rId, label: String(rName || rId), group: 'スレッド' });
    });
    (allRoomsList || []).forEach((r: any) => {
      if (
        r?.id &&
        r.isPrivate &&
        !seen.has(r.id) &&
        (r.creator === loginUser.id || (Array.isArray(r.members) && r.members.includes(loginUser.id)))
      ) {
        seen.add(r.id);
        options.push({ id: r.id, label: String(r.name || r.id), group: 'プライベートルーム' });
      }
    });
    (allFriends || []).forEach((f: any) => {
      const peerId = f?.user === loginUser.id ? f?.friend : f?.user;
      if (!peerId) return;
      const dmId = 'dm_' + [loginUser.id, peerId].sort().join('_');
      if (seen.has(dmId)) return;
      seen.add(dmId);
      const peerName = dbUsers?.[peerId]?.name || peerId;
      options.push({ id: dmId, label: `${peerName} (@${peerId})`, group: 'DM' });
    });
    return options;
  }, [loginUser?.id, publicRooms, threadRooms, allRoomsList, allFriends, dbUsers]);

  const subThreadRepliesByRootId = useMemo(() => {
    const roomClearedAt = clearedRooms[room] || 0;
    const roomCandidates = allMessages.filter((m) => {
      if (deletedDocIdSet.has(m.id) || m.roomId !== room) return false;
      if (!m.isAnonymous && isUserBlocked(blockedUsers, m.u, loginUser?.id)) return false;
      if (roomClearedAt > 0 && (m.time || 0) <= roomClearedAt) return false;
      if (threadRooms[m.roomId] && Date.now() - (m.time || 0) >= 24 * 60 * 60 * 1000) return false;
      if (disappearingBetaEnabled && isMessageExpired(m, disappearingClockTick)) return false;
      return true;
    });
    return groupSubThreadReplies(roomCandidates, getDisplayMessageText);
  }, [allMessages, deletedDocIdSet, room, clearedRooms, threadRooms, decryptedMessages, blockedUsers, loginUser?.id, disappearingBetaEnabled, disappearingClockTick]);

  const pinnedRoomMsg = useMemo(() => {
    return allMessages
      .filter((m) => {
        if (!m || m.roomId !== room || !m.isPinned || deletedDocIdSet.has(m.id)) return false;
        if (!m.isAnonymous && isUserBlocked(blockedUsers, m.u, loginUser?.id)) return false;
        if (clearedRooms[room] && (m.time || 0) <= clearedRooms[room]) return false;
        if (threadRooms[m.roomId] && Date.now() - (m.time || 0) >= 24 * 60 * 60 * 1000) return false;
        if (disappearingBetaEnabled && isMessageExpired(m, disappearingClockTick)) return false;
        return true;
      })
      .sort((a, b) => (b.time || 0) - (a.time || 0))[0] || null;
  }, [allMessages, room, deletedDocIdSet, clearedRooms, threadRooms, blockedUsers, loginUser?.id, disappearingBetaEnabled, disappearingClockTick]);

  const normalizedChatSearch = chatSearchQuery.trim().toLowerCase();

  const roomAllMsgs = useMemo(() => {
    const roomClearedAt = clearedRooms[room] || 0;
    return allMessages
      .filter((m) => {
        if (deletedDocIdSet.has(m.id) || m.roomId !== room) return false;
        if (!m.isAnonymous && isUserBlocked(blockedUsers, m.u, loginUser?.id)) return false;
        if (roomClearedAt > 0 && (m.time || 0) <= roomClearedAt) return false;
        if (threadRooms[m.roomId] && Date.now() - (m.time || 0) >= 24 * 60 * 60 * 1000) return false;
        if (disappearingBetaEnabled && isMessageExpired(m, disappearingClockTick)) return false;
        const dt = getDisplayMessageText(m);
        if (getSubThreadRootIdFromMessage(m, dt)) return false;
        if (selectedHashTag) {
          if (!dt || !dt.includes(selectedHashTag)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.time || 0) - (b.time || 0));
  }, [allMessages, deletedDocIdSet, room, clearedRooms, threadRooms, selectedHashTag, decryptedMessages, blockedUsers, loginUser?.id, disappearingBetaEnabled, disappearingClockTick]);

  const visibleRoomMsgs = useMemo(() => {
    if (!normalizedChatSearch) return roomAllMsgs;
    return roomAllMsgs.filter((m) => {
      const sender = String(m.isAnonymous ? '匿名' : m.u || '').toLowerCase();
      if (isViewOnceMessage(m)) {
        return sender.includes(normalizedChatSearch);
      }
      const text = getDisplayMessageText(m).toLowerCase();
      return text.includes(normalizedChatSearch) || sender.includes(normalizedChatSearch);
    });
  }, [roomAllMsgs, normalizedChatSearch, decryptedMessages]);

  const activeRoomHasUndecryptable = useMemo(() => {
    return roomAllMsgs.some(
      (m) => (isE2eeText(m.t) || isE2eeImage(m.img)) && Boolean(decryptedMessages[m.id]?.failed)
    );
  }, [roomAllMsgs, decryptedMessages]);

  const activeTweetSpotlight = useMemo(() => {
    const active = spotlightBoosts
      .filter((b) => b?.targetType === 'tweet' && isSpotlightActive(b))
      .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0));
    if (active.length === 0) return null;
    const spot = active[0];
    const matched = tweets.find(
      (tw) =>
        tw.id === spot.targetId &&
        !deletedDocIdSet.has(tw.id) &&
        !(!tw.isAnonymous && isUserBlocked(blockedUsers, tw.u, loginUser?.id)) &&
        canViewTweet(tw, loginUser?.id, dbUsers)
    );
    return matched ? { spot, tweet: matched } : null;
  }, [spotlightBoosts, tweets, deletedDocIdSet, loginUser?.id, dbUsers, blockedUsers]);

  const pendingReceivedCheers = useMemo(() => {
    if (!loginUser?.id) return [];
    return publicCheers
      .filter((c) => c.status === 'pending' && c.toUser === loginUser.id)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [publicCheers, loginUser?.id]);

  const pendingSentCheers = useMemo(() => {
    if (!loginUser?.id) return [];
    return publicCheers
      .filter((c) => c.status === 'pending' && c.fromUser === loginUser.id)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [publicCheers, loginUser?.id]);

  const readyMissionCount = useMemo(() => {
    if (!loginUser?.id) return 0;
    return MISSION_DEFINITIONS.filter((m) => {
      const onCooldown = getMissionCooldownRemainingMs(loginUser, m.timestampField) > 0;
      if (onCooldown) return false;
      if (m.key === 'tweet_daily') return sessionMissionProgress.tweeted;
      if (m.key === 'blog_daily') return sessionMissionProgress.blogged;
      return sessionMissionProgress.reacted;
    }).length;
  }, [loginUser, sessionMissionProgress]);

  const handleLoadOlderRoomMessages = async () => {
    if (!isDbReady || !currentUser || !room || isSearchingOlderMessages) return;
    setIsSearchingOlderMessages(true);
    try {
      const isDmRoom = room.startsWith('dm_');
      const runDmQuery = async () => {
        try {
          return await fb.getDocs(
            fb.query(
              getColRef('messages'),
              fb.where('roomId', '==', room),
              fb.where('participantUids', 'array-contains', currentUser.uid),
              fb.orderBy('time', 'desc'),
              fb.limit(400)
            )
          );
        } catch (err1) {
          console.warn('Load older DM primary query failed, retrying documentId order:', err1);
          try {
            return await fb.getDocs(
              fb.query(
                getColRef('messages'),
                fb.where('participantUids', 'array-contains', currentUser.uid),
                fb.orderBy(fb.documentId()),
                fb.limitToLast(400)
              )
            );
          } catch (err2) {
            console.warn('Load older DM documentId query failed, retrying unordered fallback:', err2);
            return await fb.getDocs(
              fb.query(
                getColRef('messages'),
                fb.where('participantUids', 'array-contains', currentUser.uid),
                fb.limit(400)
              )
            );
          }
        }
      };
      const runRoomQuery = async () => {
        try {
          return await fb.getDocs(
            fb.query(
              getColRef('messages'),
              fb.where('roomId', '==', room),
              fb.orderBy('time', 'desc'),
              fb.limit(250)
            )
          );
        } catch (err1) {
          console.warn('Load older room time query failed, retrying documentId order:', err1);
          try {
            return await fb.getDocs(
              fb.query(
                getColRef('messages'),
                fb.where('roomId', '==', room),
                fb.orderBy(fb.documentId()),
                fb.limitToLast(250)
              )
            );
          } catch (err2) {
            console.warn('Load older room documentId query failed, retrying unordered fallback:', err2);
            return await fb.getDocs(
              fb.query(getColRef('messages'), fb.where('roomId', '==', room), fb.limit(250))
            );
          }
        }
      };
      const snap = isDmRoom ? await runDmQuery() : await runRoomQuery();
      const list: any[] = [];
      snap.forEach((d: any) => {
        const data = d.data();
        if (!isDmRoom || data?.roomId === room) {
          list.push({ id: d.id, ...data });
        }
      });
      if (list.length > 0) {
        setAllMessages((prev) => {
          const merged = [...prev, ...list];
          const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
          persistMessagesLight(unique, safeStorage);
          return unique;
        });
      }
      setLoadedOlderRoomIds((prev) => ({ ...prev, [room]: true }));
      showToast(`過去ログを読み込みました（${list.length}件）`);
    } catch (e) {
      console.warn('Load older room messages error:', e);
      showToast('⚠️ 過去メッセージの読み込みに失敗しました');
    } finally {
      setIsSearchingOlderMessages(false);
    }
  };
  
  const runSpeedTest = async () => {
    setSpeedStatus('testing'); setUiError(''); const startTime = Date.now();
    try {
      await fetch(`https://www.google.com/images/branding/googlelogo/2x/googlelogo_color_116x41dp.png?cb=${startTime}`, { mode: 'no-cors', cache: 'no-store' });
      const duration = (Date.now() - startTime) / 1000; const ping = Math.round(duration * 1000);
      let calcMbps = parseFloat((80000 / duration / 1000000).toFixed(2));
      if (calcMbps < 1) calcMbps = 1.52;
      setSpeedMbps(calcMbps); setPingMs(ping); setSpeedStatus('done');
      if (calcMbps >= 15 && ping < 150) { setSpeedVerdict("🚀 極めて快適！"); setVerdictColor("text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/30 border-purple-200"); }
      else if (calcMbps >= 5 && ping < 300) { setSpeedVerdict("✅ 快適！"); setVerdictColor("text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/20 border-purple-100"); }
      else if (calcMbps >= 1.5) { setSpeedVerdict("⚠️ やや低速"); setVerdictColor("text-amber-700 bg-amber-50 border-amber-200"); }
      else { setSpeedVerdict("🛑 接続混雑"); setVerdictColor("text-rose-700 bg-rose-50 border-rose-200"); }
    } catch (error) { setSpeedStatus('error'); setSpeedVerdict("⚠️ タイムアウト"); setVerdictColor("text-rose-600 bg-rose-50"); }
  };

  const effectiveRoomLastRead = useMemo(
    () => mergeMonotonicReadTimes(roomLastRead, loginUser?.lastReadTimes).merged,
    [roomLastRead, loginUser?.lastReadTimes]
  );

  const unreadCountsByRoom = useMemo(() => {
    const map = new Map<string, number>();
    if (!loginUser?.id) return map;
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    for (const m of allMessages) {
      if (!m || !m.roomId) continue;
      const rId = m.roomId;
      if (rId === room) continue;
      if (hiddenRoomSet.has(rId)) continue;
      if (m.u === loginUser.id) continue;
      if (!m.isAnonymous && isUserBlocked(blockedUsers, m.u, loginUser.id)) continue;
      if (rId.startsWith('dm_')) {
        const peer = extractDmPeerFromRoomId(rId, loginUser.id);
        if (peer && isUserBlocked(blockedUsers, peer, loginUser.id)) continue;
      }
      if (deletedDocIdSet.has(m.id)) continue;
      if (threadRooms[rId] && now - (m.time || 0) >= dayMs) continue;
      const lastRead = Math.max(effectiveRoomLastRead[rId] || 0, clearedRooms[rId] || 0);
      if ((m.time || 0) > lastRead) {
        map.set(rId, (map.get(rId) || 0) + 1);
      }
    }
    return map;
  }, [loginUser?.id, room, hiddenRoomSet, allMessages, deletedDocIdSet, threadRooms, effectiveRoomLastRead, clearedRooms, blockedUsers]);

  const getUnreadCount = useCallback(
    (targetRoomId: string): number => (targetRoomId ? unreadCountsByRoom.get(targetRoomId) || 0 : 0),
    [unreadCountsByRoom]
  );

  const unreadTalksHub = useMemo(() => {
    if (!loginUser?.id) return 0;
    const isOfficialAccount = Boolean(dbUsers[loginUser.id]?.isOfficial);
    const myFriendSet = new Set<string>(
      Array.isArray(dbUsers[loginUser.id]?.friends) ? dbUsers[loginUser.id].friends : []
    );
    if (Array.isArray(allFriends)) {
      for (const f of allFriends) {
        if (f?.user === loginUser.id && f?.friend) myFriendSet.add(f.friend);
        if (f?.friend === loginUser.id && f?.user) myFriendSet.add(f.user);
      }
    }
    let total = 0;
    myFriendSet.forEach((fId) => {
      total += getUnreadCount('dm_' + [loginUser.id, fId].sort().join('_'));
    });
    if (!isOfficialAccount) {
      for (const rId of joinedPrivateRooms) total += getUnreadCount(rId);
      for (const rId of Object.keys(publicRooms)) total += getUnreadCount(rId);
      for (const rId of Object.keys(threadRooms)) total += getUnreadCount(rId);
    }
    return total;
  }, [loginUser?.id, dbUsers, allFriends, joinedPrivateRooms, publicRooms, threadRooms, getUnreadCount]);

  const renderUnreadBadge = (count: number, className = "") => {
    if (count <= 0) return null;
    const display = count > 99 ? '99+' : count;
    return (
      <span className={`inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-black bg-rose-600 text-white rounded-full min-w-[18px] h-[18px] shadow-sm leading-none shrink-0 ${className}`}>
        {display}
      </span>
    );
  };

  const handleToggleReaction = async (msg: any, rawEmoji: string) => {
    if (!loginUser) return;
    const emoji = extractSingleReactionEmoji(rawEmoji);
    if (!emoji) return;
    const currentReactions = { ...(msg.reactions || {}) };
    const currentUsers: string[] = Array.isArray(currentReactions[emoji]) ? currentReactions[emoji] : [];
    let newUsers: string[];
    if (currentUsers.includes(loginUser.id)) {
      newUsers = currentUsers.filter((u: string) => u !== loginUser.id);
    } else {
      newUsers = [...currentUsers, loginUser.id];
    }

    const updatedReactions: Record<string, string[]> = { ...currentReactions };
    if (newUsers.length === 0) {
      delete updatedReactions[emoji];
    } else {
      updatedReactions[emoji] = newUsers;
    }
    
    try {
      await fb.upd(getDocRef('messages', msg.id), { reactions: updatedReactions });
      showToast(`${emoji} リアクションを更新しました`);
    } catch (err) {
      console.warn("Firestore reactions update error", err);
      const updatedMessages = allMessages.map(m => m.id === msg.id ? { ...m, reactions: updatedReactions } : m);
      setAllMessages(updatedMessages);
      persistMessagesLight(updatedMessages, safeStorage);
      showToast("⚠️DB一時制限: ローカルでリアクションを更新しました");
    }
  };

  const checkNeedsLinkGuard = () => {
    if (isEnforcedLegacyLinkModalOpen) {
      showToast("⚠️ アカウント引き継ぎモーダルを完了するか閉じてください。");
      return true;
    }
    return false;
  };

  const resolveDmParticipants = (roomId: string) => {
    if (!roomId || !roomId.startsWith('dm_') || !loginUser?.id) return {};
    const matchedFriend = allFriends.find((f) => {
      const fId = f.user === loginUser.id ? f.friend : f.user;
      return 'dm_' + [loginUser.id, fId].sort().join('_') === roomId;
    });
    let peerId = matchedFriend ? (matchedFriend.user === loginUser.id ? matchedFriend.friend : matchedFriend.user) : '';
    if (!peerId && dbUsers) {
      peerId = Object.keys(dbUsers).find((uid) => uid !== loginUser.id && ('dm_' + [loginUser.id, uid].sort().join('_')) === roomId) || '';
    }
    if (!peerId) {
      peerId = resolveDmPeerId(roomId, loginUser.id);
    }
    if (!peerId || peerId === loginUser.id) return {};
    const peerDoc = dbUsers?.[peerId];
    const uidSet = new Set<string>([
      ...(currentUser?.uid ? [currentUser.uid] : []),
      ...(loginUser.authUid ? [loginUser.authUid] : []),
      ...(Array.isArray(loginUser.authUids) ? loginUser.authUids : []),
      ...(peerDoc?.authUid ? [peerDoc.authUid] : []),
      ...(Array.isArray(peerDoc?.authUids) ? peerDoc.authUids : [])
    ].filter(Boolean));
    return {
      participants: [loginUser.id, peerId],
      ...(uidSet.size > 0 ? { participantUids: Array.from(uidSet).slice(0, 20) } : {})
    };
  };

  const resolveDmParticipantsAsync = async (roomId: string) => {
    const syncMeta = resolveDmParticipants(roomId) as { participants?: string[]; participantUids?: string[] };
    if (!roomId || !roomId.startsWith('dm_') || !loginUser?.id) return {};
    const peerId = syncMeta.participants?.find((p) => p !== loginUser.id) || resolveDmPeerId(roomId, loginUser.id);
    if (!peerId || peerId === loginUser.id) return syncMeta;
    let peerDoc = dbUsers?.[peerId];
    if (!peerDoc) {
      try {
        const snap = await fb.getDoc(getDocRef('users', peerId));
        if (snap.exists()) peerDoc = snap.data();
      } catch {}
    }
    const uidSet = new Set<string>([
      ...(currentUser?.uid ? [currentUser.uid] : []),
      ...(loginUser.authUid ? [loginUser.authUid] : []),
      ...(Array.isArray(loginUser.authUids) ? loginUser.authUids : []),
      ...(Array.isArray(syncMeta.participantUids) ? syncMeta.participantUids : []),
      ...(peerDoc?.authUid ? [peerDoc.authUid] : []),
      ...(Array.isArray(peerDoc?.authUids) ? peerDoc.authUids : [])
    ].filter(Boolean));
    return {
      participants: [loginUser.id, peerId],
      ...(uidSet.size > 0 ? { participantUids: Array.from(uidSet).slice(0, 20) } : {})
    };
  };

  const handleSendMessage = async (bypassPolicyWarning: unknown = false) => {
    if (checkNeedsLinkGuard()) return;
    if (checkActiveTimeoutGuard()) return;
    void typingIndicator.stopTyping();
    if ((!input.trim() && !chatSelectedImage) || !loginUser) return;
    if (room.startsWith('dm_')) {
      const dmPeer = resolveDmPeerId(room, loginUser.id);
      if (dmPeer && isUserBlocked(blockedUsers, dmPeer, loginUser.id)) {
        showToast('🚫 ブロック中のユーザーにはDMを送信できません（ブロック解除後に送信できます）');
        return;
      }
    }
    if (room.startsWith('pri_') && room !== 'private_rooms' && !getRoomPermissionsForUser(room).sendMessages) {
      showToast('このプライベートルームではメッセージ送信が制限されています');
      return;
    }
    const skipPolicyWarn = bypassPolicyWarning === true;
    const rawBody = sanitizeMessageText(input.trim());
    const isConfidentialRoom =
      room.startsWith('dm_') || (room.startsWith('pri_') && room !== 'private_rooms');
    if (
      rawBody &&
      !guardPolicyViolation(
        rawBody,
        {
          context: 'message',
          targetLabel: isConfidentialRoom ? '非公開チャットメッセージ' : '公開チャットメッセージ',
          isConfidential: isConfidentialRoom,
          scopeKey: `msg:${room}:${loginUser.id}`,
          bypassWarning: skipPolicyWarn,
        },
        () => { void handleSendMessage(true); }
      )
    ) {
      return;
    }
    const activeReply = replyingToMsg && replyingToMsg.roomId === room ? replyingToMsg : null;
    const safeReplyPreview = activeReply
      ? formatSpoilerPreview(activeReply.preview, t('spoiler.previewLabel')).replace(/[「」\r\n]/g, ' ').slice(0, 40)
      : '';
    const replyPrefix = activeReply
      ? `>> @${activeReply.u}「${safeReplyPreview}」\n`
      : '';
    const plainImageToSave = chatSelectedImage ? (sanitizeImageSrc(chatSelectedImage) || null) : null;
    const isSpoilerImg = Boolean(plainImageToSave && chatImageSpoiler);
    const plainTextToSave = encodeSpoilerImageText(
      (replyPrefix + rawBody).slice(0, isSpoilerImg ? 984 : 1000),
      isSpoilerImg
    );
    const msgId = generateSecureId('msg');
    const dmMeta = await resolveDmParticipantsAsync(room);
    if (sealedSenderBetaEnabled && room.startsWith('dm_')) {
      const sendViewOnce = viewOnceBetaEnabled && isViewOncePost;
      try {
        await sendSealedDmEnvelope({
          roomId: room,
          msgId,
          text: plainTextToSave,
          img: plainImageToSave,
          viewOnce: sendViewOnce,
          dmMeta,
        });
      } catch (err: any) {
        showToast(err?.status === 503 ? t('chat.sealedNoRelay') : err?.message || t('chat.sealedFailed'));
        return;
      }
      setInput('');
      setChatSelectedImage(null);
      setChatImageSpoiler(false);
      setReplyingToMsg(null);
      if (isViewOncePost) setIsViewOncePost(false);
      if (botsBetaEnabled && !sendViewOnce && rawBody) {
        const targetRoom = room;
        const senderId = loginUser.id;
        void bots.runBotsForOutgoingMessage({
          roomId: targetRoom,
          text: rawBody,
          userId: senderId,
          isViewOnce: false,
          sendRoomMessage: async (formattedText) => {
            await publishMessageRecord({
              roomId: targetRoom,
              text: formattedText,
              isAnonymous: false,
            });
          },
          addLocalBotMessage: (reply, formattedText) => {
            const localBotId = generateSecureId('msg');
            const localMsg: any = {
              id: localBotId,
              roomId: targetRoom,
              u: reply.botName,
              t: formattedText,
              time: Date.now(),
              isAnonymous: false,
              isBotLocal: true,
            };
            setAllMessages((prev) => [...prev, localMsg]);
            setDecryptedMessages((prev) => ({
              ...prev,
              [localBotId]: { t: formattedText, failed: false },
            }));
          },
        });
      }
      return;
    }
    const requiresE2ee = isE2eeRequiredRoom(room);

    let finalText = plainTextToSave;
    let finalImage: string | null = plainImageToSave;
    let didEncrypt = false;
    const aesKey = await deriveAesKeyForRoom(
      room,
      Array.isArray((dmMeta as any)?.participants) ? ((dmMeta as any).participants as string[]) : undefined
    );
    if (requiresE2ee && !aesKey) {
      if (room.startsWith('dm_') && e2eeAutoSyncStatus === 'needs_passphrase') {
        showToast('🔑 別端末のE2EE鍵を復元してからDMを送信してください（暗号化保護のため送信を中止しました）');
      } else {
        showToast('🔒 暗号鍵の準備ができていないため、平文送信を防ぐため送信を中止しました');
      }
      return;
    }

    if (aesKey) {
      try {
        if (plainTextToSave) {
          const encRes = await encryptTextWithinLimit(aesKey, plainTextToSave, room, 1000, {
            failClosed: requiresE2ee,
          });
          if (requiresE2ee && !encRes.encrypted) {
            showToast('🔒 本文のE2EE暗号化に失敗したため送信を中止しました');
            return;
          }
          finalText = encRes.value;
          didEncrypt = didEncrypt || encRes.encrypted;
        }
        if (plainImageToSave) {
          let candidateImg = plainImageToSave;
          let encRes = await encryptImageWithinLimit(aesKey, candidateImg, room, 100000, {
            failClosed: requiresE2ee,
          });
          if (!encRes.value) {
            candidateImg = await compressImage(plainImageToSave, true);
            encRes = await encryptImageWithinLimit(aesKey, candidateImg, room, 100000, {
              failClosed: requiresE2ee,
            });
          }
          if (encRes.value && (!requiresE2ee || encRes.encrypted)) {
            finalImage = encRes.value;
            didEncrypt = didEncrypt || encRes.encrypted;
          } else if (requiresE2ee) {
            showToast('🔒 画像サイズ超過または暗号化エラーのため送信を中止しました（平文保存は行いません）');
            return;
          } else {
            showToast('⚠️ 画像サイズが大きすぎるため画像を添付できませんでした');
            finalImage = null;
          }
        }
      } catch (encErr: any) {
        if (requiresE2ee) {
          console.warn('Fail-closed E2EE error:', encErr);
          showToast(`🔒 ${encErr?.message || 'E2EE暗号化に失敗したため送信を中止しました'}`);
          return;
        }
        console.warn('E2EE encryption fallback:', encErr);
      }
    }

    const sendViewOnce = viewOnceBetaEnabled && isViewOncePost && room.startsWith('dm_');
    setInput('');
    setChatSelectedImage(null);
    setChatImageSpoiler(false);
    setReplyingToMsg(null);
    if (isViewOncePost) setIsViewOncePost(false);

    const sendTime = Date.now();
    const effectiveTtlMs = disappearingBetaEnabled
      ? resolveMessageTtlMs(msgDisappearingOverrideMs, activeDisappearingTtlMs)
      : 0;
    const expiresAt = disappearingBetaEnabled ? buildMessageExpiresAt(effectiveTtlMs, sendTime) : undefined;
    const msgDoc: any = { id: msgId, roomId: room, u: loginUser.id, t: finalText, time: sendTime, isAnonymous: isAnonymousPost, ...dmMeta };
    if (sendViewOnce) {
      msgDoc.viewOnce = true;
      msgDoc.viewOnceOpenedBy = {};
    }
    if (expiresAt) msgDoc.expiresAt = expiresAt;
    if (finalImage) {
      msgDoc.img = finalImage;
    }
    if (msgDisappearingOverrideMs !== null) setMsgDisappearingOverrideMs(null);

    if (didEncrypt) {
      const sentCipherSig = `${String(finalText || '').slice(0, 40)}:${String(finalText || '').length}:${String(finalImage || '').slice(0, 32)}:${String(finalImage || '').length}:0`;
      setDecryptedMessages((prev) => ({
        ...prev,
        [msgId]: {
          t: isE2eeText(finalText) ? plainTextToSave : undefined,
          img: isE2eeImage(finalImage) ? (plainImageToSave || undefined) : undefined,
          failed: false,
          cipherSig: sentCipherSig,
        },
      }));
    }

    const updatedMessages = [...allMessages, msgDoc];
    setAllMessages(updatedMessages);
    persistMessagesLight(updatedMessages, safeStorage);

    try { 
      await fb.setDoc(getDocRef('messages', msgDoc.id), msgDoc); 
      const spoilerSafePreview = formatSpoilerPreview(plainTextToSave, t('spoiler.previewLabel'));
      triggerPushForMessage(msgDoc, isConfidentialRoom ? undefined : spoilerSafePreview);
      const mentionedIds = extractMentionUserIds(plainTextToSave);
      if (mentionedIds.length > 0) {
        const allowedRecipients = mentionedIds.filter((targetId) => {
          if (room.startsWith('dm_')) {
            const participants =
              'participants' in dmMeta && Array.isArray(dmMeta.participants) ? dmMeta.participants : [];
            return participants.includes(targetId);
          }
          if (room.startsWith('pri_')) {
            const priRoom = allRoomsList.find((r) => r.id === room);
            if (priRoom && Array.isArray(priRoom.members) && priRoom.members.length > 0) {
              return priRoom.members.includes(targetId);
            }
          }
          return true;
        });
        if (allowedRecipients.length > 0) {
          dispatchInboxNotifications({
            recipientIds: allowedRecipients,
            type: 'mention_message',
            sourceId: msgDoc.id,
            roomId: room,
            roomName: resolveRoomDisplayName(room),
            excerpt: isConfidentialRoom ? '🔒 新着の非公開メッセージ' : spoilerSafePreview,
            isAnonymous: isAnonymousPost,
          });
        }
      }
    } catch (e) { 
      console.warn("Firestore error on message send: using local state fallback", e);
    }

    if (botsBetaEnabled && !sendViewOnce && rawBody && isBotEligibleRoom(room)) {
      const targetRoom = room;
      const senderId = loginUser.id;
      void bots.runBotsForOutgoingMessage({
        roomId: targetRoom,
        text: rawBody,
        userId: senderId,
        isViewOnce: false,
        sendRoomMessage: async (formattedText) => {
          await publishMessageRecord({
            roomId: targetRoom,
            text: formattedText,
            isAnonymous: false,
          });
        },
        addLocalBotMessage: (reply, formattedText) => {
          const localBotId = generateSecureId('msg');
          const localMsg: any = {
            id: localBotId,
            roomId: targetRoom,
            u: reply.botName,
            t: formattedText,
            time: Date.now(),
            isAnonymous: false,
            isBotLocal: true,
          };
          setAllMessages((prev) => [...prev, localMsg]);
          setDecryptedMessages((prev) => ({
            ...prev,
            [localBotId]: { t: formattedText, failed: false },
          }));
        },
      });
    }
  };

  const handleOpenViewOnceMessage = async (msg: any): Promise<{ text: string; img: string | null } | null> => {
    if (!loginUser?.id || !msg?.id || !isViewOnceMessage(msg)) return null;
    if (msg.u === loginUser.id) return null;
    const openedMap = msg.viewOnceOpenedBy && typeof msg.viewOnceOpenedBy === 'object' ? msg.viewOnceOpenedBy : {};
    if (msg.viewOnceConsumed === true || msg.t === VIEW_ONCE_CONSUMED_MARKER || openedMap[loginUser.id]) {
      showToast('この一度きりメッセージは既に表示済みです');
      return null;
    }

    const text = getDisplayMessageText(msg) || '';
    const img = getDisplayMessageImage(msg) || null;
    const isDm = String(msg.roomId || room).startsWith('dm_');
    if (!isDm) return null;

    if (!msg.sealed) {
      try {
        await fb.del(getDocRef('messages', msg.id));
      } catch (err) {
        console.warn('Failed to delete view-once message:', err);
        showToast('一度きりメッセージの消去に失敗したため表示を中止しました');
        return null;
      }
    }

    setAllMessages((prev) => {
      const next = prev.filter((m) => m.id !== msg.id);
      persistMessagesLight(next, safeStorage);
      return next;
    });
    setDecryptedMessages((prev) => {
      if (!prev[msg.id]) return prev;
      const copy = { ...prev };
      delete copy[msg.id];
      return copy;
    });
    return { text, img };
  };

  const handleSendStickerMessage = async (
    sticker: string,
    opts?: { isCustomEmoji?: boolean; label?: string }
  ) => {
    if (checkNeedsLinkGuard()) return;
    if (!loginUser) return;
    if (room.startsWith('dm_')) {
      const dmPeer = resolveDmPeerId(room, loginUser.id);
      if (dmPeer && isUserBlocked(blockedUsers, dmPeer, loginUser.id)) {
        showToast('🚫 ブロック中のユーザーにはスタンプを送信できません（ブロック解除後に送信できます）');
        return;
      }
    }
    if (room.startsWith('pri_') && room !== 'private_rooms' && !getRoomPermissionsForUser(room).sendMessages) {
      showToast('このプライベートルームではスタンプ送信が制限されています');
      return;
    }
    const requiresE2ee = isE2eeRequiredRoom(room);
    const isConfidentialRoom =
      room.startsWith('dm_') || (room.startsWith('pri_') && room !== 'private_rooms');
    const dmMeta = await resolveDmParticipantsAsync(room);
    if (sealedSenderBetaEnabled && room.startsWith('dm_')) {
      setIsStickerMenuOpen(false);
      const msgId = generateSecureId('msg');
      const isImageData =
        typeof sticker === 'string' &&
        (sticker.startsWith('data:image/') || sticker.startsWith('https://'));
      try {
        if (isImageData) {
          const preparedSticker = sticker.startsWith('data:image/')
            ? await compressStickerForLimit(sticker, 52000)
            : sticker;
          const markerText = opts?.isCustomEmoji
            ? `__custom_emoji__:${opts.label || 'emoji'}`
            : '__custom_sticker__';
          await sendSealedDmEnvelope({
            roomId: room,
            msgId,
            text: markerText,
            img: preparedSticker,
            isSticker: true,
            dmMeta,
          });
        } else {
          await sendSealedDmEnvelope({
            roomId: room,
            msgId,
            text: sticker,
            isSticker: true,
            dmMeta,
          });
        }
      } catch (err: any) {
        showToast(err?.status === 503 ? t('chat.sealedNoRelay') : err?.message || t('chat.sealedFailed'));
      }
      return;
    }
    const aesKey = await deriveAesKeyForRoom(
      room,
      Array.isArray((dmMeta as any)?.participants) ? ((dmMeta as any).participants as string[]) : undefined
    );
    if (requiresE2ee && !aesKey) {
      showToast('🔒 暗号鍵が未準備のためスタンプ送信を中止しました');
      return;
    }

    setIsStickerMenuOpen(false);
    const msgId = generateSecureId('msg');

    const isImageData =
      typeof sticker === 'string' &&
      (sticker.startsWith('data:image/') || sticker.startsWith('https://'));
    let msgDoc: any;
    let decryptedEntry: { t?: string; img?: string; failed: boolean } | null = null;

    try {
      if (isImageData) {
        const maxPlainChars = aesKey ? 68000 : 94000;
        const preparedSticker = sticker.startsWith('data:image/')
          ? await compressStickerForLimit(sticker, maxPlainChars)
          : sticker;

        const markerText = opts?.isCustomEmoji
          ? `__custom_emoji__:${opts.label || 'emoji'}`
          : '__custom_sticker__';
        const [encMarker, encImgRaw] = await Promise.all([
          encryptTextWithinLimit(aesKey, markerText, room, 1000, { failClosed: requiresE2ee }),
          encryptImageWithinLimit(aesKey, preparedSticker, room, 99500, { failClosed: requiresE2ee }),
        ]);

        let finalImgValue = encImgRaw.value;
        let finalImgEncrypted = encImgRaw.encrypted;
        if (!finalImgValue && preparedSticker.startsWith('data:image/')) {
          const ultraCompact = await compressStickerForLimit(preparedSticker, 48000);
          const retryEnc = await encryptImageWithinLimit(aesKey, ultraCompact, room, 99500, {
            failClosed: requiresE2ee,
          });
          finalImgValue = retryEnc.value || (!requiresE2ee && ultraCompact.length <= 99500 ? ultraCompact : null);
          finalImgEncrypted = retryEnc.encrypted;
        }

        if (!finalImgValue || (requiresE2ee && (!encMarker.encrypted || !finalImgEncrypted))) {
          showToast('🔒 スタンプ画像の暗号化またはサイズ最適化に失敗したため送信を中止しました');
          return;
        }

        msgDoc = {
          id: msgId,
          roomId: room,
          u: loginUser.id,
          t: encMarker.value,
          img: finalImgValue,
          isSticker: true,
          time: Date.now(),
          isAnonymous: isAnonymousPost,
          ...dmMeta,
        };
        if (disappearingBetaEnabled) {
          const effTtl = resolveMessageTtlMs(msgDisappearingOverrideMs, activeDisappearingTtlMs);
          const exp = buildMessageExpiresAt(effTtl, msgDoc.time);
          if (exp) msgDoc.expiresAt = exp;
          if (msgDisappearingOverrideMs !== null) setMsgDisappearingOverrideMs(null);
        }
        if (encMarker.encrypted || finalImgEncrypted) {
          decryptedEntry = { t: markerText, img: preparedSticker, failed: false };
        }
      } else {
        const encSticker = await encryptTextWithinLimit(aesKey, sticker, room, 1000, {
          failClosed: requiresE2ee,
        });
        if (requiresE2ee && !encSticker.encrypted) {
          showToast('🔒 スタンプのE2EE暗号化に失敗したため送信を中止しました');
          return;
        }
        msgDoc = {
          id: msgId,
          roomId: room,
          u: loginUser.id,
          t: encSticker.value,
          isSticker: true,
          time: Date.now(),
          isAnonymous: isAnonymousPost,
          ...dmMeta,
        };
        if (disappearingBetaEnabled) {
          const effTtl = resolveMessageTtlMs(msgDisappearingOverrideMs, activeDisappearingTtlMs);
          const exp = buildMessageExpiresAt(effTtl, msgDoc.time);
          if (exp) msgDoc.expiresAt = exp;
          if (msgDisappearingOverrideMs !== null) setMsgDisappearingOverrideMs(null);
        }
        if (encSticker.encrypted) {
          decryptedEntry = { t: sticker, failed: false };
        }
      }
    } catch (encErr: any) {
      showToast(`🔒 ${encErr?.message || 'E2EE暗号化に失敗したためスタンプ送信を中止しました'}`);
      return;
    }

    if (decryptedEntry) {
      setDecryptedMessages((prev) => ({
        ...prev,
        [msgId]: decryptedEntry!,
      }));
    }

    const updatedMessages = [...allMessages, msgDoc];
    setAllMessages(updatedMessages);
    persistMessagesLight(updatedMessages, safeStorage);

    try { 
      await fb.setDoc(getDocRef('messages', msgDoc.id), msgDoc); 
      triggerPushForMessage(
        msgDoc,
        isConfidentialRoom ? undefined : opts?.isCustomEmoji ? 'カスタム絵文字を送信しました ✨' : 'スタンプを送信しました 🎨'
      );
    } catch (e) { 
      console.warn("Firestore error on sticker send: using local state fallback", e);
    }
  };

  const handleSetDisappearingTtl = useCallback(
    async (ttlMs: number) => {
      if (!disappearingBetaEnabled || !loginUser?.id || !hasActiveFirebaseOwnership) return;
      if (!isDisappearingEligibleRoom(room)) return;
      const clean = normalizeDisappearingTtlMs(ttlMs);
      setIsSavingDisappearing(true);
      try {
        if (room.startsWith('dm_')) {
          const dmMeta = await resolveDmParticipantsAsync(room);
          const participants = Array.isArray((dmMeta as any)?.participants)
            ? ((dmMeta as any).participants as string[])
            : [];
          const participantUids = Array.isArray((dmMeta as any)?.participantUids)
            ? ((dmMeta as any).participantUids as string[])
            : [];
          if (participants.length !== 2 || participantUids.length === 0) {
            showToast('参加者の認証情報を確認できないため変更できませんでした');
            return;
          }
          const ref = getDocRef('dm_settings', room);
          const existingSnap = await fb.getDoc(ref).catch(() => null);
          const nowTs = Date.now();
          if (existingSnap?.exists?.()) {
            await fb.upd(ref, {
              disappearingTtlMs: clean,
              updatedBy: loginUser.id,
              updatedAt: nowTs,
            });
          } else {
            await fb.setDoc(ref, {
              roomId: room,
              participants,
              participantUids,
              disappearingTtlMs: clean,
              updatedBy: loginUser.id,
              updatedAt: nowTs,
            });
          }
          setDmDisappearingMap((prev) => ({ ...prev, [room]: clean }));
        } else {
          const nowTs = Date.now();
          await fb.upd(getDocRef('rooms', room), {
            disappearingTtlMs: clean,
            disappearingUpdatedBy: loginUser.id,
            disappearingUpdatedAt: nowTs,
          });
          setAllRoomsList((prev) =>
            prev.map((r) =>
              r?.id === room
                ? { ...r, disappearingTtlMs: clean, disappearingUpdatedBy: loginUser.id, disappearingUpdatedAt: nowTs }
                : r
            )
          );
        }
        showToast(
          clean > 0
            ? `消滅メッセージを「${formatDisappearingTtlLabel(clean)}」に設定しました`
            : '消滅メッセージをオフにしました'
        );
      } catch (err: any) {
        showToast('消滅タイマーの更新に失敗しました: ' + (err?.message || '権限エラー'));
      } finally {
        setIsSavingDisappearing(false);
      }
    },
    [disappearingBetaEnabled, loginUser?.id, hasActiveFirebaseOwnership, room]
  );

  const markDocDeleted = (id: string) => {
    setDeletedDocIds(prev => {
      const next = [...prev, id];
      safeStorage.setItem('wase_deleted_docs', JSON.stringify(next));
      return next;
    });
  };

  const handleToggleTweetPin = async (newPin: string | null) => {
    if (!loginUser) return;
    let failed = false;
    try {
      await fb.upd(getDocRef('users', loginUser.id), { pinnedTweet: newPin });
    } catch(err: any) {
      failed = true;
      console.warn("Pin save error:", err);
    }
    const updatedUser = { ...loginUser, pinnedTweet: newPin };
    setLoginUser(updatedUser);
    setPinnedTweetId(newPin);
    try {
      const s = safeStorage.getItem('wase_db_users');
      if (s) {
        const dict = JSON.parse(s);
        dict[updatedUser.id] = updatedUser;
        persistUsersLight(dict, safeStorage);
      }
    } catch(e){}
    if (failed) showToast(newPin ? "⚠️DB一時制限: ローカルで固定しました" : "⚠️DB一時制限: 固定を解除しました");
    else showToast(newPin ? "投稿をタイムライン上部に固定しました 📌" : "固定を解除しました");
  };

  const findExistingBookmark = (targetType: BookmarkTargetType, targetId: string): BookmarkItem | undefined => {
    if (!loginUser?.id) return undefined;
    const expectedId = computeBookmarkDocId(loginUser.id, targetType, targetId);
    return bookmarks.find((b) => b.id === expectedId || (b.targetType === targetType && b.targetId === targetId));
  };

  const resolveRoomDisplayName = (rId?: string): string => {
    if (!rId) return 'トーク';
    if (publicRooms[rId]) return publicRooms[rId];
    if (threadRooms[rId]) return threadRooms[rId];
    if (rId.startsWith('dm_') && loginUser?.id) {
      const peer = resolveDmPeerId(rId, loginUser.id);
      return peer ? `@${peer} とのDM` : 'DM';
    }
    const pri = allRoomsList.find((r) => r.id === rId);
    return pri?.name || 'プライベートルーム';
  };

  const handleSaveOrOpenBookmark = async (
    targetType: BookmarkTargetType,
    item: any,
    roomIdOverride?: string
  ) => {
    if (checkNeedsLinkGuard()) return;
    if (!loginUser?.id) return showToast("ログインしていません");
    if (targetType === 'message' && isViewOnceMessage(item)) {
      showToast("一度きりメッセージはブックマークできません");
      return;
    }
    const uid = fb.auth.currentUser?.uid || currentUser?.uid;
    if (!uid) return showToast("認証セッションを確認中です。少しお待ちください");

    const existing = findExistingBookmark(targetType, item.id);
    if (existing) {
      setBookmarkPickerTarget(existing);
      return;
    }

    if (bookmarks.length >= MAX_BOOKMARKS) {
      showToast(`ブックマークは最大${MAX_BOOKMARKS}件までです。不要なものを整理してください`);
      return;
    }

    const now = Date.now();
    const bmId = computeBookmarkDocId(loginUser.id, targetType, item.id);
    const isAnon = Boolean(item.isAnonymous);
    const safeAuthor = !isAnon && item.u && /^[a-zA-Z0-9_\-]{1,48}$/.test(item.u) ? item.u : 'anon';
    const rawText = formatSpoilerPreview(
      sanitizeMessageText(
        targetType === 'message' ? getDisplayMessageText(item) : String(item.t || '')
      ).trim(),
      t('spoiler.previewLabel')
    );
    const previewText = rawText
      ? rawText.slice(0, 480)
      : item.isSticker
      ? 'スタンプ'
      : item.img
      ? '画像'
      : '投稿';
    const safeImg = targetType === 'message' ? getDisplayMessageImage(item) : (item.img ? sanitizeImageSrc(item.img) : null);
    const targetRoomId = targetType === 'message' ? String(roomIdOverride || item.roomId || room || 'public').slice(0, 128) : undefined;
    const roomLabel = targetRoomId ? resolveRoomDisplayName(targetRoomId).slice(0, 64) : undefined;

    const newBm: BookmarkItem = {
      id: bmId,
      ownerId: loginUser.id,
      ownerUid: uid,
      targetType,
      targetId: String(item.id).slice(0, 128),
      ...(targetRoomId ? { roomId: targetRoomId } : {}),
      ...(roomLabel ? { roomName: roomLabel } : {}),
      listIds: [],
      authorId: safeAuthor,
      isAnonymous: isAnon,
      previewText,
      ...(safeImg && safeImg.length <= 100000 ? { previewImg: safeImg } : {}),
      ...(item.isSticker ? { isSticker: true } : {}),
      sourceTime: typeof item.time === 'number' ? item.time : now,
      note: '',
      createdAt: now,
      updatedAt: now,
    };

    const prevList = bookmarks;
    const nextList = [newBm, ...bookmarks.filter((b) => b.id !== newBm.id)];
    setBookmarks(nextList);
    safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(nextList));
    setRecentSavedBookmark(newBm);
    setTimeout(() => {
      setRecentSavedBookmark((cur) => (cur?.id === newBm.id ? null : cur));
    }, 5500);

    try {
      const personalKey = await derivePersonalAesKey(myE2eeKeyPair);
      const encPreview = await encryptTextWithinLimit(personalKey, previewText, `bm:${loginUser.id}`, 500);
      const encImg = newBm.previewImg
        ? await encryptImageWithinLimit(personalKey, newBm.previewImg, `bm:${loginUser.id}`, 100000)
        : { value: null, encrypted: false };
      const bmDocToSave: any = {
        ...newBm,
        previewText: encPreview.value,
      };
      if (encImg.value) bmDocToSave.previewImg = encImg.value;
      await fb.setDoc(getDocRef('bookmarks', bmId), bmDocToSave);
      showToast("ブックマークに暗号化して保存しました 🔖");
    } catch (err: any) {
      console.warn("Bookmark save error:", err);
      setBookmarks(prevList);
      safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(prevList));
      setRecentSavedBookmark(null);
      showToast("保存に失敗しました: " + (err?.message || "権限制限"));
    }
  };

  const handleToggleBookmarkListMembership = async (bookmarkId: string, listId: string) => {
    if (!loginUser?.id) return;
    const target = bookmarks.find((b) => b.id === bookmarkId);
    if (!target) return;
    const currentIds = Array.isArray(target.listIds) ? target.listIds : [];
    const existsInList = currentIds.includes(listId);
    if (!existsInList && currentIds.length >= MAX_LISTS_PER_BOOKMARK) {
      showToast(`1つの保存アイテムに追加できるリストは最大${MAX_LISTS_PER_BOOKMARK}件です`);
      return;
    }
    const nextIds = existsInList
      ? currentIds.filter((id) => id !== listId)
      : [...currentIds, listId];
    const updatedAt = Date.now();
    const prevBookmarks = bookmarks;
    const nextBookmarks = bookmarks.map((b) =>
      b.id === bookmarkId ? { ...b, listIds: nextIds, updatedAt } : b
    );
    setBookmarks(nextBookmarks);
    safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(nextBookmarks));

    setIsBookmarkBusy(true);
    try {
      await fb.upd(getDocRef('bookmarks', bookmarkId), { listIds: nextIds, updatedAt });
    } catch (err: any) {
      console.warn("Bookmark list toggle error:", err);
      setBookmarks(prevBookmarks);
      safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(prevBookmarks));
      showToast("リスト更新に失敗しました: " + (err?.message || "通信エラー"));
    } finally {
      setIsBookmarkBusy(false);
    }
  };

  const handleUpdateBookmarkNote = async (bookmarkId: string, note: string) => {
    if (!loginUser?.id) return;
    const cleanNote = sanitizeMessageText(note).slice(0, 140);
    const updatedAt = Date.now();
    const prevBookmarks = bookmarks;
    const nextBookmarks = bookmarks.map((b) =>
      b.id === bookmarkId ? { ...b, note: cleanNote, updatedAt } : b
    );
    setBookmarks(nextBookmarks);
    safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(nextBookmarks));

    setIsBookmarkBusy(true);
    try {
      const personalKey = await derivePersonalAesKey(myE2eeKeyPair);
      const encNote = await encryptTextWithinLimit(personalKey, cleanNote, `bm:${loginUser.id}`, 140);
      await fb.upd(getDocRef('bookmarks', bookmarkId), { note: encNote.value, updatedAt });
      showToast("メモを暗号化して保存しました");
    } catch (err: any) {
      console.warn("Bookmark note update error:", err);
      setBookmarks(prevBookmarks);
      safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(prevBookmarks));
      showToast("メモの保存に失敗しました");
    } finally {
      setIsBookmarkBusy(false);
    }
  };

  const handleRemoveBookmark = async (bookmarkId: string) => {
    if (!loginUser?.id) return;
    const prevBookmarks = bookmarks;
    const nextBookmarks = bookmarks.filter((b) => b.id !== bookmarkId);
    setBookmarks(nextBookmarks);
    safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(nextBookmarks));
    if (recentSavedBookmark?.id === bookmarkId) setRecentSavedBookmark(null);

    setIsBookmarkBusy(true);
    try {
      await fb.del(getDocRef('bookmarks', bookmarkId));
      showToast("ブックマークを解除しました");
    } catch (err: any) {
      console.warn("Bookmark delete error:", err);
      setBookmarks(prevBookmarks);
      safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(prevBookmarks));
      showToast("解除に失敗しました: " + (err?.message || "権限制限"));
    } finally {
      setIsBookmarkBusy(false);
    }
  };

  const handleCreateOrUpdateBookmarkList = async (
    data: { id?: string; name: string; emoji: string; description: string },
    assignToBookmarkId?: string
  ): Promise<boolean> => {
    if (!loginUser?.id) {
      showToast("ログインしていません");
      return false;
    }
    const uid = fb.auth.currentUser?.uid || currentUser?.uid;
    if (!uid) {
      showToast("認証セッションを確認中です");
      return false;
    }
    const cleanName = sanitizeMessageText(data.name).trim().slice(0, 32);
    const cleanEmoji = (data.emoji || '📌').trim().slice(0, 16) || '📌';
    const cleanDesc = sanitizeMessageText(data.description || '').trim().slice(0, 120);
    if (!cleanName) {
      showToast("リスト名を入力してください");
      return false;
    }

    const now = Date.now();
    if (data.id) {
      const prevLists = bookmarkLists;
      const nextLists = bookmarkLists.map((l) =>
        l.id === data.id
          ? { ...l, name: cleanName, emoji: cleanEmoji, description: cleanDesc, updatedAt: now }
          : l
      );
      setBookmarkLists(nextLists);
      safeStorage.setItem(`wase_bookmark_lists_${loginUser.id}`, JSON.stringify(nextLists));
      try {
        await fb.upd(getDocRef('bookmark_lists', data.id), {
          name: cleanName,
          emoji: cleanEmoji,
          description: cleanDesc,
          updatedAt: now,
        });
        showToast("まとめリストを更新しました");
        return true;
      } catch (err: any) {
        console.warn("Bookmark list update error:", err);
        setBookmarkLists(prevLists);
        safeStorage.setItem(`wase_bookmark_lists_${loginUser.id}`, JSON.stringify(prevLists));
        showToast("リストの更新に失敗しました");
        return false;
      }
    }

    if (bookmarkLists.length >= MAX_BOOKMARK_LISTS) {
      showToast(`まとめリストは最大${MAX_BOOKMARK_LISTS}件までです`);
      return false;
    }

    const newListId = generateSecureId('bmlist');
    const newList: BookmarkListItem = {
      id: newListId,
      ownerId: loginUser.id,
      ownerUid: uid,
      name: cleanName,
      emoji: cleanEmoji,
      description: cleanDesc,
      createdAt: now,
      updatedAt: now,
    };

    const prevLists = bookmarkLists;
    const nextLists = [newList, ...bookmarkLists];
    setBookmarkLists(nextLists);
    safeStorage.setItem(`wase_bookmark_lists_${loginUser.id}`, JSON.stringify(nextLists));

    try {
      await fb.setDoc(getDocRef('bookmark_lists', newListId), newList);
      if (assignToBookmarkId) {
        await handleToggleBookmarkListMembership(assignToBookmarkId, newListId);
      }
      showToast(`「${cleanEmoji} ${cleanName}」を作成しました`);
      return true;
    } catch (err: any) {
      console.warn("Bookmark list create error:", err);
      setBookmarkLists(prevLists);
      safeStorage.setItem(`wase_bookmark_lists_${loginUser.id}`, JSON.stringify(prevLists));
      showToast("リストの作成に失敗しました: " + (err?.message || "権限制限"));
      return false;
    }
  };

  const handleDeleteBookmarkList = async (listId: string) => {
    if (!loginUser?.id) return;
    const prevLists = bookmarkLists;
    const nextLists = bookmarkLists.filter((l) => l.id !== listId);
    setBookmarkLists(nextLists);
    safeStorage.setItem(`wase_bookmark_lists_${loginUser.id}`, JSON.stringify(nextLists));
    if (activeBookmarkFilter === listId) setActiveBookmarkFilter('all');

    try {
      await fb.del(getDocRef('bookmark_lists', listId));
      const affected = bookmarks.filter((b) => (b.listIds || []).includes(listId));
      const updatedAt = Date.now();
      if (affected.length > 0) {
        const nextBookmarks = bookmarks.map((b) =>
          (b.listIds || []).includes(listId)
            ? { ...b, listIds: b.listIds.filter((x) => x !== listId), updatedAt }
            : b
        );
        setBookmarks(nextBookmarks);
        safeStorage.setItem(`wase_bookmarks_${loginUser.id}`, JSON.stringify(nextBookmarks));
        await Promise.all(
          affected.map((b) =>
            fb.upd(getDocRef('bookmarks', b.id), {
              listIds: b.listIds.filter((x) => x !== listId),
              updatedAt,
            }).catch(() => {})
          )
        );
      }
      showToast("まとめリストを削除しました");
    } catch (err: any) {
      console.warn("Bookmark list delete error:", err);
      setBookmarkLists(prevLists);
      safeStorage.setItem(`wase_bookmark_lists_${loginUser.id}`, JSON.stringify(prevLists));
      showToast("リストの削除に失敗しました");
    }
  };

  const getShareRoomOptions = (): ShareTargetRoomOption[] => {
    if (!loginUser?.id) return [];
    const options: ShareTargetRoomOption[] = [];
    const seen = new Set<string>();

    allFriends.forEach((f) => {
      const peerId = f.user === loginUser.id ? f.friend : f.user;
      if (!peerId) return;
      const dmId = 'dm_' + [loginUser.id, peerId].sort().join('_');
      if (!seen.has(dmId)) {
        seen.add(dmId);
        options.push({ id: dmId, label: `DM: @${peerId}`, category: 'dm' });
      }
    });

    allRoomsList.forEach((r) => {
      if (
        r?.id &&
        r.isPrivate &&
        !seen.has(r.id) &&
        (r.creator === loginUser.id || (Array.isArray(r.members) && r.members.includes(loginUser.id)))
      ) {
        seen.add(r.id);
        options.push({ id: r.id, label: `🔒 ${r.name || r.id}`, category: 'private' });
      }
    });

    Object.entries(publicRooms).forEach(([rId, rName]) => {
      if (!seen.has(rId)) {
        seen.add(rId);
        options.push({ id: rId, label: `🌐 ${String(rName)}`, category: 'public' });
      }
    });

    return options;
  };

  const handleShareBookmarkListToRoom = async (
    targetRoomId: string,
    list: BookmarkListItem,
    items: BookmarkItem[]
  ) => {
    if (checkNeedsLinkGuard()) return;
    if (!loginUser?.id) return showToast("ログインしていません");
    if (items.length === 0) return showToast("共有するアイテムがリストに入っていません");

    const text = sanitizeMessageText(formatBookmarkShareText(list, items));
    const msgId = generateSecureId('msg');
    const dmMeta = await resolveDmParticipantsAsync(targetRoomId);
    const msgDoc: any = {
      id: msgId,
      roomId: targetRoomId,
      u: loginUser.id,
      t: text,
      time: Date.now(),
      isAnonymous: false,
      ...dmMeta,
    };

    try {
      if (targetRoomId.startsWith('dm_')) {
        await publishMessageRecord({
          roomId: targetRoomId,
          text,
          isAnonymous: false,
        });
      } else {
        await fb.setDoc(getDocRef('messages', msgId), msgDoc);
        const updatedMessages = [...allMessages, msgDoc];
        setAllMessages(updatedMessages);
        persistMessagesLight(updatedMessages, safeStorage);
        triggerPushForMessage(msgDoc);
      }
      showToast(`「${list.name}」を${resolveRoomDisplayName(targetRoomId)}へ共有しました！`);
    } catch (err: any) {
      console.warn("Share bookmark list error:", err);
      showToast(err?.status === 503 ? t('chat.sealedNoRelay') : "共有メッセージの送信に失敗しました: " + (err?.message || "権限制限"));
    }
  };

  const isMentionChatRoom =
    room !== 'public_rooms' &&
    room !== 'thread_rooms' &&
    room !== 'private_rooms' &&
    (room === 'public' ||
      room === 'public_24h' ||
      room.startsWith('room_') ||
      room.startsWith('pri_') ||
      room.startsWith('dm_') ||
      Boolean(publicRooms[room]) ||
      Boolean(threadRooms[room]));

  const activeRoomAuthorsSig = useMemo(() => {
    if (!isMentionChatRoom) return '';
    const ids = new Set<string>();
    for (const m of allMessages) {
      if (m?.roomId === room && m?.u && !m?.isAnonymous) {
        ids.add(m.u);
      }
    }
    return Array.from(ids).sort().join(',');
  }, [isMentionChatRoom, room, allMessages]);

  const mentionCandidates = useMemo<MentionCandidate[]>(() => {
    if (!dbUsers || !loginUser?.id) return [];
    const friendSet = new Set<string>(
      Array.isArray(dbUsers[loginUser.id]?.friends) ? dbUsers[loginUser.id].friends : []
    );
    allFriends.forEach((f: any) => {
      if (f?.user === loginUser.id && f?.friend) friendSet.add(f.friend);
      if (f?.friend === loginUser.id && f?.user) friendSet.add(f.user);
    });

    const roomMemberSet = new Set<string>(
      activeRoomAuthorsSig ? activeRoomAuthorsSig.split(',').filter(Boolean) : []
    );
    if (isMentionChatRoom) {
      if (room.startsWith('dm_')) {
        const peer = resolveDmPeerId(room, loginUser.id);
        if (peer) roomMemberSet.add(peer);
      } else if (room.startsWith('pri_')) {
        const priRoom = allRoomsList.find((r) => r.id === room);
        if (Array.isArray(priRoom?.members)) {
          priRoom.members.forEach((m: string) => roomMemberSet.add(m));
        }
      }
    }

    return Object.keys(dbUsers)
      .filter((uid) => uid && uid !== loginUser.id && /^[a-zA-Z0-9_\-]{1,48}$/.test(uid))
      .map((uid) => {
        const uDoc = dbUsers[uid];
        return {
          id: uid,
          name: typeof uDoc?.name === 'string' ? uDoc.name : undefined,
          avatarUrl: typeof uDoc?.avatarUrl === 'string' ? uDoc.avatarUrl : undefined,
          isOfficial: Boolean(uDoc?.isOfficial),
          isVerified: isOfficialUserVerified(uDoc),
          isFriend: friendSet.has(uid),
          isRoomMember: roomMemberSet.has(uid),
        };
      });
  }, [dbUsers, loginUser?.id, allFriends, activeRoomAuthorsSig, isMentionChatRoom, allRoomsList, room]);

  const dispatchInboxNotifications = async (params: {
    recipientIds: string[];
    type: InboxNotificationType;
    sourceId: string;
    parentId?: string;
    roomId?: string;
    roomName?: string;
    excerpt: string;
    isAnonymous?: boolean;
    deterministicKeyParts?: string[];
  }) => {
    const senderUid = fb.auth.currentUser?.uid || currentUser?.uid || '';
    if (!loginUser?.id || !senderUid || !hasActiveFirebaseOwnership) return;

    const uniqueRecipients = Array.from(new Set(params.recipientIds)).filter(
      (rid) => rid && rid !== loginUser.id && /^[a-zA-Z0-9_\-]{1,48}$/.test(rid)
    );
    if (uniqueRecipients.length === 0) return;

    const cleanExcerpt = sanitizeMessageText(String(params.excerpt || '')).trim().slice(0, 120) || '投稿';
    const createdAt = Date.now();

    await Promise.all(
      uniqueRecipients.map(async (recipientId) => {
        try {
          const targetDoc = dbUsers?.[recipientId];
          const recipientUid =
            (typeof targetDoc?.authUid === 'string' && targetDoc.authUid) ||
            (Array.isArray(targetDoc?.authUids) && typeof targetDoc.authUids[0] === 'string'
              ? targetDoc.authUids[0]
              : '');
          if (!recipientUid) return;

          const notifId = params.deterministicKeyParts
            ? computeDeterministicNotifId([...params.deterministicKeyParts, recipientId])
            : generateSecureId('notif');

          const payload: InboxNotificationItem = {
            id: notifId,
            recipientId,
            recipientUid,
            senderId: loginUser.id,
            senderUid,
            type: params.type,
            sourceId: String(params.sourceId).slice(0, 128),
            ...(params.parentId ? { parentId: String(params.parentId).slice(0, 128) } : {}),
            ...(params.roomId ? { roomId: String(params.roomId).slice(0, 128) } : {}),
            ...(params.roomName ? { roomName: String(params.roomName).slice(0, 64) } : {}),
            excerpt: cleanExcerpt,
            ...(typeof params.isAnonymous === 'boolean' ? { isAnonymous: params.isAnonymous } : {}),
            isRead: false,
            createdAt,
          };

          await fb.setDoc(getDocRef('inbox_notifications', notifId), payload);
        } catch (err) {
          console.warn('Inbox notification dispatch skipped:', err);
        }
      })
    );
  };

  const {
    isEconomyBusy,
    handleBuySticker,
    handleBuyTheme,
    handleToggleStickerReaction,
    handleSendPublicCheer,
    handleClaimPublicCheer,
    handleCancelPublicCheer,
    handleBoostSpotlight,
    handleBuyFrame,
    handleApplyFrame,
    handleCreateFrame,
    handleClaimMissionReward,
  } = useCreatorEconomy({
    loginUser,
    setLoginUser,
    currentUser,
    dbUsers,
    shopStickerPacks,
    setShopFrames,
    setActiveCustomTheme,
    setActiveTweetFrameId,
    setActiveBlogFrameId,
    setTweets,
    setBlogs,
    selectedBlog,
    setSelectedBlog,
    setPublicCheers,
    setSpotlightBoosts,
    setCheerSheetTarget,
    setSessionMissionProgress,
    checkNeedsLinkGuard,
    dispatchInboxNotifications,
    showToast,
  });

  const handleMarkInboxNotificationRead = async (notifId: string) => {
    if (!loginUser?.id) return;
    const prevList = inboxNotifications;
    const nextList = inboxNotifications.map((n) => (n.id === notifId ? { ...n, isRead: true } : n));
    setInboxNotifications(nextList);
    safeStorage.setItem(`wase_inbox_notifications_${loginUser.id}`, JSON.stringify(nextList));
    try {
      await fb.upd(getDocRef('inbox_notifications', notifId), { isRead: true });
    } catch (err) {
      console.warn('Mark inbox read warning:', err);
      setInboxNotifications(prevList);
      safeStorage.setItem(`wase_inbox_notifications_${loginUser.id}`, JSON.stringify(prevList));
    }
  };

  const handleMarkAllInboxNotificationsRead = async () => {
    if (!loginUser?.id) return;
    const unreadItems = inboxNotifications.filter((n) => !n.isRead);
    const prevList = inboxNotifications;
    const nextList = inboxNotifications.map((n) => ({ ...n, isRead: true }));
    setInboxNotifications(nextList);
    safeStorage.setItem(`wase_inbox_notifications_${loginUser.id}`, JSON.stringify(nextList));
    setNotifications([]);
    safeStorage.removeItem('wasechat_notifications');

    if (unreadItems.length > 0) {
      try {
        await Promise.all(
          unreadItems.map((n) => fb.upd(getDocRef('inbox_notifications', n.id), { isRead: true }))
        );
      } catch (err) {
        console.warn('Mark all inbox read warning:', err);
        setInboxNotifications(prevList);
        safeStorage.setItem(`wase_inbox_notifications_${loginUser.id}`, JSON.stringify(prevList));
      }
    }
    showToast('すべての通知を既読にしました');
  };

  const handleClearAllInboxNotifications = async () => {
    if (!loginUser?.id) return;
    const prevList = inboxNotifications;
    setInboxNotifications([]);
    safeStorage.removeItem(`wase_inbox_notifications_${loginUser.id}`);
    setNotifications([]);
    safeStorage.removeItem('wasechat_notifications');

    if (prevList.length > 0) {
      try {
        await Promise.all(prevList.map((n) => fb.del(getDocRef('inbox_notifications', n.id)).catch(() => {})));
      } catch (err) {
        console.warn('Clear all inbox notifications warning:', err);
      }
    }
    showToast('通知ボックスをクリアしました');
  };

  const handleNavigateInboxItem = async (item: InboxNotificationItem) => {
    setNotificationsOpen(false);
    if (item.type === 'qa_reply') {
      setSelectedBlog(null);
      setSettingsInitialTab('faq');
      setRoom('settings_page');
      return;
    }
    if (item.type === 'mention_message' && item.roomId) {
      setSelectedBlog(null);
      setRoom(item.roomId);
      return;
    }
    if (item.type === 'cheer_blog' || (item.type === 'sticker_react' && item.roomName === 'blog')) {
      const existingBlog = blogs.find((b) => b.id === item.sourceId);
      if (existingBlog) {
        setSelectedBlog(existingBlog);
        setRoom('blog_view');
        return;
      }
      try {
        const snap = await fb.getDoc(getDocRef('blogs', item.sourceId));
        if (snap.exists()) {
          const blogData = { id: snap.id, ...snap.data() };
          setSelectedBlog(blogData);
          setRoom('blog_view');
          return;
        }
      } catch {}
    }
    setSelectedBlog(null);
    const targetTweetId = item.parentId || item.sourceId;
    if (targetTweetId) {
      const targetTweet = tweets.find((t) => t.id === targetTweetId);
      if (targetTweet && !canViewTweet(targetTweet, loginUser?.id, dbUsers)) {
        showToast('🔒 この投稿は鍵垢の公開範囲外のため閲覧できません');
        return;
      }
      if (!targetTweet && item.senderId && !canViewUserTimeline(item.senderId, loginUser?.id, dbUsers)) {
        showToast('🔒 この投稿は鍵垢の公開範囲外のため閲覧できません');
        return;
      }
    }
    setRoom('timeline');
    setTimelineTab('all');
    if (targetTweetId) {
      if (item.type === 'reply_tweet' || item.type === 'mention_reply') {
        setExpandedReplies((prev: any) => ({ ...prev, [targetTweetId]: true }));
      }
      setFocusedTweetId(targetTweetId);
    }
  };

  const visibleInboxNotifications = useMemo(
    () =>
      inboxNotifications.filter(
        (n) => !(!n?.isAnonymous && isUserBlocked(blockedUsers, n?.senderId, loginUser?.id))
      ),
    [inboxNotifications, blockedUsers, loginUser?.id]
  );

  const visibleSessionNotifications = useMemo(
    () => notifications.filter((s) => !isUserBlocked(blockedUsers, s?.u, loginUser?.id)),
    [notifications, blockedUsers, loginUser?.id]
  );

  const myQaQuestions = useMemo<QaQuestionRow[]>(() => {
    if (!loginUser?.id) return [];
    return (bugs || [])
      .filter((doc) => doc?.u === loginUser.id && isQaSubmissionDoc(doc))
      .map((doc) => parseQaBugDoc(doc))
      .filter((row): row is QaQuestionRow => Boolean(row))
      .sort((a, b) => b.submittedAtMs - a.submittedAtMs);
  }, [bugs, loginUser?.id]);

  useEffect(() => {
    if (room !== 'settings_page' && settingsInitialTab !== 'general') {
      setSettingsInitialTab('general');
    }
  }, [room, settingsInitialTab]);

  const unreadInboxCount =
    visibleInboxNotifications.filter((n) => !n.isRead).length +
    visibleSessionNotifications.filter((s) => {
      const rawSource = String(s?.id || '').replace(/^(msg_|tweet_)/, '');
      return !visibleInboxNotifications.some((n) => n.sourceId === rawSource);
    }).length;

  const handleDeleteTweet = async (tweet: any) => {
    if (!tweet) return;
    if (!isAdmin && tweet.u !== loginUser?.id) {
      showToast("削除は投稿者本人または管理者のみ実行できます");
      setConfirmTweetDeleteTarget(null);
      return;
    }
    setIsPending(true);
    try {
      await fb.del(getDocRef('timeline', tweet.id));
      markDocDeleted(tweet.id);
      const updated = tweets.filter(t => t.id !== tweet.id);
      setTweets(updated);
      persistListLight('wase_tweets', updated, 30, safeStorage);
      showToast("投稿をFirestoreから完全に削除しました 🗑️");
    } catch (err: any) {
      console.error("Firestore error on tweet delete:", err);
      showToast("削除に失敗しました: " + (err?.message || "権限エラー"));
    } finally {
      setConfirmTweetDeleteTarget(null);
      setIsPending(false);
    }
  };

  const handleDeleteMessage = async (msg: any) => {
    if (!msg) return;
    const canDeleteByRoomPerm =
      typeof msg.roomId === 'string' &&
      msg.roomId.startsWith('pri_') &&
      msg.roomId !== 'private_rooms' &&
      getRoomPermissionsForUser(msg.roomId).deleteOthersMessages;
    if (!isAdmin && msg.u !== loginUser?.id && !canDeleteByRoomPerm) {
      showToast("削除は投稿者本人または削除権限のある管理者のみ実行できます");
      setConfirmDeleteTarget(null);
      return;
    }
    setIsPending(true);
    try {
      await fb.del(getDocRef('messages', msg.id));
      markDocDeleted(msg.id);
      const updated = allMessages.filter(m => m.id !== msg.id);
      setAllMessages(updated);
      persistMessagesLight(updated, safeStorage);
      showToast("メッセージをFirestoreから完全に削除しました 🗑️");
    } catch (err: any) {
      console.error("Firestore error on message delete:", err);
      showToast("削除に失敗しました: " + (err?.message || "権限エラー"));
    } finally {
      setConfirmDeleteTarget(null);
      setIsPending(false);
    }
  };

  const handleDeleteReply = async (reply: any) => {
    if (!reply) return;
    if (!isAdmin && reply.u !== loginUser?.id) {
      showToast("削除は投稿者本人または管理者のみ実行できます");
      setConfirmReplyDeleteTarget(null);
      return;
    }
    setIsPending(true);
    try {
      await fb.del(getDocRef('replies', reply.id));
      markDocDeleted(reply.id);
      const updated = allReplies.filter(r => r.id !== reply.id);
      setAllReplies(updated);
      persistListLight('wase_all_replies', updated, 35, safeStorage);
      showToast("返信をFirestoreから完全に削除しました 🗑️");
    } catch (err: any) {
      console.error("Firestore error on reply delete:", err);
      showToast("削除に失敗しました: " + (err?.message || "権限エラー"));
    } finally {
      setConfirmReplyDeleteTarget(null);
      setIsPending(false);
    }
  };

  const openEditPostModal = (
    target:
      | { kind: 'message'; item: any }
      | { kind: 'tweet'; item: any }
      | { kind: 'reply'; item: any }
      | { kind: 'blog'; item: any }
  ) => {
    if (!loginUser) return showToast('ログインしていません');
    setEditingPostTarget(target);
    if (target.kind === 'message') {
      setEditPostText(parseSpoilerImageText(getDisplayMessageText(target.item) || '').bodyText);
    } else if (target.kind === 'tweet') {
      setEditPostText(parseSpoilerImageText(target.item.t || '').bodyText);
      setEditPostVisibility(getEffectiveTweetVisibility(target.item, dbUsers));
    } else if (target.kind === 'reply') {
      setEditPostText(target.item.t || '');
    } else if (target.kind === 'blog') {
      setEditBlogTitle(target.item.title || '');
      setEditBlogList(target.item.listName || '');
      setEditBlogContent(target.item.content || '');
      setEditBlogIsCollaborative(Boolean(target.item.isCollaborative));
      setEditBlogCollaborators(getBlogCollaborators(target.item));
      setEditBlogOpenedAt(
        typeof target.item.editedAt === 'number' && target.item.editedAt > 0
          ? target.item.editedAt
          : Date.now()
      );
      setEditBlogNotifyRoomId('');
    }
  };

  const handleSaveEditedPost = async (bypassPolicyWarning: unknown = false) => {
    if (!editingPostTarget || !loginUser) return;
    if (checkNeedsLinkGuard()) return;
    const skipPolicyWarn = bypassPolicyWarning === true;
    const editCheckText =
      editingPostTarget.kind === 'blog'
        ? `${editBlogTitle.trim()}\n${editBlogContent.trim()}`
        : sanitizeMessageText(editPostText).trim();
    const editRoomId = editingPostTarget.kind === 'message' ? (editingPostTarget.item.roomId || room) : '';
    const isEditConfidential =
      editingPostTarget.kind === 'message' &&
      (editRoomId.startsWith('dm_') || (editRoomId.startsWith('pri_') && editRoomId !== 'private_rooms'));
    if (
      editCheckText &&
      !guardPolicyViolation(
        editCheckText,
        {
          context:
            editingPostTarget.kind === 'blog'
              ? 'blog'
              : editingPostTarget.kind === 'reply'
                ? 'reply'
                : editingPostTarget.kind === 'tweet'
                  ? 'tweet'
                  : 'message',
          targetLabel: '編集内容',
          isConfidential: isEditConfidential,
          scopeKey: `edit:${editingPostTarget.kind}:${loginUser.id}`,
          bypassWarning: skipPolicyWarn,
        },
        () => { void handleSaveEditedPost(true); }
      )
    ) {
      return;
    }
    const now = Date.now();
    setIsPending(true);
    try {
      if (editingPostTarget.kind === 'message') {
        const msg = editingPostTarget.item;
        const hadSpoilerImg = Boolean(msg.img && parseSpoilerImageText(getDisplayMessageText(msg)).isSpoilerImage);
        const cleanBody = sanitizeMessageText(editPostText).trim();
        const cleanText = encodeSpoilerImageText(cleanBody, hadSpoilerImg).slice(0, 1000);
        if (!cleanText && !msg.img) {
          showToast('メッセージ本文を入力してください');
          setIsPending(false);
          return;
        }
        const targetRoomId = msg.roomId || room;
        const participants = Array.isArray(msg.participants) ? msg.participants : undefined;
        const requiresE2ee = isE2eeRequiredRoom(targetRoomId) || isE2eeText(msg.t);
        const aesKey = await deriveAesKeyForRoom(targetRoomId, participants);
        if (requiresE2ee && cleanText && !aesKey) {
          showToast('🔒 暗号鍵が未準備のため暗号化メッセージの編集を中止しました');
          setIsPending(false);
          return;
        }
        let finalText = cleanText;
        let didEncrypt = false;
        if (aesKey && cleanText) {
          const encRes = await encryptTextWithinLimit(aesKey, cleanText, targetRoomId, 1000, {
            failClosed: requiresE2ee,
          });
          if (requiresE2ee && !encRes.encrypted) {
            showToast('🔒 編集内容のE2EE暗号化に失敗したため保存を中止しました');
            setIsPending(false);
            return;
          }
          finalText = encRes.value;
          didEncrypt = encRes.encrypted;
        }
        try {
          await fb.upd(getDocRef('messages', msg.id), { t: finalText, editedAt: now });
        } catch (err: any) {
          await fb.upd(getDocRef('messages', msg.id), { t: finalText });
        }
        if (didEncrypt) {
          const editedCipherSig = `${String(finalText || '').slice(0, 40)}:${String(finalText || '').length}:${String(msg.img || '').slice(0, 32)}:${String(msg.img || '').length}:${now}`;
          setDecryptedMessages((prev) => ({
            ...prev,
            [msg.id]: { ...(prev[msg.id] || {}), t: cleanText, failed: false, cipherSig: editedCipherSig },
          }));
        }
        const updatedMsgs = allMessages.map((m) =>
          m.id === msg.id ? { ...m, t: finalText, editedAt: now } : m
        );
        setAllMessages(updatedMsgs);
        persistMessagesLight(updatedMsgs, safeStorage);
        setEditingPostTarget(null);
        showToast('メッセージを編集しました ✏️');
      } else if (editingPostTarget.kind === 'tweet') {
        const tweet = editingPostTarget.item;
        const hadSpoilerImg = Boolean(tweet.img && parseSpoilerImageText(tweet.t).isSpoilerImage);
        const cleanBody = sanitizeMessageText(editPostText).trim();
        const cleanText = encodeSpoilerImageText(cleanBody, hadSpoilerImg).slice(0, 200);
        if (!cleanText && !tweet.img) {
          showToast('投稿内容を入力してください');
          setIsPending(false);
          return;
        }
        const payloadWithEdited: any = { t: cleanText, visibility: editPostVisibility, editedAt: now };
        const payloadCompat: any = { t: cleanText, visibility: editPostVisibility };
        try {
          await fb.upd(getDocRef('timeline', tweet.id), payloadWithEdited);
        } catch {
          await fb.upd(getDocRef('timeline', tweet.id), payloadCompat);
        }
        if (editPostVisibility !== (tweet.visibility || 'public')) {
          try {
            const relRepliesSnap = await fb.getDocs(
              fb.query(getColRef('replies'), fb.where('tweetId', '==', tweet.id))
            );
            await Promise.all(
              relRepliesSnap.docs.map((rd: any) =>
                fb.upd(getDocRef('replies', rd.id), { tweetVisibility: editPostVisibility }).catch(() => {})
              )
            );
          } catch {}
          setAllReplies((prev) =>
            prev.map((r) => (r.tweetId === tweet.id ? { ...r, tweetVisibility: editPostVisibility } : r))
          );
        }
        const updatedTweets = tweets.map((tw) =>
          tw.id === tweet.id ? { ...tw, t: cleanText, visibility: editPostVisibility, editedAt: now } : tw
        );
        setTweets(updatedTweets);
        persistListLight('wase_tweets', updatedTweets, 30, safeStorage);
        setEditingPostTarget(null);
        showToast('投稿を編集しました ✏️');
      } else if (editingPostTarget.kind === 'reply') {
        const rep = editingPostTarget.item;
        const cleanText = sanitizeMessageText(editPostText).trim().slice(0, 500);
        if (!cleanText) {
          showToast('返信内容を入力してください');
          setIsPending(false);
          return;
        }
        try {
          await fb.upd(getDocRef('replies', rep.id), { t: cleanText, editedAt: now });
        } catch {
          await fb.upd(getDocRef('replies', rep.id), { t: cleanText });
        }
        const updatedReplies = allReplies.map((r) =>
          r.id === rep.id ? { ...r, t: cleanText, editedAt: now } : r
        );
        setAllReplies(updatedReplies);
        persistListLight('wase_all_replies', updatedReplies, 35, safeStorage);
        setEditingPostTarget(null);
        showToast('返信を編集しました ✏️');
      } else if (editingPostTarget.kind === 'blog') {
        const blog = editingPostTarget.item;
        const title = editBlogTitle.trim().slice(0, 120);
        const listName = editBlogList.trim().slice(0, 64);
        const content = editBlogContent.trim().slice(0, 30000);
        if (!title || !content) {
          showToast('タイトルと本文を入力してください');
          setIsPending(false);
          return;
        }
        const blogKey = await deriveSharedScopeAesKey('blogs');
        const encTitle = await encryptTextWithinLimit(blogKey, title, 'blogs', 120);
        const encContent = await encryptTextWithinLimit(blogKey, content, 'blogs', 30000);
        const canManageCollab = collaborativeBlogBetaEnabled && canManageBlogCollaborators(blog, loginUser.id, isAdmin);
        const updatePayload: Record<string, any> = {
          title: encTitle.value,
          listName: listName || null,
          content: encContent.value,
          editedAt: now,
          lastEditedBy: loginUser.id,
        };
        const localPatch: Record<string, any> = {
          title,
          listName: listName || null,
          content,
          editedAt: now,
          lastEditedBy: loginUser.id,
        };
        if (canManageCollab) {
          const normalizedCollabs = editBlogIsCollaborative
            ? normalizeCollaboratorIds(editBlogCollaborators, blog.u)
            : [];
          const collabUids =
            editBlogIsCollaborative && normalizedCollabs.length > 0
              ? resolveCollaboratorUids(normalizedCollabs, dbUsers)
              : [];
          updatePayload.isCollaborative = Boolean(editBlogIsCollaborative);
          updatePayload.collaborators = normalizedCollabs;
          updatePayload.collaboratorUids = collabUids;
          localPatch.isCollaborative = Boolean(editBlogIsCollaborative);
          localPatch.collaborators = normalizedCollabs;
          localPatch.collaboratorUids = collabUids;
        }
        await fb.upd(getDocRef('blogs', blog.id), updatePayload);
        const updatedBlogs = blogs.map((b) =>
          b.id === blog.id ? { ...b, ...localPatch } : b
        );
        setBlogs(updatedBlogs);
        if (selectedBlog?.id === blog.id) {
          setSelectedBlog({ ...selectedBlog, ...localPatch });
        }
        const pendingUpdateNotifyRoom = editBlogNotifyRoomId;
        setEditBlogNotifyRoomId('');
        setEditingPostTarget(null);
        if (pendingUpdateNotifyRoom) {
          try {
            await notifyRoomOfBlog({
              targetRoomId: pendingUpdateNotifyRoom,
              blogId: blog.id,
              action: 'update',
              title,
              content,
              listName: listName || null,
              authorId: blog.u || loginUser.id,
              collaborators: localPatch.collaborators || getBlogCollaborators(blog),
            });
            showToast('ブログを更新し、ルームへ通知カードを送信しました');
          } catch {
            showToast('ブログは更新しましたが、ルーム通知の送信に失敗しました');
          }
        } else {
          showToast('ブログを暗号化して更新しました 🔒');
        }
      }
    } catch (err: any) {
      console.error('Edit post error:', err);
      showToast('編集の保存に失敗しました: ' + (err?.message || '権限エラー'));
    } finally {
      setIsPending(false);
    }
  };

  const handleDeleteNews = async (news: any) => {
    if (!news) return;
    if (!isAdmin) {
      showToast("削除は管理者のみ実行できます");
      setConfirmNewsDeleteTarget(null);
      return;
    }
    setIsPending(true);
    try {
      await fb.del(getDocRef('news', news.id));
      markDocDeleted(news.id);
      const updated = newsList.filter(n => n.id !== news.id);
      setNewsList(updated);
      safeStorage.setItem('wase_news_list', JSON.stringify(updated));
      showToast("ニュースをFirestoreから完全に削除しました 🗑️");
    } catch (err: any) {
      console.error("Firestore error on news delete:", err);
      showToast("削除に失敗しました: " + (err?.message || "権限エラー"));
    } finally {
      setConfirmNewsDeleteTarget(null);
      setIsPending(false);
    }
  };

   const handlePostTweet = async (overrideText: any = null, isRT = false, rtImage: string | null = null, bypassPolicyWarning: unknown = false) => {
    if (checkNeedsLinkGuard()) return;
    if (checkActiveTimeoutGuard()) return;
    const skipPolicyWarn = bypassPolicyWarning === true;
    let textToPost = overrideText || tweetInput;
    if (!overrideText) {
      const tags = [...tweetHashtags];
      if (tweetHashtagInput.trim()) {
        const rawTags = tweetHashtagInput.split(/[,，、]+/);
        rawTags.forEach(t => {
          const clean = t.trim().replace(/^#/, '');
          if (clean && !tags.includes(clean)) {
            tags.push(clean);
          }
        });
      }
      if (tags.length > 0) {
        textToPost += ` ${tags.map(t => `#${t}`).join(' ')}`;
      }
    }
    const rawTweetText = sanitizeMessageText(textToPost);
    if ((!rawTweetText.trim() && !selectedImage) || !loginUser) return;
    textToPost = encodeSpoilerImageText(
      rawTweetText,
      Boolean(!overrideText && selectedImage && tweetImageSpoiler)
    );
    if (textToPost.length > 200) return showToast("文字数が多すぎます");
    if (
      rawTweetText.trim() &&
      !isRT &&
      !guardPolicyViolation(
        rawTweetText,
        {
          context: 'tweet',
          targetLabel: 'つぶやき投稿',
          scopeKey: `tweet:${loginUser.id}`,
          bypassWarning: skipPolicyWarn,
        },
        () => { void handlePostTweet(overrideText, isRT, rtImage, true); }
      )
    ) {
      return;
    }
    
    setIsPending(true); 
    const tweetId = generateSecureId('tweet');
    const resolvedVisibility: TimelineVisibility = isAnonymousPost
      ? 'public'
      : isRT
      ? getUserTimelineVisibility(activeUserAuthRecord)
      : tweetPostVisibility;
    const newTweet: any = {
      id: tweetId,
      u: loginUser.id,
      t: textToPost,
      time: Date.now(),
      isAnonymous: isAnonymousPost,
      visibility: resolvedVisibility,
      ...(!isRT && activeTweetFrameId ? { frameId: activeTweetFrameId } : {}),
      ...(!overrideText && tweetChallengeTag ? { challengeTag: tweetChallengeTag } : {}),
    };
    if (!overrideText && selectedImage) {
      const safeImg = sanitizeImageSrc(selectedImage);
      if (safeImg) newTweet.img = safeImg;
    } else if (isRT && rtImage) {
      const safeRtImg = sanitizeImageSrc(rtImage);
      if (safeRtImg) newTweet.img = safeRtImg;
    }

    const updatedTweets = [newTweet, ...tweets];
    setTweets(updatedTweets);
    persistListLight('wase_tweets', updatedTweets, 30, safeStorage);
    if (!overrideText) { 
      setTweetInput(''); 
      setTweetHashtagInput(''); 
      setTweetHashtags([]); 
      setTweetChallengeTag(null);
      setSelectedImage(null); 
      setTweetImageSpoiler(false);
      setIsTweetFormOpen(false); 
    }
    showToast(
      isRT
        ? "リツイートしました！"
        : resolvedVisibility !== 'public'
        ? `🔒 鍵付き（${getTimelineVisibilityMeta(resolvedVisibility).shortLabel}）で投稿しました！`
        : "🌐 全体公開で投稿しました！"
    ); 

    try { 
      const tlKey = await deriveSharedScopeAesKey('timeline');
      const encTweetText = await encryptTextWithinLimit(tlKey, textToPost, 'timeline', 200);
      const encTweetImg = newTweet.img
        ? await encryptImageWithinLimit(tlKey, newTweet.img, 'timeline', 100000)
        : { value: null, encrypted: false };
      const tweetDocToSave: any = {
        ...newTweet,
        t: encTweetText.value,
      };
      if (encTweetImg.value) {
        tweetDocToSave.img = encTweetImg.value;
      }
      await fb.setDoc(getDocRef('timeline', newTweet.id), tweetDocToSave); 
      if (!isRT) {
        setSessionMissionProgress((p) => ({ ...p, tweeted: true }));
        const mentionedIds = extractMentionUserIds(textToPost).filter((targetId) =>
          canViewByVisibility(resolvedVisibility, loginUser.id, targetId, dbUsers)
        );
        if (mentionedIds.length > 0) {
          dispatchInboxNotifications({
            recipientIds: mentionedIds,
            type: 'mention_tweet',
            sourceId: newTweet.id,
            excerpt: formatSpoilerPreview(textToPost, t('spoiler.previewLabel')),
            isAnonymous: isAnonymousPost,
          });
        }
      }
    } catch(e: any) { 
      console.warn("Firestore error on tweet post: using local state fallback", e);
      showToast("⚠️ データベース保存に失敗したため、ローカルのみに表示しています");
    } finally { 
      setIsPending(false); 
    }
  };

  const openFriendQrModal = (tab: 'my_qr' | 'scan' = 'my_qr') => {
    if (!loginUser?.id) {
      showToast("ログイン後にご利用いただけます。");
      return;
    }
    setFriendQrTab(tab);
    setIsFriendQrModalOpen(true);
  };

  const QR_TOKEN_TTL_MS = 15 * 60 * 1000;

  const issueOneTimeQrToken = async () => {
    const uid = fb.auth.currentUser?.uid || currentUser?.uid;
    if (!loginUser?.id || !uid) {
      throw new Error("ログイン状態を確認してください。");
    }
    if (!hasActiveFirebaseOwnership) {
      throw new Error(`このブラウザは現在ゲスト（匿名）状態のため、@${loginUser.id} のQRコードを発行できません。画面上部の「Googleで再認証」または「再ログイン画面へ」からログインし直してからお試しください。`);
    }
    const token = generateSecureId('fqr');
    const createdAt = Date.now();
    const expiresAt = createdAt + QR_TOKEN_TTL_MS;
    try {
      await fb.setDoc(getDocRef('friend_qr_tokens', token), {
        token,
        ownerId: loginUser.id,
        ownerUid: uid,
        status: 'active',
        createdAt,
        expiresAt
      });
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
        throw new Error('Firestoreの権限エラーによりQRを発行できませんでした。最新のセキュリティルール（firestore.rules）がFirebaseへ未デプロイか、ログインセッションの再認証（Google/メール）が必要です。');
      }
      throw err;
    }
    return { token, ownerId: loginUser.id, createdAt, expiresAt };
  };

  const revokeQrToken = async (token: string) => {
    if (!token || !fb.auth.currentUser?.uid) return;
    try {
      await fb.upd(getDocRef('friend_qr_tokens', token), { status: 'revoked' });
    } catch {}
  };

  const subscribeToQrToken = (
    token: string,
    cb: (state: { status: 'active' | 'used' | 'revoked' | 'missing'; usedBy?: string }) => void
  ) => {
    if (!token) return () => {};
    return fb.onSnap(
      getDocRef('friend_qr_tokens', token),
      (snap: any) => {
        if (!snap || !snap.exists()) {
          cb({ status: 'missing' });
          return;
        }
        const d = snap.data() || {};
        cb({
          status: (d.status as 'active' | 'used' | 'revoked') || 'active',
          usedBy: typeof d.usedBy === 'string' ? d.usedBy : undefined
        });
      },
      () => {}
    );
  };

  const lookupOneTimeQrToken = async (token: string) => {
    if (!token || !/^[a-zA-Z0-9_\-]{16,64}$/.test(token)) {
      return { ok: false, reason: '無効なQRトークン形式です。' };
    }
    const tokenSnap = await fb.getDoc(getDocRef('friend_qr_tokens', token));
    if (!tokenSnap.exists()) {
      return { ok: false, reason: 'QRコードが存在しないか、すでに削除されています。' };
    }
    const td: any = tokenSnap.data();
    if (td.status === 'used') {
      return { ok: false, reason: 'このQRコードはすでに1回使用済みのため無効化されています。相手の画面に表示された新しいQRコードを読み取ってください。' };
    }
    if (td.status !== 'active') {
      return { ok: false, reason: 'このQRコードは無効化（切り替え済み）されています。最新のQRコードを読み取ってください。' };
    }
    if (typeof td.expiresAt === 'number' && Date.now() > td.expiresAt) {
      return { ok: false, reason: 'このQRコードの有効期限（15分）が切れています。相手側でQRを更新してください。' };
    }
    const ownerSnap = await fb.getDoc(getDocRef('users', td.ownerId));
    if (!ownerSnap.exists()) {
      return { ok: false, reason: `ユーザー @${td.ownerId} が見つかりませんでした。` };
    }
    const ud: any = ownerSnap.data() || {};
    return {
      ok: true,
      info: {
        token,
        ownerId: td.ownerId,
        name: ud.name,
        statusMsg: ud.statusMsg,
        avatarUrl: sanitizeImageSrc(ud.avatarUrl) || undefined,
        expiresAt: Number(td.expiresAt)
      }
    };
  };

  const ensureUidOwnershipForWrite = (featureLabel: string): string | null => {
    if (checkNeedsLinkGuard()) return null;
    const uid = fb.auth.currentUser?.uid || currentUser?.uid;
    if (!loginUser?.id || !uid) {
      showToast('ログイン状態を確認してください。');
      return null;
    }
    if (!hasActiveFirebaseOwnership) {
      showToast(
        `現在この端末はゲスト認証状態のため、@${loginUser.id} で${featureLabel}を実行できません。画面上部の「Googleで再認証」または「ログアウトして再ログイン」をお試しください。`
      );
      return null;
    }
    return uid;
  };

  const formatFirestoreWriteError = (err: any, fallback: string) => {
    const msg = String(err?.message || '');
    if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
      return 'Firestoreの権限エラーが発生しました。最新のルール（firestore.rules）の反映、またはGoogle/メールでの再認証をご確認ください。';
    }
    return msg || fallback;
  };

  const resolveUserUids = (userId: string): string[] => {
    const u = dbUsers?.[userId];
    return Array.from(
      new Set([
        ...(u?.authUid ? [u.authUid] : []),
        ...(Array.isArray(u?.authUids) ? u.authUids : []),
      ].filter(Boolean))
    ).slice(0, 20);
  };

  const handleCreatePoll = async (input: CreatePollInput): Promise<boolean> => {
    const uid = ensureUidOwnershipForWrite('投票の作成');
    if (!uid || !loginUser?.id) return false;
    const targetRoomId = input.targetRoomId || '';
    const isAllowedRoom =
      targetRoomId.startsWith('dm_') ||
      (targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms');
    if (!isAllowedRoom) {
      showToast('投票はDMまたはプライベートルーム内でのみ作成できます。');
      return false;
    }

    setIsPollGiftBusy(true);
    try {
      const pollId = generateSecureId('poll');
      const now = Date.now();
      let participantUids: string[] = [uid];

      if (targetRoomId.startsWith('dm_')) {
        const dmMeta = (await resolveDmParticipantsAsync(targetRoomId)) as any;
        participantUids = Array.from(
          new Set([uid, ...(Array.isArray(dmMeta?.participantUids) ? dmMeta.participantUids : [])].filter(Boolean))
        ).slice(0, 200);
      } else if (targetRoomId.startsWith('pri_')) {
        const priRoom = allRoomsList.find((r: any) => r.id === targetRoomId);
        const memberResolvedUids = Array.isArray(priRoom?.members)
          ? priRoom.members.flatMap((mId: string) => resolveUserUids(mId))
          : [];
        participantUids = Array.from(
          new Set([
            uid,
            ...(Array.isArray(priRoom?.memberUids) ? priRoom.memberUids : []),
            ...memberResolvedUids,
          ].filter(Boolean))
        ).slice(0, 200);
      }

      const pollDoc: PollItem = {
        id: pollId,
        question: sanitizeMessageText(input.question).slice(0, 120),
        options: input.options.map((o) => sanitizeMessageText(o).slice(0, 60)).slice(0, 6),
        votes: {},
        creator: loginUser.id,
        creatorUid: uid,
        isAnonymous: Boolean(input.isAnonymous),
        isClosed: false,
        isRestricted: true,
        roomId: targetRoomId,
        participantUids,
        createdAt: now,
        endsAt: input.durationMs > 0 ? now + input.durationMs : 0,
      };

      await fb.setDoc(getDocRef('polls', pollId), pollDoc);
      setPolls((prev) => [pollDoc, ...prev.filter((p) => p.id !== pollId)]);

      const msgId = generateSecureId('msg');
      const dmMeta = await resolveDmParticipantsAsync(targetRoomId);
      const msgDoc: any = {
        id: msgId,
        roomId: targetRoomId,
        u: loginUser.id,
        t: sanitizeMessageText(`📊 投票: ${pollDoc.question}`).slice(0, 1000),
        time: now,
        isAnonymous: pollDoc.isAnonymous,
        pollId,
        ...dmMeta,
      };
      await fb.setDoc(getDocRef('messages', msgId), msgDoc);
      setAllMessages((prev) => [...prev, msgDoc]);
      triggerPushForMessage(msgDoc);

      showToast('投票をトークに送信しました！');
      return true;
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '投票の作成に失敗しました。'));
      return false;
    } finally {
      setIsPollGiftBusy(false);
    }
  };

  const handleVotePoll = async (poll: PollItem, optionIndex: number) => {
    const uid = ensureUidOwnershipForWrite('投票');
    if (!uid) return;
    if (poll.isClosed || (poll.endsAt && poll.endsAt > 0 && Date.now() > poll.endsAt)) {
      showToast('この投票はすでに終了しています。');
      return;
    }
    setIsPollGiftBusy(true);
    try {
      const pRef = getDocRef('polls', poll.id);
      const nextVotes = await fb.runTransaction(async (tx: any) => {
        const snap = await tx.get(pRef);
        if (!snap.exists()) throw new Error('投票が見つかりませんでした。');
        const d: any = snap.data();
        if (d.isClosed || (d.endsAt && d.endsAt > 0 && Date.now() > d.endsAt)) {
          throw new Error('この投票はすでに締切済みです。');
        }
        const updatedVotes = { ...(d.votes || {}), [uid]: optionIndex };
        tx.update(pRef, { votes: updatedVotes });
        return updatedVotes;
      });
      setPolls((prev) => prev.map((p) => (p.id === poll.id ? { ...p, votes: nextVotes } : p)));
      showToast('投票を反映しました！');
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '投票の送信に失敗しました。'));
    } finally {
      setIsPollGiftBusy(false);
    }
  };

  const handleClosePoll = async (poll: PollItem) => {
    const uid = ensureUidOwnershipForWrite('投票の締切');
    if (!uid) return;
    setIsPollGiftBusy(true);
    try {
      await fb.upd(getDocRef('polls', poll.id), { isClosed: true });
      setPolls((prev) => prev.map((p) => (p.id === poll.id ? { ...p, isClosed: true } : p)));
      showToast('投票を締め切りました。');
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '投票の締切に失敗しました。'));
    } finally {
      setIsPollGiftBusy(false);
    }
  };

  const handleSendCoinGift = async (input: SendGiftInput): Promise<boolean> => {
    const uid = ensureUidOwnershipForWrite('コインギフト送信');
    if (!uid || !loginUser?.id) return false;
    const toUser = input.toUser.trim();
    const amount = Math.floor(Number(input.amount));
    const targetRoomId = input.targetRoomId || '';
    const isAllowedRoom =
      targetRoomId.startsWith('dm_') ||
      (targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms');
    if (!isAllowedRoom) {
      showToast('コインギフトはDMまたはプライベートルーム内でのみ送信できます。');
      return false;
    }
    if (!toUser || toUser === loginUser.id) {
      showToast('有効な送り先を指定してください。');
      return false;
    }
    if (!Number.isInteger(amount) || amount < 1 || amount > 5000) {
      showToast('送金額は1〜5,000コインで指定してください。');
      return false;
    }

    setIsPollGiftBusy(true);
    try {
      const now = Date.now();
      const res = await callEconomyApi('gift/send', {
        userId: loginUser.id,
        toUser,
        roomId: targetRoomId,
        amount,
        message: sanitizeMessageText(input.message || '').slice(0, 200),
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins) || !res?.gift?.id) {
        throw new Error('ギフト送信応答が不正です。');
      }
      const createdGift: CoinGiftItem = res.gift;
      const giftId: string = createdGift.id;
      const nextSenderCoins: number = res.coins;

      setCoinGifts((prev) => [createdGift, ...prev.filter((g) => g.id !== giftId)]);
      setLoginUser((prev: any) => (prev ? { ...prev, coins: nextSenderCoins } : prev));
      setDbUsers((prev: any) =>
        prev?.[loginUser.id]
          ? { ...prev, [loginUser.id]: { ...prev[loginUser.id], coins: nextSenderCoins } }
          : prev
      );

      const msgId = generateSecureId('msg');
      const dmMeta = targetRoomId.startsWith('dm_')
        ? (() => {
            const uidSet = new Set<string>([
              uid,
              ...resolveUserUids(loginUser.id),
              ...resolveUserUids(toUser),
            ].filter(Boolean));
            return {
              participants: [loginUser.id, toUser],
              ...(uidSet.size > 0 ? { participantUids: Array.from(uidSet).slice(0, 20) } : {}),
            };
          })()
        : {};
      const msgDoc: any = {
        id: msgId,
        roomId: targetRoomId,
        u: loginUser.id,
        t: sanitizeMessageText(`🎁 @${toUser} へ ${amount.toLocaleString()}コインのギフトを送りました！`),
        time: now,
        isAnonymous: false,
        giftId,
        ...dmMeta,
      };
      await fb.setDoc(getDocRef('messages', msgId), msgDoc);
      setAllMessages((prev) => [...prev, msgDoc]);
      triggerPushForMessage(msgDoc);

      showToast(`🪙 @${toUser} に ${amount.toLocaleString()} コインギフトを送りました！`);
      return true;
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, 'コインギフトの送信に失敗しました。'));
      return false;
    } finally {
      setIsPollGiftBusy(false);
    }
  };

  const handleClaimCoinGift = async (gift: CoinGiftItem) => {
    const uid = ensureUidOwnershipForWrite('コインギフトの受取');
    if (!uid || !loginUser?.id) return;
    if (gift.toUser !== loginUser.id) {
      showToast('このギフトの受取人ではありません。');
      return;
    }
    setIsPollGiftBusy(true);
    try {
      const res = await callEconomyApi('gift/claim', {
        userId: loginUser.id,
        giftId: gift.id,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins)) {
        throw new Error('ギフト受取応答が不正です。');
      }
      const claimedAt = Number(res.claimedAt || Date.now());
      setCoinGifts((prev) =>
        prev.map((g) => (g.id === gift.id ? { ...g, status: 'claimed', claimedAt, claimedByUid: uid } : g))
      );
      setLoginUser((prev: any) => (prev ? { ...prev, coins: res.coins } : prev));
      setDbUsers((prev: any) =>
        prev?.[loginUser.id]
          ? { ...prev, [loginUser.id]: { ...prev[loginUser.id], coins: res.coins } }
          : prev
      );
      showToast(`🎉 ${gift.amount.toLocaleString()} コインを受け取りました！`);
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, 'ギフトの受取に失敗しました。'));
    } finally {
      setIsPollGiftBusy(false);
    }
  };

  const handleCancelCoinGift = async (gift: CoinGiftItem) => {
    const uid = ensureUidOwnershipForWrite('コインギフトの返金');
    if (!uid || !loginUser?.id) return;
    if (gift.fromUser !== loginUser.id) {
      showToast('送信者本人のみ取り消しできます。');
      return;
    }
    setIsPollGiftBusy(true);
    try {
      const res = await callEconomyApi('gift/cancel', {
        userId: loginUser.id,
        giftId: gift.id,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins)) {
        throw new Error('ギフト取消応答が不正です。');
      }
      const claimedAt = Number(res.claimedAt || Date.now());
      setCoinGifts((prev) =>
        prev.map((g) => (g.id === gift.id ? { ...g, status: 'cancelled', claimedAt, claimedByUid: uid } : g))
      );
      setLoginUser((prev: any) => (prev ? { ...prev, coins: res.coins } : prev));
      setDbUsers((prev: any) =>
        prev?.[loginUser.id]
          ? { ...prev, [loginUser.id]: { ...prev[loginUser.id], coins: res.coins } }
          : prev
      );
      showToast(`ギフトを取り消し、🪙 ${gift.amount.toLocaleString()} コインを返金しました。`);
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '返金処理に失敗しました。'));
    } finally {
      setIsPollGiftBusy(false);
    }
  };

  const redeemOneTimeQrToken = async (token: string, openChat = false): Promise<{ ok: boolean; ownerId?: string; error?: string }> => {
    const uid = ensureUidOwnershipForWrite('QRで友達追加');
    if (!loginUser?.id || !uid) {
      return {
        ok: false,
        error: !hasActiveFirebaseOwnership && loginUser?.id
          ? `このブラウザはゲスト（匿名）状態のため、@${loginUser.id} でQR追加を実行できません。設定または画面上部からGoogle/メールで再認証してください。`
          : 'ログイン状態をご確認ください。'
      };
    }
    try {
      const tokenRef = getDocRef('friend_qr_tokens', token);
      const redeemedOwnerId = await fb.runTransaction(async (tx: any) => {
        const tokenSnap = await tx.get(tokenRef);
        if (!tokenSnap.exists()) {
          throw new Error("QRコードが見つかりません。");
        }
        const td: any = tokenSnap.data();
        if (td.status !== 'active') {
          throw new Error("このQRコードは既に使用済みまたは無効化されています。");
        }
        if (typeof td.expiresAt === 'number' && Date.now() > td.expiresAt) {
          throw new Error("このQRコードの有効期限が切れています。");
        }
        if (td.ownerId === loginUser.id) {
          throw new Error("自分自身のQRコードは追加できません。");
        }
        const friendDocId = `fr_${[loginUser.id, td.ownerId].sort().join('_')}`;
        const friendRef = getDocRef('friends', friendDocId);
        const alreadyFriend = allFriends.some(
          (f) => (f.user === loginUser.id && f.friend === td.ownerId) || (f.friend === loginUser.id && f.user === td.ownerId)
        );
        let shouldCreateFriend = !alreadyFriend;
        if (shouldCreateFriend) {
          const friendSnap = await tx.get(friendRef);
          if (friendSnap.exists()) shouldCreateFriend = false;
        }

        const now = Date.now();
        tx.update(tokenRef, {
          status: 'used',
          usedBy: loginUser.id,
          usedByUid: uid,
          usedAt: now
        });

        if (shouldCreateFriend) {
          tx.set(friendRef, {
            user: loginUser.id,
            friend: td.ownerId,
            time: now
          });
        }
        return String(td.ownerId);
      });

      showToast(`@${redeemedOwnerId} を友達に追加しました！（QRは自動切り替えされました）`);
      if (openChat) {
        const dmRoomId = 'dm_' + [loginUser.id, redeemedOwnerId].sort().join('_');
        setRoom(dmRoomId);
      }
      return { ok: true, ownerId: redeemedOwnerId };
    } catch (err: any) {
      const rawMsg = String(err?.message || '');
      const formatted = (rawMsg.includes('Missing or insufficient permissions') || rawMsg.includes('permission-denied'))
        ? "権限エラーによりQR追加を実行できませんでした。Google/メールでの再認証または最新ルールの反映をご確認ください。"
        : (rawMsg || "QRコードの検証・友達追加に失敗しました。");
      showToast(formatted);
      return { ok: false, error: formatted };
    }
  };

  const handleAddFriendById = async (rawFriendId: string, openChat = false): Promise<boolean> => {
    const uid = ensureUidOwnershipForWrite('友達追加');
    if (!uid || !loginUser?.id) return false;
    const friendId = rawFriendId.trim();
    if (!friendId) return false;
    if (!/^[a-zA-Z0-9_\-]{1,48}$/.test(friendId)) {
      showToast("不正なユーザーID形式です。");
      return false;
    }
    if (friendId === loginUser.id) {
      showToast("自分を友達には追加できません！");
      return false;
    }
    try {
      const checkSnap = await fb.getDoc(getDocRef('users', friendId));
      if (!checkSnap.exists()) {
        showToast("ユーザーが見つかりません。正確なIDを入力してください。");
        return false;
      }
      const friendsQuery = allFriends.find(f => (f.user === loginUser.id && f.friend === friendId) || (f.friend === loginUser.id && f.user === friendId));
      if (friendsQuery) {
        if (openChat) {
          const dmRoomId = 'dm_' + [loginUser.id, friendId].sort().join('_');
          setRoom(dmRoomId);
          showToast(`@${friendId} との個別チャットを開きました`);
          return true;
        }
        showToast("すでに友達に追加されています。");
        return false;
      }
      await fb.addDoc(getColRef('friends'), { user: loginUser.id, friend: friendId, time: Date.now() });
      setFriendIdInput('');
      showToast(`@${friendId} を友達に追加しました！`);
      if (openChat) {
        const dmRoomId = 'dm_' + [loginUser.id, friendId].sort().join('_');
        setRoom(dmRoomId);
      }
      return true;
    } catch (e: any) {
      showToast(formatFirestoreWriteError(e, "友達追加に失敗しました。"));
      return false;
    }
  };

  const handleAddFriend = async () => {
    await handleAddFriendById(friendIdInput, false);
  };

  const handleCreatePrivateRoom = async () => {
    if (!newPrivateName.trim()) {
      showToast("部屋名を入力してください");
      return;
    }
    setIsPending(true);
    try {
      const newId = generateSecureId('pri');
      const trimmedPass = newPrivatePass.trim();
      const roomPayload: any = {
        id: newId,
        name: newPrivateName.trim(),
        isPrivate: true,
        creator: loginUser.id,
        members: [loginUser.id],
        memberUids: [currentUser.uid],
        time: Date.now(),
        ...(trimmedPass ? { passHash: pqHashSecret(trimmedPass, 'wasechat_room_v1') } : {})
      };
      await fb.setDoc(getDocRef('rooms', newId), roomPayload);
      const updatedRooms = Array.from(new Set([...joinedPrivateRooms, newId]));
      setJoinedPrivateRooms(updatedRooms);
      safeStorage.setItem('wasechat_private_rooms', JSON.stringify(updatedRooms));
      setLeftPrivateRooms(prev => {
        const next = prev.filter(id => id !== newId);
        safeStorage.setItem('wasechat_left_private_rooms', JSON.stringify(next));
        return next;
      });
      setRoom(newId);
      setNewPrivateName('');
      setNewPrivatePass('');
      setIsPrivateMode(false);
      showToast(`プライベートルーム「${newPrivateName.trim()}」を作成しました！`);
    } catch (e) {
      console.error("Room creation error:", e);
      showToast("部屋の作成に失敗しました");
    } finally {
      setIsPending(false);
    }
  };

  const handleJoinPrivateRoom = async () => {
    const rId = joinPrivateId.trim();
    if (!rId) {
      showToast("部屋の名前またはIDを入力してください");
      return;
    }
    setIsPending(true);
    try {
      let roomData: any = null;
      let finalRoomId = rId;
      const uid = fb.auth.currentUser?.uid || currentUser?.uid || '';

      if (rId.startsWith('pri_')) {
        const roomSnap = await fb.getDoc(getDocRef('rooms', rId));
        if (roomSnap.exists()) {
          roomData = roomSnap.data();
        }
      } else {
        const matchedLocal = allRoomsList.find((r) => r?.isPrivate === true && r?.name === rId);
        if (matchedLocal) {
          finalRoomId = matchedLocal.id;
          roomData = matchedLocal;
        } else if (uid) {
          const q = fb.query(getColRef('rooms'), fb.where('memberUids', 'array-contains', uid));
          const snaps = await fb.getDocs(q);
          snaps.forEach((docSnap: any) => {
            const d = docSnap.data();
            if (!roomData && d?.isPrivate === true && d?.name === rId) {
              finalRoomId = docSnap.id;
              roomData = d;
            }
          });
        }
      }

      if (!roomData) {
        showToast("部屋が見つからないか閲覧権限がありません。プライベートルームは作成者による招待が必要です。");
        return;
      }
      if (!roomData.isPrivate) {
        showToast("この部屋はパブリックルームです。公開チャットから入出できます。");
        return;
      }
      if (roomData.roomBans && typeof roomData.roomBans === 'object' && loginUser?.id && roomData.roomBans[loginUser.id]) {
        showToast("このプライベートルームからBANされているため入室できません。");
        return;
      }
      if (roomData.passHash && typeof roomData.passHash === 'string') {
        const inputHash = pqHashSecret(joinPrivatePass.trim(), 'wasechat_room_v1');
        if (!joinPrivatePass.trim() || !constantTimeStringEqual(inputHash, roomData.passHash)) {
          showToast("このプライベートルームの合い言葉が一致しません。");
          return;
        }
      }

      const alreadyAuthorized =
        roomData.creator === loginUser?.id ||
        (uid && Array.isArray(roomData.memberUids) && roomData.memberUids.includes(uid));

      if (!alreadyAuthorized) {
        showToast("セキュリティ上、プライベートルームへの参加は作成者によるメンバー追加が必要です。");
        return;
      }

      setLeftPrivateRooms(prev => {
        const next = prev.filter(id => id !== finalRoomId);
        safeStorage.setItem('wasechat_left_private_rooms', JSON.stringify(next));
        return next;
      });
      if (!joinedPrivateRooms.includes(finalRoomId)) {
        const updatedRooms = [...joinedPrivateRooms, finalRoomId];
        setJoinedPrivateRooms(updatedRooms);
        safeStorage.setItem('wasechat_private_rooms', JSON.stringify(updatedRooms));
      }
      setRoom(finalRoomId);
      setJoinPrivateId('');
      setJoinPrivatePass('');
      setIsPrivateMode(false);
      showToast(`「${roomData.name}」に入室しました！`);
    } catch (e: any) {
      const msg = String(e?.message || e || '');
      if (msg.includes('permission') || msg.includes('Missing or insufficient permissions')) {
        showToast("プライベートルームへの入室権限がありません。ルーム作成者に招待を依頼してください。");
      } else {
        showToast("入室に失敗しました");
      }
    } finally {
      setIsPending(false);
    }
  };

  const handleJoinPrivateRoomByInvite = async (targetRoomId: string) => {
    const cleanId = (targetRoomId || '').trim();
    if (!cleanId || !cleanId.startsWith('pri_') || !loginUser?.id) return;
    setIsPending(true);
    try {
      const roomSnap = await fb.getDoc(getDocRef('rooms', cleanId));
      if (!roomSnap.exists()) {
        showToast("招待されたプライベートルームが見つかりません（削除された可能性があります）。");
        return;
      }
      const roomData = roomSnap.data();
      if (!roomData?.isPrivate) {
        setRoom(cleanId);
        setIsMobileSidebarOpen(false);
        return;
      }
      if (roomData.roomBans && typeof roomData.roomBans === 'object' && roomData.roomBans[loginUser.id]) {
        showToast("このプライベートルームからBANされているため招待リンクから入室できません。");
        return;
      }
      const uid = fb.auth.currentUser?.uid || currentUser?.uid || '';
      const alreadyAuthorized =
        roomData.creator === loginUser.id ||
        (uid && Array.isArray(roomData.memberUids) && roomData.memberUids.includes(uid));
      if (!alreadyAuthorized) {
        showToast("作成者によるメンバー登録がまだ完了していません。ルーム作成者に再度招待を依頼してください。");
        return;
      }
      setLeftPrivateRooms(prev => {
        const next = prev.filter(id => id !== cleanId);
        safeStorage.setItem('wasechat_left_private_rooms', JSON.stringify(next));
        return next;
      });
      setJoinedPrivateRooms(prev => {
        if (prev.includes(cleanId)) return prev;
        const updated = [...prev, cleanId];
        safeStorage.setItem('wasechat_private_rooms', JSON.stringify(updated));
        return updated;
      });
      setRoom(cleanId);
      setIsPrivateMode(false);
      setIsMobileSidebarOpen(false);
      showToast(`「${roomData.name || cleanId}」に入室しました！`);
    } catch (e: any) {
      const msg = String(e?.message || e || '');
      if (msg.includes('permission') || msg.includes('Missing or insufficient permissions')) {
        showToast("プライベートルームの閲覧権限がありません。作成者にルーム設定から招待を依頼してください。");
      } else {
        showToast("招待リンクからの入室に失敗しました");
      }
    } finally {
      setIsPending(false);
    }
  };

  useEffect(() => {
    if (!isDbReady || !loginUser?.id || !currentUser?.uid || !pendingInviteRoomRef.current) return;
    const inviteRoomId = pendingInviteRoomRef.current;
    pendingInviteRoomRef.current = '';
    handleJoinPrivateRoomByInvite(inviteRoomId);
  }, [isDbReady, loginUser?.id, currentUser?.uid]);

  const handleLeavePrivateRoom = async (roomId: string) => {
    const localRoomData = allRoomsList.find((r) => r && r.id === roomId);
    const rName = localRoomData?.name || roomId;

    const updatedRooms = joinedPrivateRooms.filter(id => id !== roomId);
    setJoinedPrivateRooms(updatedRooms);
    safeStorage.setItem('wasechat_private_rooms', JSON.stringify(updatedRooms));
    setLeftPrivateRooms(prev => {
      const next = prev.includes(roomId) ? prev : [...prev, roomId];
      safeStorage.setItem('wasechat_left_private_rooms', JSON.stringify(next));
      return next;
    });
    if (room === roomId) {
      setTalksHubTab('private');
      setRoom('messages');
    }

    if (isDbReady && loginUser?.id && currentUser?.uid && roomId.startsWith('pri_')) {
      try {
        const roomSnap = await fb.getDoc(getDocRef('rooms', roomId));
        if (roomSnap.exists()) {
          const rData: any = roomSnap.data() || {};
          const curMembers: string[] = Array.isArray(rData.members) ? rData.members : [];
          const curMemberUids: string[] = Array.isArray(rData.memberUids) ? rData.memberUids : [];
          const nextMembers = curMembers.filter((m) => m !== loginUser.id);
          const nextMemberUids = curMemberUids.filter((uid) => uid !== currentUser.uid);

          if (nextMemberUids.length === 0 || nextMembers.length === 0) {
            let safetyRounds = 0;
            while (safetyRounds < 20) {
              safetyRounds += 1;
              const msgQ = fb.query(
                getColRef('messages'),
                fb.where('roomId', '==', roomId),
                fb.limit(100)
              );
              const msgSnaps = await fb.getDocs(msgQ);
              if (msgSnaps.empty) break;
              const docsArr = msgSnaps.docs;
              for (let i = 0; i < docsArr.length; i += 20) {
                const chunk = docsArr.slice(i, i + 20);
                await Promise.all(
                  chunk.map((d: any) => fb.del(getDocRef('messages', d.id)))
                );
              }
              if (docsArr.length < 100) break;
            }
            await fb.del(getDocRef('rooms', roomId));
            setAllRoomsList((prev) => prev.filter((r) => r?.id !== roomId));
            setAllMessages((prev) => prev.filter((m) => m?.roomId !== roomId));
            if (hiddenRooms[roomId]) {
              const nextHidden = { ...hiddenRooms };
              delete nextHidden[roomId];
              persistHiddenRooms(nextHidden);
            }
            if (clearedRooms[roomId]) {
              const nextCleared = { ...clearedRooms };
              delete nextCleared[roomId];
              persistClearedRooms(nextCleared);
            }
            if (privateRoomE2eeKeys[roomId]) {
              handleSavePrivateRoomE2eeKey(roomId, null);
            }
            showToast(`🗑️ 参加者が0人になったため「${rName}」を自動削除しました`);
            return;
          } else {
            await fb.upd(getDocRef('rooms', roomId), {
              members: nextMembers,
              memberUids: nextMemberUids,
            });
          }
        }
      } catch (e) {
        console.warn('Private room leave / auto-delete Firestore sync error:', e);
      }
    }

    showToast(`「${rName}」から退出しました`);
  };

  const isPrivateRoomCreatorOrAdmin = (targetRoomId: string): boolean => {
    if (!loginUser?.id || !targetRoomId || !targetRoomId.startsWith('pri_') || targetRoomId === 'private_rooms') {
      return false;
    }
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (!roomData) return false;
    return roomData.creator === loginUser.id || isAdmin;
  };

  const isUserPrivateRoomAdmin = (targetRoomId: string): boolean => {
    return isPrivateRoomCreatorOrAdmin(targetRoomId);
  };

  const getRoomGroupRoles = (targetRoomId: string): GroupRolesMap => {
    if (!targetRoomId || !targetRoomId.startsWith('pri_') || targetRoomId === 'private_rooms') return {};
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (!roomData || !roomData.groupRoles || typeof roomData.groupRoles !== 'object') return {};
    return roomData.groupRoles as GroupRolesMap;
  };

  const getRoomCustomRoles = (targetRoomId: string): CustomRolesMap => {
    if (!targetRoomId || !targetRoomId.startsWith('pri_') || targetRoomId === 'private_rooms') return {};
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (!roomData || !roomData.customRoles || typeof roomData.customRoles !== 'object') return {};
    return sanitizeCustomRoomRoles(roomData.customRoles);
  };

  const getRoomBansMap = (targetRoomId: string): Record<string, any> => {
    if (!targetRoomId || !targetRoomId.startsWith('pri_') || targetRoomId === 'private_rooms') return {};
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (!roomData || !roomData.roomBans || typeof roomData.roomBans !== 'object' || Array.isArray(roomData.roomBans)) {
      return {};
    }
    return roomData.roomBans as Record<string, any>;
  };

  const getRoomPermissionsForUser = (targetRoomId: string, userId = loginUser?.id): RoomPermissions => {
    const isPrivate = Boolean(targetRoomId && targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms');
    const roomData = isPrivate ? allRoomsList.find((r) => r && r.id === targetRoomId) : undefined;
    const targetIsGlobalAdmin = userId === loginUser?.id ? isAdmin : Boolean(dbUsers?.[userId || '']?.isAdmin);
    return resolveMemberRoomPermissions({
      roomData,
      userId,
      isGlobalAdmin: targetIsGlobalAdmin,
      isPrivateRoom: isPrivate,
    });
  };

  const buildRoomPermissionUids = (
    roomData: any,
    nextGroupRoles: GroupRolesMap,
    nextCustomRoles: CustomRolesMap,
    nextRoomBans: Record<string, any> = roomData?.roomBans || {}
  ) => {
    const permSets: Record<string, Set<string>> = {};
    for (const item of ROOM_PERMISSION_ITEMS) {
      permSets[item.key] = new Set<string>();
    }
    const readOnlySet = new Set<string>();
    const members: string[] = Array.isArray(roomData?.members) ? roomData.members : [];
    const syntheticRoom = {
      ...roomData,
      groupRoles: nextGroupRoles,
      customRoles: nextCustomRoles,
      roomBans: nextRoomBans,
    };

    for (const memberId of members) {
      if (!memberId || memberId === roomData?.creator) continue;
      if (nextRoomBans && nextRoomBans[memberId]) continue;
      const memberPerms = resolveMemberRoomPermissions({
        roomData: syntheticRoom,
        userId: memberId,
        isGlobalAdmin: false,
        isPrivateRoom: true,
      });
      const uids = resolveUserUids(memberId);
      for (const uid of uids) {
        if (!uid) continue;
        for (const item of ROOM_PERMISSION_ITEMS) {
          if (memberPerms[item.key]) {
            permSets[item.key].add(uid);
          }
        }
        if (!memberPerms.sendMessages) {
          readOnlySet.add(uid);
        }
      }
    }

    const permUids: Record<string, string[]> = {};
    for (const item of ROOM_PERMISSION_ITEMS) {
      permUids[item.key] = Array.from(permSets[item.key]).slice(0, 200);
    }
    const readOnlyUids = Array.from(readOnlySet).slice(0, 200);
    return { permUids, readOnlyUids };
  };

  const handleSaveGroupRole = async (
    targetRoomId: string,
    memberId: string,
    role: GroupRoleBadge
  ) => {
    if (!loginUser?.id || !targetRoomId.startsWith('pri_') || !memberId) return;
    if (!getRoomPermissionsForUser(targetRoomId).manageRoles) {
      showToast('⚠️ 役職・カスタム権限を管理する権限がありません');
      return;
    }
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (roomData?.creator === memberId) {
      showToast('⚠️ グループ作成者の権限は変更できません');
      return;
    }
    const cleanLabel = sanitizeMessageText(role.label || '').trim().slice(0, 16);
    if (!cleanLabel) return;
    const customRolesMap = getRoomCustomRoles(targetRoomId);
    const matchedCustomRole =
      role.customRoleId && customRolesMap[role.customRoleId] ? customRolesMap[role.customRoleId] : undefined;
    const fallbackPerms = matchedCustomRole
      ? matchedCustomRole.permissions
      : resolvePresetPermissions(role.level, cleanLabel);
    const sanitizedPerms = sanitizeRoomPermissions(role.permissions, fallbackPerms);
    const nextBadge: GroupRoleBadge = {
      label: cleanLabel,
      color: role.color || 'purple',
      level: role.level || 'custom',
      ...(matchedCustomRole ? { customRoleId: matchedCustomRole.id } : {}),
      permissions: sanitizedPerms,
    };
    const currentRoles = { ...getRoomGroupRoles(targetRoomId), [memberId]: nextBadge };
    const { permUids, readOnlyUids } = buildRoomPermissionUids(roomData, currentRoles, customRolesMap);
    try {
      await fb.upd(getDocRef('rooms', targetRoomId), {
        groupRoles: currentRoles,
        permUids,
        readOnlyUids,
      });
      setAllRoomsList((prev) =>
        prev.map((r) =>
          r?.id === targetRoomId ? { ...r, groupRoles: currentRoles, permUids, readOnlyUids } : r
        )
      );
      showToast(`🏷️ @${memberId} の権限・ロール「${cleanLabel}」を保存しました`);
    } catch (e) {
      console.error('Failed to save group role:', e);
      showToast('⚠️ グループロールの保存に失敗しました');
    }
  };

  const handleRemoveGroupRole = async (targetRoomId: string, memberId: string) => {
    if (!loginUser?.id || !targetRoomId.startsWith('pri_') || !memberId) return;
    if (!getRoomPermissionsForUser(targetRoomId).manageRoles) {
      showToast('⚠️ 役職・カスタム権限を管理する権限がありません');
      return;
    }
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    const customRolesMap = getRoomCustomRoles(targetRoomId);
    const currentRoles = { ...getRoomGroupRoles(targetRoomId) };
    delete currentRoles[memberId];
    const { permUids, readOnlyUids } = buildRoomPermissionUids(roomData, currentRoles, customRolesMap);
    try {
      await fb.upd(getDocRef('rooms', targetRoomId), {
        groupRoles: currentRoles,
        permUids,
        readOnlyUids,
      });
      setAllRoomsList((prev) =>
        prev.map((r) =>
          r?.id === targetRoomId ? { ...r, groupRoles: currentRoles, permUids, readOnlyUids } : r
        )
      );
      showToast(`🏷️ @${memberId} のグループロールを解除しました`);
    } catch (e) {
      console.error('Failed to remove group role:', e);
      showToast('⚠️ グループロールの解除に失敗しました');
    }
  };

  const handleSaveCustomRoomRole = async (targetRoomId: string, role: CustomRoomRole) => {
    if (!loginUser?.id || !targetRoomId.startsWith('pri_') || !role?.id) return;
    if (!getRoomPermissionsForUser(targetRoomId).manageRoles) {
      showToast('⚠️ カスタムロールを編集する権限がありません');
      return;
    }
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    const cleanLabel = sanitizeMessageText(role.label || '').trim().slice(0, 16);
    if (!cleanLabel) {
      showToast('ロール名を入力してください');
      return;
    }
    const currentCustomRoles = getRoomCustomRoles(targetRoomId);
    const nextCustomRoles = sanitizeCustomRoomRoles({
      ...currentCustomRoles,
      [role.id]: {
        ...role,
        label: cleanLabel,
        updatedAt: Date.now(),
      },
    });
    const currentGroupRoles = { ...getRoomGroupRoles(targetRoomId) };
    const updatedRoleObj = nextCustomRoles[role.id];
    if (updatedRoleObj) {
      for (const [mId, badge] of Object.entries(currentGroupRoles)) {
        if (badge?.customRoleId === role.id) {
          currentGroupRoles[mId] = {
            ...badge,
            label: updatedRoleObj.label,
            color: updatedRoleObj.color,
            permissions: { ...updatedRoleObj.permissions },
          };
        }
      }
    }
    const { permUids, readOnlyUids } = buildRoomPermissionUids(roomData, currentGroupRoles, nextCustomRoles);
    try {
      await fb.upd(getDocRef('rooms', targetRoomId), {
        customRoles: nextCustomRoles,
        groupRoles: currentGroupRoles,
        permUids,
        readOnlyUids,
      });
      setAllRoomsList((prev) =>
        prev.map((r) =>
          r?.id === targetRoomId
            ? { ...r, customRoles: nextCustomRoles, groupRoles: currentGroupRoles, permUids, readOnlyUids }
            : r
        )
      );
      showToast(`🛡️ カスタムロール「${cleanLabel}」を保存しました`);
    } catch (e) {
      console.error('Failed to save custom room role:', e);
      showToast('⚠️ カスタムロールの保存に失敗しました');
    }
  };

  const handleDeleteCustomRoomRole = async (targetRoomId: string, roleId: string) => {
    if (!loginUser?.id || !targetRoomId.startsWith('pri_') || !roleId) return;
    if (!getRoomPermissionsForUser(targetRoomId).manageRoles) {
      showToast('⚠️ カスタムロールを削除する権限がありません');
      return;
    }
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    const nextCustomRoles = { ...getRoomCustomRoles(targetRoomId) };
    const deletedLabel = nextCustomRoles[roleId]?.label || roleId;
    delete nextCustomRoles[roleId];
    const currentGroupRoles = { ...getRoomGroupRoles(targetRoomId) };
    for (const [mId, badge] of Object.entries(currentGroupRoles)) {
      if (badge?.customRoleId === roleId) {
        const nextBadge = { ...badge };
        delete nextBadge.customRoleId;
        currentGroupRoles[mId] = nextBadge;
      }
    }
    const { permUids, readOnlyUids } = buildRoomPermissionUids(roomData, currentGroupRoles, nextCustomRoles);
    try {
      await fb.upd(getDocRef('rooms', targetRoomId), {
        customRoles: nextCustomRoles,
        groupRoles: currentGroupRoles,
        permUids,
        readOnlyUids,
      });
      setAllRoomsList((prev) =>
        prev.map((r) =>
          r?.id === targetRoomId
            ? { ...r, customRoles: nextCustomRoles, groupRoles: currentGroupRoles, permUids, readOnlyUids }
            : r
        )
      );
      showToast(`🗑️ カスタムロール「${deletedLabel}」を削除しました`);
    } catch (e) {
      console.error('Failed to delete custom room role:', e);
      showToast('⚠️ カスタムロールの削除に失敗しました');
    }
  };

  const handleKickPrivateRoomMember = async (targetRoomId: string, memberId: string) => {
    if (!loginUser?.id || !targetRoomId.startsWith('pri_') || !memberId) return;
    if (!getRoomPermissionsForUser(targetRoomId).kickOrBanMembers) {
      showToast('⚠️ メンバーを追放する権限がありません');
      return;
    }
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (!roomData) return;
    if (roomData.creator === memberId || memberId === loginUser.id) {
      showToast('⚠️ ルーム作成者や自分自身は追放できません');
      return;
    }
    const curMembers: string[] = Array.isArray(roomData.members) ? roomData.members : [];
    const nextMembers = curMembers.filter((m) => m !== memberId);
    const targetUidSet = new Set(resolveUserUids(memberId));
    const remainingUidSet = new Set<string>();
    for (const m of nextMembers) {
      for (const u of resolveUserUids(m)) remainingUidSet.add(u);
    }
    const curMemberUids: string[] = Array.isArray(roomData.memberUids) ? roomData.memberUids : [];
    const nextMemberUids = curMemberUids.filter((uid) => !targetUidSet.has(uid) || remainingUidSet.has(uid));
    const nextGroupRoles = { ...getRoomGroupRoles(targetRoomId) };
    delete nextGroupRoles[memberId];
    const customRolesMap = getRoomCustomRoles(targetRoomId);
    const nextRoomData = { ...roomData, members: nextMembers, memberUids: nextMemberUids };
    const { permUids, readOnlyUids } = buildRoomPermissionUids(nextRoomData, nextGroupRoles, customRolesMap);
    try {
      await fb.upd(getDocRef('rooms', targetRoomId), {
        members: nextMembers,
        memberUids: nextMemberUids,
        groupRoles: nextGroupRoles,
        permUids,
        readOnlyUids,
      });
      setAllRoomsList((prev) =>
        prev.map((r) =>
          r?.id === targetRoomId
            ? {
                ...r,
                members: nextMembers,
                memberUids: nextMemberUids,
                groupRoles: nextGroupRoles,
                permUids,
                readOnlyUids,
              }
            : r
        )
      );
      showToast(`👢 @${memberId} をルームから退室させました`);
    } catch (e) {
      console.error('Failed to kick member:', e);
      showToast('⚠️ メンバーの退室処理に失敗しました');
    }
  };

  const handleTogglePrivateRoomBan = async (
    targetRoomId: string,
    memberId: string,
    shouldBan: boolean
  ) => {
    if (!loginUser?.id || !targetRoomId.startsWith('pri_') || !memberId) return;
    if (!getRoomPermissionsForUser(targetRoomId).kickOrBanMembers) {
      showToast('⚠️ メンバーをルームBANする権限がありません');
      return;
    }
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (!roomData) return;
    if (shouldBan && (roomData.creator === memberId || memberId === loginUser.id)) {
      showToast('⚠️ ルーム作成者や自分自身はルームBANできません');
      return;
    }
    const nextRoomBans = { ...getRoomBansMap(targetRoomId) };
    if (shouldBan) {
      nextRoomBans[memberId] = { bannedAt: Date.now(), bannedBy: loginUser.id };
    } else {
      delete nextRoomBans[memberId];
    }
    const curMembers: string[] = Array.isArray(roomData.members) ? roomData.members : [];
    const nextMembers = shouldBan ? curMembers.filter((m) => m !== memberId) : curMembers;
    let nextMemberUids: string[] = Array.isArray(roomData.memberUids) ? roomData.memberUids : [];
    if (shouldBan) {
      const targetUidSet = new Set(resolveUserUids(memberId));
      const remainingUidSet = new Set<string>();
      for (const m of nextMembers) {
        for (const u of resolveUserUids(m)) remainingUidSet.add(u);
      }
      nextMemberUids = nextMemberUids.filter((uid) => !targetUidSet.has(uid) || remainingUidSet.has(uid));
    }
    const nextGroupRoles = { ...getRoomGroupRoles(targetRoomId) };
    if (shouldBan) delete nextGroupRoles[memberId];
    const customRolesMap = getRoomCustomRoles(targetRoomId);
    const nextRoomData = { ...roomData, members: nextMembers, memberUids: nextMemberUids };
    const { permUids, readOnlyUids } = buildRoomPermissionUids(
      nextRoomData,
      nextGroupRoles,
      customRolesMap,
      nextRoomBans
    );
    try {
      await fb.upd(getDocRef('rooms', targetRoomId), {
        members: nextMembers,
        memberUids: nextMemberUids,
        roomBans: nextRoomBans,
        groupRoles: nextGroupRoles,
        permUids,
        readOnlyUids,
      });
      setAllRoomsList((prev) =>
        prev.map((r) =>
          r?.id === targetRoomId
            ? {
                ...r,
                members: nextMembers,
                memberUids: nextMemberUids,
                roomBans: nextRoomBans,
                groupRoles: nextGroupRoles,
                permUids,
                readOnlyUids,
              }
            : r
        )
      );
      showToast(
        shouldBan
          ? `🚫 @${memberId} をこのルームからBANしました`
          : `✅ @${memberId} のルームBANを解除しました`
      );
    } catch (e) {
      console.error('Failed to update room ban:', e);
      showToast('⚠️ ルームBANの更新に失敗しました');
    }
  };

  const handleToggleBlockUser = async (
    targetId: string,
    shouldBlock?: boolean,
    reason?: string
  ): Promise<boolean> => {
    if (!loginUser?.id) return false;
    const cleanId = String(targetId || '').trim().replace(/^@+/, '');
    if (!cleanId || cleanId === 'anon') return false;
    if (cleanId === loginUser.id) {
      showToast('自分自身をブロックすることはできません');
      return false;
    }
    if (!/^[a-zA-Z0-9_\-]{1,48}$/.test(cleanId)) {
      showToast('ユーザーIDの形式が正しくありません');
      return false;
    }
    const currentlyBlocked = Boolean(blockedUsers[cleanId]);
    const targetState = typeof shouldBlock === 'boolean' ? shouldBlock : !currentlyBlocked;
    const nextMap: BlockedUsersMap = { ...blockedUsers };
    const now = Date.now();
    if (targetState) {
      if (!nextMap[cleanId] && Object.keys(nextMap).length >= MAX_BLOCKED_USERS) {
        showToast(`ブロック上限（${MAX_BLOCKED_USERS}人）に達しています`);
        return false;
      }
      nextMap[cleanId] = {
        blockedAt: now,
        ...(reason && reason.trim() ? { reason: reason.trim().slice(0, 120) } : {}),
      };
    } else {
      delete nextMap[cleanId];
    }

    lastLocalBlockMutationAtRef.current = now;
    blockedUsersRef.current = nextMap;
    setBlockedUsers(nextMap);
    saveBlockedUsersLocal(safeStorage, loginUser.id, nextMap);
    setLoginUser((prev: any) => (prev ? { ...prev, blockedUsers: nextMap, updatedAt: now } : prev));

    if (isDbReady && ensureUidOwnershipForWrite('ブロック設定')) {
      try {
        await fb.setDoc(
          getDocRef('users_private', loginUser.id),
          {
            id: loginUser.id,
            blockedUsers: nextMap,
            updatedAt: now,
          },
          { merge: true }
        );
      } catch (err) {
        console.warn('Failed to persist blockedUsers to users_private (local fallback active):', err);
      }
    }

    showToast(
      targetState
        ? `🚫 @${cleanId} をブロックしました（投稿・メッセージ・通知を自分の画面から非表示）`
        : `✅ @${cleanId} のブロックを解除しました`
    );
    return true;
  };

  const handleDeletePrivateRoomPermanently = async (targetRoomId: string) => {
    if (!loginUser?.id || !targetRoomId || !targetRoomId.startsWith('pri_') || isDeletingPrivateRoom) return;
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    const rName = roomData?.name || targetRoomId;
    if (roomData && roomData.creator !== loginUser.id && !isAdmin) {
      showToast('⚠️ グループ管理者（作成者）のみ完全削除できます');
      return;
    }
    setIsDeletingPrivateRoom(true);
    try {
      let safetyRounds = 0;
      while (safetyRounds < 20) {
        safetyRounds += 1;
        const msgQ = fb.query(
          getColRef('messages'),
          fb.where('roomId', '==', targetRoomId),
          fb.limit(100)
        );
        const msgSnaps = await fb.getDocs(msgQ);
        if (msgSnaps.empty) break;
        const docsArr = msgSnaps.docs;
        for (let i = 0; i < docsArr.length; i += 20) {
          const chunk = docsArr.slice(i, i + 20);
          await Promise.all(
            chunk.map((d: any) => fb.del(getDocRef('messages', d.id)))
          );
        }
        if (docsArr.length < 100) break;
      }

      await fb.del(getDocRef('rooms', targetRoomId));

      setAllRoomsList((prev) => prev.filter((r) => r?.id !== targetRoomId));
      setAllMessages((prev) => prev.filter((m) => m?.roomId !== targetRoomId));
      const updatedJoined = joinedPrivateRooms.filter((id) => id !== targetRoomId);
      setJoinedPrivateRooms(updatedJoined);
      safeStorage.setItem('wasechat_private_rooms', JSON.stringify(updatedJoined));
      if (hiddenRooms[targetRoomId]) {
        const nextHidden = { ...hiddenRooms };
        delete nextHidden[targetRoomId];
        persistHiddenRooms(nextHidden);
      }
      if (clearedRooms[targetRoomId]) {
        const nextCleared = { ...clearedRooms };
        delete nextCleared[targetRoomId];
        persistClearedRooms(nextCleared);
      }
      if (privateRoomE2eeKeys[targetRoomId]) {
        handleSavePrivateRoomE2eeKey(targetRoomId, null);
      }
      if (room === targetRoomId) {
        setTalksHubTab('private');
        setRoom('messages');
      }
      showToast(`🗑️ プライベートルーム「${rName}」をFirestoreから完全削除しました`);
    } catch (e: any) {
      console.error('Permanent private room delete error:', e);
      const code = String(e?.code || e?.message || '');
      if (code.includes('permission-denied')) {
        showToast('⚠️ 権限エラー: Firestoreルールをデプロイ後に再度お試しください');
      } else {
        showToast('⚠️ グループの完全削除に失敗しました');
      }
    } finally {
      setIsDeletingPrivateRoom(false);
    }
  };

  const prevExistingPriRoomsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const currentPriIds = new Set(
      allRoomsList
        .filter((r) => r && r.id && String(r.id).startsWith('pri_'))
        .map((r) => String(r.id))
    );
    if (
      room.startsWith('pri_') &&
      room !== 'private_rooms' &&
      prevExistingPriRoomsRef.current.has(room) &&
      !currentPriIds.has(room)
    ) {
      const updatedJoined = joinedPrivateRooms.filter((id) => id !== room);
      setJoinedPrivateRooms(updatedJoined);
      safeStorage.setItem('wasechat_private_rooms', JSON.stringify(updatedJoined));
      setTalksHubTab('private');
      setRoom('messages');
      showToast('このプライベートルームはグループ管理者によって削除されました');
    }
    prevExistingPriRoomsRef.current = currentPriIds;
  }, [allRoomsList, room]);

  const handlePostStory = async (bypassPolicyWarning: unknown = false) => {
    const skipPolicyWarn = bypassPolicyWarning === true;
    if (!storyInput.trim() && !storyImage) {
      showToast("テキストまたは画像を入力してください");
      return;
    }
    if (
      storyInput.trim() &&
      !guardPolicyViolation(
        storyInput.trim(),
        { context: 'story', targetLabel: 'ストーリー投稿', bypassWarning: skipPolicyWarn },
        () => { void handlePostStory(true); }
      )
    ) {
      return;
    }
    if (await checkBanStatus(loginUser.id)) return setLoginUser(null);
    setIsPending(true);
    try {
      const storyKey = await deriveSharedScopeAesKey('stories');
      const plainStoryText = storyInput.trim();
      const encStoryText = await encryptTextWithinLimit(storyKey, plainStoryText, 'stories', 500);
      const encStoryImg = storyImage
        ? await encryptImageWithinLimit(storyKey, storyImage, 'stories', 300000)
        : { value: null, encrypted: false };
      await fb.addDoc(getColRef('stories'), {
        u: loginUser.id,
        t: encStoryText.value,
        img: encStoryImg.value || null,
        isStory: true,
        time: Date.now()
      });
      setStoryInput('');
      setStoryImage(null);
      setIsStoryFormOpen(false);
      showToast("ストーリーを暗号化して投稿しました 🔒");
    } catch (e: any) {
      showToast("エラー: " + e.message);
    } finally {
      setIsPending(false);
    }
  };

  const handleGiveCoinsToAll = async () => {
    const amount = parseInt(adminBonusAmount);
    if (isNaN(amount) || amount <= 0) return showToast("正しい金額を入力してください");
    setIsPending(true);
    let count = 0;
    try {
      const usersList = Object.keys(dbUsers);
      for (const uId of usersList) {
        const uRef = getDocRef('users', uId);
        const currentCoins = dbUsers[uId].coins || 0;
        await fb.upd(uRef, { coins: currentCoins + amount });
        count++;
      }
      showToast(`すべての一般ユーザー (${count}人) に 🪙 ${amount} コインを配布しました！`);
    } catch (err: any) {
      showToast("配布エラー: " + err.message);
    } finally {
      setIsPending(false);
    }
  };

  const handleAddBan = async (targetId: string, isBan = true, reason?: string): Promise<boolean> => {
    const cleanId = targetId.trim().replace(/^@+/, '');
    if (!cleanId) return false;
    if (!/^[a-zA-Z0-9_\-]+$/.test(cleanId) || cleanId.length > 128) {
      showToast("ユーザーIDの形式が正しくありません（半角英数字・_・- のみ）");
      return false;
    }
    const targetUserRecord = dbUsers[cleanId];
    const targetAuthUids = Array.from(
      new Set([targetUserRecord?.authUid, ...(Array.isArray(targetUserRecord?.authUids) ? targetUserRecord.authUids : [])].filter(Boolean))
    );
    const isProtectedAdmin = ADMIN_USERS.includes(cleanId);
    const isTargetAdmin =
      cleanId === loginUser?.id ||
      isProtectedAdmin ||
      adminRecords.some((a) => targetAuthUids.includes(a.id) || a.userId === cleanId) ||
      targetUserRecord?.isAdmin === true ||
      targetUserRecord?.role === 'admin';
    if (isBan && isTargetAdmin) {
      showToast(isProtectedAdmin ? "絶対管理者をBANすることはできません！" : "管理者をBANすることはできません！");
      return false;
    }
    if (!ensureUidOwnershipForWrite(isBan ? 'ユーザーのBAN' : 'BAN解除')) return false;
    setIsPending(true);
    try {
      if (isEconomyBackendEnabled()) {
        await callEconomyApi('admin/ban', {
          targetUserId: cleanId,
          banned: isBan,
          reason: reason?.trim() || '',
        });
      } else {
        const payload: any = { banned: isBan, time: Date.now(), adminId: loginUser?.id || '' };
        if (reason && reason.trim()) {
          payload.reason = reason.trim().slice(0, 300);
        }
        const batch = fb.writeBatch();
        batch.set(getDocRef('bans', cleanId), payload);
        targetAuthUids
          .filter((u): u is string => typeof u === 'string' && u.length > 0 && u.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(u))
          .forEach((uid) => {
            batch.set(getDocRef('bans_uid', uid), payload);
          });
        await batch.commit();
      }
      setBanList((prev) => {
        const next = isBan
          ? (prev.includes(cleanId) ? prev : [...prev, cleanId])
          : prev.filter((id) => id !== cleanId);
        safeStorage.setItem('wase_ban_list', JSON.stringify(next));
        return next;
      });
      showToast(isBan ? `@${cleanId} をBANしました！` : `@${cleanId} のBANを解除しました！`);
      return true;
    } catch (e: any) {
      showToast(formatFirestoreWriteError(e, isBan ? "BAN処理に失敗しました。" : "BAN解除に失敗しました。"));
      return false;
    } finally {
      setIsPending(false);
    }
  };

  const handleSetUserTimeout = async (
    targetId: string,
    durationMs: number,
    reason?: string
  ): Promise<boolean> => {
    const cleanId = targetId.trim().replace(/^@+/, '');
    if (!cleanId) return false;
    if (!/^[a-zA-Z0-9_\-]+$/.test(cleanId) || cleanId.length > 128) {
      showToast('ユーザーIDの形式が正しくありません（半角英数字・_・- のみ）');
      return false;
    }
    const isClear = !Number.isFinite(durationMs) || durationMs <= 0;
    const targetUserRecord = dbUsers[cleanId];
    const targetAuthUids = Array.from(
      new Set(
        [
          targetUserRecord?.authUid,
          ...(Array.isArray(targetUserRecord?.authUids) ? targetUserRecord.authUids : []),
        ].filter(Boolean)
      )
    );
    const isProtectedAdmin = ADMIN_USERS.includes(cleanId);
    const isTargetAdmin =
      cleanId === loginUser?.id ||
      isProtectedAdmin ||
      adminRecords.some((a) => targetAuthUids.includes(a.id) || a.userId === cleanId) ||
      targetUserRecord?.isAdmin === true ||
      targetUserRecord?.role === 'admin';
    if (!isClear && isTargetAdmin) {
      showToast(
        isProtectedAdmin
          ? '絶対管理者をミュートすることはできません'
          : '管理者をミュートすることはできません'
      );
      return false;
    }
    if (!ensureUidOwnershipForWrite(isClear ? '一時ミュート解除' : '一時ミュート設定')) return false;
    setIsPending(true);
    try {
      const now = Date.now();
      const mutedUntil = isClear ? 0 : now + Math.floor(durationMs);
      const isAlreadyBanned = banList.includes(cleanId);
      const payload: Record<string, any> = {
        banned: isAlreadyBanned,
        time: now,
        adminId: loginUser?.id || '',
        reason: isClear ? '' : encodeTimeoutReason(mutedUntil, reason),
      };
      const batch = fb.writeBatch();
      batch.set(getDocRef('bans', cleanId), payload);
      targetAuthUids
        .filter((u): u is string => typeof u === 'string' && u.length > 0 && u.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(u))
        .forEach((uid) => {
          batch.set(getDocRef('bans_uid', uid), payload);
        });
      await batch.commit();

      setActiveTimeouts((prev) => {
        const next = { ...prev };
        if (isClear) {
          delete next[cleanId];
        } else {
          next[cleanId] = {
            userId: cleanId,
            mutedUntil,
            reason: (reason || '').trim(),
            adminId: loginUser?.id || '',
            updatedAt: now,
          };
        }
        return next;
      });
      showToast(
        isClear
          ? `@${cleanId} の一時ミュートを解除しました`
          : `@${cleanId} を ${formatTimeoutDurationLabel(durationMs)} 一時ミュートしました`
      );
      return true;
    } catch (e: any) {
      showToast(
        formatFirestoreWriteError(
          e,
          isClear ? 'ミュート解除に失敗しました。' : '一時ミュート設定に失敗しました。'
        )
      );
      return false;
    } finally {
      setIsPending(false);
    }
  };

  const handleAdminSetOfficialStatus = async (targetUser: any, nextOfficial: boolean) => {
    const targetId = typeof targetUser === 'string' ? targetUser : targetUser?.id;
    if (!targetId || !isAdmin) return;
    if (!ensureUidOwnershipForWrite('公式アカウント設定')) return;
    setIsPending(true);
    const patch = nextOfficial
      ? { isOfficial: true, isOfficialVerified: false }
      : { isOfficial: false, isOfficialVerified: false };
    try {
      await fb.upd(getDocRef('users', targetId), patch);
      setDbUsers((prev: any) => {
        const next = { ...prev, [targetId]: { ...(prev[targetId] || (typeof targetUser === 'object' ? targetUser : { id: targetId })), ...patch } };
        const safeDict: any = {};
        Object.keys(next).forEach((k) => { safeDict[k] = sanitizePublicUserRecord(next[k]); });
        if (typeof window !== 'undefined') (window as any).wase_db_users = safeDict;
        persistUsersLight(safeDict, safeStorage);
        return next;
      });
      if (loginUser?.id === targetId) {
        setLoginUser((prev: any) => (prev ? { ...prev, ...patch } : prev));
      }
      showToast(nextOfficial ? `@${targetId} を公式アカウント（未認証）に設定しました！` : `@${targetId} の公式アカウント設定を解除しました！`);
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '公式アカウント設定の更新に失敗しました。'));
    } finally {
      setIsPending(false);
    }
  };

  const handleAdminSetOfficialVerified = async (targetUser: any, nextVerified: boolean) => {
    const targetId = typeof targetUser === 'string' ? targetUser : targetUser?.id;
    if (!targetId || !isAdmin) return;
    if (!ensureUidOwnershipForWrite('公式アカウント認証')) return;
    setIsPending(true);
    const patch = { isOfficialVerified: nextVerified };
    try {
      await fb.upd(getDocRef('users', targetId), patch);
      setDbUsers((prev: any) => {
        const next = { ...prev, [targetId]: { ...(prev[targetId] || (typeof targetUser === 'object' ? targetUser : { id: targetId })), ...patch } };
        const safeDict: any = {};
        Object.keys(next).forEach((k) => { safeDict[k] = sanitizePublicUserRecord(next[k]); });
        if (typeof window !== 'undefined') (window as any).wase_db_users = safeDict;
        persistUsersLight(safeDict, safeStorage);
        return next;
      });
      if (loginUser?.id === targetId) {
        setLoginUser((prev: any) => (prev ? { ...prev, ...patch } : prev));
      }
      showToast(nextVerified ? `@${targetId} の公式マークを認証済み（青色）にしました！` : `@${targetId} の公式マークを未認証（灰色）にしました！`);
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '公式アカウント認証の更新に失敗しました。'));
    } finally {
      setIsPending(false);
    }
  };

  const handleUpdateTimelineVisibility = async (nextVis: TimelineVisibility) => {
    if (!loginUser?.id) return;
    if (!ensureUidOwnershipForWrite('鍵垢・公開範囲設定')) return;
    setIsPending(true);
    try {
      await fb.upd(getDocRef('users', loginUser.id), { timelineVisibility: nextVis });
      setDbUsers((prev: any) => {
        const next = {
          ...prev,
          [loginUser.id]: { ...(prev[loginUser.id] || loginUser), timelineVisibility: nextVis },
        };
        const safeDict: any = {};
        Object.keys(next).forEach((k) => { safeDict[k] = sanitizePublicUserRecord(next[k]); });
        if (typeof window !== 'undefined') (window as any).wase_db_users = safeDict;
        persistUsersLight(safeDict, safeStorage);
        return next;
      });
      setLoginUser((prev: any) => (prev ? { ...prev, timelineVisibility: nextVis } : prev));
      const meta = getTimelineVisibilityMeta(nextVis);
      showToast(
        meta.isLocked
          ? `🔒 鍵垢設定を「${meta.shortLabel}」に変更しました`
          : '🌐 タイムラインを全体公開にしました'
      );
      setIsPrivacyModalOpen(false);
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '公開範囲の設定更新に失敗しました。'));
    } finally {
      setIsPending(false);
    }
  };

  const handleUpdateTweetVisibility = async (tweet: any, nextVis: TimelineVisibility) => {
    if (!loginUser?.id || !tweet?.id) return;
    if (!ensureUidOwnershipForWrite('投稿の公開範囲変更')) return;
    setIsPending(true);
    try {
      await fb.upd(getDocRef('timeline', tweet.id), { visibility: nextVis });
      const updatedTweets = tweets.map((tw) =>
        tw.id === tweet.id ? { ...tw, visibility: nextVis } : tw
      );
      setTweets(updatedTweets);
      persistListLight('wase_tweets', updatedTweets, 30, safeStorage);
      const meta = getTimelineVisibilityMeta(nextVis);
      showToast(
        meta.isLocked
          ? `🔒 この投稿を鍵付き（${meta.shortLabel}）に変更しました`
          : '🌐 この投稿を全体公開に変更しました'
      );
      setTweetPrivacyTarget(null);
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '投稿の公開範囲変更に失敗しました。'));
    } finally {
      setIsPending(false);
    }
  };

  const handleToggleFollow = async (targetId: string) => {
    if (!loginUser?.id || !targetId || targetId === loginUser.id) return;
    if (!ensureUidOwnershipForWrite('フォロー操作')) return;
    const currentFollowing = { ...(dbUsers?.[loginUser.id]?.following || {}) };
    const isCurrentlyFollowing = Boolean(currentFollowing[targetId]);
    if (isCurrentlyFollowing) {
      delete currentFollowing[targetId];
    } else {
      currentFollowing[targetId] = Date.now();
    }
    setIsPending(true);
    try {
      await fb.upd(getDocRef('users', loginUser.id), { following: currentFollowing });
      setDbUsers((prev: any) => {
        const next = {
          ...prev,
          [loginUser.id]: { ...(prev[loginUser.id] || loginUser), following: currentFollowing },
        };
        const safeDict: any = {};
        Object.keys(next).forEach((k) => { safeDict[k] = sanitizePublicUserRecord(next[k]); });
        if (typeof window !== 'undefined') (window as any).wase_db_users = safeDict;
        persistUsersLight(safeDict, safeStorage);
        return next;
      });
      setLoginUser((prev: any) => (prev ? { ...prev, following: currentFollowing } : prev));
      showToast(isCurrentlyFollowing ? `@${targetId} のフォローを解除しました` : `@${targetId} をフォローしました！`);
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, 'フォローの更新に失敗しました。'));
    } finally {
      setIsPending(false);
    }
  };

  const handleAdminResetAvatar = async () => {
    if (!avatarResetTarget || !loginUser?.id) return;
    if (!ensureUidOwnershipForWrite('プロフィール画像の初期化')) return;
    const reasonText = avatarResetReasonInput.trim().slice(0, 300);
    const now = Date.now();
    setIsPending(true);
    try {
      await fb.upd(getDocRef('users', avatarResetTarget), {
        avatarUrl: '',
        avatar: fb.delField(),
        avatarResetReason: reasonText,
        avatarResetAt: now,
        avatarResetBy: loginUser.id,
      });
      setDbUsers((prev: any) => {
        const existing = prev[avatarResetTarget] || { id: avatarResetTarget };
        const updatedTarget = {
          ...existing,
          avatarUrl: '',
          avatarResetReason: reasonText,
          avatarResetAt: now,
          avatarResetBy: loginUser.id,
        };
        delete updatedTarget.avatar;
        const nextDict = { ...prev, [avatarResetTarget]: updatedTarget };
        persistUsersLight(nextDict, safeStorage);
        return nextDict;
      });
      if (avatarResetTarget === loginUser.id) {
        setLoginUser((prev: any) => {
          if (!prev) return prev;
          const next = {
            ...prev,
            avatarUrl: '',
            avatarResetReason: reasonText,
            avatarResetAt: now,
            avatarResetBy: loginUser.id,
          };
          delete next.avatar;
          return next;
        });
      }
      showToast(`@${avatarResetTarget} のプロフィール画像を初期版に戻しました`);
      setAvatarResetTarget(null);
      setAvatarResetReasonInput('');
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, 'プロフィール画像の初期化に失敗しました。'));
    } finally {
      setIsPending(false);
    }
  };

  const handleAcknowledgeAvatarReset = async (resetAt: number) => {
    if (!loginUser?.id) return;
    const ackAt = Math.max(Date.now(), resetAt);
    setDismissedAvatarResetAt(ackAt);
    safeStorage.setItem('wase_avatar_reset_ack_' + loginUser.id, String(ackAt));
    setLoginUser((prev: any) => (prev ? { ...prev, avatarResetAckAt: ackAt } : prev));
    if (hasActiveFirebaseOwnership) {
      fb.upd(getDocRef('users', loginUser.id), { avatarResetAckAt: ackAt }).catch(() => {});
    }
  };

  const handlePostNews = async () => {
    const title = newsTitleInput.trim();
    const content = newsContentInput.trim();
    if (!title || !content) return showToast("ニュースのタイトルと内容を入力してください");
    setIsPending(true);
    try {
      await fb.addDoc(getColRef('news'), { title, content, time: Date.now(), author: loginUser.id });
      setNewsTitleInput('');
      setNewsContentInput('');
      showToast("公式ニュースを発信しました！");
      setRoom('news');
    } catch (err: any) {
      showToast("ニュースの配信に失敗しました");
    } finally {
      setIsPending(false);
    }
  };

  const myFollowingList = useMemo(
    () => (loginUser?.id && dbUsers[loginUser.id]?.following ? Object.keys(dbUsers[loginUser.id].following) : []),
    [loginUser?.id, dbUsers]
  );

  const sortedDbTweets = useMemo(() => {
    const list = [...(tweets || [])];
    list.sort((a, b) => {
      if (timelineTab === 'recommended') {
        const aScore = a.likes ? Object.keys(a.likes).length : 0;
        const bScore = b.likes ? Object.keys(b.likes).length : 0;
        if (aScore !== bScore) return bScore - aScore;
      }
      return b.time - a.time;
    });
    return list;
  }, [tweets, timelineTab]);

  const filteredTweets = useMemo(() => {
    if (timelineTab === 'media') return [];
    const q = timelineSearchQuery.trim().toLowerCase();
    const myFollowingSet = new Set(myFollowingList);
    return sortedDbTweets.filter((t) => {
      if (!t) return false;
      if (deletedDocIdSet.has(t.id)) return false;
      if (!t.isAnonymous && isUserBlocked(blockedUsers, t.u, loginUser?.id)) return false;
      if (!canViewTweet(t, loginUser?.id, dbUsers)) return false;
      if (timelineTab === 'following' && !(t.u === loginUser?.id || myFollowingSet.has(t.u))) return false;
      if (timelineTab === 'recommended' && !(t.likes && Object.keys(t.likes).length > 0)) return false;
      if (selectedHashTag && !(t.t && t.t.includes(selectedHashTag)) && !(t.challengeTag && `#${t.challengeTag}` === selectedHashTag)) return false;
      if (q) {
        const matchText = t.t && t.t.toLowerCase().includes(q);
        const matchUser = t.u && t.u.toLowerCase().includes(q);
        if (!matchText && !matchUser) return false;
      }
      return true;
    });
  }, [sortedDbTweets, deletedDocIdSet, loginUser?.id, dbUsers, blockedUsers, timelineTab, myFollowingList, selectedHashTag, timelineSearchQuery]);

  const repliesByTweetId = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const r of allReplies) {
      if (!r || !r.tweetId || deletedDocIdSet.has(r.id)) continue;
      if (!r.isAnonymous && isUserBlocked(blockedUsers, r.u, loginUser?.id)) continue;
      let arr = map.get(r.tweetId);
      if (!arr) {
        arr = [];
        map.set(r.tweetId, arr);
      }
      arr.push(r);
    }
    map.forEach((arr) => arr.sort((a, b) => (a.time || 0) - (b.time || 0)));
    return map;
  }, [allReplies, deletedDocIdSet, blockedUsers, loginUser?.id]);

  const renderTextWithLinksAndTags = useCallback(
    (text: string, inverse: boolean = false) =>
      renderRichTextWithLinksAndTags({
        text,
        inverse,
        searchQuery: chatSearchQuery,
        dbUsers,
        loginUserId: loginUser?.id,
        primaryTextStyle: getCustomInlineStyle('primaryText'),
        onSelectHashtag: (tag) => {
          setSelectedHashTag(tag);
          showToast(`タグ「${tag}」で絞り込みました`);
        },
        onOpenProfile: (uid) => setProfileTarget(uid),
      }),
    [chatSearchQuery, dbUsers, loginUser?.id, getCustomInlineStyle]
  );

  const renderAvatarBox = useCallback(
    (uid: string, isAnon: boolean, sizeClass = "w-11 h-11 text-sm font-extrabold", _clickable = true) => {
      if (isAnon) {
        return (
          <div className={`${sizeClass} rounded-full flex items-center justify-center font-black text-white bg-slate-500 shadow-inner shrink-0`}>
            <Icon name="User" size={14} />
          </div>
        );
      }
      return <UserAvatarComponent userId={uid} sizeClass={sizeClass} avatarUrl={dbUsers[uid]?.avatarUrl} />;
    },
    [dbUsers]
  );

  const handleToggleTweetLike = async (t: any) => {
    if (!loginUser) return;
    const itemRef = getDocRef('timeline', t.id);
    const snap = await fb.getDoc(itemRef);
    if (snap.exists()) {
      const d: any = snap.data();
      const ls = d.likes || {};
      const wasLiked = Boolean(ls[loginUser.id]);
      if (wasLiked) delete ls[loginUser.id];
      else ls[loginUser.id] = Date.now();
      await fb.upd(itemRef, { likes: ls });
      if (!wasLiked && t.u && t.u !== loginUser.id) {
        dispatchInboxNotifications({
          recipientIds: [t.u],
          type: 'like_tweet',
          sourceId: t.id,
          excerpt: t.t || (t.isSticker ? 'スタンプ' : '画像投稿'),
          isAnonymous: false,
          deterministicKeyParts: ['like', t.id, loginUser.id],
        });
      }
    }
  };

  const handleSubmitTweetReply = async (t: any, tr: string, bypassPolicyWarning: unknown = false) => {
    if (checkActiveTimeoutGuard()) return;
    if (!tr || !loginUser) return;
    const skipPolicyWarn = bypassPolicyWarning === true;
    if (
      !guardPolicyViolation(
        tr,
        {
          context: 'reply',
          targetLabel: 'つぶやき返信',
          scopeKey: `reply:${t.id}:${loginUser.id}`,
          bypassWarning: skipPolicyWarn,
        },
        () => { void handleSubmitTweetReply(t, tr, true); }
      )
    ) {
      return;
    }
    const replyKey = await deriveSharedScopeAesKey('replies');
    const encReply = await encryptTextWithinLimit(replyKey, tr, 'replies', 500);
    const parentVisibility = t.visibility || getEffectiveTweetVisibility(t, dbUsers) || 'public';
    const replyDoc = {
      id: generateSecureId('reply'),
      tweetId: t.id,
      tweetVisibility: parentVisibility,
      tweetAuthor: t.u,
      u: loginUser.id,
      t: encReply.value,
      time: Date.now(),
    };
    try {
      await fb.setDoc(getDocRef('replies', replyDoc.id), replyDoc);
      const mentionedIds = extractMentionUserIds(tr);
      if (mentionedIds.length > 0) {
        dispatchInboxNotifications({
          recipientIds: mentionedIds,
          type: 'mention_reply',
          sourceId: replyDoc.id,
          parentId: t.id,
          excerpt: tr,
          isAnonymous: false,
        });
      }
      if (t.u && t.u !== loginUser.id && !mentionedIds.includes(t.u)) {
        dispatchInboxNotifications({
          recipientIds: [t.u],
          type: 'reply_tweet',
          sourceId: replyDoc.id,
          parentId: t.id,
          excerpt: tr,
          isAnonymous: false,
        });
      }
    } catch (err) {
      console.warn('Firestore error on reply send: using local state fallback', err);
      const updatedReplies = [replyDoc, ...allReplies];
      setAllReplies(updatedReplies);
      persistListLight('wase_all_replies', updatedReplies, 35, safeStorage);
    }
    setReplyInputs((p: any) => ({ ...p, [t.id]: '' }));
    setMentionContext((cur) => (cur?.target === t.id ? null : cur));
  };

  const handleUnpinRoomMsg = async (msg: any) => {
    if (msg?.roomId?.startsWith('pri_') && !getRoomPermissionsForUser(msg.roomId).pinMessages) {
      showToast('⚠️ メッセージの固定解除権限がありません');
      return;
    }
    try {
      await fb.upd(getDocRef('messages', msg.id), { isPinned: false });
      showToast('メッセージの固定を解除しました');
    } catch (e) {
      console.warn('Unpin banner error', e);
      const updatedMessages = allMessages.map((m) => (m.id === msg.id ? { ...m, isPinned: false } : m));
      setAllMessages(updatedMessages);
      persistMessagesLight(updatedMessages, safeStorage);
      showToast('⚠️DB一時制限: ローカルで固定を解除しました');
    }
  };

  const renderTweetCard = (t: any, isPinned: boolean) => {
    if (!t) return null;
    return (
      <TweetCard
        key={t.id}
        tweet={t}
        isPinned={isPinned}
        replyList={repliesByTweetId.get(t.id) || []}
        isReplyExpanded={!!expandedReplies[t.id]}
        isFocused={focusedTweetId === t.id}
        loginUser={loginUser}
        isAdmin={isAdmin}
        dbUsers={dbUsers}
        shopFrames={shopFrames}
        shopStickerPacks={shopStickerPacks}
        theme={theme}
        styles={styles}
        getCustomInlineStyle={getCustomInlineStyle}
        pinnedTweetId={pinnedTweetId}
        lowDataMode={lowDataMode}
        revealedImageIds={revealedImageIds}
        setRevealedImageIds={setRevealedImageIds}
        renderAvatarBox={renderAvatarBox}
        renderTextWithLinksAndTags={renderTextWithLinksAndTags}
        replyInput={replyInputs[t.id] || ''}
        onReplyInputChange={(tweetId, val) => setReplyInputs((p: any) => ({ ...p, [tweetId]: val }))}
        replyInputRefs={replyInputRefs}
        mentionContext={mentionContext}
        setMentionContext={setMentionContext}
        mentionCandidates={mentionCandidates}
        showToast={showToast}
        onTogglePin={handleToggleTweetPin}
        onOpenEdit={openEditPostModal}
        onRequestDeleteTweet={(target) => setConfirmTweetDeleteTarget(target)}
        onRequestDeleteReply={(reply) => setConfirmReplyDeleteTarget(reply)}
        onRequestReport={(target) => {
          setReportTarget(target);
          setIsReportModalOpen(true);
        }}
        onOpenProfile={(uid) => setProfileTarget(uid)}
        onOpenTweetPrivacy={(target) => setTweetPrivacyTarget(target)}
        onSelectChallengeTag={(tag) => {
          setSelectedHashTag(tag);
          setTimelineTab('all');
        }}
        onOpenCheerSheet={(target) => setCheerSheetTarget(target)}
        onZoomImage={(src) => setZoomedImage(src)}
        onToggleStickerReaction={(target, key) => handleToggleStickerReaction('tweet', target, key)}
        onOpenStickerSheet={(target) => setStickerReactTarget({ type: 'tweet', doc: target })}
        onToggleLike={handleToggleTweetLike}
        onToggleReplyExpanded={(tweetId) => setExpandedReplies((p: any) => ({ ...p, [tweetId]: !p[tweetId] }))}
        onRetweet={(target, isAnon) =>
          handlePostTweet(isAnon ? `♻️ 匿名の投稿をリツイート:\n${target.t}` : `♻️ @${target.u} の投稿をリツイート:\n${target.t}`, true, target.img || null)
        }
        existingBookmark={findExistingBookmark('tweet', t.id)}
        onSaveOrOpenBookmark={(target) => handleSaveOrOpenBookmark('tweet', target)}
        onSubmitReply={handleSubmitTweetReply}
        onBlockUser={(userId) => { void handleToggleBlockUser(userId, true); }}
      />
    );
  };

  const authOverlaysProps = {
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
    onClosePolicy: () => {
      setActivePolicyDoc(null);
      try {
        const p = window.location.pathname.replace(/\/+$/, '');
        if (p === '/terms' || p === '/privacy') {
          window.history.replaceState({}, '', '/');
        }
      } catch {}
    },
    isResetPassModalOpen,
    onCloseResetPass: () => setIsResetPassModalOpen(false),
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
    onCloseLinkModal: () => {
      setIsLinkModalOpen(false);
      setPendingAuthUser(null);
    },
    transferMode,
    setTransferMode,
    transferIdInput,
    setTransferIdInput,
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
    onLegacyLinkLogout: () => {
      setIsEnforcedLegacyLinkModalOpen(false);
      handleLogout();
    },
    isCookieConsentAccepted,
    setIsCookieConsentAccepted,
    isCookieModalOpen,
    setIsCookieModalOpen,
  };

  if (isSwitchingChannel) {
    return (
      <div
        className={`w-full h-full min-h-[100dvh] flex flex-col items-center justify-center gap-3 ${
          theme === 'dark' ? 'bg-[#080c14] text-slate-200' : 'bg-slate-100 text-slate-700'
        }`}
      >
        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white font-black text-xl flex items-center justify-center shadow-lg">
          W
        </div>
        <div className="text-xs font-bold tracking-wide opacity-80">切り替え中...</div>
      </div>
    );
  }

  if (globalError) {
    return (
      <div className="p-8 text-white bg-rose-950 w-full h-full min-h-[100dvh] flex flex-col items-center justify-center animate-fadeIn gap-4 text-center">
        <div className="max-w-md p-6 bg-slate-900/60 rounded-3xl border border-rose-900/40 shadow-2xl backdrop-blur">
          <div className="w-12 h-12 bg-rose-500/25 rounded-full flex items-center justify-center text-rose-500 mx-auto mb-4 font-black">⚠️</div>
          <h1 className="text-xl font-black mb-2 text-rose-400">システムエラー (System Error)</h1>
          <p className="text-xs text-slate-300 mb-6 font-mono bg-black/40 p-4 rounded-xl text-left overflow-auto max-h-[150px] leading-relaxed select-all">
            {globalError}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button onClick={() => setGlobalError("")} className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-extrabold rounded-xl text-xs hover:from-purple-500 hover:to-indigo-500 transition shadow-lg">
              無視してアプリを実行する (Ignore & Resume)
            </button>
            <button onClick={() => window.location.reload()} className="px-5 py-2.5 bg-slate-800 text-slate-200 border border-slate-700/60 font-semibold rounded-xl text-xs hover:bg-slate-700 transition">
              再読込 (Reload)
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (maintenanceConfig.enabled && !isAdmin && !showAdminLoginDuringMaintenance) {
    return (
      <MaintenanceScreen
        config={maintenanceConfig}
        isSignedIn={Boolean(loginUser)}
        onRetry={() => {
          fb.getDocFromServer(getDocRef('policy', 'maintenance'))
            .then((snap: any) => {
              if (snap?.exists?.()) {
                const d = snap.data() || {};
                setMaintenanceConfig({
                  enabled: d.enabled === true,
                  message: typeof d.message === 'string' ? d.message : '',
                  updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : undefined,
                  updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
                });
              } else {
                setMaintenanceConfig({ enabled: false, message: '' });
              }
            })
            .catch(() => {});
        }}
        onOpenAdminLogin={() => {
          setShowAdminLoginDuringMaintenance(true);
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (!loginUser || (maintenanceConfig.enabled && !isAdmin && showAdminLoginDuringMaintenance)) {
    return (
      <Suspense fallback={<div className="min-h-[100dvh] flex items-center justify-center text-xs font-bold text-slate-400">読み込み中...</div>}>
        <LoginView
          theme={theme}
          styles={styles}
          toggleTheme={toggleTheme}
          authTab={authTab}
          setAuthTab={setAuthTab}
          uiError={uiError}
          setUiError={setUiError}
          isPending={isPending}
          firebaseStatus={firebaseStatus}
          handleGoogleSignIn={handleGoogleSignIn}
          isEmailRegister={isEmailRegister}
          setIsEmailRegister={setIsEmailRegister}
          emailInput={emailInput}
          setEmailInput={setEmailInput}
          emailPassInput={emailPassInput}
          setEmailPassInput={setEmailPassInput}
          handleEmailAuthSubmit={handleEmailAuthSubmit}
          hybridKemReady={hybridKemReady}
          savedPasskeys={savedPasskeys}
          setSavedPasskeys={setSavedPasskeys}
          handlePasskeyLogin={handlePasskeyLogin}
          removeLocalPasskey={removeLocalPasskey}
          getLocalPasskeys={getLocalPasskeys}
          showToast={showToast}
          setActivePolicyDoc={setActivePolicyDoc}
          onOpenNetworkTest={() => setVoiceCallTestTab('network')}
          modals={
            <>
              <Suspense fallback={null}>
                <AuthOverlays {...authOverlaysProps} />
              </Suspense>
              {voiceCallTestTab !== null && (
                <Suspense fallback={null}>
                  <VoiceCallTestModal
                    theme={theme}
                    styles={styles}
                    customCardStyle={getCustomInlineStyle('card')}
                    initialTab={voiceCallTestTab}
                    onCopyText={handleCopyE2eeText}
                    onClose={() => setVoiceCallTestTab(null)}
                  />
                </Suspense>
              )}
            </>
          }
        />
      </Suspense>
    );
  }

  const isChatRoom = 
    room !== 'public_rooms' &&
    room !== 'thread_rooms' &&
    room !== 'private_rooms' &&
    (room === 'public' || room === 'public_24h' || room.startsWith('room_') || (room.startsWith('pri_') && room !== 'private_rooms') || room.startsWith('dm_') || (!!publicRooms[room] && room !== 'public_rooms') || (!!threadRooms[room] && room !== 'thread_rooms'));

  const isPollGiftRoom = room.startsWith('dm_') || (room.startsWith('pri_') && room !== 'private_rooms');

  const notificationTestNode = (
    <Suspense fallback={<div className="py-8 text-center text-xs font-bold text-slate-400">読み込み中...</div>}>
      <NotificationTestView
        embedded
        appId={appId}
        styles={styles}
        customCardStyle={getCustomInlineStyle('card')}
        customBgStyle={getCustomInlineStyle('bg')}
        customPrimaryStyle={getCustomInlineStyle('primary')}
        loginUser={loginUser}
        notifPermission={notifPermission}
        setNotifPermission={setNotifPermission}
        requestNotificationPermissionSafely={requestNotificationPermissionSafely}
        subscribeToWebPush={subscribeToWebPush}
        showOsNotificationSafely={showOsNotificationSafely}
        extractCleanSubFromBrowser={extractCleanSubFromBrowser}
        extractValidPushSubscriptions={extractValidPushSubscriptions}
        postPushPayloadWithFailover={postPushPayloadWithFailover}
        expectedVapidPublicKey={VAPID_PUBLIC_KEY}
        showToast={showToast}
      />
    </Suspense>
  );

  const getCurrentDevSnapshot = () => {
    const storageStats = inspectLocalStorageKeys();
    return buildDeveloperSnapshot({
      appVersion: getAppVersionLabel(),
      channel: isBetaChannel() ? 'beta' : 'lts',
      locale,
      theme,
      lowDataMode,
      room,
      roomType: detectRoomTypeLabel(room),
      messageCount: visibleRoomMsgs.length,
      userId: loginUser?.id || null,
      authMode: !currentUser ? 'signed_out' : currentUser.isAnonymous ? 'anonymous' : 'signed_in',
      authProviders: Array.isArray(currentUser?.providerData)
        ? currentUser.providerData.map((p: any) => String(p?.providerId || '')).filter(Boolean)
        : [],
      e2eeStatus: e2eeAutoSyncStatus,
      hasLocalE2eeKey: Boolean(myE2eeKeyPair?.pubB64),
      storageKeyCount: storageStats.entries.length,
      storageTotalBytes: storageStats.totalBytes,
      swState:
        typeof navigator !== 'undefined' && navigator.serviceWorker?.controller
          ? 'controlled'
          : 'none',
    });
  };

  const appSettingsSharedProps = {
    theme,
    styles,
    customCardStyle: getCustomInlineStyle('card'),
    handleShareApp,
    notificationDuration,
    onChangeNotificationDuration: (v: number) => {
      setNotificationDuration(v);
      safeStorage.setItem('wase_toast_duration', String(v));
      showToast(`通知の表示時間を${v / 1000}秒に変更しました`);
    },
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
    onSendVerifyEmail: async () => {
      try {
        await fb.sendVerifyEmail(currentUser);
        showToast(`確認メールを ${currentUser.email} に送信しました 📧`);
      } catch (err: any) {
        showToast("確認メール送信エラー: " + (err.message || String(err)));
      }
    },
    savedSecretQuestionLabel,
    settingsSecretQuestion,
    setSettingsSecretQuestion,
    settingsSecretAnswer,
    setSettingsSecretAnswer,
    showSettingsSecretAnswer,
    setShowSettingsSecretAnswer,
    onSaveSecretQuestion: async () => {
      const q = settingsSecretQuestion.trim();
      const a = settingsSecretAnswer.trim();
      if (!q || !a) return showToast('質問と回答を入力してください');
      if (!ensureUidOwnershipForWrite('秘密の質問設定')) return;
      setIsPending(true);
      try {
        await fb.setDoc(
          getDocRef('users_secrets', loginUser.id),
          { secretQuestion: q, secretAnswer: hashNewInput(a) },
          { merge: true }
        );
        setSavedSecretQuestionLabel(q);
        setSettingsSecretQuestion('');
        setSettingsSecretAnswer('');
        showToast('秘密の質問を設定しました！');
      } catch (e: any) {
        showToast(formatFirestoreWriteError(e, '秘密の質問の設定に失敗しました。'));
      } finally {
        setIsPending(false);
      }
    },
    savedPasskeys,
    passkeyAttachmentMode,
    setPasskeyAttachmentMode,
    handleRegisterPasskey,
    handleDeletePasskey,
    shopThemes,
    activeCustomTheme,
    onToggleCustomTheme: (themeItem: any, isApplied: boolean) => {
      if (isApplied) {
        setActiveCustomTheme(null);
        safeStorage.removeItem('wasechat_custom_theme');
        showToast('着せ替えを解除しました');
      } else {
        setActiveCustomTheme(themeItem);
        safeStorage.setItem('wasechat_custom_theme', JSON.stringify(themeItem));
        showToast(`${themeItem.name}を適用しました`);
      }
    },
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
    onOpenBugReport: () => setIsBugReportModalOpen(true),
    onOpenPolicyDoc: (doc: 'terms' | 'privacy') => setActivePolicyDoc(doc),
    blockedUsersMap: blockedUsers,
    onUnblockUser: (uid: string) => { void handleToggleBlockUser(uid, false); },
    hideLastActive,
    onToggleHideLastActive: handleToggleHideLastActive,
    activeSessions: sessionManager.activeSessions,
    currentSessionId: sessionManager.currentSessionId,
    sessionsLoading: sessionManager.sessionsLoading,
    revokingSessionId: sessionManager.revokingSessionId,
    isRevokingAllOthers: sessionManager.isRevokingAllOthers,
    onRevokeSession: sessionManager.revokeSession,
    onRevokeAllOtherSessions: sessionManager.revokeAllOtherSessions,
    qaWorkspaceConfig,
    myQaQuestions,
    devSettings,
    onUpdateDevSettings: handleUpdateDevSettings,
    onResetDevSettings: handleResetDevSettings,
    onOpenDevPanel: () => {
      setIsSettingsOpen(false);
      setIsDevPanelOpen(true);
    },
    onOpenVoiceCallTest: (tab: 'network' | 'webrtc' = 'network') => {
      setIsSettingsOpen(false);
      setIsDevPanelOpen(false);
      setVoiceCallTestTab(tab);
    },
    onCopyDevSnapshot: () => {
      const snap = getCurrentDevSnapshot();
      handleCopyE2eeText(JSON.stringify(snap, null, 2), '開発者向け環境情報');
      recordDevEvent('dev', 'Copied diagnostics snapshot');
    },
    onSubmitQaQuestion: async (payload: { email: string; category: string; questionBody: string }) => {
      const cleanBody = String(payload.questionBody || '').trim();
      if (!cleanBody) {
        showToast('質問内容を入力してください');
        return false;
      }
      if (loginUser?.id && !ensureUidOwnershipForWrite('質問の送信')) {
        return false;
      }
      const reporterId = loginUser?.id || 'anon';
      const nowTs = Date.now();
      const qaDocId = `${QA_QUESTION_DOC_PREFIX}${generateSecureId('q').replace(/^q_/, '')}`;
      try {
        await fb.setDoc(getDocRef('bugs', qaDocId), {
          u: reporterId,
          t: formatQaBugPayload({
            email: payload.email,
            category: payload.category,
            questionBody: cleanBody,
          }),
          status: 'Open',
          time: nowTs,
        });
        showToast('質問を送信しました！運営管理者へ共有されます');
        return true;
      } catch (err: any) {
        showToast(formatFirestoreWriteError(err, '質問の送信に失敗しました'));
        return false;
      }
    },
    notificationTestSection: notificationTestNode,
  };

  const sidebarSharedProps = {
    theme,
    loginUser,
    dbUsers,
    activeUserAuthRecord,
    room,
    setRoom,
    timelineTab,
    setTimelineTab,
    setTalksHubTab,
    setIsMobileSidebarOpen,
    setSelectedBlog,
    isDesktopSidebarCollapsed,
    setIsDesktopSidebarCollapsed,
    isMenuSectionCollapsed,
    setIsMenuSectionCollapsed,
    isPrivateSectionCollapsed,
    setIsPrivateSectionCollapsed,
    unreadTalksHub,
    renderUnreadBadge,
    openFriendQrModal,
    setIsMissionsModalOpen,
    pendingReceivedCheersCount: pendingReceivedCheers.length,
    readyMissionCount,
    bookmarksCount: bookmarks.length,
    handleShareApp,
    isAdmin,
    setIsBroadcastModalOpen,
    toggleTheme,
    lowDataMode,
    toggleLowDataMode,
    activeCustomTheme,
    setActiveCustomTheme,
    setIsCookieModalOpen,
    setProfileTarget,
    renderAvatarBox,
    handleLogout,
  };

  return (
    <div className={`fixed inset-0 pwa-app-shell flex overflow-hidden ${styles.bgMain} font-sans transition-colors duration-300`} style={getCustomInlineStyle('bg')}>
      <div
        className={`hidden md:flex flex-col ${isDesktopSidebarCollapsed ? 'w-16' : 'w-64'} border-r ${styles.sidebarClass} shrink-0 h-full overflow-hidden transition-all duration-300`}
        style={getCustomInlineStyle('card')}
      >
        <Sidebar {...sidebarSharedProps} />
      </div>

      <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden relative">
        <TopHeader
          styles={styles}
          getCustomInlineStyle={getCustomInlineStyle}
          isDesktopSidebarCollapsed={isDesktopSidebarCollapsed}
          setIsDesktopSidebarCollapsed={setIsDesktopSidebarCollapsed}
          isChatRoom={isChatRoom}
          room={room}
          setRoom={setRoom}
          setTalksHubTab={setTalksHubTab}
          threadRooms={threadRooms}
          publicRooms={publicRooms}
          timelineTab={timelineTab}
          resolveRoomDisplayName={resolveRoomDisplayName}
          setIsMobileSidebarOpen={setIsMobileSidebarOpen}
          currentRoomMembersInfo={currentRoomMembersInfo}
          setIsRoomMembersOpen={setIsRoomMembersOpen}
          isMobileChatSearchOpen={isMobileChatSearchOpen}
          setIsMobileChatSearchOpen={setIsMobileChatSearchOpen}
          chatSearchQuery={chatSearchQuery}
          setIsRoomSettingsOpen={setIsRoomSettingsOpen}
          effectiveMutedRooms={effectiveMutedRooms}
          muteClockTick={muteClockTick}
          setIsRoomBookmarksOpen={setIsRoomBookmarksOpen}
          roomBookmarkCount={bookmarks.filter((b) => b.roomId === room).length}
          scheduledPostsCount={scheduledPosts.length}
          setIsScheduledModalOpen={setIsScheduledModalOpen}
          setNotificationsOpen={setNotificationsOpen}
          unreadInboxCount={unreadInboxCount}
          setIsTweetFormOpen={setIsTweetFormOpen}
          loginUser={loginUser}
          setProfileTarget={setProfileTarget}
          renderAvatarBox={renderAvatarBox}
          canCallDm={(() => {
            if (!webrtcCallsBetaEnabled || !room.startsWith('dm_') || !loginUser?.id) return false;
            const peer = resolveDmPeerId(room, loginUser.id);
            return Boolean(peer && !isUserBlocked(blockedUsers, peer, loginUser.id));
          })()}
          onStartAudioCall={() => { void webrtcCall.startDmCall(room, 'audio'); }}
          onStartVideoCall={() => { void webrtcCall.startDmCall(room, 'video'); }}
        />

        {maintenanceConfig.enabled && isAdmin && (
          <div className="bg-amber-500 text-slate-950 px-4 py-1.5 text-[11px] font-black flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
            <span>{t('banner.maintenanceBanner')}</span>
            <button
              type="button"
              onClick={() => setRoom('admin_settings')}
              className="px-2.5 py-0.5 rounded-lg bg-slate-950 text-amber-300 text-[10px] font-black border-0 cursor-pointer"
            >
              {t('banner.manageInAdmin')}
            </button>
          </div>
        )}

        <AccountBanners
          selectedHashTag={selectedHashTag}
          setSelectedHashTag={setSelectedHashTag}
          loginUser={loginUser}
          isDbReady={isDbReady}
          hasActiveFirebaseOwnership={hasActiveFirebaseOwnership}
          activeKnownUids={activeKnownUids}
          isPending={isPending}
          handleLinkCurrentAccountWithGoogle={handleLinkCurrentAccountWithGoogle}
          handleLogout={handleLogout}
          dbUsers={dbUsers}
          dismissedAvatarResetAt={dismissedAvatarResetAt}
          handleAcknowledgeAvatarReset={handleAcknowledgeAvatarReset}
          e2eeAutoSyncStatus={e2eeAutoSyncStatus}
          e2eeVaultBusy={e2eeVaultBusy}
          handleDeleteKeyVaultFromCloud={handleDeleteKeyVaultFromCloud}
          onOpenSettingsModal={() => setIsSettingsOpen(true)}
          isLinkPromptDismissed={isLinkPromptDismissed}
          setIsLinkPromptDismissed={setIsLinkPromptDismissed}
          activeTimeout={loginUser?.id ? activeTimeouts[loginUser.id] || null : null}
        />

        <div className="flex-1 overflow-hidden relative min-h-0 w-full flex flex-col">
          {room === 'timeline' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.timeline')}</div>}>
            <TimelineView
              theme={theme}
              styles={styles}
              getCustomInlineStyle={getCustomInlineStyle}
              timelineTab={timelineTab}
              setTimelineTab={setTimelineTab}
              myFollowingList={myFollowingList}
              tweets={tweets}
              filteredTweets={filteredTweets}
              pinnedTweetId={pinnedTweetId}
              deletedDocIds={deletedDocIds}
              deletedDocIdSet={deletedDocIdSet}
              loginUser={loginUser}
              dbUsers={dbUsers}
              activeUserAuthRecord={activeUserAuthRecord}
              lowDataMode={lowDataMode}
              revealedImageIds={revealedImageIds}
              setRevealedImageIds={setRevealedImageIds}
              timelineSearchQuery={timelineSearchQuery}
              setTimelineSearchQuery={setTimelineSearchQuery}
              selectedHashTag={selectedHashTag}
              setSelectedHashTag={setSelectedHashTag}
              timelineLimitBoost={timelineLimitBoost}
              setTimelineLimitBoost={setTimelineLimitBoost}
              firebaseError={firebaseError}
              recentSavedBookmark={recentSavedBookmark}
              setRecentSavedBookmark={setRecentSavedBookmark}
              bookmarks={bookmarks}
              bookmarkLists={bookmarkLists}
              activeBookmarkFilter={activeBookmarkFilter}
              setActiveBookmarkFilter={setActiveBookmarkFilter}
              setBookmarkPickerTarget={setBookmarkPickerTarget}
              setEditingBookmarkList={setEditingBookmarkList}
              setIsBookmarkListEditOpen={setIsBookmarkListEditOpen}
              setSharingBookmarkList={setSharingBookmarkList}
              handleRemoveBookmark={handleRemoveBookmark}
              onToggleBookmarkTweetLike={handleToggleTweetLike}
              pendingReceivedCheersCount={pendingReceivedCheers.length}
              readyMissionCount={readyMissionCount}
              activeTweetSpotlight={activeTweetSpotlight}
              stories={stories}
              setActiveStoryUser={setActiveStoryUser}
              setCurrentStoryIndex={setCurrentStoryIndex}
              setIsStoryFormOpen={setIsStoryFormOpen}
              setSelectedReelTweet={setSelectedReelTweet}
              setIsTweetFormOpen={setIsTweetFormOpen}
              setIsAnonymousPost={setIsAnonymousPost}
              setIsPrivacyModalOpen={setIsPrivacyModalOpen}
              setIsMissionsModalOpen={setIsMissionsModalOpen}
              setTweetChallengeTag={setTweetChallengeTag}
              setTweetHashtags={setTweetHashtags}
              setRoom={setRoom}
              setZoomedImage={setZoomedImage}
              setProfileTarget={setProfileTarget}
              showToast={showToast}
              shopFrames={shopFrames}
              shopStickerPacks={shopStickerPacks}
              renderAvatarBox={renderAvatarBox}
              renderTextWithLinksAndTags={renderTextWithLinksAndTags}
              renderTweetCard={renderTweetCard}
              blockedUsers={blockedUsers}
            />
            </Suspense>
          )}

          {room === 'reels' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.reels')}</div>}>
              <ReelsView
                tweets={tweets}
                deletedDocIds={deletedDocIds}
                loginUser={loginUser}
                dbUsers={dbUsers}
                blockedUsers={blockedUsers}
                lowDataMode={lowDataMode}
                revealedImageIds={revealedImageIds}
                setRevealedImageIds={setRevealedImageIds}
                setSelectedReelTweet={setSelectedReelTweet}
                onOpenImagePost={() => { setIsTweetFormOpen(true); setIsAnonymousPost(false); }}
                renderAvatarBox={renderAvatarBox}
                estimateDataUrlKb={estimateDataUrlKb}
                getCustomInlineStyle={getCustomInlineStyle}
                shopFrames={shopFrames}
                shopStickerPacks={shopStickerPacks}
                theme={theme}
              />
            </Suspense>
          )}

          {isChatRoom && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.chat')}</div>}>
            <ChatRoomView
              room={room}
              setRoom={setRoom}
              loginUser={loginUser}
              currentUserUid={fb.auth.currentUser?.uid || currentUser?.uid}
              isAdmin={isAdmin}
              isPending={isPending}
              theme={theme}
              styles={styles}
              getCustomInlineStyle={getCustomInlineStyle}
              activeCustomTheme={activeCustomTheme}
              allRoomsList={allRoomsList}
              joinedPrivateRooms={joinedPrivateRooms}
              resolveRoomDisplayName={resolveRoomDisplayName}
              currentRoomMembersInfo={currentRoomMembersInfo}
              setIsRoomMembersOpen={setIsRoomMembersOpen}
              setIsInviteModalOpen={setIsInviteModalOpen}
              effectiveMutedRooms={effectiveMutedRooms}
              muteClockTick={muteClockTick}
              isMuteSaving={isMuteSaving}
              handleUnmuteRoom={handleUnmuteRoom}
              setIsRoomSettingsOpen={setIsRoomSettingsOpen}
              pinnedRoomMsg={pinnedRoomMsg}
              onUnpinRoomMsg={handleUnpinRoomMsg}
              currentRoomE2eeState={currentRoomE2eeState}
              currentRoomSafetyNumber={currentRoomSafetyNumber}
              currentPeerTrustStatus={currentPeerTrust.status}
              activeDisappearingTtlMs={activeDisappearingTtlMs}
              msgDisappearingOverrideMs={msgDisappearingOverrideMs}
              setMsgDisappearingOverrideMs={setMsgDisappearingOverrideMs}
              disappearingClockTick={disappearingClockTick}
              e2eeAutoSyncStatus={e2eeAutoSyncStatus}
              activeRoomHasUndecryptable={activeRoomHasUndecryptable}
              setIsSettingsOpen={setIsSettingsOpen}
              isMobileChatSearchOpen={isMobileChatSearchOpen}
              setIsMobileChatSearchOpen={setIsMobileChatSearchOpen}
              chatSearchQuery={chatSearchQuery}
              setChatSearchQuery={setChatSearchQuery}
              normalizedChatSearch={normalizedChatSearch}
              loadedOlderRoomIds={loadedOlderRoomIds}
              isSearchingOlderMessages={isSearchingOlderMessages}
              handleLoadOlderRoomMessages={handleLoadOlderRoomMessages}
              scrollRef={scrollRef}
              visibleRoomMsgs={visibleRoomMsgs}
              decryptedMessages={decryptedMessages}
              getDisplayMessageText={getDisplayMessageText}
              getDisplayMessageImage={getDisplayMessageImage}
              lowDataMode={lowDataMode}
              revealedImageIds={revealedImageIds}
              setRevealedImageIds={setRevealedImageIds}
              getRoomGroupRoles={getRoomGroupRoles}
              getReadCount={getReadCount}
              getReadUsers={getReadUsers}
              dbUsers={dbUsers}
              isPollGiftRoom={isPollGiftRoom}
              polls={polls}
              coinGifts={coinGifts}
              isPollGiftBusy={isPollGiftBusy}
              handleVotePoll={handleVotePoll}
              handleClosePoll={handleClosePoll}
              handleClaimCoinGift={handleClaimCoinGift}
              handleCancelCoinGift={handleCancelCoinGift}
              setProfileTarget={setProfileTarget}
              setLineContextMenuMsg={setLineContextMenuMsg}
              setZoomedImage={setZoomedImage}
              handleJoinPrivateRoomByInvite={handleJoinPrivateRoomByInvite}
              handleToggleReaction={handleToggleReaction}
              renderAvatarBox={renderAvatarBox}
              renderTextWithLinksAndTags={renderTextWithLinksAndTags}
              isChatScheduleOpen={isChatScheduleOpen}
              setIsChatScheduleOpen={setIsChatScheduleOpen}
              chatScheduleInput={chatScheduleInput}
              setChatScheduleInput={setChatScheduleInput}
              scheduledPosts={scheduledPosts}
              setIsScheduledModalOpen={setIsScheduledModalOpen}
              handleScheduleMessage={handleScheduleMessage}
              isMobileAttachTrayOpen={isMobileAttachTrayOpen}
              setIsMobileAttachTrayOpen={setIsMobileAttachTrayOpen}
              chatFileInputRef={chatFileInputRef}
              handleMediaFileSelect={handleMediaFileSelect}
              setIsQuickPollModalOpen={setIsQuickPollModalOpen}
              setIsQuickGiftModalOpen={setIsQuickGiftModalOpen}
              isAnonymousPost={isAnonymousPost}
              setIsAnonymousPost={setIsAnonymousPost}
              isStickerMenuOpen={isStickerMenuOpen}
              setIsStickerMenuOpen={setIsStickerMenuOpen}
              activeStickerTab={activeStickerTab}
              setActiveStickerTab={setActiveStickerTab}
              myCustomStickers={myCustomStickers}
              shopStickerPacks={shopStickerPacks}
              handleSendStickerMessage={handleSendStickerMessage}
              replyingToMsg={replyingToMsg}
              setReplyingToMsg={setReplyingToMsg}
              mediaUploadStatus={mediaUploadStatus}
              chatSelectedImage={chatSelectedImage}
              setChatSelectedImage={setChatSelectedImage}
              chatImageSpoiler={chatImageSpoiler}
              setChatImageSpoiler={setChatImageSpoiler}
              mentionContext={mentionContext}
              setMentionContext={setMentionContext}
              mentionCandidates={mentionCandidates}
              chatMessageInputRef={chatMessageInputRef}
              input={input}
              setInput={setInput}
              handleSendMessage={handleSendMessage}
              blockedDmPartnerId={(() => {
                if (!room.startsWith('dm_')) return null;
                const peer = resolveDmPeerId(room, loginUser?.id);
                return peer && isUserBlocked(blockedUsers, peer, loginUser?.id) ? peer : null;
              })()}
              onUnblockDmPartner={(partnerId) => { void handleToggleBlockUser(partnerId, false); }}
              canSendMessages={room.startsWith('pri_') ? getRoomPermissionsForUser(room).sendMessages : true}
              canInviteMembers={room.startsWith('pri_') ? getRoomPermissionsForUser(room).inviteMembers : true}
              canPinMessages={room.startsWith('pri_') ? getRoomPermissionsForUser(room).pinMessages : true}
              canCallPrivateRoom={Boolean(webrtcCallsBetaEnabled && room.startsWith('pri_') && room !== 'private_rooms')}
              activePrivateRoomCallPeerCount={
                room.startsWith('pri_') ? Object.keys(webrtcCall.roomActiveCalls[room]?.activePeers || {}).length : 0
              }
              onStartPrivateAudioCall={() => { void webrtcCall.startOrJoinPrivateRoomCall(room, 'audio'); }}
              onStartPrivateVideoCall={() => { void webrtcCall.startOrJoinPrivateRoomCall(room, 'video'); }}
              isViewOncePost={viewOnceBetaEnabled && room.startsWith('dm_') ? isViewOncePost : false}
              setIsViewOncePost={viewOnceBetaEnabled && room.startsWith('dm_') ? setIsViewOncePost : undefined}
              onOpenViewOnceMessage={handleOpenViewOnceMessage}
              onOpenBotManager={botsBetaEnabled && isBotEligibleRoom(room) ? () => setIsBotManagerOpen(true) : undefined}
              subThreadRepliesByRootId={subThreadRepliesByRootId}
              activeSubThreadRootId={activeSubThreadRootId}
              onOpenSubThread={(msg) => setActiveSubThreadRootId(msg?.id || null)}
              onCloseSubThread={() => setActiveSubThreadRootId(null)}
              onSendSubThreadReply={handleSendSubThreadReply}
              onDeleteSubThreadReply={(msg) => setConfirmDeleteTarget(msg)}
              onOpenBlogFromCard={(blogId, _card: BlogWebhookCardPayload) => {
                void handleOpenBlogFromCard(blogId);
              }}
              typingIndicatorText={typingIndicator.typingIndicatorText}
              onChatInputTyping={typingIndicator.notifyTyping}
              onChatTypingStop={() => { void typingIndicator.stopTyping(); }}
              showDevRoomInfo={Boolean(devSettings.enabled && devSettings.showRoomInfo)}
              showDevMessageIds={Boolean(devSettings.enabled && devSettings.showMessageIds)}
              onCopyDevText={handleCopyE2eeText}
            />
            </Suspense>
          )}

          {botsBetaEnabled && isBotManagerOpen && isBotEligibleRoom(room) && loginUser?.id && (
            <Suspense fallback={null}>
              <BotManagerModal
                isOpen={isBotManagerOpen}
                onClose={() => setIsBotManagerOpen(false)}
                roomId={room}
                roomName={resolveRoomDisplayName(room)}
                userId={loginUser.id}
                customBots={bots.customBots}
                enabledStandardBots={bots.enabledStandardBots}
                onToggleStandardBot={bots.toggleStandardBot}
                onSaveBot={bots.saveBot}
                onToggleBotEnabled={bots.toggleBotEnabled}
                onDeleteBot={bots.deleteBot}
              />
            </Suspense>
          )}

          {room === 'blog_write' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('common.loading')}</div>}>
              <BlogWriteView
                styles={styles}
                theme={theme}
                blogTitleInput={blogTitleInput}
                setBlogTitleInput={setBlogTitleInput}
                blogListInput={blogListInput}
                setBlogListInput={setBlogListInput}
                blogContentInput={blogContentInput}
                setBlogContentInput={setBlogContentInput}
                handleBlogSubmit={handleBlogSubmit}
                blogDrafts={blogDrafts}
                editingDraftId={editingDraftId}
                onSaveDraft={handleSaveBlogDraft}
                onLoadDraft={handleLoadBlogDraft}
                onDeleteDraft={handleDeleteBlogDraft}
                onClearComposer={handleClearBlogComposer}
                hasAutosaveDraft={hasAutosaveDraft}
                onRestoreAutosave={handleRestoreBlogAutosave}
                onDiscardAutosave={handleDiscardBlogAutosave}
                onScheduleBlog={handleScheduleBlog}
                pendingBlogScheduleCount={scheduledPosts.filter((it) => it.kind === 'blog').length}
                onOpenScheduledModal={() => setIsScheduledModalOpen(true)}
                shopFrames={shopFrames}
                loginUser={loginUser}
                blogFrameId={activeBlogFrameId}
                setBlogFrameId={(id) => handleApplyFrame('blog', id)}
                blogChallengeTag={blogChallengeTag}
                setBlogChallengeTag={setBlogChallengeTag}
                blogIsCollaborative={collaborativeBlogBetaEnabled ? blogIsCollaborative : false}
                setBlogIsCollaborative={collaborativeBlogBetaEnabled ? setBlogIsCollaborative : undefined}
                blogCollaborators={collaborativeBlogBetaEnabled ? blogCollaborators : []}
                setBlogCollaborators={collaborativeBlogBetaEnabled ? setBlogCollaborators : undefined}
                dbUsers={dbUsers}
                allFriends={allFriends}
                blogNotifyRoomId={blogNotifyRoomId}
                setBlogNotifyRoomId={handleSetBlogNotifyRoomId}
                notifyRoomOptions={blogNotifyRoomOptions}
              />
            </Suspense>
          )}

          {room === 'blog_view' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.blog')}</div>}>
              <BlogView
                theme={theme}
                styles={styles}
                loginUser={loginUser}
                authUid={currentUser?.uid}
                isAdmin={isAdmin}
                blogs={blogs}
                selectedBlog={selectedBlog}
                setSelectedBlog={setSelectedBlog}
                blogTab={blogTab}
                setBlogTab={setBlogTab}
                selectedBlogList={selectedBlogList}
                setSelectedBlogList={setSelectedBlogList}
                blogSearchQuery={blogSearchQuery}
                setBlogSearchQuery={setBlogSearchQuery}
                blogCommentInput={blogCommentInput}
                setBlogCommentInput={setBlogCommentInput}
                onWriteBlog={() => setRoom('blog_write')}
                openEditBlog={(blog) => openEditPostModal({ kind: 'blog', item: blog })}
                handleDeleteBlog={handleDeleteBlog}
                handleLikeBlog={handleLikeBlog}
                handleAddBlogComment={handleAddBlogComment}
                handleDeleteBlogComment={handleDeleteBlogComment}
                onShareBlogToTweet={(blog) => {
                  handlePostTweet(`♻️ @${blog.u} のブログをシェア:\n${blog.title}\n#ブログ`, true, null);
                  showToast("ブログをシェアしました");
                }}
                renderAvatar={(uid, sizeClass) => <UserAvatarComponent userId={uid} sizeClass={sizeClass} avatarUrl={dbUsers[uid]?.avatarUrl} />}
                draftCount={blogDrafts.length}
                scheduledCount={scheduledPosts.filter((it) => it.kind === 'blog').length}
                onOpenScheduledModal={() => setIsScheduledModalOpen(true)}
                shopFrames={shopFrames}
                shopStickerPacks={shopStickerPacks}
                spotlightBoosts={spotlightBoosts}
                lowDataMode={lowDataMode}
                onToggleBlogStickerReaction={(blog, key) => handleToggleStickerReaction('blog', blog, key)}
                onOpenStickerSheet={(blog) => setStickerReactTarget({ type: 'blog', doc: blog })}
                onOpenCheerSheet={(blog) =>
                  setCheerSheetTarget({
                    targetType: 'blog',
                    targetId: blog.id,
                    authorId: blog.u,
                    title: blog.title || 'ブログ',
                    currentCheerTotal: Number(blog.cheerTotal || 0),
                  })
                }
                onFilterByTag={(tag) => setBlogSearchQuery(tag)}
                onOpenUserProfile={(uid) => setProfileTarget(uid)}
                blockedUsers={blockedUsers}
                onOpenShareOgp={(blog) => setBlogShareOgpTarget(blog)}
              />
            </Suspense>
          )}

          {room === 'news' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.news')}</div>}>
              <NewsView
                styles={styles}
                isAdmin={isAdmin}
                newsList={newsList}
                deletedDocIds={deletedDocIds}
                onOpenAdminSettings={() => setRoom('admin_settings')}
                onConfirmDeleteNews={(news) => setConfirmNewsDeleteTarget(news)}
                renderTextWithLinksAndTags={renderTextWithLinksAndTags}
              />
            </Suspense>
          )}

          {room === 'shop' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.shop')}</div>}>
              <ShopView
                appId={appId}
                styles={styles}
                theme={theme}
                loginUser={loginUser}
                isAdmin={isAdmin}
                isPending={isPending}
                setIsPending={setIsPending}
                shopTab={shopTab}
                setShopTab={setShopTab}
                shopStickerPacks={shopStickerPacks}
                shopThemes={shopThemes}
                shopFrames={shopFrames}
                activeCustomTheme={activeCustomTheme}
                activeTweetFrameId={activeTweetFrameId}
                activeBlogFrameId={activeBlogFrameId}
                lowDataMode={lowDataMode}
                onToggleLowDataMode={toggleLowDataMode}
                onApplyCustomTheme={(themeItem) => {
                  setActiveCustomTheme(themeItem);
                  safeStorage.setItem('wasechat_custom_theme', JSON.stringify(themeItem));
                  showToast(`${themeItem.name}テーマを適用しました！`);
                }}
                onOpenStickerMaker={() => setRoom('sticker_maker')}
                onOpenFrameCreator={() => setIsFrameCreatorOpen(true)}
                handleBuySticker={handleBuySticker}
                handleBuyTheme={handleBuyTheme}
                onBuyFrame={handleBuyFrame}
                onApplyFrame={handleApplyFrame}
                onInspectItem={(kind, item) => setShopItemPreview({ kind, item })}
                onOpenCreator={(creatorId) => setCreatorShowcaseId(creatorId)}
                onOpenMissions={() => setIsMissionsModalOpen(true)}
                renderUserLabel={(uid) => <UserLabel userId={uid} textClassName="font-bold" />}
                showToast={showToast}
              />
            </Suspense>
          )}

          {room === 'sticker_maker' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.stickerMaker')}</div>}>
              <WaseStickerMaker
                loginUser={loginUser}
                setLoginUser={setLoginUser}
                isAdminUser={isAdmin}
                theme={theme}
                setTheme={setTheme}
                showToast={showToast}
                onBackToHome={() => setRoom('timeline')}
                onOpenSettings={() => setRoom('settings_page')}
                shopStickerPacks={shopStickerPacks}
                shopThemes={shopThemes}
                dbUsers={dbUsers}
                allFriends={allFriends}
              />
            </Suspense>
          )}

          {(room === 'settings_page' || room === 'notification_test') && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.settings')}</div>}>
              <AppSettingsModal
                mode="page"
                initialTab={room === 'notification_test' ? 'notifications' : settingsInitialTab}
                {...appSettingsSharedProps}
                onClose={() => setRoom('timeline')}
                onOpenProfile={() => setProfileTarget(loginUser?.id)}
              />
            </Suspense>
          )}

          {(room === 'messages' || room === 'public_rooms' || room === 'private_rooms' || room === 'thread_rooms') && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.talks')}</div>}>
              <TalksHubView
                room={room}
                setRoom={setRoom}
                talksHubTab={talksHubTab}
                setTalksHubTab={setTalksHubTab}
                loginUser={loginUser}
                dbUsers={dbUsers}
                allFriends={allFriends}
                joinedPrivateRooms={joinedPrivateRooms}
                allRoomsList={allRoomsList}
                publicRooms={publicRooms}
                threadRooms={threadRooms}
                allMessages={allMessages}
                deletedDocIds={deletedDocIds}
                clearedRooms={clearedRooms}
                styles={styles}
                isPending={isPending}
                friendIdInput={friendIdInput}
                setFriendIdInput={setFriendIdInput}
                showHiddenDms={showHiddenDms}
                setShowHiddenDms={setShowHiddenDms}
                showHiddenPrivateRooms={showHiddenPrivateRooms}
                setShowHiddenPrivateRooms={setShowHiddenPrivateRooms}
                joinPrivateId={joinPrivateId}
                setJoinPrivateId={setJoinPrivateId}
                joinPrivatePass={joinPrivatePass}
                setJoinPrivatePass={setJoinPrivatePass}
                newPrivateName={newPrivateName}
                setNewPrivateName={setNewPrivateName}
                newPrivatePass={newPrivatePass}
                setNewPrivatePass={setNewPrivatePass}
                newRoomNameInput={newRoomNameInput}
                setNewRoomNameInput={setNewRoomNameInput}
                roomSearchQuery={roomSearchQuery}
                setRoomSearchQuery={setRoomSearchQuery}
                handleAddFriend={handleAddFriend}
                handleAddFriendById={handleAddFriendById}
                openFriendQrModal={openFriendQrModal}
                handleJoinPrivateRoom={handleJoinPrivateRoom}
                handleCreatePrivateRoom={handleCreatePrivateRoom}
                handleCreatePublicOrThreadRoom={handleCreatePublicOrThreadRoom}
                getUnreadCount={getUnreadCount}
                renderUnreadBadge={renderUnreadBadge}
                isRoomHiddenInList={isRoomHiddenInList}
                handleUnhideRoom={handleUnhideRoom}
                isUserPrivateRoomAdmin={isUserPrivateRoomAdmin}
                getDisplayMessageText={getDisplayMessageText}
                setChatActionSheetTarget={setChatActionSheetTarget}
                setChatDeleteConfirmTarget={setChatDeleteConfirmTarget}
                renderAvatarBox={renderAvatarBox}
                renderUserLabel={(uid, textClassName) => <UserLabel userId={uid} textClassName={textClassName} />}
                getCustomInlineStyle={getCustomInlineStyle}
                showToast={showToast}
                pendingScheduledMessageCount={scheduledPosts.filter((it) => it.kind === 'message').length}
                onOpenScheduledModal={() => setIsScheduledModalOpen(true)}
                e2eeNeedsRestore={e2eeAutoSyncStatus === 'needs_passphrase'}
                onOpenE2eeRestore={() => setRoom('settings_page')}
                blockedUsers={blockedUsers}
              />
            </Suspense>
          )}

          {room === 'admin_settings' && isAdmin && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">{t('loading.admin')}</div>}>
              <AdminControlPanel
                appId={appId}
                adminUsers={ADMIN_USERS}
                isCurrentAdmin={isAdmin}
                currentFbUid={currentFbUid}
                currentAuthEmail={currentUser?.email || ''}
                adminRecords={adminRecords}
                qaWorkspaceConfig={qaWorkspaceConfig}
                onConfigUpdated={setQaWorkspaceConfig}
                maintenanceConfig={maintenanceConfig}
                onMaintenanceUpdated={setMaintenanceConfig}
                onUserCoinsUpdated={(targetUserId: string, newCoins: number) => {
                  setDbUsers((prev: any) =>
                    prev?.[targetUserId]
                      ? { ...prev, [targetUserId]: { ...prev[targetUserId], coins: newCoins } }
                      : prev
                  );
                  if (loginUser?.id === targetUserId) {
                    setLoginUser((prev: any) => (prev ? { ...prev, coins: newCoins } : prev));
                  }
                }}
                styles={styles}
                dbUsers={dbUsers}
                tweetsCount={tweets.length}
                allMessagesCount={allMessages.length}
                banList={banList}
                allRoomsList={allRoomsList}
                reports={reports}
                bugs={bugs}
                tweets={tweets}
                allMessages={allMessages}
                allReplies={allReplies}
                blogs={blogs}
                onDeleteFlaggedContent={async (kind: PolicyScanFinding['kind'], id: string) => {
                  if (kind === 'tweet') {
                    const target = tweets.find((tw) => tw.id === id) || { id, u: '' };
                    await handleDeleteTweet(target);
                  } else if (kind === 'message') {
                    const target = allMessages.find((m) => m.id === id) || { id, u: '' };
                    await handleDeleteMessage(target);
                  } else if (kind === 'reply') {
                    const target = allReplies.find((rp) => rp.id === id) || { id, u: '' };
                    await handleDeleteReply(target);
                  } else if (kind === 'blog') {
                    setIsPending(true);
                    try {
                      await fb.del(getDocRef('blogs', id));
                      markDocDeleted(id);
                      setBlogs((prev) => prev.filter((b) => b.id !== id));
                      showToast('ブログをFirestoreから完全に削除しました 🗑️');
                    } catch (err: any) {
                      showToast('削除に失敗しました: ' + (err?.message || '権限エラー'));
                    } finally {
                      setIsPending(false);
                    }
                  }
                }}
                loginUser={loginUser}
                isPending={isPending}
                setIsPending={setIsPending}
                adminBonusAmount={adminBonusAmount}
                setAdminBonusAmount={setAdminBonusAmount}
                handleGiveCoinsToAll={handleGiveCoinsToAll}
                banUserIdInput={banUserIdInput}
                setBanUserIdInput={setBanUserIdInput}
                handleAddBan={handleAddBan}
                activeTimeouts={activeTimeouts}
                handleSetUserTimeout={handleSetUserTimeout}
                newsTitleInput={newsTitleInput}
                setNewsTitleInput={setNewsTitleInput}
                newsContentInput={newsContentInput}
                setNewsContentInput={setNewsContentInput}
                handlePostNews={handlePostNews}
                adminTermsInput={adminTermsInput}
                setAdminTermsInput={setAdminTermsInput}
                adminPrivacyInput={adminPrivacyInput}
                setAdminPrivacyInput={setAdminPrivacyInput}
                onOpenAdminChat={async () => {
                  try {
                    const readyUid = ensureUidOwnershipForWrite('運営内部チャット');
                    if (readyUid && loginUser?.id) {
                      const roomRef = getDocRef('rooms', 'pri_admin_chat');
                      const roomSnap = await fb.getDoc(roomRef).catch(() => null);
                      if (!roomSnap || !roomSnap.exists()) {
                        await fb.setDoc(roomRef, {
                          id: 'pri_admin_chat',
                          name: '運営内部チャット',
                          isPrivate: true,
                          creator: loginUser.id,
                          members: [loginUser.id],
                          memberUids: [readyUid],
                          time: Date.now(),
                        });
                      } else {
                        const existingMembers: string[] = Array.isArray(roomSnap.data()?.members) ? roomSnap.data().members : [];
                        const existingUids: string[] = Array.isArray(roomSnap.data()?.memberUids) ? roomSnap.data().memberUids : [];
                        if (!existingMembers.includes(loginUser.id) || !existingUids.includes(readyUid)) {
                          await fb.upd(roomRef, {
                            members: fb.arrayUnion(loginUser.id),
                            memberUids: fb.arrayUnion(readyUid),
                          });
                        }
                      }
                    }
                  } catch (adminChatErr) {
                    console.warn('Admin chat room init warning:', adminChatErr);
                  }
                  setRoom('pri_admin_chat');
                  showToast("内部チャット（#pri_admin_chat）に入室しました！");
                }}
                onManageRoles={(userId, roles) => {
                  setTempRoles(roles);
                  setManagingRolesForUser(userId);
                }}
                onOpenAvatarReset={(userId) => {
                  setAvatarResetTarget(userId);
                  setAvatarResetReasonInput('');
                }}
                handleAdminSetOfficialStatus={handleAdminSetOfficialStatus}
                handleAdminSetOfficialVerified={handleAdminSetOfficialVerified}
                ensureUidOwnershipForWrite={ensureUidOwnershipForWrite}
                formatFirestoreWriteError={formatFirestoreWriteError}
                hashNewInput={hashNewInput}
                renderAvatarBox={renderAvatarBox}
                showToast={showToast}
                safeStorage={safeStorage}
              />
            </Suspense>
          )}

        </div>

        <MobileBottomNav
          room={room}
          setRoom={setRoom}
          timelineTab={timelineTab}
          setTimelineTab={setTimelineTab}
          setSelectedBlog={setSelectedBlog}
          isChatRoom={isChatRoom}
          unreadTalksHub={unreadTalksHub}
          setIsTweetFormOpen={setIsTweetFormOpen}
          setIsMobileSidebarOpen={setIsMobileSidebarOpen}
          styles={styles}
          getCustomInlineStyle={getCustomInlineStyle}
        />
      </div>

      {isMobileSidebarOpen && (
        <div className="md:hidden fixed inset-0 bg-black/80 z-[100] animate-fadeIn flex justify-start">
          <div className={`w-72 h-full ${styles.sidebarClass} border-r px-4 pb-4 pwa-top-pad flex flex-col overflow-hidden`} style={getCustomInlineStyle('card')}>
            <Sidebar {...sidebarSharedProps} />
          </div>
          <div className="flex-1" onClick={() => setIsMobileSidebarOpen(false)}></div>
        </div>
      )}

      {customNotification && (
        <div
          onClick={() => {
            if (customNotificationRoom) {
              setRoom(customNotificationRoom);
              setIsMobileSidebarOpen(false);
              setCustomNotification(null);
              setCustomNotificationRoom(null);
            }
          }}
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[11000] bg-[#4f46e5] border border-[#818cf8] px-6 py-3.5 rounded-2xl shadow-2xl flex items-center gap-2 animate-bounce text-white font-bold text-sm ${customNotificationRoom ? 'cursor-pointer hover:brightness-110 transition' : ''}`}
          style={getCustomInlineStyle('primary')}
        >
          <Icon name="Info" size={18} /> {customNotification}
          {customNotificationRoom && <Icon name="ChevronRight" size={15} className="opacity-80" />}
        </div>
      )}

      <Suspense fallback={null}>
        <AppModals
          theme={theme}
          styles={styles}
          getCustomInlineStyle={getCustomInlineStyle}
          activeCustomTheme={activeCustomTheme}
          loginUser={loginUser}
          setLoginUser={setLoginUser}
          activeUserAuthRecord={activeUserAuthRecord}
          isAdmin={isAdmin}
          adminUsers={ADMIN_USERS}
          isPending={isPending}
          setIsPending={setIsPending}
          lowDataMode={lowDataMode}
          room={room}
          setRoom={setRoom}
          isChatRoom={isChatRoom}
          isPollGiftRoom={isPollGiftRoom}
          dbUsers={dbUsers}
          setDbUsers={setDbUsers}
          tweets={tweets}
          blogs={blogs}
          allMessages={allMessages}
          setAllMessages={setAllMessages}
          allFriends={allFriends}
          allRoomsList={allRoomsList}
          publicRooms={publicRooms}
          threadRooms={threadRooms}
          joinedPrivateRooms={joinedPrivateRooms}
          stories={stories}
          setStories={setStories}
          banList={banList}
          deletedDocIds={deletedDocIds}
          setDeletedDocIds={setDeletedDocIds}
          showToast={showToast}
          renderAvatarBox={renderAvatarBox}
          renderTextWithLinksAndTags={renderTextWithLinksAndTags}
          renderTweetCard={renderTweetCard}
          getUnreadCount={getUnreadCount}
          renderUnreadBadge={renderUnreadBadge}
          appSettingsSharedProps={appSettingsSharedProps}
          setTimelineTab={setTimelineTab}
          setSelectedHashTag={setSelectedHashTag}
          setFocusedTweetId={setFocusedTweetId}
          setShopTab={setShopTab}
          isTweetFormOpen={isTweetFormOpen}
          setIsTweetFormOpen={setIsTweetFormOpen}
          tweetTextAreaRef={tweetTextAreaRef}
          fileInputRef={fileInputRef}
          tweetInput={tweetInput}
          setTweetInput={setTweetInput}
          mentionContext={mentionContext}
          setMentionContext={setMentionContext}
          mentionCandidates={mentionCandidates}
          tweetHashtags={tweetHashtags}
          setTweetHashtags={setTweetHashtags}
          tweetHashtagInput={tweetHashtagInput}
          handleHashtagInputChange={handleHashtagInputChange}
          handleHashtagKeyDown={handleHashtagKeyDown}
          handleAddHashtag={handleAddHashtag}
          handleRemoveHashtag={handleRemoveHashtag}
          mediaUploadStatus={mediaUploadStatus}
          selectedImage={selectedImage}
          setSelectedImage={setSelectedImage}
          tweetImageSpoiler={tweetImageSpoiler}
          setTweetImageSpoiler={setTweetImageSpoiler}
          handleMediaFileSelect={handleMediaFileSelect}
          isAnonymousPost={isAnonymousPost}
          setIsAnonymousPost={setIsAnonymousPost}
          tweetPostVisibility={tweetPostVisibility}
          setTweetPostVisibility={setTweetPostVisibility}
          setTweetPrivacyTarget={setTweetPrivacyTarget}
          tweetPrivacyTarget={tweetPrivacyTarget}
          tweetChallengeTag={tweetChallengeTag}
          setTweetChallengeTag={setTweetChallengeTag}
          setBlogChallengeTag={setBlogChallengeTag}
          shopFrames={shopFrames}
          activeTweetFrameId={activeTweetFrameId}
          handleApplyFrame={handleApplyFrame}
          isTweetScheduleOpen={isTweetScheduleOpen}
          setIsTweetScheduleOpen={setIsTweetScheduleOpen}
          tweetScheduleInput={tweetScheduleInput}
          setTweetScheduleInput={setTweetScheduleInput}
          handleScheduleTweet={handleScheduleTweet}
          handlePostTweet={handlePostTweet}
          isTweetStickerMenuOpen={isTweetStickerMenuOpen}
          setIsTweetStickerMenuOpen={setIsTweetStickerMenuOpen}
          shopStickerPacks={shopStickerPacks}
          shopThemes={shopThemes}
          activeStickerTab={activeStickerTab}
          setActiveStickerTab={setActiveStickerTab}
          handlePostTweetSticker={handlePostTweetSticker}
          isQuickPollModalOpen={isQuickPollModalOpen}
          setIsQuickPollModalOpen={setIsQuickPollModalOpen}
          isQuickGiftModalOpen={isQuickGiftModalOpen}
          setIsQuickGiftModalOpen={setIsQuickGiftModalOpen}
          isPollGiftBusy={isPollGiftBusy}
          coinGifts={coinGifts}
          resolveDmParticipants={resolveDmParticipants}
          resolveDmParticipantsAsync={resolveDmParticipantsAsync}
          handleCreatePoll={handleCreatePoll}
          handleSendCoinGift={handleSendCoinGift}
          handleClaimCoinGift={handleClaimCoinGift}
          handleCancelCoinGift={handleCancelCoinGift}
          isBroadcastModalOpen={isBroadcastModalOpen}
          setIsBroadcastModalOpen={setIsBroadcastModalOpen}
          isInviteModalOpen={isInviteModalOpen}
          setIsInviteModalOpen={setIsInviteModalOpen}
          resolveUserUids={resolveUserUids}
          deriveAesKeyForRoom={deriveAesKeyForRoom}
          encryptTextWithinLimit={encryptTextWithinLimit}
          triggerPushForMessage={triggerPushForMessage}
          isPublicRoomModalOpen={isPublicRoomModalOpen}
          setIsPublicRoomModalOpen={setIsPublicRoomModalOpen}
          isThreadRoomModalOpen={isThreadRoomModalOpen}
          setIsThreadRoomModalOpen={setIsThreadRoomModalOpen}
          roomSearchQuery={roomSearchQuery}
          setRoomSearchQuery={setRoomSearchQuery}
          newRoomNameInput={newRoomNameInput}
          setNewRoomNameInput={setNewRoomNameInput}
          handleCreatePublicOrThreadRoom={handleCreatePublicOrThreadRoom}
          isPrivateMode={isPrivateMode}
          setIsPrivateMode={setIsPrivateMode}
          setTalksHubTab={setTalksHubTab}
          joinPrivateId={joinPrivateId}
          setJoinPrivateId={setJoinPrivateId}
          joinPrivatePass={joinPrivatePass}
          setJoinPrivatePass={setJoinPrivatePass}
          newPrivateName={newPrivateName}
          setNewPrivateName={setNewPrivateName}
          newPrivatePass={newPrivatePass}
          setNewPrivatePass={setNewPrivatePass}
          handleLeavePrivateRoom={handleLeavePrivateRoom}
          handleJoinPrivateRoom={handleJoinPrivateRoom}
          handleCreatePrivateRoom={handleCreatePrivateRoom}
          activeStoryUser={activeStoryUser}
          setActiveStoryUser={setActiveStoryUser}
          currentStoryIndex={currentStoryIndex}
          setCurrentStoryIndex={setCurrentStoryIndex}
          isStoryFormOpen={isStoryFormOpen}
          setIsStoryFormOpen={setIsStoryFormOpen}
          storyInput={storyInput}
          setStoryInput={setStoryInput}
          storyImage={storyImage}
          setStoryImage={setStoryImage}
          handlePostStory={handlePostStory}
          profileTarget={profileTarget}
          setProfileTarget={setProfileTarget}
          isEditingProfile={isEditingProfile}
          setIsEditingProfile={setIsEditingProfile}
          profileAvatarUrlInput={profileAvatarUrlInput}
          setProfileAvatarUrlInput={setProfileAvatarUrlInput}
          profileStatusMsgInput={profileStatusMsgInput}
          setProfileStatusMsgInput={setProfileStatusMsgInput}
          profilePasswordInput={profilePasswordInput}
          setProfilePasswordInput={setProfilePasswordInput}
          profileFollowTab={profileFollowTab}
          setProfileFollowTab={setProfileFollowTab}
          setIsPrivacyModalOpen={setIsPrivacyModalOpen}
          isPrivacyModalOpen={isPrivacyModalOpen}
          handleAdminSetOfficialVerified={handleAdminSetOfficialVerified}
          openFriendQrModal={openFriendQrModal}
          handleToggleFollow={handleToggleFollow}
          handleAddFriendById={handleAddFriendById}
          setAvatarResetTarget={setAvatarResetTarget}
          avatarResetTarget={avatarResetTarget}
          avatarResetReasonInput={avatarResetReasonInput}
          setAvatarResetReasonInput={setAvatarResetReasonInput}
          handleAdminResetAvatar={handleAdminResetAvatar}
          handleAddBan={handleAddBan}
          onOpenProfileCard={(pUser: any) => setProfileCardTarget(pUser)}
          activeTimeouts={activeTimeouts}
          onSetUserTimeout={handleSetUserTimeout}
          handleToggleTweetPin={handleToggleTweetPin}
          setSelectedBlog={setSelectedBlog}
          selectedReelTweet={selectedReelTweet}
          setSelectedReelTweet={setSelectedReelTweet}
          setZoomedImage={setZoomedImage}
          zoomedImage={zoomedImage}
          notificationsOpen={notificationsOpen}
          setNotificationsOpen={setNotificationsOpen}
          inboxNotifications={visibleInboxNotifications}
          notifications={visibleSessionNotifications}
          handleMarkInboxNotificationRead={handleMarkInboxNotificationRead}
          handleMarkAllInboxNotificationsRead={handleMarkAllInboxNotificationsRead}
          handleClearAllInboxNotifications={handleClearAllInboxNotifications}
          handleNavigateInboxItem={handleNavigateInboxItem}
          handleUpdateTimelineVisibility={handleUpdateTimelineVisibility}
          handleUpdateTweetVisibility={handleUpdateTweetVisibility}
          isSettingsOpen={isSettingsOpen}
          setIsSettingsOpen={setIsSettingsOpen}
          policyViolationModal={policyViolationModal}
          setPolicyViolationModal={setPolicyViolationModal}
          confirmTweetDeleteTarget={confirmTweetDeleteTarget}
          setConfirmTweetDeleteTarget={setConfirmTweetDeleteTarget}
          handleDeleteTweet={handleDeleteTweet}
          confirmDeleteTarget={confirmDeleteTarget}
          setConfirmDeleteTarget={setConfirmDeleteTarget}
          handleDeleteMessage={handleDeleteMessage}
          confirmReplyDeleteTarget={confirmReplyDeleteTarget}
          setConfirmReplyDeleteTarget={setConfirmReplyDeleteTarget}
          handleDeleteReply={handleDeleteReply}
          confirmNewsDeleteTarget={confirmNewsDeleteTarget}
          setConfirmNewsDeleteTarget={setConfirmNewsDeleteTarget}
          handleDeleteNews={handleDeleteNews}
          managingRolesForUser={managingRolesForUser}
          setManagingRolesForUser={setManagingRolesForUser}
          tempRoles={tempRoles}
          setTempRoles={setTempRoles}
          isBugReportModalOpen={isBugReportModalOpen}
          setIsBugReportModalOpen={setIsBugReportModalOpen}
          bugReportText={bugReportText}
          setBugReportText={setBugReportText}
          bugReportImage={bugReportImage}
          setBugReportImage={setBugReportImage}
          isReportModalOpen={isReportModalOpen}
          setIsReportModalOpen={setIsReportModalOpen}
          reportTarget={reportTarget}
          setReportTarget={setReportTarget}
          reportReason={reportReason}
          setReportReason={setReportReason}
          lineContextMenuMsg={lineContextMenuMsg}
          setLineContextMenuMsg={setLineContextMenuMsg}
          getDisplayMessageText={getDisplayMessageText}
          getDisplayMessageImage={getDisplayMessageImage}
          findExistingBookmark={findExistingBookmark}
          handleToggleReaction={handleToggleReaction}
          openEditPostModal={openEditPostModal}
          setReplyingToMsg={setReplyingToMsg}
          chatMessageInputRef={chatMessageInputRef}
          handleSaveOrOpenBookmark={handleSaveOrOpenBookmark}
          editingPostTarget={editingPostTarget}
          setEditingPostTarget={setEditingPostTarget}
          editPostText={editPostText}
          setEditPostText={setEditPostText}
          editPostVisibility={editPostVisibility}
          setEditPostVisibility={setEditPostVisibility}
          editBlogTitle={editBlogTitle}
          setEditBlogTitle={setEditBlogTitle}
          editBlogList={editBlogList}
          setEditBlogList={setEditBlogList}
          editBlogContent={editBlogContent}
          setEditBlogContent={setEditBlogContent}
          editBlogIsCollaborative={collaborativeBlogBetaEnabled ? editBlogIsCollaborative : false}
          setEditBlogIsCollaborative={collaborativeBlogBetaEnabled ? setEditBlogIsCollaborative : undefined}
          editBlogCollaborators={collaborativeBlogBetaEnabled ? editBlogCollaborators : []}
          setEditBlogCollaborators={collaborativeBlogBetaEnabled ? setEditBlogCollaborators : undefined}
          remoteBlogConflict={Boolean(
            editingPostTarget?.kind === 'blog' &&
              hasRemoteBlogUpdate(
                blogs.find((b) => b.id === editingPostTarget.item.id),
                editBlogOpenedAt,
                loginUser?.id
              )
          )}
          onReloadRemoteBlog={() => {
            if (editingPostTarget?.kind !== 'blog') return;
            const live = blogs.find((b) => b.id === editingPostTarget.item.id);
            if (!live) return;
            setEditBlogTitle(live.title || '');
            setEditBlogList(live.listName || '');
            setEditBlogContent(live.content || '');
            setEditBlogIsCollaborative(Boolean(live.isCollaborative));
            setEditBlogCollaborators(getBlogCollaborators(live));
            setEditBlogOpenedAt(
              typeof live.editedAt === 'number' && live.editedAt > 0 ? live.editedAt : Date.now()
            );
            showToast('最新の内容を読み込みました');
          }}
          handleSaveEditedPost={handleSaveEditedPost}
          editBlogNotifyRoomId={editBlogNotifyRoomId}
          setEditBlogNotifyRoomId={setEditBlogNotifyRoomId}
          blogNotifyRoomOptions={blogNotifyRoomOptions}
          onOpenSubThread={(m: any) => setActiveSubThreadRootId(m?.id || null)}
          isFriendQrModalOpen={isFriendQrModalOpen}
          setIsFriendQrModalOpen={setIsFriendQrModalOpen}
          friendQrTab={friendQrTab}
          pendingQrToken={pendingQrToken}
          setPendingQrToken={setPendingQrToken}
          issueOneTimeQrToken={issueOneTimeQrToken}
          revokeQrToken={revokeQrToken}
          subscribeToQrToken={subscribeToQrToken}
          lookupOneTimeQrToken={lookupOneTimeQrToken}
          redeemOneTimeQrToken={redeemOneTimeQrToken}
          bookmarkPickerTarget={bookmarkPickerTarget}
          setBookmarkPickerTarget={setBookmarkPickerTarget}
          bookmarkLists={bookmarkLists}
          bookmarks={bookmarks}
          handleToggleBookmarkListMembership={handleToggleBookmarkListMembership}
          handleCreateOrUpdateBookmarkList={handleCreateOrUpdateBookmarkList}
          handleUpdateBookmarkNote={handleUpdateBookmarkNote}
          handleRemoveBookmark={handleRemoveBookmark}
          isBookmarkBusy={isBookmarkBusy}
          isBookmarkListEditOpen={isBookmarkListEditOpen}
          setIsBookmarkListEditOpen={setIsBookmarkListEditOpen}
          editingBookmarkList={editingBookmarkList}
          setEditingBookmarkList={setEditingBookmarkList}
          handleDeleteBookmarkList={handleDeleteBookmarkList}
          isRoomBookmarksOpen={isRoomBookmarksOpen}
          setIsRoomBookmarksOpen={setIsRoomBookmarksOpen}
          resolveRoomDisplayName={resolveRoomDisplayName}
          setInput={setInput}
          handleShareBookmarkListToRoom={handleShareBookmarkListToRoom}
          sharingBookmarkList={sharingBookmarkList}
          setSharingBookmarkList={setSharingBookmarkList}
          getShareRoomOptions={getShareRoomOptions}
          isRoomSettingsOpen={isRoomSettingsOpen}
          setIsRoomSettingsOpen={setIsRoomSettingsOpen}
          effectiveMutedRooms={effectiveMutedRooms}
          muteClockTick={muteClockTick}
          isMuteSaving={isMuteSaving}
          handleSetRoomMute={handleSetRoomMute}
          handleUnmuteRoom={handleUnmuteRoom}
          currentRoomE2eeState={currentRoomE2eeState}
          currentRoomSafetyNumber={currentRoomSafetyNumber}
          currentPeerTrust={currentPeerTrust}
          markPeerSafetyVerified={markPeerSafetyVerified}
          clearPeerSafetyVerified={clearPeerSafetyVerified}
          activeDisappearingTtlMs={activeDisappearingTtlMs}
          isSavingDisappearing={isSavingDisappearing}
          handleSetDisappearingTtl={handleSetDisappearingTtl}
          handleUpdateMessageDisappearingTtl={handleUpdateMessageDisappearingTtl}
          privateRoomE2eeKeys={privateRoomE2eeKeys}
          handleSavePrivateRoomE2eeKey={handleSavePrivateRoomE2eeKey}
          generateRandomRoomPassphrase={generateRandomRoomPassphrase}
          handleCopyE2eeText={handleCopyE2eeText}
          isRoomHiddenInList={isRoomHiddenInList}
          handleUnhideRoom={handleUnhideRoom}
          handleHideRoom={handleHideRoom}
          handleDeleteChatLocal={handleDeleteChatLocal}
          isUserPrivateRoomAdmin={isUserPrivateRoomAdmin}
          isPrivateRoomCreatorOrAdmin={isPrivateRoomCreatorOrAdmin}
          getRoomPermissionsForUser={getRoomPermissionsForUser}
          getRoomCustomRoles={getRoomCustomRoles}
          getRoomBansMap={getRoomBansMap}
          isDeletingPrivateRoom={isDeletingPrivateRoom}
          handleDeletePrivateRoomPermanently={handleDeletePrivateRoomPermanently}
          currentRoomMembersInfo={currentRoomMembersInfo}
          getRoomGroupRoles={getRoomGroupRoles}
          handleSaveGroupRole={handleSaveGroupRole}
          handleRemoveGroupRole={handleRemoveGroupRole}
          handleSaveCustomRoomRole={handleSaveCustomRoomRole}
          handleDeleteCustomRoomRole={handleDeleteCustomRoomRole}
          handleKickPrivateRoomMember={handleKickPrivateRoomMember}
          handleTogglePrivateRoomBan={handleTogglePrivateRoomBan}
          blockedUsers={blockedUsers}
          handleToggleBlockUser={handleToggleBlockUser}
          resolveDmPeerId={resolveDmPeerId}
          isMandatoryE2eeModalOpen={isMandatoryE2eeModalOpen}
          setIsMandatoryE2eeModalOpen={setIsMandatoryE2eeModalOpen}
          e2eeVaultBusy={e2eeVaultBusy}
          e2eeVaultPassphrase={e2eeVaultPassphrase}
          setE2eeVaultPassphrase={setE2eeVaultPassphrase}
          showE2eeVaultPass={showE2eeVaultPass}
          setShowE2eeVaultPass={setShowE2eeVaultPass}
          handleBackupKeyVaultToCloud={handleBackupKeyVaultToCloud}
          chatActionSheetTarget={chatActionSheetTarget}
          setChatActionSheetTarget={setChatActionSheetTarget}
          setChatDeleteConfirmTarget={setChatDeleteConfirmTarget}
          chatDeleteConfirmTarget={chatDeleteConfirmTarget}
          setPrivateRoomDeleteConfirmTarget={setPrivateRoomDeleteConfirmTarget}
          privateRoomDeleteConfirmTarget={privateRoomDeleteConfirmTarget}
          isRoomMembersOpen={isRoomMembersOpen}
          setIsRoomMembersOpen={setIsRoomMembersOpen}
          isScheduledModalOpen={isScheduledModalOpen}
          setIsScheduledModalOpen={setIsScheduledModalOpen}
          scheduledPosts={scheduledPosts}
          handleSendScheduledNow={handleSendScheduledNow}
          handleRescheduleItem={handleRescheduleItem}
          handleCancelScheduledItem={handleCancelScheduledItem}
          stickerReactTarget={stickerReactTarget}
          setStickerReactTarget={setStickerReactTarget}
          handleToggleStickerReaction={handleToggleStickerReaction}
          setShopItemPreview={setShopItemPreview}
          cheerSheetTarget={cheerSheetTarget}
          setCheerSheetTarget={setCheerSheetTarget}
          publicCheers={publicCheers}
          spotlightBoosts={spotlightBoosts}
          isEconomyBusy={isEconomyBusy}
          handleSendPublicCheer={handleSendPublicCheer}
          handleClaimPublicCheer={handleClaimPublicCheer}
          handleCancelPublicCheer={handleCancelPublicCheer}
          handleBoostSpotlight={handleBoostSpotlight}
          shopItemPreview={shopItemPreview}
          handleBuySticker={handleBuySticker}
          handleBuyTheme={handleBuyTheme}
          handleBuyFrame={handleBuyFrame}
          setCreatorShowcaseId={setCreatorShowcaseId}
          creatorShowcaseId={creatorShowcaseId}
          isMissionsModalOpen={isMissionsModalOpen}
          setIsMissionsModalOpen={setIsMissionsModalOpen}
          sessionMissionProgress={sessionMissionProgress}
          pendingReceivedCheers={pendingReceivedCheers}
          pendingSentCheers={pendingSentCheers}
          handleClaimMissionReward={handleClaimMissionReward}
          isFrameCreatorOpen={isFrameCreatorOpen}
          setIsFrameCreatorOpen={setIsFrameCreatorOpen}
          handleCreateFrame={handleCreateFrame}
        />
      </Suspense>

      <Suspense fallback={null}>
        <AuthOverlays {...authOverlaysProps} />
      </Suspense>

      {webrtcCallsBetaEnabled && (webrtcCall.callPhase !== 'idle' || Boolean(webrtcCall.incomingCall)) && (
        <WebRtcCallOverlay
          callPhase={webrtcCall.callPhase}
          activeCall={webrtcCall.activeCall}
          incomingCall={webrtcCall.incomingCall}
          localStream={webrtcCall.localStream}
          remotePeers={webrtcCall.remotePeers}
          myUserId={loginUser?.id || ''}
          dbUsers={dbUsers}
          resolveRoomDisplayName={resolveRoomDisplayName}
          renderAvatarBox={renderAvatarBox}
          isMicEnabled={webrtcCall.isMicEnabled}
          isCameraEnabled={webrtcCall.isCameraEnabled}
          isScreenSharing={webrtcCall.isScreenSharing}
          isSpeakerMuted={webrtcCall.isSpeakerMuted}
          isMinimized={webrtcCall.isMinimized}
          isLocalSpeaking={webrtcCall.isLocalSpeaking}
          isPreparingMedia={webrtcCall.isPreparingMedia}
          facingMode={webrtcCall.facingMode}
          callDurationMs={webrtcCall.callDurationMs}
          quality={webrtcCall.quality}
          endReasonText={webrtcCall.endReasonText}
          lowDataMode={lowDataMode}
          onToggleLowDataMode={toggleLowDataMode}
          onAcceptIncoming={(modeOverride) => { void webrtcCall.acceptIncomingCall(modeOverride); }}
          onRejectIncoming={() => { void webrtcCall.rejectIncomingCall(); }}
          onEndCall={() => { void webrtcCall.endCurrentCall('ended'); }}
          onToggleMic={webrtcCall.toggleMic}
          onToggleCamera={() => { void webrtcCall.toggleCamera(); }}
          onSwitchCamera={() => { void webrtcCall.switchCamera(); }}
          onToggleScreenShare={() => { void webrtcCall.toggleScreenShare(); }}
          onToggleSpeakerMuted={webrtcCall.toggleSpeakerMuted}
          onToggleMinimized={webrtcCall.toggleMinimized}
        />
      )}

      <Suspense fallback={null}>
        {blogShareOgpTarget && (
          <BlogShareOgpModal
            isOpen={Boolean(blogShareOgpTarget)}
            blog={blogShareOgpTarget}
            styles={styles}
            onClose={() => setBlogShareOgpTarget(null)}
            showToast={showToast}
            onShareToTweet={(blog) => {
              const origin = typeof window !== 'undefined' ? window.location.origin : '';
              const shareUrl = buildBlogOgpShareUrl(
                {
                  id: blog.id,
                  title: blog.title,
                  content: blog.content,
                  u: blog.u,
                  listName: blog.listName || null,
                  challengeTag: blog.challengeTag || null,
                  time: blog.time,
                  editedAt: blog.editedAt,
                  isCollaborative: Boolean(blog.isCollaborative),
                  collaborators: getBlogCollaborators(blog),
                },
                origin
              );
              handlePostTweet(
                `♻️ @${blog.u} のブログをシェア:\n${blog.title}${shareUrl ? `\n${shareUrl}` : ''}\n#ブログ`,
                true,
                null
              );
              showToast('タイムラインにブログをシェアしました');
            }}
          />
        )}
        {profileCardTarget && (
          <ProfileCardExportModal
            isOpen={Boolean(profileCardTarget)}
            user={profileCardTarget}
            blogs={blogs}
            tweets={tweets}
            dbUsers={dbUsers}
            adminUsers={ADMIN_USERS}
            styles={styles}
            onClose={() => setProfileCardTarget(null)}
            showToast={showToast}
            onShareToTweet={(shareUrl, cardData) => {
              handlePostTweet(
                `🪪 ${cardData.displayName} (@${cardData.id}) のプロフィールカード\n公開ブログ ${cardData.blogCount}記事 / コイン ${cardData.coins.toLocaleString('ja-JP')}WC\n${shareUrl}`,
                true,
                null
              );
              showToast('タイムラインにプロフィールカードをシェアしました');
            }}
          />
        )}
      </Suspense>

      {devSettings.enabled && devSettings.showPerfOverlay && (
        <Suspense fallback={null}>
          <DevPerfOverlay
            room={room}
            onOpenPanel={() => setIsDevPanelOpen(true)}
          />
        </Suspense>
      )}

      {devSettings.enabled && isDevPanelOpen && (
        <Suspense fallback={null}>
          <DeveloperPanelModal
            theme={theme}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            snapshot={getCurrentDevSnapshot()}
            onCopyText={handleCopyE2eeText}
            onShowToast={showToast}
            onOpenVoiceCallTest={(tab: 'network' | 'webrtc' = 'network') => {
              setIsDevPanelOpen(false);
              setVoiceCallTestTab(tab);
            }}
            onClose={() => setIsDevPanelOpen(false)}
          />
        </Suspense>
      )}

      {voiceCallTestTab !== null && (
        <Suspense fallback={null}>
          <VoiceCallTestModal
            theme={theme}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            initialTab={voiceCallTestTab}
            onCopyText={handleCopyE2eeText}
            onClose={() => setVoiceCallTestTab(null)}
          />
        </Suspense>
      )}

      <AppDialogHost styles={styles} theme={theme} />
    </div>
  );
}
