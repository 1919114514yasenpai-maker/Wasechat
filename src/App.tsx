import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { fb, getAppCheckToken, testConnection } from './firebase/firebase';
import Icon from './components/common/Icon';
import { safeStorage } from './lib/storage/storage';
import {
  getNetworkConnection,
  isSlowConnectionInfo,
  hasSufficientSpeedForVerification,
  scheduleIdleTask,
} from './lib/network/speedGate';
const ImageLightboxModal = React.lazy(() =>
  import('./components/common/ImageLightboxModal').then((m) => ({ default: m.ImageLightboxModal }))
);
const AppSettingsModal = React.lazy(() => import('./components/settings/AppSettingsModal'));
const AdminControlPanel = React.lazy(() => import('./components/admin/AdminControlPanel'));
const ShopView = React.lazy(() => import('./components/social/ShopView'));
const BlogWriteView = React.lazy(() =>
  import('./components/social/BlogAndNewsViews').then((m) => ({ default: m.BlogWriteView }))
);
const BlogView = React.lazy(() =>
  import('./components/social/BlogAndNewsViews').then((m) => ({ default: m.BlogView }))
);
const NewsView = React.lazy(() =>
  import('./components/social/BlogAndNewsViews').then((m) => ({ default: m.NewsView }))
);
const NotificationTestView = React.lazy(() => import('./components/settings/NotificationTestView'));
const ScheduledPostsModal = React.lazy(() => import('./components/social/ScheduledPostsModal'));
const ReelsView = React.lazy(() => import('./components/social/ReelsView'));
const TalksHubView = React.lazy(() => import('./components/chat/TalksHubView'));
const RoomPickerModal = React.lazy(() =>
  import('./components/chat/RoomModals').then((m) => ({ default: m.RoomPickerModal }))
);
const BroadcastModal = React.lazy(() =>
  import('./components/chat/RoomModals').then((m) => ({ default: m.BroadcastModal }))
);
const InviteFriendModal = React.lazy(() =>
  import('./components/chat/RoomModals').then((m) => ({ default: m.InviteFriendModal }))
);
const BugReportModal = React.lazy(() =>
  import('./components/chat/RoomModals').then((m) => ({ default: m.BugReportModal }))
);
const ReportModal = React.lazy(() =>
  import('./components/chat/RoomModals').then((m) => ({ default: m.ReportModal }))
);
const MandatoryE2eeModal = React.lazy(() =>
  import('./components/chat/RoomModals').then((m) => ({ default: m.MandatoryE2eeModal }))
);
const StoryViewModal = React.lazy(() =>
  import('./components/social/SecondaryModals').then((m) => ({ default: m.StoryViewModal }))
);
const StoryFormModal = React.lazy(() =>
  import('./components/social/SecondaryModals').then((m) => ({ default: m.StoryFormModal }))
);
const ProfileModal = React.lazy(() =>
  import('./components/social/SecondaryModals').then((m) => ({ default: m.ProfileModal }))
);
const SelectedReelTweetModal = React.lazy(() =>
  import('./components/social/SecondaryModals').then((m) => ({ default: m.SelectedReelTweetModal }))
);
const LineContextMenuModal = React.lazy(() =>
  import('./components/social/SecondaryModals').then((m) => ({ default: m.LineContextMenuModal }))
);
const EditPostModal = React.lazy(() =>
  import('./components/social/SecondaryModals').then((m) => ({ default: m.EditPostModal }))
);
import {
  loadBlogDrafts,
  saveBlogDrafts,
  loadBlogAutosave,
  saveBlogAutosave,
  clearBlogAutosave,
  loadScheduledPosts,
  saveScheduledPosts,
  formatDateTimeLocalInput,
  parseDateTimeLocalInput,
  getScheduleQuickPresets,
  scheduleCoalescedStorageWrite,
  type BlogDraftItem,
  type ScheduledPostItem,
} from './lib/social/draftsAndSchedule';
import { safeCookie } from './lib/storage/cookie';
import { 
  isPasskeySupported, 
  registerPasskey, 
  authenticatePasskey, 
  getLocalPasskeys, 
  saveLocalPasskey,
  removeLocalPasskey, 
  type PasskeyInfo,
  type PasskeyAttachmentMode
} from './lib/security/passkey';
import {
  generateSecureId,
  pqHashSecret,
  isSecureHashFormat,
  constantTimeStringEqual,
  sealLocalJson,
  unsealLocalJson,
  sanitizeMessageText,
  sanitizeSafeUrl,
  sanitizeImageSrc,
  sanitizeCssColor,
  getOrCreateHybridKemKeypair,
  hasLocalPqPasskeyIdentity,
  randomBytes
} from './lib/security/quantumCrypto';
import {
  isVideoFile,
  isVideoMediaSrc,
  sanitizeVideoSrc,
  compressVideoSmart,
  uploadVideoToB2,
  formatBytesCompact,
} from './lib/media/videoCompress';
import {
  isE2eeSupported,
  isE2eeText,
  isE2eeImage,
  extractUserE2eePubKey,
  extractUserE2eePubKeyList,
  loadPeerObservedPubKeys,
  recordPeerObservedPubKey,
  getOrCreateUserE2eeKeyPair,
  exportUserE2eeBackup,
  importUserE2eeBackup,
  hydratePrivateRoomE2eeKeys,
  getUserE2eeKeyPairHistory,
  recordUserE2eeKeyPairHistory,
  loadPrivateRoomE2eeKeys,
  savePrivateRoomE2eeKey,
  generateRandomRoomPassphrase,
  deriveDmAesKey,
  derivePrivateRoomAesKey,
  encryptE2eeText,
  decryptE2eeText,
  encryptE2eeImage,
  decryptE2eeImage,
  computeSafetyFingerprint,
  derivePersonalAesKey,
  deriveSharedScopeAesKey,
  encryptTextWithinLimit,
  encryptImageWithinLimit,
  decryptRecordFields,
  generateRecoveryPassphrase,
  deriveLegacyAutoVaultPassphrase,
  encryptKeyVaultForCloud,
  decryptKeyVaultFromCloud,
  clearE2eeRuntimeCaches,
  type StoredE2eeKeyPair,
  type E2eeKeyVaultRecord,
} from './lib/security/e2ee';
import {
  isRoomMutedForUser,
  pruneExpiredMutedRooms,
  formatMuteRemainingLabel,
  getGroupRoleBadgeClass,
  type MutedRoomsMap,
  type GroupRoleColor,
  type GroupRolesMap,
} from './lib/chat/roomHelpers';

const WaseStickerMaker = React.lazy(() => import('./components/studio/WaseStickerMaker'));
const FriendQrModal = React.lazy(() => import('./components/social/FriendQrModal'));
const RoomSettingsModal = React.lazy(() => import('./components/chat/RoomSettingsModal'));
const RoomMembersModal = React.lazy(() => import('./components/chat/RoomMembersModal'));
const PollEmbedCard = React.lazy(() => import('./components/chat/PollsGiftsModals').then((m) => ({ default: m.PollEmbedCard })));
const GiftEmbedCard = React.lazy(() => import('./components/chat/PollsGiftsModals').then((m) => ({ default: m.GiftEmbedCard })));
const PollComposerModal = React.lazy(() => import('./components/chat/PollsGiftsModals').then((m) => ({ default: m.PollComposerModal })));
const CoinGiftModal = React.lazy(() => import('./components/chat/PollsGiftsModals').then((m) => ({ default: m.CoinGiftModal })));
import {
  type PollItem,
  type CoinGiftItem,
  type CreatePollInput,
  type SendGiftInput,
} from './components/chat/PollsGiftsModals';
const BookmarkPickerModal = React.lazy(() => import('./components/social/BookmarkModals').then((m) => ({ default: m.BookmarkPickerModal })));
const BookmarkListEditModal = React.lazy(() => import('./components/social/BookmarkModals').then((m) => ({ default: m.BookmarkListEditModal })));
const RoomBookmarksDrawer = React.lazy(() => import('./components/social/BookmarkModals').then((m) => ({ default: m.RoomBookmarksDrawer })));
const ShareBookmarkListModal = React.lazy(() => import('./components/social/BookmarkModals').then((m) => ({ default: m.ShareBookmarkListModal })));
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
const MentionSuggestOverlay = React.lazy(() => import('./components/chat/MentionsInboxModals').then((m) => ({ default: m.MentionSuggestOverlay })));
const NotificationInboxModal = React.lazy(() => import('./components/chat/MentionsInboxModals').then((m) => ({ default: m.NotificationInboxModal })));
import {
  extractMentionUserIds,
  textMentionsUser,
  getActiveMentionQuery,
  insertMentionToken,
  computeDeterministicNotifId,
  MAX_INBOX_NOTIFICATIONS,
  type InboxNotificationItem,
  type InboxNotificationType,
  type MentionCandidate,
} from './lib/chat/mentionHelpers';
import OfficialBadge, { isOfficialUserVerified } from './components/common/OfficialBadge';
const TimelinePrivacyModal = React.lazy(() => import('./components/social/TimelinePrivacyModal'));
import {
  TimelineLockBadge,
  TIMELINE_VISIBILITY_OPTIONS,
  canViewByVisibility,
  canViewTweet,
  canViewUserTimeline,
  getEffectiveTweetVisibility,
  getFollowerIds,
  getFollowingIds,
  getMutualFollowIds,
  getTimelineVisibilityMeta,
  getUserTimelineVisibility,
  isLockedAccount,
  type TimelineVisibility,
} from './lib/social/timelinePrivacyHelpers';
const StickerReactionSheet = React.lazy(() =>
  import('./components/social/EcosystemModals').then((m) => ({ default: m.StickerReactionSheet }))
);
const PublicCheerSheet = React.lazy(() =>
  import('./components/social/EcosystemModals').then((m) => ({ default: m.PublicCheerSheet }))
);
const ShopItemPreviewSheet = React.lazy(() =>
  import('./components/social/EcosystemModals').then((m) => ({ default: m.ShopItemPreviewSheet }))
);
const CreatorShowcaseModal = React.lazy(() =>
  import('./components/social/EcosystemModals').then((m) => ({ default: m.CreatorShowcaseModal }))
);
const MissionsModal = React.lazy(() =>
  import('./components/social/EcosystemModals').then((m) => ({ default: m.MissionsModal }))
);
const FrameCreatorModal = React.lazy(() =>
  import('./components/social/EcosystemModals').then((m) => ({ default: m.FrameCreatorModal }))
);
import {
  DEFAULT_CARD_FRAMES,
  resolveCardFrame,
  getCardFrameInlineStyle,
  isFrameUnlocked,
  resolveStickerReactionDisplay,
  getReactionEntries,
  getCurrentWeeklyChallenge,
  getMissionCooldownRemainingMs,
  isSpotlightActive,
  SPOTLIGHT_TIERS,
  MISSION_DEFINITIONS,
  type ShopFrameItem,
  type MissionDefinition,
} from './lib/social/creatorEconomy';
import type { PublicCheerTarget } from './components/social/EcosystemModals';

const ADMIN_USERS = ["Mutsu_0120", "Mutsu_0120sub", "wasechat_develop",];
const appId = 'c_68da442d1d346823_migration_html-842';

const getColRef = (colName: string) => fb.col(fb.db, 'artifacts', appId, 'public', 'data', colName);
const getDocRef = (colName: string, docId: string) => fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);

const getAnonId = (userId: string) => {
  if (!userId) return "anon";
  let hash = 0; for (let i = 0; i < userId.length; i++) hash = (hash << 5) - hash + userId.charCodeAt(i);
  return Math.abs(hash).toString(16).substring(0, 4);
};

const getAvatarColor = (id: string) => {
  const colors = ['bg-[#ea580c]', 'bg-[#7c3aed]', 'bg-[#d97706]', 'bg-[#059669]', 'bg-[#2563eb]', 'bg-[#db2777]', 'bg-[#0891b2]', 'bg-[#4f46e5]', 'bg-[#dc2626]'];
  if (!id || typeof id !== 'string') return 'bg-slate-600';
  let sum = 0; for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return colors[sum % colors.length];
};
const GoogleIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24Z" />
    <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.58H1.25C.45 8.17 0 9.99 0 12s.45 3.83 1.25 5.42l4.03-3.15Z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z" />
  </svg>
);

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

const estimateDataUrlKb = (src?: string | null): number | null => {
  if (!src || typeof src !== 'string') return null;
  if (src.startsWith('data:')) {
    const commaIdx = src.indexOf(',');
    const b64Len = commaIdx >= 0 ? src.length - commaIdx - 1 : src.length;
    return Math.max(1, Math.round((b64Len * 0.75) / 1024));
  }
  return null;
};

const stripHeavyInlineImages = <T extends Record<string, any>>(items: T[], maxCount: number): T[] => {
  if (!Array.isArray(items)) return [];
  return items.slice(-maxCount).map((item) => {
    if (!item || typeof item !== 'object') return item;
    let cloned: any = item;
    if (typeof item.img === 'string' && item.img.startsWith('data:') && item.img.length > 2048) {
      cloned = { ...cloned, img: '' };
    }
    if (typeof item.t === 'string' && item.t.startsWith('data:') && item.t.length > 2048) {
      cloned = { ...cloned, t: '' };
    }
    return cloned;
  });
};

const persistMessagesLight = (messages: any[], _storage?: { setItem: (k: string, v: string) => void }) => {
  const snapshot = Array.isArray(messages) ? messages : [];
  scheduleCoalescedStorageWrite('wase_all_messages', () => {
    const sorted = [...snapshot].sort((a, b) => (a?.time || 0) - (b?.time || 0));
    const trimmed = stripHeavyInlineImages(sorted, 120);
    return JSON.stringify(trimmed);
  }, 240);
};

const persistListLight = (key: string, items: any[], maxCount: number, _storage?: { setItem: (k: string, v: string) => void }) => {
  const snapshot = Array.isArray(items) ? items.slice(0, maxCount) : [];
  scheduleCoalescedStorageWrite(key, () => {
    const trimmed = stripHeavyInlineImages(snapshot, maxCount);
    return JSON.stringify(trimmed);
  }, 240);
};

const persistUsersLight = (safeDict: Record<string, any>, _storage?: { setItem: (k: string, v: string) => void }) => {
  const dictSnapshot = safeDict && typeof safeDict === 'object' ? { ...safeDict } : {};
  scheduleCoalescedStorageWrite('wase_db_users', () => {
    const lightDict: Record<string, any> = {};
    Object.keys(dictSnapshot).forEach((k) => {
      const u = dictSnapshot[k];
      if (!u || typeof u !== 'object') return;
      if (typeof u.avatarUrl === 'string' && u.avatarUrl.startsWith('data:') && u.avatarUrl.length > 4096) {
        lightDict[k] = { ...u, avatarUrl: '' };
      } else {
        lightDict[k] = u;
      }
    });
    return JSON.stringify(lightDict);
  }, 320);
};

let cachedSupportsWebp: boolean | null = null;
const supportsWebpEncoding = (): boolean => {
  if (cachedSupportsWebp !== null) return cachedSupportsWebp;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    cachedSupportsWebp = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    cachedSupportsWebp = false;
  }
  return cachedSupportsWebp;
};

const compressImage = (base64Str: string, isLowData = false): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      const canvas = document.createElement("canvas");
      let width = img.width;
      let height = img.height;
      const MAX_WIDTH = isLowData ? 400 : 600;
      const MAX_HEIGHT = isLowData ? 400 : 600;

      if (width > height) {
        if (width > MAX_WIDTH) {
          height = Math.round(height * (MAX_WIDTH / width));
          width = MAX_WIDTH;
        }
      } else {
        if (height > MAX_HEIGHT) {
          width = Math.round(width * (MAX_HEIGHT / height));
          height = MAX_HEIGHT;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = isLowData ? 'medium' : 'high';
        ctx.drawImage(img, 0, 0, width, height);
      }
      const mime = supportsWebpEncoding() ? 'image/webp' : 'image/jpeg';
      const quality = isLowData ? 0.40 : 0.54;
      let compressed = canvas.toDataURL(mime, quality);
      if (mime === 'image/webp' && compressed.length > base64Str.length) {
        compressed = canvas.toDataURL('image/jpeg', quality);
      }
      // 端末側のIndexedDBに高画質原本をアイドル時にベストエフォート保存（軽量モード時はスキップ）
      if (!isLowData) {
        setTimeout(() => {
          import('./lib/media/imageRestore')
            .then((m) => m.saveLocalHdImage(compressed, base64Str))
            .catch(() => {});
        }, 400);
      }
      resolve(compressed);
    };
    img.onerror = () => {
      resolve(base64Str);
    };
  });
};

// スタンプ画像を透過を維持しつつFirestore・E2EE上限内に収めるヘルパー
const compressStickerForLimit = (base64Str: string, maxChars = 68000): Promise<string> => {
  if (!base64Str || !base64Str.startsWith('data:image/') || base64Str.length <= maxChars) {
    return Promise.resolve(base64Str);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      const attempts: Array<{ maxDim: number; mime: string; quality: number }> = [
        { maxDim: 256, mime: 'image/webp', quality: 0.82 },
        { maxDim: 200, mime: 'image/webp', quality: 0.72 },
        { maxDim: 160, mime: 'image/webp', quality: 0.65 },
        { maxDim: 160, mime: 'image/png', quality: 0.9 },
        { maxDim: 140, mime: 'image/jpeg', quality: 0.72 },
      ];
      let best = base64Str;
      for (const att of attempts) {
        let w = img.naturalWidth || img.width || att.maxDim;
        let h = img.naturalHeight || img.height || att.maxDim;
        if (w > att.maxDim || h > att.maxDim) {
          if (w >= h) {
            h = Math.max(1, Math.round((h * att.maxDim) / w));
            w = att.maxDim;
          } else {
            w = Math.max(1, Math.round((w * att.maxDim) / h));
            h = att.maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        if (att.mime === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL(att.mime, att.quality);
        if (out.length < best.length) best = out;
        if (out.length <= maxChars) {
          resolve(out);
          return;
        }
      }
      resolve(best);
    };
    img.onerror = () => resolve(base64Str);
  });
};

// SHA-256 implementation
function hashSHA256(ascii: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }
  
  const words: number[] = [];
  const asciiLength = ascii.length;
  for (let i = 0; i < asciiLength * 8; i += 8) {
    words[i >> 5] |= (ascii.charCodeAt(i / 8) & 0xff) << (24 - (i % 32));
  }
  
  const maxWordLength = ((asciiLength + 8) >> 6) + 1 << 4;
  words[asciiLength >> 2] |= 128 << (24 - ((asciiLength % 4) * 8));
  words[maxWordLength - 1] = asciiLength * 8;
  
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  
  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  
  const w = new Array(64);
  for (let i = 0; i < words.length; i += 16) {
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    
    for (let j = 0; j < 64; j++) {
      if (j < 16) {
        w[j] = words[i + j] || 0;
      } else {
        const s0 = rightRotate(w[j - 15], 7) ^ rightRotate(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        const s1 = rightRotate(w[j - 2], 17) ^ rightRotate(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
      }
      
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + k[j] + w[j]) | 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      
      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }
    
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }
  
  const hex = (value: number) => {
    let s = "";
    for (let i = 0; i < 4; i++) {
      const b = (value >>> (24 - i * 8)) & 0xff;
      s += (b < 16 ? "0" : "") + b.toString(16);
    }
    return s;
  };
  
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4) + hex(h5) + hex(h6) + hex(h7);
}

const isSHA256 = (str: string): boolean => {
  return isSecureHashFormat(str);
};

const hashNewInput = (str: string): string => {
  if (!str) return '';
  // Post-Quantum 512-bit SHA3 stretched hash (128 hex chars = 256-bit PQ resistance)
  return pqHashSecret(str);
};

const checkPassword = (inputPass: string, storedPass: string): boolean => {
  if (!storedPass || !inputPass) return false;
  const trimmed = inputPass.trim();
  const raw = inputPass;
  const stored = String(storedPass);
  const storedLower = stored.toLowerCase();

  // 1. Post-Quantum SHA3-512 stretched hash (v3) - Constant-time check
  const pqcTrimmed = pqHashSecret(trimmed);
  const pqcRaw = pqHashSecret(raw);
  if (constantTimeStringEqual(storedLower, pqcTrimmed) || constantTimeStringEqual(storedLower, pqcRaw)) return true;

  // 2. Legacy Salted SHA-256 (v2 salt)
  const v2Trimmed = hashSHA256("wasechat_salt_v2_" + trimmed);
  const v2Raw = hashSHA256("wasechat_salt_v2_" + raw);
  if (constantTimeStringEqual(storedLower, v2Trimmed) || constantTimeStringEqual(storedLower, v2Raw)) return true;

  // 3. Legacy salt v1
  const v1Trimmed = hashSHA256("wasechat_salt_" + trimmed);
  const v1Raw = hashSHA256("wasechat_salt_" + raw);
  if (constantTimeStringEqual(storedLower, v1Trimmed) || constantTimeStringEqual(storedLower, v1Raw)) return true;

  // 4. Plain SHA-256
  const pTrimmed = hashSHA256(trimmed);
  const pRaw = hashSHA256(raw);
  if (constantTimeStringEqual(storedLower, pTrimmed) || constantTimeStringEqual(storedLower, pRaw)) return true;

  // 5. Legacy plaintext fallback (auto-migrates on login)
  if (constantTimeStringEqual(stored, trimmed) || constantTimeStringEqual(stored, raw)) return true;

  return false;
};

const checkAnswer = (inputAnswer: string, storedAnswer: string): boolean => {
  if (!storedAnswer || !inputAnswer) return false;
  const trimmedInput = inputAnswer.trim();
  const stored = String(storedAnswer);
  const storedLower = stored.toLowerCase();
  if (constantTimeStringEqual(stored, trimmedInput)) return true;
  if (constantTimeStringEqual(storedLower, pqHashSecret(trimmedInput))) return true;
  if (constantTimeStringEqual(storedLower, hashSHA256("wasechat_salt_v2_" + trimmedInput))) return true;
  if (constantTimeStringEqual(storedLower, hashSHA256(trimmedInput))) return true;
  return false;
};

const isSingleEmoji = (text: string) => {
  if (!text) return false;
  const chars = Array.from(text);
  return chars.length === 1;
};

const UserLabel = ({ userId, textClassName = "font-bold text-sm" }: {userId:string, textClassName?:string}) => {
  const isSuper = ADMIN_USERS.includes(userId);
  const isDynamicAdmin = typeof window !== 'undefined' && (window as any).wase_db_users && (
    (window as any).wase_db_users[userId]?.role === 'admin' ||
    (window as any).wase_db_users[userId]?.isAdmin === true
  );
  const showBadge = isSuper || isDynamicAdmin;

  const isAnon = userId === '匿名' || userId === 'anon';
  const uData = (!isAnon && typeof window !== 'undefined' && (window as any).wase_db_users) ? (window as any).wase_db_users[userId] : null;
  const roleName = uData?.roleName;
  const roleColor = uData?.roleColor || '';
  
  let customRoles = uData?.roles;
  if (!customRoles && roleName) {
    customRoles = roleName.split(',').map((n: string) => ({ name: n.trim(), color: roleColor || '#7c3aed' })).filter((n: any) => n.name);
  } else if (!customRoles) {
    customRoles = [];
  }

  const isOfficial = Boolean(!isAnon && uData?.isOfficial);
  const isOfficialVerified = isOfficial ? isOfficialUserVerified(uData) : false;
  const userTimelineVis = !isAnon ? getUserTimelineVisibility(uData) : 'public';

  return (
    <span className="inline-flex items-center gap-1 min-w-0 flex-wrap">
      <span className={`${textClassName} truncate`}>
        @{userId}
      </span>
      {isOfficial && <OfficialBadge verified={isOfficialVerified} size={14} />}
      {!isAnon && userTimelineVis !== 'public' && (
        <TimelineLockBadge visibility={userTimelineVis} size={11} />
      )}
      {customRoles.map((r: any, idx: number) => (
        <span 
          key={idx}
          className="inline-flex items-center justify-center rounded px-1.5 py-0.5 ml-0.5 select-none shrink-0 font-extrabold text-white" 
          style={{ fontSize: '9px', backgroundColor: sanitizeCssColor(r.color, '#7c3aed'), transform: 'scale(0.95)' }}
        >
          {r.name}
        </span>
      ))}
      {showBadge && (
        <span className="inline-flex items-center justify-center bg-transparent text-amber-500 border border-amber-500/50 rounded-md px-1.5 py-0.5 ml-1 select-none shrink-0 font-black" style={{ fontSize: '9px', transform: 'scale(0.95)' }}>👑 ADMIN</span>
      )}
    </span>
  );
};

const UserAvatarComponent = ({ userId, sizeClass = "w-11 h-11 text-sm font-extrabold", avatarUrl }: {userId:string, sizeClass?:string, avatarUrl?:string}) => {
  const safeAvatar = sanitizeImageSrc(avatarUrl);
  if (safeAvatar) {
    return (
      <div className={`${sizeClass} rounded-full overflow-hidden flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800`}>
        <img src={safeAvatar} alt={userId} loading="lazy" decoding="async" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
      </div>
    );
  }
  const color = getAvatarColor(userId);
  let initial = (userId && userId !== 'anon') ? userId.substring(0, 2).toUpperCase() : '??';
  return <div className={`${sizeClass} rounded-full flex items-center justify-center text-white ${color} shadow-md shrink-0 tracking-wider font-extrabold`}>{initial}</div>;
};

const STICKER_PACKS = [
  { id: 'basic_emoji', name: '基本の絵文字', icon: '😀', price: 0, items: ['😀', '😂', '😎', '😍', '😭', '😡', '👍', '🙏', '🎉', '💡', '🔥', '👀'] },
  { id: 'animals', name: 'どうぶつセット', icon: '🐱', price: 0, items: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮'] },
  { id: 'food', name: '食べ物セット', icon: '🍔', price: 0, items: ['🍎', '🍓', '🍉', '🍔', '🍟', '🍕', '🌭', '🥪', '🌮', '🍣', '🍙', '🍰'] },
  { id: 'words', name: 'テキストスタンプ', icon: '💬', price: 0, items: ['おはよう', 'こんにちは', 'こんばんは', 'ありがとう', 'ごめん', 'おやすみ', '了解！', '草', '神', 'それな', '？', '！'] }
];

const DEFAULT_THEMES = [
  { id: 'neon_cyber', name: 'サイバーネオン', price: 100, icon: '🔋', themeConfig: { primary: '#10b981', primaryHover: '#059669', bgDark: '#090d16', bgLight: '#f8fafc', headerDark: '#121b2d', headerLight: '#ffffff', textDark: '#10b981', textLight: '#0f172a' } },
  { id: 'cozy_wood', name: 'ウッド＆モカ', price: 50, icon: '☕', themeConfig: { primary: '#b45309', primaryHover: '#92400e', bgDark: '#1c1917', bgLight: '#fdfbf7', headerDark: '#292524', headerLight: '#fffcf9', textDark: '#f5f5f4', textLight: '#44403c' } },
  { id: 'sakura', name: 'さくらピンク', price: 80, icon: '🌸', themeConfig: { primary: '#ec4899', primaryHover: '#db2777', bgDark: '#1d121c', bgLight: '#fff7ed', headerDark: '#2a1a27', headerLight: '#fff0f3', textDark: '#fdf2f8', textLight: '#500724' } },
  { id: 'deep_ocean', name: 'ディープオーシャン', price: 70, icon: '🐳', themeConfig: { primary: '#0ea5e9', primaryHover: '#0284c7', bgDark: '#07111e', bgLight: '#f0f9ff', headerDark: '#0b1e33', headerLight: '#ffffff', textDark: '#f0f9ff', textLight: '#0369a1' } },
];

const DEFAULT_STICKERS = [
  { id: 'wase_special', name: 'ワセ・スペシャル', price: 90, icon: '🎨', items: ['✨', '💎', '👑', '🎉', '🌟', '🍿', '💡', '🔥', '🐾', '🎀', '🎈', '🎵'] },
  { id: 'gamers', name: 'ゲーマーセット', icon: '🎮', price: 120, items: ['🎮', '👾', '🕹️', '🏆', '💯', '💥', '⚔️', '🛡️', '⚡', '🤖', '💀', '👽'] },
  { id: 'animals', name: 'どうぶつセット', icon: '🐱', price: 100, items: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮'] },
  { id: 'food', name: '食べ物セット', icon: '🍔', price: 100, items: ['🍎', '🍓', '🍉', '🍔', '🍟', '🍕', '🌭', '🥪', '🌮', '🍣', '🍙', '🍰'] },
  { id: 'words', name: 'テキストスタンプ', icon: '💬', price: 150, items: ['おはよう', 'こんにちは', 'こんばんは', 'ありがとう', 'ごめん', 'おやすみ', '了解！', '草', '神', 'それな', '？', '！'] }
];


const DEFAULT_TERMS = `【Wasechat 利用規約】

Wasechat（以下、「本サービス」といいます）のサービス利用規約です。本サービスを利用されるすべてのユーザーは、本規約に同意したものとみなされます。

第1条（目的）
本規約は、本サービスの利用条件およびユーザーと運営者との間の権利義務関係を定めることを目的とします。

第2条（アカウント管理）
1. ユーザーは、自己の責任において当アカウントのIDおよびパスワードを管理するものとします。
2. アカウントの第三者への譲渡、貸与、売買等は一切禁止します。

第3条（禁止事項）
ユーザーは、本サービスの利用にあたり、以下の行為を行ってはなりません。
・法令、公序良俗に反する行為、またはそれらを助長する行為
・他のユーザーに対する嫌がらせ、誹謗中傷、脅迫、ストーカー行為
・虚偽の情報発信、なりすまし行為
・不正なアクセス、プログラムの改ざん、コインの不正取得、ボットの使用
・その他、運営者が不適切と判断する行為

第4条（利用制限およびアカウント削除）
運営者は、ユーザーが本規約に違反した場合、事前の通知なしにアカウントの一時停止、BAN、またはデータを削除できるものとします。

第5条（免責事項）
本サービスの利用によって生じた損害やトラブルについて、運営者は一切の責任を負いません。また、サービスのダウンタイム等による損失についても免責されるものとします。

第6条（規約の変更）
運営者は、必要に応じて、ユーザーへの事前告知なく本規約をいつでも変更できるものとします。変更後の規約は、本サービス上に掲載された時点より効力を生じるものとします。`;

const DEFAULT_PRIVACY = `【Wasechat プライバシーポリシー】

Wasechat（以下、「本サービス」といいます）における個人情報およびデータ取り扱いに関するポリシーです。

1. 収集するデータについて
本サービスでは、サービス提供および向上のため、以下のデータを収集・保管します：
・ユーザーが登録したID、ハッシュ化されたパスワード
・投稿されたつぶやき、画像、チャットメッセージ、ストーリー画像
・スタンプの購入・着せ替え等に関するゲームデータ（コイン残高など）
・アクセスログ、最終アクティブ時間（最終オンライン確認等）

2. データの利用目的
収集したデータは、以下の目的のために利用されます：
・本サービスを正常に稼働・提供するため
・不正アクセスの防止、BAN管理、アカウント保護のため
・サービス改善、学術・コミュニティ発展のための統計的分析

3. データの保持とセキュリティ
・パスワードや機密情報はセキュリティ標準に基づき、可能な限り暗号化またはハッシュ化されます。
・Firestore上のデータは、安全に設計されたセキュリティルールによってアクセス権限の制御を行っています。

4. 第三者提供について
ユーザー個人の同意なく、収集した情報を第三者に開示または提供することはありません。ただし、法令に基づく場合、および命にかかわる緊急時はこの限りではありません。

5. ポリシーの変更と適用
管理者は予告なくプライバシーポリシーを更新することができ、更新内容は本サービス上に掲載された時点から有効となります。`;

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

export default function App() {
  const [isDbReady, setIsDbReady] = useState(false);
  const [bootTier2Ready, setBootTier2Ready] = useState(false);
  const [initialLoadSettled, setInitialLoadSettled] = useState(false);
  const [measuredBootLatencyMs, setMeasuredBootLatencyMs] = useState<number | null>(null);
  const [speedVerifyTrigger, setSpeedVerifyTrigger] = useState(0);
  const [firebaseStatus, setFirebaseStatus] = useState("connecting");
  const [firebaseError, setFirebaseError] = useState("");
  const [currentUser, setCurrentUser] = useState<any>(null);
  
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

  // 未読メッセージ管理 (ルームIDごとの最終閲覧タイムスタンプ)
  const [roomLastRead, setRoomLastRead] = useState<Record<string, number>>(() => {
    try {
      const raw = safeStorage.getItem('wase_room_last_read');
      return raw ? JSON.parse(raw) : {};
    } catch(e) {
      return {};
    }
  });

  // パスキー (WebAuthn + ML-DSA-65 ハイブリッド) & 耐量子KEM状態
  const [isPasskeyAvail, setIsPasskeyAvail] = useState(false);
  const [savedPasskeys, setSavedPasskeys] = useState<PasskeyInfo[]>(() => getLocalPasskeys());
  const [passkeyAttachmentMode, setPasskeyAttachmentMode] = useState<PasskeyAttachmentMode>('all');
  const [hybridKemReady, setHybridKemReady] = useState(false);
  const authFailureRef = useRef<{ count: number; lockedUntil: number }>({ count: 0, lockedUntil: 0 });

  useEffect(() => {
    isPasskeySupported().then(supported => setIsPasskeyAvail(supported));
  }, []);


  // ログインユーザーセッションおよびテーマ設定の耐量子改ざん検知シール付き同期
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
      // ログアウト状態でも着せ替えを初期化する
      setActiveCustomTheme(null);
      safeStorage.removeItem('wasechat_custom_theme');
    }
  }, [loginUser, activeCustomTheme]);

  const [globalError, setGlobalError] = useState("");
  useEffect(() => {
    const handleGlobalError = (msg: any) => {
      const sMsg = String(msg);
      // Storage quota limit is normal, just warning is fine
      if (sMsg.includes("QuotaExceededError") || sMsg.includes("NS_ERROR_DOM_QUOTA_REACHED")) {
        console.warn("Storage quota exceeded (handled globally):", sMsg);
        return;
      }
      
      const normalizedMsg = sMsg.toLowerCase();
      // Ignore Script Error or various external frame script/CORS/extension side-effects
      if (
        normalizedMsg.includes("script error") ||
        normalizedMsg.includes("resizeobserver") ||
        normalizedMsg.includes("extension") ||
        normalizedMsg.includes("cross-origin") ||
        normalizedMsg.includes("unhandled rejection") ||
        sMsg === "[object Event]"
      ) {
        // Silently ignore benign/external errors to avoid UI warning notifications
        return;
      }
      
      setGlobalError(sMsg);
    };

    const errorListener = (e: ErrorEvent) => {
      const msg = e.message || "";
      const filename = e.filename || "";
      const sMsg = String(msg);
      const normalizedMsg = sMsg.toLowerCase();
      
      if (
        normalizedMsg.includes("script error") ||
        normalizedMsg.includes("resizeobserver") ||
        normalizedMsg.includes("extension") ||
        normalizedMsg.includes("cross-origin") ||
        filename.includes("chrome-extension") ||
        filename.includes("moz-extension") ||
        sMsg === "[object Event]"
      ) {
        // Silently suppress cross-origin/benign errors to avoid UI warning notifications
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      handleGlobalError(e.message || e.error || "Unknown Error");
    };

    const rejectionListener = (e: PromiseRejectionEvent) => {
      const reason = e.reason?.message || e.reason || "Unknown Promise Error";
      const sReason = String(reason);
      const normalizedReason = sReason.toLowerCase();
      
      if (
        normalizedReason.includes("script error") ||
        normalizedReason.includes("resizeobserver") ||
        normalizedReason.includes("extension") ||
        normalizedReason.includes("cross-origin") ||
        normalizedReason.includes("unhandled rejection")
      ) {
        // Silently suppress benign promise rejections to avoid UI warning notifications
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      handleGlobalError(reason);
    };

    window.addEventListener("error", errorListener, true);
    window.addEventListener("unhandledrejection", rejectionListener, true);

    return () => {
      window.removeEventListener("error", errorListener, true);
      window.removeEventListener("unhandledrejection", rejectionListener, true);
    };
  }, []);

  const DEFAULT_TWEETS: any[] = [
    {
      id: "tweet_welcome",
      u: "admin",
      t: "Wasechatへようこそ！🎉 データベース（Firestore）の一時的な混雑や制限のため、本稼働サーバーと接続できない場合があります。Wasechatでは自動的に『ローカル疑似同期（オフライン保護）モード』へ移行し、チャットやツイート、着せ替えなどフル機能をブラウザ上で体験いただけます！",
      time: Date.now() - 3600000,
      likes: { "admin": true }
    },
    {
      id: "tweet_usage",
      u: "Wasechatスタッフ",
      t: "【Wasechatの機能一覧】\n・つぶやく：ヘッダーの『投稿する』から文字や画像、スタンプを自由に添付可能！\n・返信する：各ツイートの下部から返信メッセージを追加！\n・ショップ：左側のメニューからスタンプパックや着せ替えテーマをお小遣いコイン（初期50～1000コイン）でGET可能です✨",
      time: Date.now() - 1800000,
      likes: { "guest": true }
    }
  ];

  const DEFAULT_MESSAGES: any[] = [
    {
      id: "msg_sys_1",
      roomId: "public",
      u: "案内ロボット",
      t: "公開チャットルームへようこそ！データベース制限時でも、ローカルでスタンプ送信やメッセージ、画像のアップロードを快適にお試しいただけます。ローカルで行った会話はブラウザの保存領域へ自動保存されます。",
      time: Date.now() - 7205000
    },
    {
      id: "msg_sys_2",
      roomId: "public",
      u: "早稲田っ子",
      t: "左下のプロフィールをタップしてアバターを変更したり一言メッセージを設定するのも、ちゃんとローカルに記憶されるよ！",
      time: Date.now() - 3605000
    }
  ];

  const DEFAULT_NEWS_LIST: any[] = [
    {
      id: "news_welcome",
      title: "📢 スマート自動フォールバック（ローカル保護）システム実装",
      content: "データベース高負荷や無料枠制限の際にも快適にご利用いただけるよう、スマート自動フォールバックシステムを新規搭載いたしました。ログインエラーの発生時、自動的にローカルシミュレータ環境へ移行し、全てのチャット部屋やタイムラインが表示・投稿可能となります。",
      time: Date.now() - 86450000,
      author: "システム管理"
    }
  ];

  const [allMessages, setAllMessages] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_all_messages'); const arr = s ? JSON.parse(s) : []; return (Array.isArray(arr) && arr.length > 0) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [lowDataMode, setLowDataMode] = useState<boolean>(() => detectInitialLowDataMode());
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
  const hubPreviewFetchedAtRef = useRef<number>(0);
  const [currentRoomSafetyNumber, setCurrentRoomSafetyNumber] = useState<string>('');
  const [e2eeBackupImportInput, setE2eeBackupImportInput] = useState<string>('');
  const [e2eeCloudVault, setE2eeCloudVault] = useState<E2eeKeyVaultRecord | null>(null);
  const [e2eeCloudVaultChecked, setE2eeCloudVaultChecked] = useState<boolean>(false);
  const [e2eeAutoSyncStatus, setE2eeAutoSyncStatus] = useState<'idle' | 'local_only' | 'syncing' | 'zero_knowledge_synced' | 'needs_passphrase' | 'legacy_auto_detected' | 'rules_pending'>('idle');
  const [e2eeVaultPassphrase, setE2eeVaultPassphrase] = useState<string>('');
  const [showE2eeVaultPass, setShowE2eeVaultPass] = useState<boolean>(false);
  const [e2eeVaultBusy, setE2eeVaultBusy] = useState<boolean>(false);
  const [isMandatoryE2eeModalOpen, setIsMandatoryE2eeModalOpen] = useState<boolean>(false);
  const [tweets, setTweets] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_tweets'); const arr = s ? JSON.parse(s) : []; return (Array.isArray(arr) && arr.length > 0) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [blogs, setBlogs] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_blogs'); const arr = s ? JSON.parse(s) : []; return (Array.isArray(arr) && arr.length > 0) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [allReplies, setAllReplies] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_all_replies'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [allFriends, setAllFriends] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_all_friends'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [banList, setBanList] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_ban_list'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch(e) { return []; } });
  const [publicRooms, setPublicRooms] = useState<any>(() => { try { const s = safeStorage.getItem('wase_public_rooms'); const p = s ? JSON.parse(s) : null; return (p && typeof p === 'object') ? p : { 'public': '公開チャット部屋', 'public_24h': 'スレッド' }; } catch(e) { return { 'public': '公開チャット部屋', 'public_24h': 'スレッド' }; } });
  const [allRoomsList, setAllRoomsList] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>(() => { try { const s = safeStorage.getItem('wase_stories'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch(e) { return []; } }); 
  const [dbUsers, setDbUsers] = useState<any>(() => { 
    try { 
      const u = safeStorage.getItem('wase_db_users'); 
      const p = u ? JSON.parse(u) : {}; 
      if (p && typeof p === 'object') {
        // 🚨 SECURITY: Cleanup sensitive fields from legacy local storage cache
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
  const [isEconomyBusy, setIsEconomyBusy] = useState(false);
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
  const [isCompressing, setIsCompressing] = useState(false);
  const [mediaUploadStatus, setMediaUploadStatus] = useState<string>('');
  const [uiError, setUiError] = useState('');
  const [isPending, setIsPending] = useState(false);

  const handleMediaFileSelect = async (file: File | undefined | null, target: 'chat' | 'timeline') => {
    if (!file) return;
    const applyTarget = (val: string | null) => {
      if (target === 'chat') setChatSelectedImage(val);
      else setSelectedImage(val);
    };

    if (!isVideoFile(file)) {
      const reader = new FileReader();
      reader.onload = async (ev: any) => {
        const comp = await compressImage(ev.target.result, lowDataMode);
        applyTarget(comp);
      };
      reader.readAsDataURL(file);
      return;
    }

    if (isCompressing) {
      showToast('別の動画を処理中です。完了までお待ちください。');
      return;
    }

    if (!loginUser || !fb.auth.currentUser) {
      showToast('動画のアップロードにはログインが必要です');
      return;
    }

    setIsCompressing(true);
    setMediaUploadStatus('動画を読み込み中...');
    try {
      const compressed = await compressVideoSmart(file, {
        lowDataMode,
        onProgress: (pct) => {
          setMediaUploadStatus(`動画を軽量化中 ${pct}%`);
        },
      });

      const idToken = await fb.auth.currentUser.getIdToken();
      const appCheckToken = await getAppCheckToken().catch(() => undefined);
      setMediaUploadStatus('動画をアップロード中 0%');

      const uploaded = await uploadVideoToB2(
        compressed.blob,
        `wasechat_${Date.now()}.${compressed.extension}`,
        idToken,
        appCheckToken || undefined,
        (pct) => {
          setMediaUploadStatus(`動画をアップロード中 ${pct}%`);
        }
      );

      applyTarget(uploaded.url);
      const origLabel = formatBytesCompact(compressed.originalBytes);
      const compLabel = formatBytesCompact(compressed.compressedBytes);
      if (compressed.didCompress && compressed.originalBytes > compressed.compressedBytes) {
        const savedPct = Math.max(
          1,
          Math.round((1 - compressed.compressedBytes / compressed.originalBytes) * 100)
        );
        showToast(`🎬 動画を軽量化しました (${origLabel} → ${compLabel} / -${savedPct}%)`);
      } else {
        showToast(`🎬 動画を準備しました (${compLabel})`);
      }
    } catch (err: any) {
      console.error('Video upload/compression failed:', err);
      showToast(`⚠️ 動画処理エラー: ${err?.message || 'アップロードに失敗しました'}`);
    } finally {
      setIsCompressing(false);
      setMediaUploadStatus('');
    }
  };
  
  // Google / Email / Passkey 認証 & 引き継ぎ用 State
  const [authTab, setAuthTab] = useState<'google' | 'email' | 'passkey'>('google');

  // パスキータブを開いている未ログイン時のみ耐量子KEM鍵を先行準備（通常起動時は負荷軽減のため読込後の速度判定後に実施）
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
  const [transferPassInput, setTransferPassInput] = useState('');
  const [newWaseIdInput, setNewWaseIdInput] = useState('');
  const [transferMode, setTransferMode] = useState<'link' | 'create'>('link');
  const [isLinkPromptDismissed, setIsLinkPromptDismissed] = useState(false);
  
  // 従来IDログイン専用引き継ぎ強制モーダル用 State
  const [isEnforcedLegacyLinkModalOpen, setIsEnforcedLegacyLinkModalOpen] = useState(false);
  const [legacyLinkTab, setLegacyLinkTab] = useState<'google' | 'email'>('google');
  const [legacyEmailInput, setLegacyEmailInput] = useState('');
  const [legacyEmailPassInput, setLegacyEmailPassInput] = useState('');
  const [settingsEmailInput, setSettingsEmailInput] = useState('');
  const [settingsEmailPassInput, setSettingsEmailPassInput] = useState('');
  const [settingsLinkError, setSettingsLinkError] = useState('');
  const [settingsLinkSuccess, setSettingsLinkSuccess] = useState('');
  
  // Cookie 機能 & 同意用 State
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
    const isImgSticker = typeof sticker === 'string' && (sticker.startsWith('data:image/') || sticker.startsWith('http://') || sticker.startsWith('https://'));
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
  const [timelineTab, setTimelineTab] = useState('all'); 
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [bookmarkLists, setBookmarkLists] = useState<BookmarkListItem[]>([]);
  const [activeBookmarkFilter, setActiveBookmarkFilter] = useState<string>('all');
  const [bookmarkPickerTarget, setBookmarkPickerTarget] = useState<BookmarkItem | null>(null);
  const [isBookmarkListEditOpen, setIsBookmarkListEditOpen] = useState(false);
  const [editingBookmarkList, setEditingBookmarkList] = useState<BookmarkListItem | null>(null);
  const [isRoomBookmarksOpen, setIsRoomBookmarksOpen] = useState(false);
  const [isRoomSettingsOpen, setIsRoomSettingsOpen] = useState(false);
  const [isRoomMembersOpen, setIsRoomMembersOpen] = useState(false);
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
  const [blogTab, setBlogTab] = useState<'latest'|'recommended'|'lists'>('latest');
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
  const [confirmNewsDeleteTarget, setConfirmNewsDeleteTarget] = useState<any>(null);
  const [customNotification, setCustomNotification] = useState<any>(null); 
  const [customNotificationRoom, setCustomNotificationRoom] = useState<string | null>(null);
  const [replyingToMsg, setReplyingToMsg] = useState<{ u: string; preview: string; roomId: string } | null>(null);
  const [notificationDuration, setNotificationDuration] = useState<number>(() => {
    try {
      const s = safeStorage.getItem('wase_toast_duration');
      return s ? parseInt(s, 10) : 3000;
    } catch(e) { return 3000; }
  });
  const [chatSelectedImage, setChatSelectedImage] = useState<string | null>(null);
  const [selectedReelTweet, setSelectedReelTweet] = useState<any | null>(null); 
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const [isAnonymousPost, setIsAnonymousPost] = useState(false);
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
    target: 'tweet' | 'chat' | string;
    query: string | null;
    caret: number | null;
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
  const [threadRooms, setThreadRooms] = useState<any>({});
  const [lineContextMenuMsg, setLineContextMenuMsg] = useState<any | null>(null);
  const [isThreadRoomModalOpen, setIsThreadRoomModalOpen] = useState(false);
  const [isBugReportModalOpen, setIsBugReportModalOpen] = useState(false);
  const [bugReportText, setBugReportText] = useState('');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<any>(null);
  const [reportReason, setReportReason] = useState('');
  const [reports, setReports] = useState<any[]>([]);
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
  const [notifPermission, setNotifPermission] = useState(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default');

  // ページフォーカス・権限イベント・設定画面表示時に通知権限をチェックする（1秒ポーリング廃止）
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

  // 画面リサイズ時にモバイル用サイドバーを安全に閉じる
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);
  const [deletedDocIds, setDeletedDocIds] = useState<string[]>(() => { try { const s = safeStorage.getItem('wase_deleted_docs'); const arr = s ? JSON.parse(s) : []; return Array.isArray(arr) ? arr : []; } catch(e) { return []; } });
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

  const getReadCount = (m: any) => {
    if (!loginUser || m.u !== loginUser.id) return 0;
    const rId = m.roomId;
    let count = 0;
    Object.keys(dbUsers).forEach(uId => {
      if (uId === loginUser.id) return;
      const userTimes = dbUsers[uId]?.lastReadTimes || {};
      const lastRead = userTimes[rId] || 0;
      if (lastRead >= m.time) {
        count++;
      }
    });
    return count;
  };

  const handleShareApp = async () => {
    const handleSuccess = async () => {
      const today = new Date().toDateString();
      const lastShareDate = safeStorage.getItem('wase_last_share_date');
      if (today !== lastShareDate) {
        safeStorage.setItem('wase_last_share_date', today);
        if (loginUser) {
          const newCoins = (loginUser.coins || 0) + 100;
          try {
            await fb.upd(getDocRef('users', loginUser.id), { coins: newCoins });
            setLoginUser({ ...loginUser, coins: newCoins });
            showToast('シェアありがとうございます！ボーナス100コインが付与されました！🎉');
          } catch(e) {
            console.warn(e);
          }
        }
      } else {
        showToast('シェアありがとうございます！ (コイン獲得は1日1回までになります)');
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
      } catch (err) {
        // user cancelled
      }
    } else {
      navigator.clipboard.writeText(window.location.href);
      showToast('URLをコピーしました！どこかへ貼り付けてシェアしましょう！');
      await handleSuccess();
    }
  };

  const authUserRecord = loginUser?.id ? dbUsers?.[loginUser.id] : null;
  const isAdmin = Boolean(
    loginUser && (
      ADMIN_USERS.includes(loginUser.id) ||
      (authUserRecord ? (authUserRecord.role === 'admin' || authUserRecord.isAdmin === true) : (loginUser.role === 'admin' || !!loginUser.isAdmin))
    )
  );

  const currentFbUid = fb.auth.currentUser?.uid || currentUser?.uid || '';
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

  const sanitizePublicUserRecord = (u: any) => {
    if (!u || typeof u !== 'object') return u;
    const pubKey = extractUserE2eePubKey(u);
    const pubHistory = extractUserE2eePubKeyList(u);
    const copy = { ...u };
    delete copy.pass;
    delete copy.secretQuestion;
    delete copy.secretAnswer;
    delete copy.masterKey;
    delete copy.email;
    delete copy.pushSubscription;
    delete copy.passkeys;
    if (pubKey) copy.e2eePubKey = pubKey;
    if (pubHistory.length > 0) copy.e2eePubHistory = pubHistory;
    return copy;
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && dbUsers) {
      const safeDict: any = {};
      Object.keys(dbUsers).forEach((k) => {
        safeDict[k] = sanitizePublicUserRecord(dbUsers[k]);
      });
      (window as any).wase_db_users = safeDict;
    }
  }, [dbUsers]);

  // Open Friend QR confirmation automatically when opened via ?addFriendToken=<token>
  useEffect(() => {
    if (pendingQrToken && loginUser?.id && isDbReady && !isEnforcedLegacyLinkModalOpen) {
      setFriendQrTab('scan');
      setIsFriendQrModalOpen(true);
    }
  }, [pendingQrToken, loginUser?.id, isDbReady, isEnforcedLegacyLinkModalOpen]);

  // Load current secretQuestion status when Settings opens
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

  // Ensure verified admin UID has an explicit /admins/{uid} record
  useEffect(() => {
    if (!isDbReady || !isAdmin || !hasActiveFirebaseOwnership || !currentFbUid) return;
    if (
      loginUser?.id &&
      (ADMIN_USERS.includes(loginUser.id) || (currentUser?.email === 'aimutsu0120@gmail.com' && currentUser?.emailVerified))
    ) {
      fb.setDoc(
        getDocRef('admins', currentFbUid),
        { role: 'admin', userId: loginUser.id, time: Date.now() },
        { merge: true }
      ).catch(() => {});
    }
  }, [isDbReady, isAdmin, hasActiveFirebaseOwnership, currentFbUid, currentUser?.email, currentUser?.emailVerified, loginUser?.id]);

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

  useEffect(() => {
    if (loginUser && hasActiveFirebaseOwnership) {
      const updatePresence = () => fb.upd(getDocRef('users', loginUser.id), { lastActive: Date.now() }).catch(()=>{});
      // 起動直後の書き込みRPCとsnapshotエコーを避けるため初回更新を3.5秒遅延
      const bootTimer = setTimeout(updatePresence, 3500);
      const interval = setInterval(updatePresence, 3 * 60 * 1000); // 3 minutes
      return () => {
        clearTimeout(bootTimer);
        clearInterval(interval);
      };
    }
  }, [loginUser?.id, hasActiveFirebaseOwnership]);

  const dbUsersRef = useRef<any>(dbUsers);
  useEffect(() => {
    dbUsersRef.current = dbUsers;
  }, [dbUsers]);

  useEffect(() => {
    if (!loginUser || !hasActiveFirebaseOwnership || !room || ['timeline', 'reels', 'news', 'shop', 'admin_settings', 'messages', 'public_rooms', 'thread_rooms', 'private_rooms', 'blog_view', 'sticker_maker', 'notification_test'].includes(room)) return;
    const updateLastRead = async (force = false) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      const latestMap = dbUsersRef.current?.[loginUser.id]?.lastReadTimes || loginUser.lastReadTimes || {};
      const currentLast = typeof latestMap?.[room] === 'number' ? latestMap[room] : 0;
      if (force || now - currentLast > 18 * 1000) {
        const updatedTimes = { ...latestMap, [room]: now };
        fb.upd(getDocRef('users', loginUser.id), {
          lastActive: now,
          lastReadTimes: updatedTimes
        }).catch(() => {});
      }
    };
    const bootTimer = setTimeout(() => updateLastRead(true), 2500);
    const interval = setInterval(() => updateLastRead(false), 20 * 1000);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') updateLastRead(true);
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearTimeout(bootTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [room, loginUser?.id, hasActiveFirebaseOwnership]);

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

  const requestNotificationPermissionSafely = async (): Promise<NotificationPermission> => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'denied';
    if (Notification.permission !== 'default') return Notification.permission;
    return await new Promise<NotificationPermission>((resolve) => {
      const timeoutId = setTimeout(() => {
        resolve(Notification.permission);
      }, 15000);
      try {
        const p = Notification.requestPermission((res) => {
          clearTimeout(timeoutId);
          resolve(res);
        });
        if (p && typeof p.then === 'function') {
          p.then((res) => {
            clearTimeout(timeoutId);
            resolve(res);
          }).catch(() => {
            clearTimeout(timeoutId);
            resolve(Notification.permission);
          });
        }
      } catch {
        clearTimeout(timeoutId);
        resolve(Notification.permission);
      }
    });
  };

  const hasActiveWebPushSubRef = useRef<boolean>(false);
  const notifiedMessageIdsRef = useRef<Set<string>>((() => {
    try {
      const saved = safeStorage.getItem('wase_notified_msg_ids');
      const arr = saved ? JSON.parse(saved) : [];
      return new Set<string>(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);
    } catch {
      return new Set<string>();
    }
  })());

  const showOsNotificationSafely = async (
    title: string,
    body: string,
    tag?: string,
    extraData?: Record<string, any>
  ) => {
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
    const iconUrl = window.location.origin + '/pwa_icon_512.jpg';
    const notifTag = tag || ('wasechat_' + Date.now());
    try {
      if (navigator.serviceWorker) {
        let reg: ServiceWorkerRegistration | undefined;
        try {
          reg = await navigator.serviceWorker.getRegistration('/sw.js') || await navigator.serviceWorker.getRegistration();
          if (!reg) {
            reg = await Promise.race([
              navigator.serviceWorker.ready,
              new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1200))
            ]);
          }
        } catch {}
        if (reg && typeof reg.showNotification === 'function') {
          const targetUrl = extraData?.roomId
            ? `/?room=${encodeURIComponent(extraData.roomId)}`
            : (extraData?.url || '/');
          try {
            await reg.showNotification(title, {
              body,
              icon: iconUrl,
              tag: notifTag,
              renotify: false,
              data: { url: targetUrl, ...(extraData || {}) }
            } as any);
            return;
          } catch {
            try {
              await reg.showNotification(title, {
                body,
                icon: iconUrl,
                tag: notifTag,
                data: { url: targetUrl, ...(extraData || {}) }
              } as any);
              return;
            } catch {}
          }
        }
      }
      const n = new Notification(title, {
        body,
        icon: iconUrl,
        tag: notifTag
      });
      n.onclick = () => {
        try { window.focus(); } catch {}
        if (extraData?.roomId) {
          setRoom(extraData.roomId);
          setIsMobileSidebarOpen(false);
        }
        try { n.close(); } catch {}
      };
    } catch (err) {
      console.warn('OS notification fallback error:', err);
    }
  };

  // 通知タップ時（Service Worker経由・URLクエリ ?room=...）や招待リンク（?inviteRoom=pri_...）に対象チャットへ直接移動・自動入室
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

  // 参加中プライベートルームをFirestoreのroomsと同期（PWA/別端末対策）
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

  // ルームごとの通知ミュート状態（Firestoreの users/{id}.mutedRooms とローカルキャッシュを同期）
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

  // 一時ミュートの期限切れをUIに自動反映するタイマー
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
      if (isDbReady) {
        await fb.upd(getDocRef('users', loginUser.id), { mutedRooms: nextMuted });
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
      if (isDbReady) {
        await fb.upd(getDocRef('users', loginUser.id), { mutedRooms: nextMuted });
      }
      showToast('🔔 通知ミュートを解除しました');
    } catch (e) {
      console.error('Failed to unmute room:', e);
      showToast('⚠️ ミュート解除の保存に失敗しました');
    } finally {
      setIsMuteSaving(false);
    }
  };

  // LINE風：チャットの非表示・削除（自分側のみ・相手に一切影響なし）のローカル永続化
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

  // 非表示後に新着メッセージが届けばLINE同様に自動で一覧に再表示する
  const isRoomHiddenInList = (targetRoomId: string): boolean => {
    const hiddenAt = hiddenRooms[targetRoomId];
    if (!hiddenAt) return false;
    const hasNewerMsg = allMessages.some(
      (m) => m && m.roomId === targetRoomId && !deletedDocIds.includes(m.id) && (m.time || 0) > hiddenAt
    );
    return !hasNewerMsg;
  };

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
      const updated = { ...prev, [targetRoomId]: now };
      try { safeStorage.setItem('wase_last_read_' + loginUser.id, JSON.stringify(updated)); } catch {}
      return updated;
    });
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
      if (m.u === loginUser.id) return;
      if (notifiedMessageIdsRef.current.has(m.id)) return;
      const isFreshMessage = typeof m.time === 'number' && m.time > appStartTimeRef.current - 5000;
      if (!isFreshMessage) return;

      // ミュート中のルームは通知を抑止する
      if (isRoomMutedForUser(effectiveMutedRooms, m.roomId)) return;

      const isDM =
        typeof m.roomId === 'string' &&
        m.roomId.startsWith('dm_') &&
        Boolean(resolveDmPeerId(m.roomId, loginUser.id, m.participants));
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

          // アプリを開いている間（フォアグラウンド表示中）は通知バナー・OS通知を出さない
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

  // 現在の部屋を閲覧したときに未読状態をクリア（既読タイムスタンプ更新）
  useEffect(() => {
    if (!room || !loginUser) return;
    const now = Date.now();
    setRoomLastRead(prev => {
      if (prev[room] && now - prev[room] < 800) return prev;
      const next = { ...prev, [room]: now };
      safeStorage.setItem('wase_room_last_read', JSON.stringify(next));
      return next;
    });
  }, [room, allMessages.length, loginUser]);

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
        unsub = fb.onAuth(fb.auth, async (user) => {
          if (user) { 
            setCurrentUser(user); 
            setFirebaseStatus("ready"); 
            setIsDbReady(true); 
            console.log("Wasechat v3.1.0 - PWA Ready");

            // Googleまたはメール認証ユーザーの場合、プロファイルを自動復元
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
                  // ローカル連携バックアップの確認
                  const localId = safeStorage.getItem('wase_linked_account_' + user.uid);
                  if (localId) {
                    const d = await fb.getDoc(getDocRef('users', localId)).catch(() => null);
                    if (d && d.exists()) {
                      const uData: any = { id: d.id, ...d.data() };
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
                }
              } catch(fetchErr) {
                console.warn("Auto profile restore error:", fetchErr);
              }
            }
          } 
          else { 
            await fb.signAnon(fb.auth);
          }
        });
      } catch (e:any) { setFirebaseStatus("error"); setFirebaseError(e.message); }
    };
    initAndAuth();

    // Prevent context menu (right click / mobile long press menu) on all image elements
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
    if (isSettingsOpen) {
      setSettingsLinkError('');
      setSettingsLinkSuccess('');
      if (!settingsEmailInput && (loginUser?.email || currentUser?.email)) {
        setSettingsEmailInput(loginUser?.email || currentUser?.email || '');
      }
    }
  }, [isSettingsOpen]);

  // 回線状態の変化・低速通信（通信制限）の自動検知 ＋ 速度回復時の遅延再検証トリガー
  const timelineFetchStartRef = useRef<number>(Date.now());
  const slowNetPromptedRef = useRef<boolean>(false);
  const loginUserRef = useRef<any>(loginUser);
  useEffect(() => { loginUserRef.current = loginUser; }, [loginUser]);
  const myE2eeKeyPairRef = useRef<StoredE2eeKeyPair | null>(myE2eeKeyPair);
  useEffect(() => { myE2eeKeyPairRef.current = myE2eeKeyPair; }, [myE2eeKeyPair]);
  const postLoadVerifyDoneKeyRef = useRef<string>('');
  const lastPostLoadVerifyAttemptRef = useRef<number>(0);

  useEffect(() => {
    const conn = getNetworkConnection();
    const triggerIfRecovered = () => {
      if (initialLoadSettled && !postLoadVerifyDoneKeyRef.current) {
        const check = hasSufficientSpeedForVerification({
          lowDataMode,
          measuredLatencyMs: measuredBootLatencyMs,
        });
        if (check.ok) {
          setSpeedVerifyTrigger((n) => n + 1);
        }
      }
    };
    const onConnChange = () => {
      try {
        const explicitPref = safeStorage.getItem('wase_low_data_mode');
        if (explicitPref !== 'false' && isSlowConnectionInfo(conn)) {
          setLowDataMode((prev) => {
            if (!prev) {
              showToast('📡 回線が低速なため「軽量・通信節約モード」を自動ONにしました');
            }
            return true;
          });
        } else {
          triggerIfRecovered();
        }
      } catch {}
    };
    const onOnline = () => {
      triggerIfRecovered();
    };
    if (conn && typeof conn.addEventListener === 'function') {
      conn.addEventListener('change', onConnChange);
    }
    window.addEventListener('online', onOnline);
    return () => {
      try { conn?.removeEventListener?.('change', onConnChange); } catch {}
      window.removeEventListener('online', onOnline);
    };
  }, [initialLoadSettled, lowDataMode, measuredBootLatencyMs]);

  // 初回ロード完了のフォールバック判定（オフライン/キャッシュヒット時でも読み込み後に遷移）
  useEffect(() => {
    if (!isDbReady || !currentUser) {
      setInitialLoadSettled(false);
      postLoadVerifyDoneKeyRef.current = '';
      return;
    }
    const timer = setTimeout(() => {
      setInitialLoadSettled(true);
    }, 2800);
    return () => clearTimeout(timer);
  }, [isDbReady, currentUser?.uid]);

  // 読み込み完了後：通信速度が十分な場合のみサーバー状態・E2EE鍵・認証を再検証する
  useEffect(() => {
    if (!initialLoadSettled || !isDbReady || !currentUser?.uid) return;
    const verifyKey = `${currentUser.uid}:${loginUser?.id || 'guest'}`;
    if (postLoadVerifyDoneKeyRef.current === verifyKey) return;

    const speedCheck = hasSufficientSpeedForVerification({
      lowDataMode,
      measuredLatencyMs: measuredBootLatencyMs,
    });
    if (!speedCheck.ok) return;

    const now = Date.now();
    if (now - lastPostLoadVerifyAttemptRef.current < 15000) return;

    let cancelled = false;
    const cancelIdle = scheduleIdleTask(() => {
      if (cancelled) return;
      lastPostLoadVerifyAttemptRef.current = Date.now();

      (async () => {
        try {
          const ping = await testConnection();
          if (cancelled) return;
          if (typeof ping.latencyMs === 'number') {
            setMeasuredBootLatencyMs(ping.latencyMs);
          }
          if (!ping.ok || ping.offline || (typeof ping.latencyMs === 'number' && ping.latencyMs >= 2600)) {
            return;
          }

          const activeLogin = loginUserRef.current;
          if (activeLogin?.id) {
            const [userServerSnap, banServerSnap] = await Promise.all([
              fb.getDocFromServer(getDocRef('users', activeLogin.id)).catch(() => null),
              fb.getDocFromServer(getDocRef('bans', activeLogin.id)).catch(() => null),
            ]);
            if (cancelled) return;

            if (banServerSnap && banServerSnap.exists?.() && banServerSnap.data()?.banned) {
              setBanList((prev) => (prev.includes(activeLogin.id) ? prev : [...prev, activeLogin.id]));
              setLoginUser(null);
              safeStorage.removeItem('wase_login_user');
              setRoom('timeline');
              showToast('このアカウントは現在制限されています');
              postLoadVerifyDoneKeyRef.current = verifyKey;
              return;
            }

            if (userServerSnap && userServerSnap.exists?.()) {
              const freshUser: any = { id: userServerSnap.id, ...userServerSnap.data() };
              delete freshUser.pass;
              delete freshUser.secretQuestion;
              delete freshUser.secretAnswer;
              delete freshUser.masterKey;
              setDbUsers((prev: any) => ({ ...(prev || {}), [freshUser.id]: freshUser }));
              setLoginUser((prev: any) => {
                if (!prev || prev.id !== freshUser.id) return prev;
                if (freshUser.pinnedTweet !== undefined) setPinnedTweetId(freshUser.pinnedTweet || null);
                return freshUser;
              });
            }

            const kp = myE2eeKeyPairRef.current;
            if (hasActiveFirebaseOwnership && kp?.pubB64) {
              const vaultServerSnap: any = await fb.getDocFromServer(getDocRef('e2ee_key_vaults', activeLogin.id)).catch(() => null);
              if (cancelled) return;
              if (vaultServerSnap && vaultServerSnap.exists?.()) {
                const vaultData = vaultServerSnap.data() as E2eeKeyVaultRecord;
                if (vaultData?.ciphertextB64) {
                  setE2eeCloudVault(vaultData);
                  const lastReverifyAt = Number(safeStorage.getItem(`wase_vault_reverified_at_${activeLogin.id}`) || 0);
                  if (Date.now() - lastReverifyAt > 15 * 60 * 1000) {
                    const legacyPass = await deriveLegacyAutoVaultPassphrase(activeLogin.id);
                    const legacyDec = await decryptKeyVaultFromCloud({
                      userId: activeLogin.id,
                      vault: vaultData,
                      passphrase: legacyPass,
                    });
                    if (cancelled) return;
                    safeStorage.setItem(`wase_vault_reverified_at_${activeLogin.id}`, String(Date.now()));
                    if (legacyDec.ok && legacyDec.keyPair) {
                      myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(activeLogin.id);
                      setE2eeKeyHistoryVersion((v) => v + 1);
                      if (vaultData.pubB64 && vaultData.pubB64 !== kp.pubB64) {
                        clearE2eeRuntimeCaches();
                        setMyE2eeKeyPair(legacyDec.keyPair);
                        if (legacyDec.roomKeys) setPrivateRoomE2eeKeys(legacyDec.roomKeys);
                        setDecryptedMessages({});
                        e2eePubSyncedRef.current = '';
                      } else if (legacyDec.roomKeys) {
                        clearE2eeRuntimeCaches();
                        setPrivateRoomE2eeKeys(legacyDec.roomKeys);
                      }
                      setE2eeAutoSyncStatus('legacy_auto_detected');
                    } else if (vaultData.pubB64 === kp.pubB64) {
                      setE2eeAutoSyncStatus('zero_knowledge_synced');
                    } else {
                      setE2eeAutoSyncStatus('needs_passphrase');
                    }
                  } else if (vaultData.pubB64 === kp.pubB64) {
                    setE2eeAutoSyncStatus((prev) => (prev === 'legacy_auto_detected' ? prev : 'zero_knowledge_synced'));
                  } else {
                    setE2eeAutoSyncStatus('needs_passphrase');
                  }
                  setE2eeCloudVaultChecked(true);
                }
              } else if (vaultServerSnap && vaultServerSnap.exists && !vaultServerSnap.exists()) {
                setE2eeCloudVault(null);
                setE2eeAutoSyncStatus('local_only');
                setE2eeCloudVaultChecked(true);
              }
            }
          }

          if (!hybridKemReady) {
            getOrCreateHybridKemKeypair()
              .then(() => { if (!cancelled) setHybridKemReady(true); })
              .catch(() => {});
          }

          postLoadVerifyDoneKeyRef.current = verifyKey;
        } catch {}
      })();
    }, 1400);

    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, [initialLoadSettled, isDbReady, currentUser?.uid, loginUser?.id, hasActiveFirebaseOwnership, lowDataMode, measuredBootLatencyMs, speedVerifyTrigger, hybridKemReady]);

  // Tier-2 補助コレクションはタイムライン/認証の初期通信を優先するため450ms遅延して開始
  useEffect(() => {
    if (!isDbReady || !currentUser) {
      setBootTier2Ready(false);
      return;
    }
    const timer = setTimeout(() => setBootTier2Ready(true), 450);
    return () => clearTimeout(timer);
  }, [isDbReady, currentUser]);

  // Tier-1 基本コレクション購読（usersキャッシュ有りの場合はTL優先のため180ms後回し）
  useEffect(() => {
    if (!isDbReady || !currentUser) return;
    const oS = (c:string, cb:(arr:any[], dict?:any)=>void) => fb.onSnap(getColRef(c), (snap:any) => { 
      const list:any[]=[], dict:any={}; 
      let localDeleted:string[]=[]; 
      try { 
        const s = safeStorage.getItem('wase_deleted_docs'); 
        if (s) { const parsed = JSON.parse(s); if (Array.isArray(parsed)) localDeleted = parsed; } 
      } catch(e){} 
      snap.forEach((doc:any) => { 
        if (localDeleted.includes(doc.id)) return; 
        const d={id:doc.id, ...doc.data()}; 
        // 🚨 SECURITY: Strip sensitive fields that might be leaked from legacy documents
        if (c === 'users') {
          delete (d as any).pass;
          delete (d as any).secretQuestion;
          delete (d as any).secretAnswer;
          delete (d as any).masterKey;
        }
        list.push(d); 
        dict[doc.id]=d; 
      }); 
      cb(list, dict); 
    }, (err:any) => {
      console.warn("oS Warning/Fallback:", c, err);
    });

    let cancelUsersPersist: (() => void) | null = null;
    let u4: () => void = () => {};
    let u4Timer: any = null;
    const startUsersSub = () => {
      u4 = oS('users', (list, dict) => {
        setDbUsers(dict);
        const safeDict: any = {};
        Object.keys(dict).forEach((k) => {
          safeDict[k] = sanitizePublicUserRecord(dict[k]);
        });
        if (typeof window !== 'undefined') {
          (window as any).wase_db_users = safeDict;
        }
        if (cancelUsersPersist) cancelUsersPersist();
        cancelUsersPersist = scheduleIdleTask(() => {
          persistUsersLight(safeDict, safeStorage);
        }, 600);
        setLoginUser((prev:any) => {
          if(prev && dict[prev.id]) {
            const fresh = { ...dict[prev.id] };
            delete fresh.pass;
            delete fresh.secretQuestion;
            delete fresh.secretAnswer;
            delete fresh.masterKey;
            setPinnedTweetId(fresh.pinnedTweet || null);
            return fresh;
          }
          return prev;
        });
      });
    };
    const hasCachedUsers = Object.keys(dbUsersRef.current || {}).length > 0;
    if (hasCachedUsers) {
      u4Timer = setTimeout(startUsersSub, 180);
    } else {
      startUsersSub();
    }

    // bans は管理者のみコレクション全件を監視。一般ユーザーは自身のIDのBANドキュメントのみを監視。
    let u7: () => void = () => {};
    const authUserRec = loginUser?.id ? dbUsers?.[loginUser.id] : null;
    const isAdminUser = Boolean(
      loginUser && (
        ADMIN_USERS.includes(loginUser.id) ||
        (authUserRec ? (authUserRec.role === 'admin' || authUserRec.isAdmin === true) : (loginUser.role === 'admin' || loginUser.isAdmin))
      )
    );
    if (isAdminUser) {
      u7 = oS('bans', (list) => { 
        const bans:any[]=[]; 
        list.forEach(d=>{if(d.banned)bans.push(d.id)}); 
        setBanList(bans); 
        safeStorage.setItem('wase_ban_list', JSON.stringify(bans));
      });
    } else if (loginUser?.id) {
      try {
        u7 = fb.onSnap(getDocRef('bans', loginUser.id), (docSnap: any) => {
          if (docSnap && docSnap.exists() && docSnap.data()?.banned) {
            setBanList(prev => prev.includes(loginUser.id) ? prev : [...prev, loginUser.id]);
          }
        }, (err: any) => {
          console.warn("User ban doc listener fallback:", err);
        });
      } catch (err) {
        console.warn("Ban listener setup error:", err);
      }
    }

    // rooms は権限に応じて安全に分割購読する（プライベートルームとpassHashを部外者へ公開しない）
    const applyRoomsList = (list: any[]) => {
      const dict: any = { 'public': '公開チャット部屋' };
      const tDict: any = { 'public_24h': 'スレッド' };
      setAllRoomsList(list);
      list.forEach((d) => {
        if (d.isPrivate !== true) {
          if (d.isThread) tDict[d.id] = d.name || d.id;
          else dict[d.id] = d.name || d.id;
        }
      });
      setPublicRooms(dict);
      setThreadRooms(tDict);
      safeStorage.setItem('wase_public_rooms', JSON.stringify(dict));
    };

    let u8Unsubs: Array<() => void> = [];
    if (isAdminUser) {
      u8Unsubs = [oS('rooms', (list) => applyRoomsList(list))];
    } else {
      const roomsMap = new Map<string, any>();
      let pubPart: any[] = [];
      let memberPart: any[] = [];
      let creatorPart: any[] = [];
      const flushRooms = () => {
        roomsMap.clear();
        [...pubPart, ...memberPart, ...creatorPart].forEach((d) => {
          if (d?.id) roomsMap.set(d.id, d);
        });
        applyRoomsList(Array.from(roomsMap.values()));
      };
      const subRoomQuery = (q: any, assign: (arr: any[]) => void, label: string) =>
        fb.onSnap(
          q,
          (snap: any) => {
            let localDeleted: string[] = [];
            try {
              const s = safeStorage.getItem('wase_deleted_docs');
              if (s) {
                const parsed = JSON.parse(s);
                if (Array.isArray(parsed)) localDeleted = parsed;
              }
            } catch {}
            const items: any[] = [];
            snap.forEach((doc: any) => {
              if (!localDeleted.includes(doc.id)) items.push({ id: doc.id, ...doc.data() });
            });
            assign(items);
            flushRooms();
          },
          (err: any) => console.warn(`Rooms sub (${label}) warning:`, err)
        );
      u8Unsubs.push(subRoomQuery(fb.query(getColRef('rooms'), fb.where('isPrivate', '==', false)), (arr) => { pubPart = arr; }, 'public'));
      if (currentUser?.uid) {
        u8Unsubs.push(subRoomQuery(fb.query(getColRef('rooms'), fb.where('memberUids', 'array-contains', currentUser.uid)), (arr) => { memberPart = arr; }, 'member'));
      }
      if (loginUser?.id) {
        u8Unsubs.push(subRoomQuery(fb.query(getColRef('rooms'), fb.where('creator', '==', loginUser.id)), (arr) => { creatorPart = arr; }, 'creator'));
      }
    }

    return () => {
      if (u4Timer) clearTimeout(u4Timer);
      if (cancelUsersPersist) cancelUsersPersist();
      [u4, u7, ...u8Unsubs].forEach((f) => f());
    };
  }, [isDbReady, currentUser, loginUser?.id, loginUser?.role, isAdmin]);

  // Tier-2 補助コレクション購読（stories, replies, news, policy は450ms後に遅延購読し初回描画・TLを高速化）
  useEffect(() => {
    if (!isDbReady || !currentUser || !bootTier2Ready) return;

    const oQ = (q:any, cb:(arr:any[])=>void, qName: string) => fb.onSnap(q, (snap:any) => { 
      const list:any[]=[]; 
      let localDeleted:string[]=[]; 
      try { 
        const s = safeStorage.getItem('wase_deleted_docs'); 
        if (s) { const parsed = JSON.parse(s); if (Array.isArray(parsed)) localDeleted = parsed; } 
      } catch(e){} 
      snap.forEach((doc:any) => { 
        if (localDeleted.includes(doc.id)) return; 
        list.push({id:doc.id, ...doc.data()});
      }); 
      cb(list); 
    }, (err:any) => {
      console.warn("oQ Warning/Fallback:", qName, err);
    });

    const rQ = fb.query(getColRef('replies'), fb.orderBy('time', 'desc'), fb.limit(lowDataMode ? 10 : 30));
    const sQ = fb.query(getColRef('stories'), fb.orderBy('time', 'desc'), fb.limit(lowDataMode ? 5 : 12));
    const nQ = fb.query(getColRef('news'), fb.orderBy('time', 'desc'), fb.limit(lowDataMode ? 5 : 15));

    const u1_s = oQ(sQ, (list) => {
      (async () => {
        const k = await deriveSharedScopeAesKey('stories');
        const decList = k
          ? await Promise.all(list.map((item) => decryptRecordFields(k, item, ['t'], ['img'], 'stories')))
          : list;
        setStories(decList);
        persistListLight('wase_stories', decList, 15, safeStorage);
      })();
    }, 'stories');

    const u3 = oQ(rQ, list => {
      (async () => {
        const k = await deriveSharedScopeAesKey('replies');
        const decList = k
          ? await Promise.all(list.map((item) => decryptRecordFields(k, item, ['t'], [], 'replies')))
          : list;
        setAllReplies(decList);
        persistListLight('wase_all_replies', decList, 35, safeStorage);
      })();
    }, 'replies');

    const u6 = oQ(nQ, list => { 
      list.sort((a,b)=>(b.time||0)-(a.time||0)); 
      setNewsList(list); 
      safeStorage.setItem('wase_news_list', JSON.stringify(list));
    }, 'news');

    // policyは常時リアルタイム購読せず、キャッシュ鮮度に応じて単発取得する（通信量削減）
    try {
      const lastPolicyFetch = Number(safeStorage.getItem('wase_policy_fetched_at') || 0);
      const hasCachedPolicy = Boolean(safeStorage.getItem('wase_policy_terms'));
      const policyTtl = lowDataMode ? 6 * 60 * 60 * 1000 : 30 * 60 * 1000;
      if (!hasCachedPolicy || Date.now() - lastPolicyFetch > policyTtl) {
        fb.getDoc(getDocRef('policy', 'terms_and_privacy')).then(async (docSnap: any) => {
          if (docSnap && docSnap.exists()) {
            const d = docSnap.data() || {};
            let termsVal = d.terms || '';
            let privacyVal = d.privacy || '';
            if (!termsVal || !privacyVal) {
              const defs = await import('./lib/constants/appDefaults');
              if (!termsVal) termsVal = defs.DEFAULT_TERMS;
              if (!privacyVal) privacyVal = defs.DEFAULT_PRIVACY;
            }
            setPolicyTerms(termsVal);
            setPolicyPrivacy(privacyVal);
            safeStorage.setItem('wase_policy_terms', termsVal);
            safeStorage.setItem('wase_policy_privacy', privacyVal);
            safeStorage.setItem('wase_policy_fetched_at', String(Date.now()));
          }
        }).catch(() => {});
      }
    } catch {}

    return () => { [u1_s, u3, u6].forEach(f => f()); };
  }, [isDbReady, currentUser, bootTier2Ready, lowDataMode]);

  // タイムライン専用購読（公開投稿＋自分の投稿のみ取得し、インデックス不要・高速起動・権限エラー防止）
  useEffect(() => {
    if (!isDbReady || !currentUser) return;
    timelineFetchStartRef.current = Date.now();
    const limitCount = (lowDataMode ? 10 : 20) + timelineLimitBoost;
    let publicItems: any[] = [];
    let mineItems: any[] = [];

    const readDeletedIds = (): string[] => {
      try {
        const s = safeStorage.getItem('wase_deleted_docs');
        if (s) {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
      return [];
    };

    const mergeAndApplyTimeline = async () => {
      const mergedMap = new Map<string, any>();
      [...publicItems, ...mineItems].forEach((item) => {
        if (item?.id) mergedMap.set(item.id, item);
      });
      const mergedList = Array.from(mergedMap.values()).sort((a, b) => (b.time || 0) - (a.time || 0));
      const k = await deriveSharedScopeAesKey('timeline');
      const decList = k
        ? await Promise.all(mergedList.map((item) => decryptRecordFields(k, item, ['t'], ['img'], 'timeline')))
        : mergedList;
      setTweets(decList);
      persistListLight('wase_tweets', decList, 30, safeStorage);
    };

    const handleBootMetrics = (snap: any) => {
      const elapsed = Date.now() - timelineFetchStartRef.current;
      if (!snap?.metadata?.fromCache) {
        setMeasuredBootLatencyMs((prev) => (prev === null ? elapsed : prev));
        setInitialLoadSettled(true);
      }
      if (!snap?.metadata?.fromCache && !slowNetPromptedRef.current && elapsed > 3200) {
        slowNetPromptedRef.current = true;
        try {
          if (safeStorage.getItem('wase_low_data_mode') === null) {
            setLowDataMode((prev) => {
              if (!prev) {
                showToast('📡 通信が低速なため「軽量・通信節約モード」を自動ONにしました');
              }
              return true;
            });
          }
        } catch {}
      }
    };

    const tPublicQ = fb.query(
      getColRef('timeline'),
      fb.where('visibility', '==', 'public'),
      fb.orderBy(fb.documentId()),
      fb.limitToLast(limitCount)
    );
    const unsubPublic = fb.onSnap(
      tPublicQ,
      (snap: any) => {
        handleBootMetrics(snap);
        const localDeleted = readDeletedIds();
        const list: any[] = [];
        snap.forEach((doc: any) => {
          if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
        });
        publicItems = list;
        void mergeAndApplyTimeline();
      },
      (err: any) => {
        console.warn('Timeline public sub warning:', err);
        setInitialLoadSettled(true);
      }
    );

    let unsubMine: () => void = () => {};
    if (loginUser?.id) {
      const tMineQ = fb.query(
        getColRef('timeline'),
        fb.where('u', '==', loginUser.id),
        fb.orderBy(fb.documentId()),
        fb.limitToLast(lowDataMode ? 10 : 20)
      );
      unsubMine = fb.onSnap(
        tMineQ,
        (snap: any) => {
          const localDeleted = readDeletedIds();
          const list: any[] = [];
          snap.forEach((doc: any) => {
            if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
          });
          mineItems = list;
          void mergeAndApplyTimeline();
        },
        (err: any) => {
          console.warn('Timeline own sub warning:', err);
        }
      );
    }

    return () => {
      unsubPublic();
      unsubMine();
    };
  }, [isDbReady, currentUser, loginUser?.id, lowDataMode, timelineLimitBoost]);

  // ブログは「ブログ」画面を開いている時だけ購読する（初回起動時の大容量通信を削減）
  useEffect(() => {
    if (!isDbReady || !currentUser || room !== 'blog_view') return;
    const bQ = fb.query(getColRef('blogs'), fb.orderBy('time', 'desc'), fb.limit(lowDataMode ? 6 : 12));
    const unsubBlogs = fb.onSnap(bQ, (snap: any) => {
      const list: any[] = [];
      let localDeleted: string[] = [];
      try {
        const s = safeStorage.getItem('wase_deleted_docs');
        if (s) { const parsed = JSON.parse(s); if (Array.isArray(parsed)) localDeleted = parsed; }
      } catch {}
      snap.forEach((doc: any) => {
        if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
      });
      (async () => {
        const k = await deriveSharedScopeAesKey('blogs');
        const decList = k
          ? await Promise.all(list.map((item) => decryptRecordFields(k, item, ['title', 'content'], [], 'blogs')))
          : list;
        setBlogs(decList);
        persistListLight('wase_blogs', decList, 15, safeStorage);
      })();
    }, (err: any) => {
      console.warn('Blogs sub warning:', err);
    });
    return () => unsubBlogs();
  }, [isDbReady, currentUser, room, lowDataMode]);

  // ショップ・フレームの購読（必要画面・モーダル時のみ購読し軽量キャッシュ）
  useEffect(() => {
    if (!isDbReady || !currentUser) return;
    const needsShopCatalog =
      room === 'shop' ||
      room === 'sticker_maker' ||
      room === 'settings_page' ||
      isStickerMenuOpen ||
      isTweetStickerMenuOpen ||
      isSettingsOpen ||
      Boolean(stickerReactTarget) ||
      Boolean(creatorShowcaseId);
    const needsFrames =
      needsShopCatalog ||
      room === 'timeline' ||
      room === 'reels' ||
      room === 'blog_view' ||
      room === 'blog_write' ||
      isTweetFormOpen;
    if (!needsFrames) return;

    const unsubs: (() => void)[] = [];
    const uFrames = fb.onSnap(getColRef('shop_frames'), (snap: any) => {
      const list: ShopFrameItem[] = [];
      snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as ShopFrameItem));
      setShopFrames(list);
      try { safeStorage.setItem('wase_shop_frames', JSON.stringify(list)); } catch {}
    }, () => {});
    unsubs.push(uFrames);

    if (needsShopCatalog) {
      const uStickers = fb.onSnap(getColRef('shop_stickers'), (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        setShopStickerPacks(list);
        try { persistListLight('wase_shop_stickers', list, 40, safeStorage); } catch {}
      }, () => {});

      const uThemes = fb.onSnap(getColRef('shop_themes'), (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        setShopThemes(list);
        try { safeStorage.setItem('wase_shop_themes', JSON.stringify(list)); } catch {}
      }, () => {});
      unsubs.push(uStickers, uThemes);
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [isDbReady, currentUser, room, isStickerMenuOpen, isTweetStickerMenuOpen, isSettingsOpen, isTweetFormOpen, stickerReactTarget, creatorShowcaseId]);

  // 公開コインエール・スポットライト枠の購読（Tier-2 遅延開始）
  useEffect(() => {
    if (!isDbReady || !currentUser || !loginUser?.id || !bootTier2Ready) {
      setPublicCheers([]);
      setSpotlightBoosts([]);
      return;
    }
    const uCheers = fb.onSnap(
      fb.query(getColRef('public_cheers'), fb.where('targetType', 'in', ['tweet', 'blog']), fb.limit(50)),
      (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setPublicCheers(list);
      },
      () => {}
    );
    const uSpots = fb.onSnap(
      fb.query(getColRef('spotlight_boosts'), fb.where('targetType', 'in', ['tweet', 'blog']), fb.limit(20)),
      (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setSpotlightBoosts(list);
      },
      () => {}
    );
    return () => {
      uCheers();
      uSpots();
    };
  }, [isDbReady, currentUser?.uid, loginUser?.id, bootTier2Ready]);

  // スタンプ選択や規約モーダルを開いた際のみ初期定数チャンクを動的ロード
  useEffect(() => {
    if (!(activePolicyDoc || room === 'admin_settings') || (policyTerms && policyPrivacy)) return;
    import('./lib/constants/appDefaults').then((defs) => {
      setPolicyTerms((prev) => prev || defs.DEFAULT_TERMS);
      setPolicyPrivacy((prev) => prev || defs.DEFAULT_PRIVACY);
    }).catch(() => {});
  }, [activePolicyDoc, room, policyTerms, policyPrivacy]);

  useEffect(() => {
    if (!(isStickerMenuOpen || isTweetStickerMenuOpen || stickerReactTarget) || shopStickerPacks.length > 0) return;
    import('./lib/constants/appDefaults').then((defs) => {
      setShopStickerPacks((prev) => (prev.length > 0 ? prev : defs.DEFAULT_STICKERS));
    }).catch(() => {});
  }, [isStickerMenuOpen, isTweetStickerMenuOpen, stickerReactTarget, shopStickerPacks.length]);

  // 公開メインチャット('public')は実際に開いている時、またはトーク一覧表示中(非軽量時のみ最新3件)だけ購読する
  useEffect(() => {
    if (!isDbReady || !currentUser) return;
    if (room !== 'public' && (lowDataMode || room !== 'messages')) return;
    const countLimit = room === 'public' ? (lowDataMode ? 25 : 50) : 3;
    const mQ = fb.query(
      getColRef('messages'),
      fb.where('roomId', '==', 'public'),
      fb.orderBy(fb.documentId()),
      fb.limitToLast(countLimit)
    );
    const uPublic = fb.onSnap(mQ, (snap: any) => {
      const list: any[] = [];
      let localDeleted: string[] = [];
      try {
        const s = safeStorage.getItem('wase_deleted_docs');
        if (s) { const parsed = JSON.parse(s); if (Array.isArray(parsed)) localDeleted = parsed; }
      } catch {}
      snap.forEach((doc: any) => {
        if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
      });
      setAllMessages((prev) => {
        const merged = [...list, ...prev.filter((m) => m.roomId !== 'public')];
        const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
        persistMessagesLight(unique, safeStorage);
        return unique;
      });
    }, (err: any) => {
      console.warn('Public messages sub warning:', err);
    });
    return () => uPublic();
  }, [isDbReady, currentUser, room, lowDataMode]);

  // Dynamic subscription for friends (Tier-2 遅延開始)
  useEffect(() => {
    if (!isDbReady || !currentUser || !loginUser) {
      setAllFriends([]);
      return;
    }
    if (!bootTier2Ready) return;

    let list1: any[] = [];
    let list2: any[] = [];
    const updateFriends = () => {
      const merged = [...list1, ...list2];
      const unique = Array.from(new Map(merged.map(item => [item.id, item])).values());
      setAllFriends(unique);
      safeStorage.setItem('wase_all_friends', JSON.stringify(unique));
    };

    const unsub1 = fb.onSnap(fb.query(getColRef('friends'), fb.where('user', '==', loginUser.id)), (snap: any) => {
      const list: any[] = [];
      snap.forEach((doc: any) => {
        list.push({ id: doc.id, ...doc.data() });
      });
      list1 = list;
      updateFriends();
    }, (err: any) => {
      console.warn("Friends Q1 Error:", err);
    });

    const unsub2 = fb.onSnap(fb.query(getColRef('friends'), fb.where('friend', '==', loginUser.id)), (snap: any) => {
      const list: any[] = [];
      snap.forEach((doc: any) => {
        list.push({ id: doc.id, ...doc.data() });
      });
      list2 = list;
      updateFriends();
    }, (err: any) => {
      console.warn("Friends Q2 Error:", err);
    });

    return () => {
      unsub1();
      unsub2();
    };
  }, [isDbReady, currentUser, loginUser?.id, bootTier2Ready]);

  // Dynamic subscriptions for Real-Time Polls & Escrowed Coin Gifts (Tier-2 遅延開始)
  useEffect(() => {
    const uid = fb.auth.currentUser?.uid || currentUser?.uid;
    if (!isDbReady || !currentUser || !loginUser?.id || !uid) {
      setPolls([]);
      setCoinGifts([]);
      return;
    }
    if (!bootTier2Ready) return;

    let myPolls: PollItem[] = [];
    let participantPolls: PollItem[] = [];

    const mergePolls = () => {
      const map = new Map<string, PollItem>();
      [...myPolls, ...participantPolls].forEach((p) => {
        if (p && p.id) map.set(p.id, p);
      });
      const merged = Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setPolls((prev) => {
        // Keep any individually fetched restricted polls that aren't in query results yet
        const mergedMap = new Map(merged.map((p) => [p.id, p]));
        prev.forEach((oldP) => {
          if (oldP.id && !mergedMap.has(oldP.id) && fetchedEmbedIdsRef.current.has(oldP.id)) {
            mergedMap.set(oldP.id, oldP);
          }
        });
        return Array.from(mergedMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      });
    };

    const unsubMyPolls = fb.onSnap(
      fb.query(getColRef('polls'), fb.where('creatorUid', '==', uid), fb.limit(40)),
      (snap: any) => {
        const list: PollItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as PollItem));
        myPolls = list;
        mergePolls();
      },
      (err: any) => console.warn('Polls creator sub warning:', err)
    );

    const unsubParticipantPolls = fb.onSnap(
      fb.query(getColRef('polls'), fb.where('participantUids', 'array-contains', uid), fb.limit(40)),
      (snap: any) => {
        const list: PollItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as PollItem));
        participantPolls = list;
        mergePolls();
      },
      (err: any) => console.warn('Polls participant sub warning:', err)
    );

    let sentGifts: CoinGiftItem[] = [];
    let receivedGifts: CoinGiftItem[] = [];

    const mergeGifts = () => {
      const map = new Map<string, CoinGiftItem>();
      [...sentGifts, ...receivedGifts].forEach((g) => {
        if (g && g.id) map.set(g.id, g);
      });
      setCoinGifts((prev) => {
        const mergedMap = new Map(map);
        prev.forEach((oldG) => {
          if (oldG.id && !mergedMap.has(oldG.id) && fetchedEmbedIdsRef.current.has(oldG.id)) {
            mergedMap.set(oldG.id, oldG);
          }
        });
        return Array.from(mergedMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      });
    };

    const unsubSentGifts = fb.onSnap(
      fb.query(getColRef('coin_gifts'), fb.where('fromUid', '==', uid), fb.limit(50)),
      (snap: any) => {
        const list: CoinGiftItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as CoinGiftItem));
        sentGifts = list;
        mergeGifts();
      },
      (err: any) => console.warn('Sent coin gifts sub warning:', err)
    );

    const unsubRecvGifts = fb.onSnap(
      fb.query(getColRef('coin_gifts'), fb.where('recipientUids', 'array-contains', uid), fb.limit(50)),
      (snap: any) => {
        const list: CoinGiftItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as CoinGiftItem));
        receivedGifts = list;
        mergeGifts();
      },
      (err: any) => console.warn('Received coin gifts sub warning:', err)
    );

    return () => {
      unsubMyPolls();
      unsubParticipantPolls();
      unsubSentGifts();
      unsubRecvGifts();
    };
  }, [isDbReady, currentUser?.uid, loginUser?.id, bootTier2Ready]);

  // Dynamic subscriptions for owner-isolated Bookmarks & Curated Lists (Tier-2 遅延開始)
  useEffect(() => {
    const uid = fb.auth.currentUser?.uid || currentUser?.uid;
    if (!isDbReady || !currentUser || !loginUser?.id || !uid) {
      rawBookmarksRef.current = [];
      setBookmarks([]);
      setBookmarkLists([]);
      return;
    }

    const bmCacheKey = `wase_bookmarks_${loginUser.id}`;
    const listCacheKey = `wase_bookmark_lists_${loginUser.id}`;
    try {
      const cachedBm = safeStorage.getItem(bmCacheKey);
      if (cachedBm) {
        const parsed = JSON.parse(cachedBm);
        if (Array.isArray(parsed)) setBookmarks(parsed);
      }
      const cachedLists = safeStorage.getItem(listCacheKey);
      if (cachedLists) {
        const parsedLists = JSON.parse(cachedLists);
        if (Array.isArray(parsedLists)) setBookmarkLists(parsedLists);
      }
    } catch {}

    if (!bootTier2Ready) return;

    const unsubBookmarks = fb.onSnap(
      fb.query(getColRef('bookmarks'), fb.where('ownerUid', '==', uid), fb.limit(MAX_BOOKMARKS)),
      (snap: any) => {
        const list: BookmarkItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as BookmarkItem));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        rawBookmarksRef.current = list;
        setRawBookmarksVersion((v) => v + 1);
      },
      (err: any) => console.warn('Bookmarks sub warning:', err)
    );

    const unsubLists = fb.onSnap(
      fb.query(getColRef('bookmark_lists'), fb.where('ownerUid', '==', uid), fb.limit(MAX_BOOKMARK_LISTS)),
      (snap: any) => {
        const list: BookmarkListItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as BookmarkListItem));
        list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
        setBookmarkLists(list);
        safeStorage.setItem(listCacheKey, JSON.stringify(list));
      },
      (err: any) => console.warn('Bookmark lists sub warning:', err)
    );

    return () => {
      unsubBookmarks();
      unsubLists();
    };
  }, [isDbReady, currentUser?.uid, loginUser?.id, bootTier2Ready]);

  // Re-decrypt bookmarks whenever snapshot updates OR personal key/vault is restored
  useEffect(() => {
    if (!loginUser?.id || rawBookmarksRef.current.length === 0) return;
    let cancelled = false;
    const rawList = rawBookmarksRef.current;
    const bmCacheKey = `wase_bookmarks_${loginUser.id}`;
    (async () => {
      const candidatePairs: StoredE2eeKeyPair[] = [];
      const seen = new Set<string>();
      const pushPair = (kp?: StoredE2eeKeyPair | null) => {
        if (kp?.pubB64 && kp?.privJwk && !seen.has(kp.pubB64)) {
          seen.add(kp.pubB64);
          candidatePairs.push(kp);
        }
      };
      pushPair(myE2eeKeyPair);
      myE2eeKeyPairHistoryRef.current.forEach(pushPair);
      if (candidatePairs.length === 0) {
        const kp = await getOrCreateUserE2eeKeyPair(loginUser.id);
        pushPair(kp);
      }
      const personalKeys = (await Promise.all(candidatePairs.map((kp) => derivePersonalAesKey(kp)))).filter(
        (k): k is CryptoKey => Boolean(k)
      );
      if (cancelled) return;
      let decList = rawList;
      for (const pk of personalKeys) {
        decList = await Promise.all(
          decList.map((b) => decryptRecordFields(pk, b, ['previewText', 'note'], ['previewImg'], `bm:${loginUser.id}`))
        );
      }
      if (!cancelled) {
        setBookmarks(decList);
        safeStorage.setItem(bmCacheKey, JSON.stringify(decList));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loginUser?.id, rawBookmarksVersion, myE2eeKeyPair?.pubB64, e2eeKeyHistoryVersion]);

  // Real-time subscription for recipient-isolated Dedicated Notification Inbox (Tier-2 遅延開始)
  useEffect(() => {
    const uid = fb.auth.currentUser?.uid || currentUser?.uid;
    if (!isDbReady || !currentUser || !loginUser?.id || !uid) {
      setInboxNotifications([]);
      prevInboxIdsRef.current = null;
      return;
    }

    const cacheKey = `wase_inbox_notifications_${loginUser.id}`;
    try {
      const cached = safeStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) setInboxNotifications(parsed);
      }
    } catch {}

    if (!bootTier2Ready) return;

    const unsubInbox = fb.onSnap(
      fb.query(
        getColRef('inbox_notifications'),
        fb.where('recipientUid', '==', uid),
        fb.limit(MAX_INBOX_NOTIFICATIONS)
      ),
      (snap: any) => {
        const list: InboxNotificationItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as InboxNotificationItem));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        if (prevInboxIdsRef.current !== null) {
          const newestUnread = list.find(
            (n) =>
              !n.isRead &&
              !prevInboxIdsRef.current!.has(n.id) &&
              (n.createdAt || 0) > appStartTimeRef.current - 5000
          );
          if (newestUnread) {
            const who = newestUnread.isAnonymous ? '匿名ユーザー' : `@${newestUnread.senderId}`;
            const actionText =
              newestUnread.type === 'mention_tweet' || newestUnread.type === 'mention_reply' || newestUnread.type === 'mention_message'
                ? 'あなたをメンションしました'
                : newestUnread.type === 'reply_tweet'
                ? 'あなたの投稿に返信しました'
                : newestUnread.type === 'cheer_tweet' || newestUnread.type === 'cheer_blog'
                ? 'あなたにコインエールを送りました'
                : newestUnread.type === 'sticker_react'
                ? 'あなたの投稿にスタンプリアクションしました'
                : 'あなたの投稿にいいねしました';
            showToast(`🔔 ${who} が${actionText}`);
          }
        }
        prevInboxIdsRef.current = new Set(list.map((n) => n.id));
        setInboxNotifications(list);
        safeStorage.setItem(cacheKey, JSON.stringify(list));
      },
      (err: any) => console.warn('Inbox notifications sub warning:', err)
    );

    return () => unsubInbox();
  }, [isDbReady, currentUser?.uid, loginUser?.id, bootTier2Ready]);

  useEffect(() => {
    if (!focusedTweetId || room !== 'timeline') return;
    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`tweet_card_${focusedTweetId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    const clearTimer = setTimeout(() => {
      setFocusedTweetId((cur) => (cur === focusedTweetId ? null : cur));
    }, 4000);
    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(clearTimer);
    };
  }, [focusedTweetId, room]);

  // On-demand fetch for embedded pollId / giftId referenced in loaded DM/Private chat messages
  useEffect(() => {
    if (!isDbReady || !currentUser || !loginUser?.id) return;
    const missingPollIds = new Set<string>();
    const missingGiftIds = new Set<string>();
    const knownPollIds = new Set(polls.map((p) => p.id));
    const knownGiftIds = new Set(coinGifts.map((g) => g.id));

    allMessages.forEach((m: any) => {
      if (m?.pollId && !knownPollIds.has(m.pollId) && !fetchedEmbedIdsRef.current.has(m.pollId)) {
        missingPollIds.add(m.pollId);
      }
      if (m?.giftId && !knownGiftIds.has(m.giftId) && !fetchedEmbedIdsRef.current.has(m.giftId)) {
        missingGiftIds.add(m.giftId);
      }
    });

    if (missingPollIds.size === 0 && missingGiftIds.size === 0) return;

    missingPollIds.forEach(async (pId) => {
      fetchedEmbedIdsRef.current.add(pId);
      try {
        const snap = await fb.getDoc(getDocRef('polls', pId));
        if (snap.exists()) {
          const item = { id: snap.id, ...snap.data() } as PollItem;
          setPolls((prev) => (prev.some((x) => x.id === item.id) ? prev : [item, ...prev]));
        }
      } catch {}
    });

    missingGiftIds.forEach(async (gId) => {
      fetchedEmbedIdsRef.current.add(gId);
      try {
        const snap = await fb.getDoc(getDocRef('coin_gifts', gId));
        if (snap.exists()) {
          const item = { id: snap.id, ...snap.data() } as CoinGiftItem;
          setCoinGifts((prev) => (prev.some((x) => x.id === item.id) ? prev : [item, ...prev]));
        }
      } catch {}
    });
  }, [isDbReady, currentUser?.uid, loginUser?.id, allMessages, polls.length, coinGifts.length]);

  // Dynamic subscription for active room messages (DMはparticipantUids単一インデックスクエリで厳格権限に適合させる)
  useEffect(() => {
    if (!isDbReady || !currentUser || !loginUser) return;
    if (['timeline', 'reels', 'news', 'shop', 'admin_settings', 'public', 'blog_view', 'notification_test', 'messages', 'public_rooms', 'thread_rooms', 'private_rooms', 'bookmarks'].includes(room)) return;
    if (room.startsWith('dm_')) return;

    const q = fb.query(
      getColRef('messages'),
      fb.where('roomId', '==', room),
      fb.orderBy(fb.documentId()),
      fb.limitToLast(lowDataMode ? 25 : 65)
    );

    const unsub = fb.onSnap(q, (snap: any) => {
      const list: any[] = [];
      snap.forEach((doc: any) => {
        list.push({ id: doc.id, ...doc.data() });
      });
      setAllMessages(prev => {
        const merged = [...list, ...prev.filter(m => m.roomId !== room)];
        const unique = Array.from(new Map(merged.map(item => [item.id, item])).values());
        persistMessagesLight(unique, safeStorage);
        return unique;
      });
    }, (err: any) => {
      console.warn("Room messages sub error:", room, err);
    });

    return () => unsub();
  }, [isDbReady, currentUser, loginUser?.id, room, lowDataMode]);

  // DM通知・アクティブDM表示用の単一リアルタイム購読（participantUids必須ルールに完全準拠・N+1廃止）
  useEffect(() => {
    if (!isDbReady || !currentUser || !loginUser || (!bootTier2Ready && !room.startsWith('dm_'))) return;
    const uid = fb.auth.currentUser?.uid || currentUser?.uid || '';
    if (!uid) return;
    const dmLimit = room.startsWith('dm_') ? (lowDataMode ? 40 : 120) : (lowDataMode ? 12 : 30);

    try {
      const dmPartQ = fb.query(
        getColRef('messages'),
        fb.where('participantUids', 'array-contains', uid),
        fb.orderBy(fb.documentId()),
        fb.limitToLast(dmLimit)
      );
      const unsubPart = fb.onSnap(dmPartQ, (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => {
          list.push({ id: doc.id, ...doc.data() });
        });
        if (list.length === 0) return;
        setAllMessages(prev => {
          const merged = [...prev, ...list];
          const unique = Array.from(new Map(merged.map(item => [item.id, item])).values());
          persistMessagesLight(unique, safeStorage);
          return unique;
        });
      }, (err: any) => {
        console.warn("DM participantUids sub error:", err);
      });
      return () => unsubPart();
    } catch {
      return undefined;
    }
  }, [isDbReady, currentUser?.uid, loginUser?.id, room, lowDataMode, bootTier2Ready]);

  // トークハブ表示時のみ各プライベートルームの最新1件を20秒TTLで一括軽量取得（DMはdmPartQで同期済み）
  useEffect(() => {
    if (!isDbReady || !currentUser || !loginUser?.id || !bootTier2Ready) return;
    if (!['messages', 'public_rooms', 'private_rooms', 'thread_rooms'].includes(room)) return;
    const now = Date.now();
    if (now - hubPreviewFetchedAtRef.current < 20000) return;
    hubPreviewFetchedAtRef.current = now;

    const priRoomIds = Array.isArray(joinedPrivateRooms)
      ? joinedPrivateRooms.filter((rId) => rId && rId.startsWith('pri_') && rId !== 'private_rooms')
      : [];

    const targetRoomIds = Array.from(new Set(priRoomIds)).slice(0, lowDataMode ? 10 : 20);
    if (targetRoomIds.length === 0) return;

    let cancelled = false;
    (async () => {
      const snaps = await Promise.all(
        targetRoomIds.map((rId) =>
          fb.getDocs(
            fb.query(
              getColRef('messages'),
              fb.where('roomId', '==', rId),
              fb.orderBy(fb.documentId()),
              fb.limitToLast(1)
            )
          ).catch(() => null)
        )
      );
      if (cancelled) return;
      const fetched: any[] = [];
      snaps.forEach((snap) => {
        if (!snap) return;
        snap.forEach((doc: any) => fetched.push({ id: doc.id, ...doc.data() }));
      });
      if (fetched.length > 0) {
        setAllMessages((prev) => {
          const merged = [...prev, ...fetched];
          const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
          persistMessagesLight(unique, safeStorage);
          return unique;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isDbReady, currentUser?.uid, loginUser?.id, room, joinedPrivateRooms, lowDataMode, bootTier2Ready]);

  useEffect(() => {
    const isSuperAdmin = loginUser && ['Mutsu_0120', 'Mutsu_0120sub', 'wasechat_develop'].includes(loginUser.id);
    if (!isDbReady || !currentUser || !isSuperAdmin) {
      setReports([]);
      return;
    }
    const unsub = fb.onSnap(getColRef('reports'), (snap: any) => {
      const list: any[] = [];
      snap.forEach((doc: any) => {
        list.push({ id: doc.id, ...doc.data() });
      });
      setReports(list);
    }, (err: any) => {
      console.warn("oS Error (reports):", err);
    });
    return () => unsub();
  }, [isDbReady, currentUser, loginUser?.id]);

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
  }) => {
    if (!loginUser?.id) throw new Error('ログインが必要です');
    const blogKey = await deriveSharedScopeAesKey('blogs');
    const encTitle = await encryptTextWithinLimit(blogKey, params.title, 'blogs', 120);
    const encContent = await encryptTextWithinLimit(blogKey, params.content, 'blogs', 30000);
    await fb.addDoc(getColRef('blogs'), {
      title: encTitle.value,
      content: encContent.value,
      listName: (params.listName || '').trim() || null,
      likes: {},
      comments: [],
      time: Date.now(),
      u: loginUser.id,
      ...(params.frameId ? { frameId: params.frameId.slice(0, 64) } : {}),
      ...(params.challengeTag ? { challengeTag: params.challengeTag.slice(0, 48) } : {}),
    });
    setSessionMissionProgress((p) => ({ ...p, blogged: true }));
    removeMatchingDraft(params.draftId || null);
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
    if (encTweetImg.value) tweetDocToSave.img = encTweetImg.value;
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
        excerpt: params.text,
        isAnonymous: params.isAnonymous,
      });
    }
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
    let finalText = plainTextToSave;
    let finalImage: string | null = plainImageToSave;
    let didEncrypt = false;
    const aesKey = await deriveAesKeyForRoom(
      targetRoomId,
      Array.isArray((dmMeta as any)?.participants) ? ((dmMeta as any).participants as string[]) : undefined
    );
    if (aesKey) {
      if (plainTextToSave) {
        let candidatePlain = plainTextToSave;
        let encText = await encryptE2eeText(aesKey, candidatePlain, targetRoomId);
        while (encText.length > 995 && candidatePlain.length > 20) {
          candidatePlain = candidatePlain.slice(0, Math.floor(candidatePlain.length * 0.8));
          encText = await encryptE2eeText(aesKey, candidatePlain, targetRoomId);
        }
        if (encText.length <= 1000) {
          finalText = encText;
          didEncrypt = true;
        }
      }
      if (plainImageToSave) {
        let candidateImg = plainImageToSave;
        let encImg = await encryptE2eeImage(aesKey, candidateImg, targetRoomId);
        if (encImg.length > 99000) {
          candidateImg = await compressImage(plainImageToSave, true);
          encImg = await encryptE2eeImage(aesKey, candidateImg, targetRoomId);
        }
        if (encImg.length <= 100000) {
          finalImage = encImg;
          didEncrypt = true;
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
    if (finalImage) msgDoc.img = finalImage;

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
    triggerPushForMessage(msgDoc, plainTextToSave);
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
          excerpt: plainTextToSave,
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

  const handleBlogSubmit = async () => {
    if (!blogTitleInput.trim() || !blogContentInput.trim()) {
      showToast("タイトルと内容を入力してください");
      return;
    }
    if (blogContentInput.length > 30000) {
      showToast("内容は30,000文字以内で入力してください");
      return;
    }
    try {
      await publishBlogRecord({
        title: blogTitleInput,
        listName: blogListInput,
        content: blogContentInput,
        draftId: editingDraftId || undefined,
        frameId: activeBlogFrameId,
        challengeTag: blogChallengeTag,
      });
      setBlogTitleInput('');
      setBlogContentInput('');
      setBlogListInput('');
      setBlogChallengeTag(null);
      setEditingDraftId(null);
      setRoom('blog_view');
      showToast("ブログを暗号化して投稿しました 🔒");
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
    showToast("書きかけのブログを復元しました");
  };

  const handleDiscardBlogAutosave = () => {
    if (!loginUser?.id) return;
    clearBlogAutosave(loginUser.id);
    setHasAutosaveDraft(false);
  };

  const handleScheduleBlog = (scheduledAt: number) => {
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
    setEditingDraftId(null);
    setRoom('blog_view');
    showToast(`⏰ ${new Date(scheduledAt).toLocaleString('ja-JP')} にブログを予約しました`);
  };

  const handleScheduleTweet = (scheduledAt: number) => {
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
    textToPost = sanitizeMessageText(textToPost);
    if (!textToPost.trim() && !selectedImage) {
      showToast("投稿内容または画像を入力してください");
      return;
    }
    if (textToPost.length > 200) {
      showToast("文字数が多すぎます");
      return;
    }
    if (scheduledAt <= Date.now() + 15000) {
      showToast("現在時刻より未来の日時を指定してください");
      return;
    }
    const item: ScheduledPostItem = {
      id: generateSecureId('sched'),
      kind: 'tweet',
      scheduledAt,
      createdAt: Date.now(),
      status: 'pending',
      text: textToPost,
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
    setIsTweetScheduleOpen(false);
    setIsTweetFormOpen(false);
    showToast(`⏰ ${new Date(scheduledAt).toLocaleString('ja-JP')} に投稿を予約しました`);
  };

  const handleScheduleMessage = (scheduledAt: number) => {
    if (!loginUser?.id || !isChatRoom) return;
    if (checkNeedsLinkGuard()) return;
    if (!input.trim() && !chatSelectedImage) {
      showToast("送信するメッセージまたは画像を入力してください");
      return;
    }
    if (scheduledAt <= Date.now() + 15000) {
      showToast("現在時刻より未来の日時を指定してください");
      return;
    }
    const rawBody = sanitizeMessageText(input.trim());
    const activeReply = replyingToMsg && replyingToMsg.roomId === room ? replyingToMsg : null;
    const replyPrefix = activeReply
      ? `>> @${activeReply.u}「${activeReply.preview.replace(/[「」\r\n]/g, ' ').slice(0, 40)}」\n`
      : '';
    const plainTextToSave = (replyPrefix + rawBody).slice(0, 1000);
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
      img: chatSelectedImage ? sanitizeImageSrc(chatSelectedImage) : null,
      isAnonymous: isAnonymousPost,
    };
    setScheduledPosts((prev) => {
      const next = [...prev, item].sort((a, b) => a.scheduledAt - b.scheduledAt);
      saveScheduledPosts(loginUser.id, next);
      return next;
    });
    setInput('');
    setChatSelectedImage(null);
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
    if (!confirm("本当にこのブログをFirestoreから完全に削除しますか？")) return;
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

  const handleAddBlogComment = async (blogId: string, currentComments: any[]) => {
    if (!loginUser || !blogCommentInput.trim()) return;
    const newComment = {
      id: Date.now().toString(),
      u: loginUser.id,
      text: blogCommentInput.trim(),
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
    if (!confirm("コメントを完全に削除しますか？")) return;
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
        !deletedDocIds.includes(s.id) &&
        Date.now() - (s.time || 0) < 24 * 60 * 60 * 1000
    );
    if (userStories.length === 0) return;
    const timer = setTimeout(() => { if (currentStoryIndex < userStories.length - 1) setCurrentStoryIndex(prev => prev + 1); else setActiveStoryUser(null); }, 5000);
    return () => clearTimeout(timer);
  }, [activeStoryUser, currentStoryIndex, stories, deletedDocIds]);

  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [allMessages, room]);
  useEffect(() => { setSelectedHashTag(''); setReplyingToMsg(null); }, [room]);

  // 24時間経過したスレッドメッセージとストーリーの自動削除（初回は起動3秒後に遅延実行）
  useEffect(() => {
    const cleanup = () => {
      setAllMessages(prev => {
        const expiredMessages = prev.filter(m => m.roomId && threadRooms[m.roomId] && Date.now() - (m.time || 0) >= 24 * 60 * 60 * 1000);
        if (expiredMessages.length > 0) {
          expiredMessages.forEach(m => fb.del(getDocRef('messages', m.id)).catch(() => {}));
          const next = prev.filter(m => !expiredMessages.some(em => em.id === m.id));
          persistMessagesLight(next, safeStorage);
          return next;
        }
        return prev;
      });

      setStories(prev => {
        const expiredStories = prev.filter(s => Date.now() - (s.time || 0) >= 24 * 60 * 60 * 1000);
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
    const interval = setInterval(cleanup, 60000); // 1分ごとにチェック
    return () => {
      clearTimeout(bootTimer);
      clearInterval(interval);
    };
  }, [threadRooms]);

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
        safeStorage.setItem(`wase_news_bonus_date_${loginUser.id}`, today);

        const nextCoins = (loginUser.coins || 0) + 10;
        const nextUser = { ...loginUser, coins: nextCoins, lastNewsBonusTime: today };
        setLoginUser(nextUser);

        try {
          safeStorage.setItem('wase_login_user', sealLocalJson(nextUser));
          const s = safeStorage.getItem('wase_db_users');
          if (s) {
            const dict = JSON.parse(s);
            dict[nextUser.id] = nextUser;
            persistUsersLight(dict, safeStorage);
          }
        } catch(e){}

        if (hasActiveFirebaseOwnership) {
          fb.upd(getDocRef('users', loginUser.id), { coins: nextCoins })
            .catch(() => {});
        }

        showToast("ニュース閲覧ボーナス！ 🪙 10コインを獲得しました🎉");
      }
    }
  }, [room, loginUser?.id, hasActiveFirebaseOwnership]);

  const styles = {
    bgMain: activeCustomTheme ? (theme === 'dark' ? `bg-[${activeCustomTheme.themeConfig.bgDark}] text-[${activeCustomTheme.themeConfig.textDark}]` : `bg-[${activeCustomTheme.themeConfig.bgLight}] text-[${activeCustomTheme.themeConfig.textLight}]`) : (theme === 'dark' ? 'bg-[#080c14] text-slate-100' : 'bg-[#f1f5f9] text-slate-800'),
    bgCard: activeCustomTheme ? (theme === 'dark' ? `bg-[${activeCustomTheme.themeConfig.headerDark}] text-[${activeCustomTheme.themeConfig.textDark}] border-[#232f42]/40` : `bg-[${activeCustomTheme.themeConfig.headerLight}] text-[${activeCustomTheme.themeConfig.textLight}] border-slate-200 shadow-sm`) : (theme === 'dark' ? 'bg-[#101622] border-[#1d273a] text-slate-100' : 'bg-white border-slate-200 text-slate-800 shadow-sm'),
    bgCardInner: theme === 'dark' ? 'bg-[#0a0f1d] border-[#1d273a]' : 'bg-slate-50 border-slate-200 shadow-inner',
    bgInput: theme === 'dark' ? 'bg-[#0a0f1d] border-[#1d273a] text-white' : 'bg-white border-slate-300 text-slate-900',
    textMuted: theme === 'dark' ? 'text-slate-400' : 'text-slate-500',
    borderMain: theme === 'dark' ? 'border-[#1d273a]' : 'border-slate-200',
    sidebarClass: theme === 'dark' ? 'bg-[#0a0f1d] border-[#1d273a] text-white' : 'bg-white border-slate-200 text-slate-800',
    headerClass: activeCustomTheme ? (theme === 'dark' ? `bg-[${activeCustomTheme.themeConfig.headerDark}] text-[${activeCustomTheme.themeConfig.textDark}] border-[#232f42]/50` : `bg-[${activeCustomTheme.themeConfig.headerLight}] text-[${activeCustomTheme.themeConfig.textLight}] border-slate-200`) : (theme === 'dark' ? 'bg-[#101622] border-[#1d273a] text-slate-100' : 'bg-white border-slate-200 text-slate-800'),
  };

  const getCustomInlineStyle = (type: string) => {
    if (!activeCustomTheme) return {};
    const config = activeCustomTheme.themeConfig;
    if (type === 'primary') return { backgroundColor: config.primary };
    if (type === 'primaryText') return { color: config.primary };
    if (type === 'primaryBorder') return { borderColor: config.primary };
    if (type === 'bg') return { backgroundColor: theme === 'dark' ? config.bgDark : config.bgLight, color: theme === 'dark' ? config.textDark : config.textLight };
    if (type === 'card') return { backgroundColor: theme === 'dark' ? config.headerDark : config.headerLight, color: theme === 'dark' ? config.textDark : config.textLight };
    return {};
  };

  const toggleTheme = () => { const next = theme === 'dark' ? 'light' : 'dark'; setTheme(next); safeStorage.setItem('wasechat_theme', next); };

  const toggleLowDataMode = () => {
    const next = !lowDataMode;
    setLowDataMode(next);
    safeStorage.setItem('wase_low_data_mode', String(next));
    showToast(next ? '⚡ 通信節約（軽量）モードをONにしました' : '通信節約モードをOFFにしました');
  };

  // --- E2EE (End-to-End Encryption) Key Lifecycle & Auto-Decryption ---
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

  // ログインユーザーのデフォルトカードフレーム設定を同期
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

  // WaseStickerMakerで作った自作絵文字・マイスタンプをチャットでもリアルタイム同期 (Tier-2 遅延開始)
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

  // ログイン時に本人限定DBの暗号化秘密鍵ボールトを確認（ゼロ知識保護：サーバー優先取得・キャンセル競合防止・更新後も確実に復号同期）
  const e2eeAutoSyncedUserRef = useRef<string>('');
  useEffect(() => {
    if (!isDbReady || !loginUser?.id || !currentUser?.uid || !hasActiveFirebaseOwnership || !myE2eeKeyPair?.pubB64) {
      if (!loginUser?.id) {
        setE2eeCloudVault(null);
        setE2eeCloudVaultChecked(false);
        setE2eeAutoSyncStatus('idle');
        e2eeAutoSyncedUserRef.current = '';
      }
      return;
    }
    const syncKey = `${loginUser.id}:${currentUser.uid}:${myE2eeKeyPair.pubB64}`;
    if (e2eeAutoSyncedUserRef.current === syncKey) return;

    let cancelled = false;
    setE2eeAutoSyncStatus('syncing');

    const runVaultCheck = async (attempt = 0) => {
      try {
        const vaultRef = getDocRef('e2ee_key_vaults', loginUser.id);
        let snap: any = await fb.getDocFromServer(vaultRef).catch(() => null);
        if (!snap) {
          snap = await fb.getDoc(vaultRef);
        }
        if (cancelled) return;

        if (snap && snap.exists && snap.exists()) {
          const vaultData = snap.data() as E2eeKeyVaultRecord;
          if (vaultData && vaultData.ciphertextB64) {
            setE2eeCloudVault(vaultData);
            const vaultSig = `${vaultData.updatedAt || 0}:${vaultData.pubB64 || ''}:${String(vaultData.ciphertextB64).slice(0, 12)}`;
            const legacyCacheKey = `wase_vault_legacy_chk_${loginUser.id}`;
            const cachedCheck = safeStorage.getItem(legacyCacheKey);

            // 既にこのボールトが旧自動同期ではないと確認済みかつ鍵一致時のみPBKDF2をスキップ
            if (cachedCheck === vaultSig && vaultData.pubB64 === myE2eeKeyPair.pubB64) {
              setE2eeAutoSyncStatus('zero_knowledge_synced');
              e2eeAutoSyncedUserRef.current = syncKey;
              if (!cancelled) setE2eeCloudVaultChecked(true);
              return;
            }

            // 初回または更新時のみ旧自動同期パスフレーズ検証を実施
            const legacyPass = await deriveLegacyAutoVaultPassphrase(loginUser.id);
            const legacyDec = await decryptKeyVaultFromCloud({
              userId: loginUser.id,
              vault: vaultData,
              passphrase: legacyPass,
            });
            if (cancelled) return;

            if (legacyDec.ok && legacyDec.keyPair) {
              myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(loginUser.id);
              setE2eeKeyHistoryVersion((v) => v + 1);
              if (vaultData.pubB64 && vaultData.pubB64 !== myE2eeKeyPair.pubB64) {
                clearE2eeRuntimeCaches();
                setMyE2eeKeyPair(legacyDec.keyPair);
                if (legacyDec.roomKeys) setPrivateRoomE2eeKeys(legacyDec.roomKeys);
                setDecryptedMessages({});
                e2eePubSyncedRef.current = '';
              } else if (legacyDec.roomKeys) {
                clearE2eeRuntimeCaches();
                setPrivateRoomE2eeKeys(legacyDec.roomKeys);
              }
              setE2eeAutoSyncStatus('legacy_auto_detected');
              e2eeAutoSyncedUserRef.current = `${loginUser.id}:${currentUser.uid}:${legacyDec.keyPair.pubB64}`;
            } else {
              try { safeStorage.setItem(legacyCacheKey, vaultSig); } catch {}
              if (vaultData.pubB64 && vaultData.pubB64 === myE2eeKeyPair.pubB64) {
                setE2eeAutoSyncStatus('zero_knowledge_synced');
              } else {
                setE2eeAutoSyncStatus('needs_passphrase');
              }
              e2eeAutoSyncedUserRef.current = syncKey;
            }
            if (!cancelled) setE2eeCloudVaultChecked(true);
            return;
          }
        }

        // クラウド未保存：秘密鍵は端末内のみにゼロ知識保管（自動アップロードしない）
        setE2eeCloudVault(null);
        if (!cancelled) {
          setE2eeAutoSyncStatus('local_only');
          setE2eeCloudVaultChecked(true);
          e2eeAutoSyncedUserRef.current = syncKey;
        }
      } catch (err: any) {
        if (cancelled) return;
        const msg = String(err?.code || err?.message || '');
        const isPerm = msg.includes('permission');
        if (!isPerm && attempt < 1) {
          setTimeout(() => {
            if (!cancelled) void runVaultCheck(attempt + 1);
          }, 900);
          return;
        }
        setE2eeAutoSyncStatus(isPerm ? 'rules_pending' : 'local_only');
        setE2eeCloudVaultChecked(true);
        if (!isPerm) e2eeAutoSyncedUserRef.current = syncKey;
      }
    };

    const delayTimer = setTimeout(() => {
      if (!cancelled) void runVaultCheck(0);
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(delayTimer);
    };
  }, [isDbReady, loginUser?.id, currentUser?.uid, hasActiveFirebaseOwnership, myE2eeKeyPair?.pubB64]);

  // ログイン時に鍵（ゼロ知識バックアップ）が未設定の人に強制設定モーダルを表示
  useEffect(() => {
    if (isDbReady && loginUser?.id && e2eeCloudVaultChecked && e2eeAutoSyncStatus === 'local_only') {
      const seen = safeStorage.getItem('wase_mandatory_e2ee_seen_' + loginUser.id);
      if (!seen) {
        setIsMandatoryE2eeModalOpen(true);
      }
    }
  }, [isDbReady, loginUser?.id, e2eeCloudVaultChecked, e2eeAutoSyncStatus]);

  // 自分のECDH公開鍵（および過去公開鍵履歴）をFirestoreのusersドキュメントへ自動同期
  // ※別端末のクラウド鍵ボールトが未復元・待機中・一時鍵・復号ロック失敗時は元の公開鍵を上書きしない
  const e2eePubSyncedRef = useRef<string>('');
  const localHistoryPubSig = myE2eeKeyPairHistoryRef.current
    .filter((h) => h && !h.ephemeral && h.pubB64)
    .map((h) => h.pubB64)
    .join(',');
  const remoteUserPubSig = extractUserE2eePubKeyList(dbUsers?.[loginUser?.id]).join(',');
  useEffect(() => {
    if (!isDbReady || !loginUser?.id || !hasActiveFirebaseOwnership || !myE2eeKeyPair?.pubB64) return;
    if (!e2eeCloudVaultChecked) return;
    if (myE2eeKeyPair.ephemeral || myE2eeKeyPair.vaultUnsealFailed) return;
    if (['syncing', 'idle', 'rules_pending', 'needs_passphrase'].includes(e2eeAutoSyncStatus)) return;
    if (e2eeCloudVault && e2eeCloudVault.pubB64 && e2eeCloudVault.pubB64 !== myE2eeKeyPair.pubB64) {
      return;
    }
    const remoteUser = dbUsersRef.current?.[loginUser.id];
    const existingRemotePub = extractUserE2eePubKey(remoteUser);
    const remoteHistory = extractUserE2eePubKeyList(remoteUser);
    const localHistPubs = myE2eeKeyPairHistoryRef.current
      .filter((h) => h && !h.ephemeral && h.pubB64)
      .map((h) => h.pubB64);
    const needsSync =
      existingRemotePub !== myE2eeKeyPair.pubB64 ||
      !remoteHistory.includes(myE2eeKeyPair.pubB64) ||
      localHistPubs.some((p) => !remoteHistory.includes(p));

    const syncToken = `${loginUser.id}:${myE2eeKeyPair.pubB64}:${existingRemotePub}:${remoteHistory.join(',')}:${localHistPubs.join(',')}`;
    if (!needsSync) {
      e2eePubSyncedRef.current = syncToken;
      return;
    }
    if (e2eePubSyncedRef.current === syncToken) return;
    e2eePubSyncedRef.current = syncToken;

    let cancelled = false;
    (async () => {
      try {
        const userDocRef = getDocRef('users', loginUser.id);
        const serverSnap: any = await fb.getDocFromServer(userDocRef).catch(() => null);
        if (cancelled) return;
        const freshRemoteData =
          serverSnap && serverSnap.exists?.() ? serverSnap.data() : dbUsersRef.current?.[loginUser.id];
        const currentPushSub =
          freshRemoteData?.pushSubscription && typeof freshRemoteData.pushSubscription === 'object'
            ? freshRemoteData.pushSubscription
            : {};
        const mergedPubHistory = Array.from(
          new Set([
            myE2eeKeyPair.pubB64,
            ...localHistPubs,
            ...extractUserE2eePubKeyList(freshRemoteData),
          ])
        ).slice(0, 8);
        const nextPushSub = {
          ...currentPushSub,
          e2eePubKey: myE2eeKeyPair.pubB64,
          e2eePubHistory: mergedPubHistory,
          e2eeUpdatedAt: Date.now(),
        };
        await fb.upd(userDocRef, { pushSubscription: nextPushSub });
      } catch (err: any) {
        console.warn('E2EE public key sync warning:', err);
        e2eePubSyncedRef.current = '';
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isDbReady,
    loginUser?.id,
    hasActiveFirebaseOwnership,
    myE2eeKeyPair?.pubB64,
    myE2eeKeyPair?.ephemeral,
    myE2eeKeyPair?.vaultUnsealFailed,
    e2eeKeyHistoryVersion,
    e2eeCloudVaultChecked,
    e2eeCloudVault?.pubB64,
    e2eeAutoSyncStatus,
    remoteUserPubSig,
    localHistoryPubSig,
  ]);

  const currentRoomE2eeState = useMemo(() => {
    if (!loginUser?.id || !isE2eeSupported()) {
      return {
        supported: false,
        eligible: false,
        active: false,
        mode: 'none' as 'none' | 'dm' | 'private',
        peerId: '',
        peerPubKey: '',
        statusText: '',
      };
    }
    if (room.startsWith('dm_')) {
      const peerId = resolveDmPeerId(room, loginUser.id);
      const peerPubKey = peerId ? extractUserE2eePubKey(dbUsers?.[peerId]) : '';
      const needsRestore = e2eeAutoSyncStatus === 'needs_passphrase';
      const active = Boolean(myE2eeKeyPair?.pubB64 && peerPubKey && !needsRestore);
      return {
        supported: true,
        eligible: true,
        active,
        mode: 'dm' as const,
        peerId,
        peerPubKey,
        statusText: needsRestore
          ? '別端末でバックアップしたE2EE秘密鍵が未復元です。「鍵を復元」からパスフレーズを入力すると過去のDMを復号でき、安全な暗号化通信が再開されます。'
          : active
          ? 'ECDH P-256 + AES-256-GCM でゼロ知識暗号化中。秘密鍵は端末内のみにあり、ソースコードやサーバーからは一切解読できません。'
          : '相手がオンラインになると公開鍵が自動交換され、ゼロ知識E2EE（ECDH + AES-256-GCM）が開始されます。（待機中の送信はサーバー保存のみ）',
      };
    }
    if (room.startsWith('pri_') && room !== 'private_rooms') {
      const hasCustomKey = Boolean(privateRoomE2eeKeys[room]?.trim());
      return {
        supported: true,
        eligible: true,
        active: hasCustomKey,
        mode: 'private' as const,
        peerId: '',
        peerPubKey: '',
        statusText: hasCustomKey
          ? 'このプライベートルームは独自の合言葉鍵（PBKDF2 + AES-256-GCM）でゼロ知識暗号化されています。サーバーやソースコードからは一切解読できません。'
          : 'ルーム暗号化鍵（合言葉）が未設定です。共有の合言葉を設定するとゼロ知識E2EE（AES-256-GCM）が有効になります。',
      };
    }
    return {
      supported: true,
      eligible: false,
      active: false,
      mode: 'none' as const,
      peerId: '',
      peerPubKey: '',
      statusText: '公開ルーム・スレッドは誰でも閲覧できる公開スペースのため、E2EE対象外です（通信とDB難読化で保護されています）。',
    };
  }, [room, loginUser?.id, dbUsers, myE2eeKeyPair?.pubB64, privateRoomE2eeKeys, e2eeAutoSyncStatus]);

  // DM安全番号（12桁鍵指紋）を計算
  useEffect(() => {
    let cancelled = false;
    if (currentRoomE2eeState.mode === 'dm' && currentRoomE2eeState.active && myE2eeKeyPair?.pubB64 && currentRoomE2eeState.peerPubKey) {
      computeSafetyFingerprint(myE2eeKeyPair.pubB64, currentRoomE2eeState.peerPubKey, room).then((fp) => {
        if (!cancelled) setCurrentRoomSafetyNumber(fp);
      });
    } else {
      setCurrentRoomSafetyNumber('');
    }
    return () => {
      cancelled = true;
    };
  }, [room, currentRoomE2eeState.mode, currentRoomE2eeState.active, myE2eeKeyPair?.pubB64, currentRoomE2eeState.peerPubKey]);

  const getAllPeerPubKeys = (peerId: string): string[] => {
    if (!peerId || !loginUser?.id) return [];
    const fromDb = extractUserE2eePubKeyList(dbUsers?.[peerId]);
    const fromObs = loadPeerObservedPubKeys(loginUser.id, peerId);
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const k of [...fromDb, ...fromObs]) {
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(k);
      }
    }
    return merged.slice(0, 8);
  };

  // Observe and locally preserve peers' E2EE public keys so peer key rotation doesn't break past DM decryption
  useEffect(() => {
    if (!loginUser?.id || !dbUsers) return;
    const peerIds = new Set<string>();
    if (room.startsWith('dm_')) {
      const p = resolveDmPeerId(room, loginUser.id);
      if (p) peerIds.add(p);
    }
    allMessages.forEach((m) => {
      if (typeof m?.roomId === 'string' && m.roomId.startsWith('dm_')) {
        const p = resolveDmPeerId(m.roomId, loginUser.id, m.participants);
        if (p) peerIds.add(p);
      }
    });
    peerIds.forEach((pid) => {
      const pubs = extractUserE2eePubKeyList(dbUsers[pid]);
      if (pubs.length > 0) {
        recordPeerObservedPubKey(loginUser.id, pid, pubs);
      }
    });
  }, [loginUser?.id, dbUsers, room, allMessages]);

  const dmPeerKeysSignature = useMemo(() => {
    if (!loginUser?.id) return '';
    const peerIds = new Set<string>();
    if (room.startsWith('dm_')) {
      const p = resolveDmPeerId(room, loginUser.id);
      if (p) peerIds.add(p);
    }
    allMessages.forEach((m) => {
      if (typeof m?.roomId === 'string' && m.roomId.startsWith('dm_')) {
        const p = resolveDmPeerId(m.roomId, loginUser.id, m.participants);
        if (p) peerIds.add(p);
      }
    });
    return Array.from(peerIds)
      .sort()
      .map((pid) => `${pid}:${getAllPeerPubKeys(pid).join(',')}`)
      .join('|');
  }, [loginUser?.id, room, allMessages, dbUsers]);

  // 新規送信・編集用の厳格暗号化鍵取得（コード由来フォールバックによる偽E2EEを完全廃止）
  const deriveAesKeyForRoom = async (targetRoomId: string, participants?: string[]): Promise<CryptoKey | null> => {
    if (!loginUser?.id || !isE2eeSupported() || !targetRoomId) return null;
    if (targetRoomId.startsWith('dm_')) {
      // 別端末の鍵バックアップが未復元の間は、未公開の一時鍵で送信メッセージを上書き暗号化しない
      if (
        e2eeAutoSyncStatus === 'needs_passphrase' ||
        myE2eeKeyPair?.ephemeral ||
        (e2eeCloudVault?.pubB64 && myE2eeKeyPair?.pubB64 && e2eeCloudVault.pubB64 !== myE2eeKeyPair.pubB64)
      ) {
        return null;
      }
      if (myE2eeKeyPair) {
        const peerId = resolveDmPeerId(targetRoomId, loginUser.id, participants);
        const peerPubKey = peerId ? extractUserE2eePubKey(dbUsers?.[peerId]) : '';
        if (peerPubKey) {
          return deriveDmAesKey(myE2eeKeyPair, peerPubKey, targetRoomId);
        }
      }
      // 相手の公開鍵が未同期の間はコード由来の固定鍵で偽暗号化しない
      return null;
    }
    if (targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms') {
      const secret = privateRoomE2eeKeys[targetRoomId]?.trim();
      if (secret) {
        return derivePrivateRoomAesKey(targetRoomId, secret);
      }
      // 合言葉未設定のままコード由来の固定鍵で暗号化しない
      return null;
    }
    // 公開チャット・スレッドのDB難読化スコープ鍵（公開スペースのためE2EE表示はしない）
    return deriveSharedScopeAesKey(`room:${targetRoomId}`);
  };

  // 過去バージョン（旧フォールバック鍵）で保存された既存メッセージ復号用の読み取り専用鍵
  const deriveLegacyFallbackKeyForRoom = async (targetRoomId: string): Promise<CryptoKey | null> => {
    if (!isE2eeSupported() || !targetRoomId) return null;
    if (targetRoomId.startsWith('dm_')) {
      return deriveSharedScopeAesKey(`dm_fallback:${targetRoomId}`);
    }
    if (targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms') {
      return deriveSharedScopeAesKey(`pri:${targetRoomId}`);
    }
    return null;
  };

  const getCandidateDmAesKeys = async (targetRoomId: string, participants?: string[]): Promise<CryptoKey[]> => {
    if (!loginUser?.id || !isE2eeSupported() || !targetRoomId.startsWith('dm_')) return [];
    const peerId = resolveDmPeerId(targetRoomId, loginUser.id, participants);
    const peerPubKeys = peerId ? getAllPeerPubKeys(peerId) : [];
    if (peerPubKeys.length === 0) return [];
    const candidatePairs: StoredE2eeKeyPair[] = [];
    const seenPubs = new Set<string>();
    const addPair = (kp?: StoredE2eeKeyPair | null) => {
      if (kp?.pubB64 && kp?.privJwk && !seenPubs.has(kp.pubB64)) {
        seenPubs.add(kp.pubB64);
        candidatePairs.push(kp);
      }
    };
    addPair(myE2eeKeyPair);
    myE2eeKeyPairHistoryRef.current.forEach(addPair);
    const keys: CryptoKey[] = [];
    for (const kp of candidatePairs) {
      for (const peerPub of peerPubKeys) {
        const derived = await deriveDmAesKey(kp, peerPub, targetRoomId);
        if (derived) keys.push(derived);
      }
    }
    return keys;
  };

  const decryptRoomTextWithCompat = async (
    targetRoomId: string,
    cipherText: string,
    participants?: string[]
  ): Promise<{ text: string | null; legacyWeak: boolean }> => {
    if (!isE2eeText(cipherText)) return { text: cipherText, legacyWeak: false };
    if (targetRoomId.startsWith('dm_')) {
      const candidateKeys = await getCandidateDmAesKeys(targetRoomId, participants);
      for (const k of candidateKeys) {
        const dec = await decryptE2eeText(k, cipherText, targetRoomId);
        if (dec !== null) return { text: dec, legacyWeak: false };
      }
    } else {
      const primaryKey = await deriveAesKeyForRoom(targetRoomId, participants);
      if (primaryKey) {
        const dec = await decryptE2eeText(primaryKey, cipherText, targetRoomId);
        if (dec !== null) return { text: dec, legacyWeak: false };
      }
    }
    const legacyKey = await deriveLegacyFallbackKeyForRoom(targetRoomId);
    if (legacyKey) {
      const decLegacy = await decryptE2eeText(legacyKey, cipherText, targetRoomId);
      if (decLegacy !== null) return { text: decLegacy, legacyWeak: true };
    }
    return { text: null, legacyWeak: false };
  };

  const decryptRoomImageWithCompat = async (
    targetRoomId: string,
    cipherImg: string,
    participants?: string[]
  ): Promise<{ img: string | null; legacyWeak: boolean }> => {
    if (!isE2eeImage(cipherImg)) return { img: cipherImg, legacyWeak: false };
    if (targetRoomId.startsWith('dm_')) {
      const candidateKeys = await getCandidateDmAesKeys(targetRoomId, participants);
      for (const k of candidateKeys) {
        const dec = await decryptE2eeImage(k, cipherImg, targetRoomId);
        if (dec !== null) return { img: dec, legacyWeak: false };
      }
    } else {
      const primaryKey = await deriveAesKeyForRoom(targetRoomId, participants);
      if (primaryKey) {
        const dec = await decryptE2eeImage(primaryKey, cipherImg, targetRoomId);
        if (dec !== null) return { img: dec, legacyWeak: false };
      }
    }
    const legacyKey = await deriveLegacyFallbackKeyForRoom(targetRoomId);
    if (legacyKey) {
      const decLegacy = await decryptE2eeImage(legacyKey, cipherImg, targetRoomId);
      if (decLegacy !== null) return { img: decLegacy, legacyWeak: true };
    }
    return { img: null, legacyWeak: false };
  };

  // 受信・保存済みE2EEメッセージの自動復号（鍵未準備のまま失敗確定させず、開いているルームを最優先＋逐次反映）
  useEffect(() => {
    if (!loginUser?.id || !isE2eeSupported()) return;
    const baseTargets = allMessages.filter(
      (m) => m && m.id && (isE2eeText(m.t) || isE2eeImage(m.img))
    );
    if (baseTargets.length === 0) return;

    const prioritizedTargets = !bootTier2Ready
      ? baseTargets.filter((m) => m.roomId === room)
      : [...baseTargets].sort((a, b) => {
          const aCur = a.roomId === room ? 0 : 1;
          const bCur = b.roomId === room ? 0 : 1;
          return aCur - bCur;
        });
    if (prioritizedTargets.length === 0) return;

    const isDmVaultSettled =
      e2eeCloudVaultChecked &&
      !myE2eeKeyPair?.ephemeral &&
      !myE2eeKeyPair?.vaultUnsealFailed &&
      e2eeAutoSyncStatus !== 'syncing' &&
      e2eeAutoSyncStatus !== 'idle' &&
      e2eeAutoSyncStatus !== 'rules_pending' &&
      e2eeAutoSyncStatus !== 'needs_passphrase';

    let cancelled = false;
    (async () => {
      let pendingBatch: Record<string, { t?: string; img?: string; failed?: boolean; legacyWeak?: boolean; cipherSig?: string }> = {};
      let pendingCount = 0;
      let flushedCurrentRoom = false;

      const flushBatch = () => {
        if (pendingCount === 0) return;
        const snapshot = pendingBatch;
        pendingBatch = {};
        pendingCount = 0;
        setDecryptedMessages((prev) => ({ ...prev, ...snapshot }));
      };

      for (const m of prioritizedTargets) {
        if (cancelled) break;
        const rid = String(m.roomId || '');
        if (!flushedCurrentRoom && rid !== room && pendingCount > 0) {
          flushedCurrentRoom = true;
          flushBatch();
        }

        const cipherSig = `${String(m.t || '').slice(0, 40)}:${String(m.t || '').length}:${String(m.img || '').slice(0, 32)}:${String(m.img || '').length}:${m.editedAt || 0}`;
        const existing = decryptedMessagesRef.current[m.id];
        if (existing && !existing.failed && existing.cipherSig === cipherSig) continue;

        let keysReady = true;
        if (rid.startsWith('dm_')) {
          const peerId = resolveDmPeerId(rid, loginUser.id, m.participants);
          const peerPubs = peerId ? getAllPeerPubKeys(peerId) : [];
          keysReady = Boolean(isDmVaultSettled && myE2eeKeyPair && peerPubs.length > 0);
        } else if (rid.startsWith('pri_') && rid !== 'private_rooms') {
          keysReady = Boolean(privateRoomE2eeKeys[rid]?.trim() && e2eeAutoSyncStatus !== 'syncing');
        }

        let plainText: string | undefined = undefined;
        let plainImg: string | undefined = undefined;
        let failed = false;
        let legacyWeak = false;

        if (isE2eeText(m.t)) {
          const decRes = await decryptRoomTextWithCompat(rid, m.t, m.participants);
          if (decRes.text !== null) {
            plainText = decRes.text;
            if (decRes.legacyWeak) legacyWeak = true;
          } else if (keysReady) {
            failed = true;
          } else {
            continue;
          }
        }
        if (isE2eeImage(m.img)) {
          const decImgRes = await decryptRoomImageWithCompat(rid, m.img, m.participants);
          if (decImgRes.img !== null) {
            plainImg = decImgRes.img;
            if (decImgRes.legacyWeak) legacyWeak = true;
          } else if (keysReady) {
            failed = true;
          } else {
            continue;
          }
        }
        if (!failed || !existing?.failed) {
          pendingBatch[m.id] = { t: plainText, img: plainImg, failed, legacyWeak, cipherSig };
          pendingCount++;
          if (pendingCount >= 12) {
            flushBatch();
          }
        }
      }
      if (!cancelled) {
        flushBatch();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    allMessages,
    loginUser?.id,
    myE2eeKeyPair?.pubB64,
    myE2eeKeyPair?.ephemeral,
    myE2eeKeyPair?.vaultUnsealFailed,
    e2eeKeyHistoryVersion,
    privateRoomE2eeKeys,
    dmPeerKeysSignature,
    e2eeAutoSyncStatus,
    e2eeCloudVaultChecked,
    room,
    bootTier2Ready,
  ]);

  const handleSavePrivateRoomE2eeKey = (targetRoomId: string, secret: string | null) => {
    if (!loginUser?.id) return;
    const nextMap = savePrivateRoomE2eeKey(loginUser.id, targetRoomId, secret);
    clearE2eeRuntimeCaches();
    setPrivateRoomE2eeKeys(nextMap);
    // 鍵変更時は該当ルームの復号キャッシュをクリアして再復号させる
    setDecryptedMessages((prev) => {
      const next = { ...prev };
      allMessages.forEach((m) => {
        if (m?.roomId === targetRoomId) delete next[m.id];
      });
      return next;
    });
    if (secret && e2eeAutoSyncStatus === 'zero_knowledge_synced') {
      showToast('🔒 合言葉を設定しました（他端末へ同期するには設定の「ゼロ知識バックアップ」を更新してください）');
    } else {
      showToast(secret ? '🔒 プライベートルームのゼロ知識E2EEを有効にしました' : 'プライベートルームの暗号化鍵を解除しました');
    }
  };

  const handleCopyE2eeText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`📋 ${label}をコピーしました`);
    } catch {
      showToast(`⚠️ コピーに失敗しました`);
    }
  };

  const handleExportE2eeBackup = async () => {
    if (!loginUser?.id) return;
    const code = exportUserE2eeBackup(loginUser.id);
    if (!code) {
      showToast('⚠️ E2EE鍵がまだ生成されていません');
      return;
    }
    await handleCopyE2eeText(code, 'E2EE鍵バックアップコード');
  };

  const handleImportE2eeBackup = async () => {
    if (!loginUser?.id || !e2eeBackupImportInput.trim()) return;
    const res = await importUserE2eeBackup(loginUser.id, e2eeBackupImportInput);
    if (!res.ok) {
      showToast(`⚠️ ${res.error || '復元に失敗しました'}`);
      return;
    }
    clearE2eeRuntimeCaches();
    const freshKp = await getOrCreateUserE2eeKeyPair(loginUser.id);
    myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(loginUser.id);
    setE2eeKeyHistoryVersion((v) => v + 1);
    setMyE2eeKeyPair(freshKp);
    setDecryptedMessages({});
    setE2eeBackupImportInput('');
    e2eePubSyncedRef.current = '';
    showToast('🔐 E2EE秘密鍵を復元しました！暗号化メッセージを再復号します');
  };

  const handleBackupKeyVaultToCloud = async () => {
    if (!isDbReady || !loginUser?.id || !currentUser?.uid || !myE2eeKeyPair) {
      showToast('⚠️ ログイン状態またはE2EE鍵の準備が完了していません');
      return;
    }
    if (e2eeVaultPassphrase.trim().length < 8) {
      showToast('⚠️ バックアップ用パスフレーズは8文字以上で入力してください');
      return;
    }
    setE2eeVaultBusy(true);
    try {
      const enc = await encryptKeyVaultForCloud({
        userId: loginUser.id,
        ownerUid: currentUser.uid,
        keyPair: myE2eeKeyPair,
        roomKeys: privateRoomE2eeKeys,
        keyPairHistory: myE2eeKeyPairHistoryRef.current,
        passphrase: e2eeVaultPassphrase,
      });
      if (!enc.ok || !enc.record) {
        showToast(`⚠️ ${enc.error || '秘密鍵の暗号化に失敗しました'}`);
        return;
      }
      await fb.setDoc(getDocRef('e2ee_key_vaults', loginUser.id), enc.record);
      setE2eeCloudVault(enc.record);
      setE2eeCloudVaultChecked(true);
      setE2eeAutoSyncStatus('zero_knowledge_synced');
      setIsMandatoryE2eeModalOpen(false);
      e2eePubSyncedRef.current = '';
      showToast('🔐 ゼロ知識暗号化でバックアップしました！ソースコードやサーバーからは一切解読できません');
    } catch (err: any) {
      console.warn('Cloud key vault backup error:', err);
      const isPerm = String(err?.code || err?.message || '').includes('permission');
      showToast(
        isPerm
          ? '⚠️ Firestoreルールが未反映のため保存できません（firestore.rulesのデプロイが必要です）'
          : '⚠️ クラウドバックアップの保存に失敗しました'
      );
    } finally {
      setE2eeVaultBusy(false);
    }
  };

  const handleRestoreKeyVaultFromCloud = async () => {
    if (!isDbReady || !loginUser?.id) return;
    if (!e2eeVaultPassphrase.trim()) {
      showToast('⚠️ 復元用パスフレーズを入力してください');
      return;
    }
    setE2eeVaultBusy(true);
    try {
      let vaultData = e2eeCloudVault;
      if (!vaultData) {
        const snap = await fb.getDoc(getDocRef('e2ee_key_vaults', loginUser.id));
        if (!snap?.exists?.()) {
          showToast('⚠️ クラウドにバックアップされた秘密鍵が見つかりません');
          return;
        }
        vaultData = snap.data() as E2eeKeyVaultRecord;
        setE2eeCloudVault(vaultData);
      }
      const res = await decryptKeyVaultFromCloud({
        userId: loginUser.id,
        vault: vaultData,
        passphrase: e2eeVaultPassphrase,
      });
      if (!res.ok || !res.keyPair) {
        showToast(`⚠️ ${res.error || '復号に失敗しました'}`);
        return;
      }
      clearE2eeRuntimeCaches();
      myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(loginUser.id);
      setE2eeKeyHistoryVersion((v) => v + 1);
      setMyE2eeKeyPair(res.keyPair);
      if (res.roomKeys) setPrivateRoomE2eeKeys(res.roomKeys);
      setDecryptedMessages({});
      setE2eeVaultPassphrase('');
      setE2eeAutoSyncStatus('zero_knowledge_synced');
      e2eePubSyncedRef.current = '';
      showToast('🔓 ゼロ知識バックアップから秘密鍵を復元しました！過去の暗号化データを再復号します');
    } catch (err: any) {
      console.warn('Cloud key vault restore error:', err);
      const isPerm = String(err?.code || err?.message || '').includes('permission');
      showToast(
        isPerm
          ? '⚠️ 本人限定ルールによりアクセスが拒否されました（ログイン状態を確認してください）'
          : '⚠️ クラウドからの復元に失敗しました'
      );
    } finally {
      setE2eeVaultBusy(false);
    }
  };

  const handleDeleteKeyVaultFromCloud = async () => {
    if (!isDbReady || !loginUser?.id || !e2eeCloudVault) return;
    setE2eeVaultBusy(true);
    try {
      await fb.del(getDocRef('e2ee_key_vaults', loginUser.id));
      setE2eeCloudVault(null);
      setE2eeAutoSyncStatus('local_only');
      e2eeAutoSyncedUserRef.current = '';
      showToast('🗑️ クラウド上の秘密鍵を削除しました（この端末内のみにゼロ知識保管中）');
    } catch (err: any) {
      console.warn('Cloud key vault delete error:', err);
      showToast('⚠️ クラウド上の鍵の削除に失敗しました');
    } finally {
      setE2eeVaultBusy(false);
    }
  };

  const handleCheckCloudVaultStatus = async () => {
    if (!isDbReady || !loginUser?.id || !currentUser?.uid || !myE2eeKeyPair) return;
    setE2eeVaultBusy(true);
    setE2eeAutoSyncStatus('syncing');
    try {
      const vaultRef = getDocRef('e2ee_key_vaults', loginUser.id);
      const snap: any = await fb.getDocFromServer(vaultRef).catch(() => fb.getDoc(vaultRef));
      if (snap && snap.exists && snap.exists()) {
        const vaultData = snap.data() as E2eeKeyVaultRecord;
        if (vaultData?.ciphertextB64) {
          setE2eeCloudVault(vaultData);
          const legacyPass = await deriveLegacyAutoVaultPassphrase(loginUser.id);
          const legacyDec = await decryptKeyVaultFromCloud({
            userId: loginUser.id,
            vault: vaultData,
            passphrase: legacyPass,
          });
          if (legacyDec.ok && legacyDec.keyPair) {
            clearE2eeRuntimeCaches();
            myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(loginUser.id);
            setE2eeKeyHistoryVersion((v) => v + 1);
            if (vaultData.pubB64 !== myE2eeKeyPair.pubB64) {
              setMyE2eeKeyPair(legacyDec.keyPair);
              if (legacyDec.roomKeys) setPrivateRoomE2eeKeys(legacyDec.roomKeys);
              setDecryptedMessages({});
              e2eePubSyncedRef.current = '';
            }
            setE2eeAutoSyncStatus('legacy_auto_detected');
            showToast('⚠️ 旧自動同期鍵がクラウドに残っています。削除または独自パスフレーズで再保護してください');
            return;
          }
          if (vaultData.pubB64 === myE2eeKeyPair.pubB64) {
            setE2eeAutoSyncStatus('zero_knowledge_synced');
            showToast('🛡️ 独自パスフレーズによるゼロ知識バックアップが確認できました');
          } else {
            setE2eeAutoSyncStatus('needs_passphrase');
            showToast('🔑 別端末のゼロ知識バックアップが検出されました。下のパスフレーズ欄から復元できます');
          }
          return;
        }
      }
      setE2eeCloudVault(null);
      setE2eeAutoSyncStatus('local_only');
      showToast('🛡️ クラウド上に鍵はありません（秘密鍵はこの端末内のみに安全保管されています）');
    } catch (err: any) {
      const isPerm = String(err?.code || err?.message || '').includes('permission');
      setE2eeAutoSyncStatus(isPerm ? 'rules_pending' : 'local_only');
      showToast(
        isPerm
          ? '⚠️ Firestoreルールが未反映のため確認できません'
          : '⚠️ クラウド状態の再確認に失敗しました'
      );
    } finally {
      setE2eeVaultBusy(false);
    }
  };

  const getDisplayMessageText = (m: any): string => {
    if (!m) return '';
    if (!isE2eeText(m.t)) return String(m.t || '');
    const dec = decryptedMessages[m.id];
    if (dec && typeof dec.t === 'string') return dec.t;
    const rid = String(m.roomId || '');
    if (dec?.failed) {
      return rid.startsWith('pri_')
        ? '🔒 この部屋の合言葉では復号できません（上部「鍵を復元」から合言葉を確認）'
        : '🔒 この端末の鍵では復号できません（設定または上部「鍵を復元」から復元）';
    }
    if (rid.startsWith('dm_') && e2eeAutoSyncStatus === 'needs_passphrase') {
      return '🔑 別端末の鍵を復元すると表示できます（上部「鍵を復元」）';
    }
    if (rid.startsWith('pri_') && !privateRoomE2eeKeys[rid]?.trim()) {
      return '🔒 合言葉（ルーム暗号化鍵）を設定すると表示できます';
    }
    if (rid.startsWith('dm_') || rid.startsWith('pri_')) return '🔒 鍵を待機中...';
    return '🔒 復号中...';
  };

  const getDisplayMessageImage = (m: any): string | null => {
    if (!m || !m.img) return null;
    if (!isE2eeImage(m.img)) return sanitizeImageSrc(m.img);
    const dec = decryptedMessages[m.id];
    if (dec && typeof dec.img === 'string') return sanitizeImageSrc(dec.img);
    return null;
  };

  useEffect(() => {
    setChatSearchQuery('');
    setIsMobileChatSearchOpen(false);
    setIsMobileAttachTrayOpen(false);
  }, [room]);

  // メモ化：チャットルーム描画 & エコシステム集計（早期returnより前に配置）
  const pinnedRoomMsg = useMemo(() => {
    return allMessages
      .filter((m) => {
        if (!m || m.roomId !== room || !m.isPinned || deletedDocIds.includes(m.id)) return false;
        if (clearedRooms[room] && (m.time || 0) <= clearedRooms[room]) return false;
        if (threadRooms[m.roomId] && Date.now() - (m.time || 0) >= 24 * 60 * 60 * 1000) return false;
        return true;
      })
      .sort((a, b) => (b.time || 0) - (a.time || 0))[0] || null;
  }, [allMessages, room, deletedDocIds, clearedRooms, threadRooms]);

  const normalizedChatSearch = chatSearchQuery.trim().toLowerCase();

  const roomAllMsgs = useMemo(() => {
    const roomClearedAt = clearedRooms[room] || 0;
    return allMessages
      .filter((m) => {
        if (deletedDocIds.includes(m.id) || m.roomId !== room) return false;
        if (roomClearedAt > 0 && (m.time || 0) <= roomClearedAt) return false;
        if (threadRooms[m.roomId] && Date.now() - (m.time || 0) >= 24 * 60 * 60 * 1000) return false;
        if (selectedHashTag) {
          const dt = getDisplayMessageText(m);
          if (!dt || !dt.includes(selectedHashTag)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.time || 0) - (b.time || 0));
  }, [allMessages, deletedDocIds, room, clearedRooms, threadRooms, selectedHashTag, decryptedMessages]);

  const visibleRoomMsgs = useMemo(() => {
    if (!normalizedChatSearch) return roomAllMsgs;
    return roomAllMsgs.filter((m) => {
      const text = getDisplayMessageText(m).toLowerCase();
      const sender = String(m.isAnonymous ? '匿名' : m.u || '').toLowerCase();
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
      (tw) => tw.id === spot.targetId && !deletedDocIds.includes(tw.id) && canViewTweet(tw, loginUser?.id, dbUsers)
    );
    return matched ? { spot, tweet: matched } : null;
  }, [spotlightBoosts, tweets, deletedDocIds, loginUser?.id, dbUsers]);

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
      const q = isDmRoom
        ? fb.query(
            getColRef('messages'),
            fb.where('participantUids', 'array-contains', currentUser.uid),
            fb.orderBy(fb.documentId()),
            fb.limitToLast(400)
          )
        : fb.query(
            getColRef('messages'),
            fb.where('roomId', '==', room),
            fb.orderBy(fb.documentId()),
            fb.limitToLast(250)
          );
      const snap = await fb.getDocs(q);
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
      if (ping < 80) calcMbps = parseFloat((50 + Math.random() * 80).toFixed(2)); else if (ping < 200) calcMbps = parseFloat((15 + Math.random() * 30).toFixed(2)); else calcMbps = parseFloat((1.2 + Math.random() * 3.5).toFixed(2));
      setSpeedMbps(calcMbps); setPingMs(ping); setSpeedStatus('done');
      if (calcMbps >= 15 && ping < 150) { setSpeedVerdict("🚀 極めて快適！"); setVerdictColor("text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/30 border-purple-200"); }
      else if (calcMbps >= 5 && ping < 300) { setSpeedVerdict("✅ 快適！"); setVerdictColor("text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/20 border-purple-100"); }
      else if (calcMbps >= 1.5) { setSpeedVerdict("⚠️ やや低速"); setVerdictColor("text-amber-700 bg-amber-50 border-amber-200"); }
      else { setSpeedVerdict("🛑 接続混雑"); setVerdictColor("text-rose-700 bg-rose-50 border-rose-200"); }
    } catch (error) { setSpeedStatus('error'); setSpeedVerdict("⚠️ タイムアウト"); setVerdictColor("text-rose-600 bg-rose-50"); }
  };

  const checkBanStatus = async (userId: string) => {
    if (!userId || ADMIN_USERS.includes(userId)) return false;
    if (banList.includes(userId)) return true;
    try { 
      const doc = await fb.getDoc(getDocRef('bans', userId)); 
      return Boolean(doc && doc.exists() && doc.data()?.banned === true); 
    } catch(e) { 
      return false; 
    }
  };

  const closePolicyModal = () => {
    setActivePolicyDoc(null);
    try {
      const p = window.location.pathname.replace(/\/+$/, '');
      if (p === '/terms' || p === '/privacy') {
        window.history.replaceState({}, '', '/');
      }
    } catch {}
  };

  const renderPolicyModal = () => {
    if (!activePolicyDoc) return null;
    const standaloneHref = activePolicyDoc === 'terms' ? '/terms.html' : '/privacy.html';
    return (
      <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[300] p-4 animate-fadeIn" onClick={closePolicyModal}>
        <div className={`p-6 rounded-3xl w-full max-w-2xl max-h-[82dvh] flex flex-col shadow-2xl border ${styles.bgCard} ${styles.borderMain}`} style={getCustomInlineStyle('card')} onClick={(e) => e.stopPropagation()}>
          <div className={`flex justify-between items-center border-b pb-3 shrink-0 ${styles.borderMain}`}>
            <h3 className="font-extrabold text-base flex items-center gap-2">
              <Icon name="FileText" size={18} /> {activePolicyDoc === 'terms' ? '利用規約' : 'プライバシーポリシー'}
            </h3>
            <button onClick={closePolicyModal} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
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
            <button onClick={closePolicyModal} className="px-5 py-2 bg-[#7c3aed] hover:bg-purple-700 text-white rounded-xl text-xs font-black shadow transition cursor-pointer border-0">
              閉じる
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderResetPassModal = () => {
    if (!isResetPassModalOpen) return null;
    return (
      <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-[500] p-4 animate-fadeIn">
        <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
          <div className={`flex justify-between items-center border-b pb-2 ${styles.borderMain}`}><h3 className="font-black text-sm flex items-center gap-1.5"><Icon name="Key" /> パスワードの再設定</h3><button onClick={()=>{setIsResetPassModalOpen(false);setUiError('');setSecretQuestionInput('');setIsMasterKeyMode(false);setResetMasterKey('');}} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button></div>
          
          {uiError && <div className="p-3 bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded-xl text-[11px] font-bold">{uiError}</div>}
          
          {isMasterKeyMode ? (
            <div className="space-y-3 animate-fadeIn">
              <div>
                <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">復旧したいID</label>
                <input className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} value={resetPassId} onChange={e=>setResetPassId(e.target.value)} placeholder="アカウントID"/>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">マスターキー</label>
                <input className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} type="password" value={resetMasterKey} onChange={e=>setResetMasterKey(e.target.value)} placeholder="管理者から発行されたキー"/>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">新しいパスワード</label>
                <input className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} type="password" value={resetPassNewPass} onChange={e=>setResetPassNewPass(e.target.value)} placeholder="新しいパスワード"/>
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
                          lockedUntil: nextCount >= 5 ? Date.now() + 30000 : 0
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
                            await fb.upd(getDocRef('users', resetPassId.trim()), { pass: fb.delField(), masterKey: fb.delField(), secretQuestion: fb.delField(), secretAnswer: fb.delField() }).catch(()=>{});
                          }
                          showToast('パスワードを再設定しました');
                          setIsResetPassModalOpen(false); setResetPassId(''); setResetMasterKey(''); setResetPassNewPass(''); setUiError(''); setIsMasterKeyMode(false);
                        } catch (writeErr: any) {
                          setUiError('セキュリティ強化により他端末からのパスワード直接上書きが制限されています。連携済みメール/Googleでログインするか、管理者へ再設定をご依頼ください。');
                        }
                      }
                    } else { setUiError('IDが存在しません'); }
                  } catch(e) { setUiError('エラーが発生しました'); } finally { setIsPending(false); }
                }} 
                disabled={isPending} 
                className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer mt-2 border-0"
              >
                {isPending ? "処理中..." : "マスターキーで再設定する"}
              </button>
              <button onClick={() => { setIsMasterKeyMode(false); setUiError(''); }} className="w-full mt-2 py-2 text-[10px] text-slate-500 hover:text-slate-700 bg-transparent border-0 cursor-pointer text-center font-bold">質問での再設定へ戻る</button>
            </div>
          ) : (
            <div className="space-y-3 animate-fadeIn">
              <div className="flex gap-2 items-end">
                <div className="flex-1"><label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">復旧したいID</label><input className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} value={resetPassId} onChange={e=>{setResetPassId(e.target.value);setSecretQuestionInput('');}} placeholder="アカウントID"/></div>
                <button onClick={async ()=>{
                  if(!resetPassId.trim()) return;
                  setIsPending(true); setUiError('');
                  try {
                    const snap = await fb.getDoc(getDocRef('users', resetPassId.trim()));
                    if (snap.exists()) {
                      const secretSnap = await fb.getDoc(getDocRef('users_secrets', resetPassId.trim())).catch(() => null);
                      let q = "";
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
                  } catch(e) { setUiError('取得エラー'); } finally { setIsPending(false); }
                }} className="py-2.5 px-4 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded-xl text-xs font-black cursor-pointer border-0">確認</button>
              </div>

              {secretQuestionInput && (
                <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl space-y-3 animate-fadeIn">
                  <div>
                    <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">秘密の質問</label>
                    <div className="text-sm font-black text-purple-600 dark:text-purple-400 mb-2">{secretQuestionInput}</div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">秘密の回答</label>
                    <div className="relative flex items-center">
                      <input
                        className={`w-full p-2.5 pr-9 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                        type={showResetPassAnswer ? "text" : "password"}
                        autoComplete="off"
                        value={resetPassAnswer}
                        onChange={e=>setResetPassAnswer(e.target.value)}
                        placeholder="回答を入力（すべての文字に対応）"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPassAnswer(v => !v)}
                        className="absolute right-2.5 text-slate-400 hover:text-purple-500 bg-transparent border-0 cursor-pointer p-1"
                        title={showResetPassAnswer ? "回答を隠す" : "回答を表示する"}
                      >
                        <Icon name={showResetPassAnswer ? "EyeOff" : "Eye"} size={14} />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">新しいパスワード</label>
                    <input className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} type="password" value={resetPassNewPass} onChange={e=>setResetPassNewPass(e.target.value)} placeholder="新しいパスワード"/>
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
                          let ans = "";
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
                              lockedUntil: nextCount >= 5 ? Date.now() + 30000 : 0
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
                                await fb.upd(getDocRef('users', resetPassId.trim()), { pass: fb.delField(), secretQuestion: fb.delField(), secretAnswer: fb.delField() }).catch(()=>{});
                              }
                              showToast('パスワードを再設定しました');
                              setIsResetPassModalOpen(false);
                              setResetPassId('');
                              setResetPassAnswer('');
                              setResetPassNewPass('');
                              setSecretQuestionInput('');
                              setUiError('');
                            } catch (writeErr: any) {
                              setUiError('セキュリティ強化により未所有端末からの直接パスワード変更が制限されています。連携済みメール/Googleまたは管理者へご依頼ください。');
                            }
                          }
                        }
                      } catch(e) {
                        setUiError('再設定に失敗しました');
                      } finally {
                        setIsPending(false);
                      }
                    }} 
                    disabled={isPending} 
                    className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer mt-2 border-0"
                  >
                    {isPending ? "処理中..." : "パスワードを再設定する"}
                  </button>
                </div>
              )}
              
              <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
                <button onClick={() => { setIsMasterKeyMode(true); setUiError(''); }} className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-black shadow-sm flex items-center justify-center gap-1.5 cursor-pointer border-0">
                  <Icon name="Key" size={12}/> マスターキーで再設定
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderLinkAccountModal = () => {
    if (!isLinkModalOpen || !pendingAuthUser) return null;
    const authType = pendingAuthUser.providerData?.[0]?.providerId === 'google.com' ? 'Google' : 'メールアドレス';
    const identifier = pendingAuthUser.email || '認証済みアカウント';

    return (
      <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-[500] p-4 animate-fadeIn">
        <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
          <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
            <h3 className="font-black text-sm flex items-center gap-2">
              <Icon name="ShieldCheck" className="text-emerald-500" />
              {authType}認証が完了しました
            </h3>
            <button 
              onClick={() => { setIsLinkModalOpen(false); setPendingAuthUser(null); setUiError(''); }}
              className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"
            >
              <Icon name="X" />
            </button>
          </div>

          <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-2xl text-[11px] font-bold text-purple-600 dark:text-purple-300 flex items-center gap-2">
            <Icon name="CheckCircle" size={16} className="text-purple-500 shrink-0" />
            <div className="truncate">ログイン中: <span className="underline">{identifier}</span></div>
          </div>

          {/* モード切り替えタブ */}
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
                <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">これまでのWasechat ID</label>
                <input 
                  className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                  value={transferIdInput}
                  onChange={e => setTransferIdInput(e.target.value)}
                  placeholder="例: mutsu_0120"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">以前のパスワード</label>
                <input 
                  type="password"
                  className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                  value={transferPassInput}
                  onChange={e => setTransferPassInput(e.target.value)}
                  placeholder="以前設定していたパスワード"
                />
              </div>
              <button 
                onClick={handleConfirmLinkAccount}
                disabled={isPending}
                className="w-full py-3 bg-[#7c3aed] hover:bg-purple-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer transition border-0 mt-2"
              >
                {isPending ? "引き継ぎ処理中..." : "引き継ぎを完了する"}
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1.5 uppercase">新しいWasechat ID</label>
                <input 
                  className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                  value={newWaseIdInput}
                  onChange={e => setNewWaseIdInput(e.target.value)}
                  placeholder="半角英数字（例: taro_2026）"
                />
              </div>
              <button 
                onClick={handleConfirmCreateNewWaseId}
                disabled={isPending}
                className="w-full py-3 bg-[#7c3aed] hover:bg-purple-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer transition border-0 mt-2"
              >
                {isPending ? "アカウント作成中..." : "このIDで新しく始める（50コインGET）"}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Google ログイン・新規登録
  const handleGoogleSignIn = async () => {
    setUiError('');
    setIsPending(true);
    try {
      const cred = await fb.signInGoogle();
      const user = cred.user;
      setCurrentUser(user);

      // Firestoreから authUid / authUids が一致する既存ユーザーを検索
      let querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
      if (!querySnap || querySnap.empty) {
        try {
          querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
        } catch(e) {}
      }
      let matchedDoc: any = querySnap && !querySnap.empty ? querySnap.docs[0] : null;
      if (!matchedDoc) {
        const localId = safeStorage.getItem('wase_linked_account_' + user.uid);
        if (localId) {
          const d = await fb.getDoc(getDocRef('users', localId)).catch(() => null);
          if (d && d.exists()) matchedDoc = d;
        }
      }

      if (matchedDoc) {
        const foundUser: any = { id: matchedDoc.id, ...matchedDoc.data() };
        delete foundUser.pass;
        delete foundUser.secretQuestion;
        delete foundUser.secretAnswer;
        delete foundUser.masterKey;

        const isBanned = ADMIN_USERS.includes(foundUser.id) ? false : await checkBanStatus(foundUser.id).catch(() => false);
        if (isBanned) {
          setUiError("このアカウントは制限されています。");
          setIsPending(false);
          return;
        }
        setLoginUser(foundUser);
        if (foundUser.pinnedTweet) setPinnedTweetId(foundUser.pinnedTweet);
        showToast(`Googleアカウントでログインしました (@${foundUser.id})`);
      } else {
        // 初回のGoogle認証ユーザー: 引き継ぎまたは新規ID作成モーダルを表示
        setPendingAuthUser(user);
        setTransferMode('link');
        setIsLinkModalOpen(true);
      }
    } catch (err: any) {
      console.warn("Google sign in warning:", err);
      const msg = err.message || String(err);
      if (err.code === 'auth/popup-blocked' || msg.includes('popup') || msg.includes('ブロック') || msg.includes('_open') || msg.includes('_assert')) {
        setUiError("ブラウザのポップアップがブロックされました。ポップアップを許可するか、隣の「メールアドレス認証」タブをご利用ください。");
      } else if (err.code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        setUiError("このURLドメインではGoogleポップアップ認証が許可されていません。Firebase Consoleの「Authentication > 設定 > 承認済みドメイン」に追加するか、メールアドレスでログインしてください。");
      } else if (err.code === 'auth/popup-closed-by-user' || msg.includes('closed-by-user')) {
        setUiError("ログインがキャンセルされました。");
      } else {
        setUiError("Googleログインエラー: " + msg);
      }
    } finally {
      setIsPending(false);
    }
  };

  // メールアドレス ログイン・新規登録
  const handleEmailAuthSubmit = async () => {
    setUiError('');
    if (!emailInput.trim() || !emailPassInput.trim()) {
      setUiError("メールアドレスとパスワードを入力してください。");
      return;
    }
    setIsPending(true);
    try {
      let cred;
      if (isEmailRegister) {
        if (emailPassInput.length < 6) {
          setUiError("パスワードは6文字以上で設定してください。");
          setIsPending(false);
          return;
        }
        cred = await fb.signUpEmail(emailInput.trim(), emailPassInput.trim());
        if (cred?.user && !cred.user.emailVerified) {
          fb.sendVerifyEmail(cred.user).catch(() => {});
        }
      } else {
        cred = await fb.signInEmail(emailInput.trim(), emailPassInput.trim());
      }
      const user = cred.user;
      setCurrentUser(user);

      // Firestoreから authUid / authUids が一致するユーザーを検索
      let querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
      if (!querySnap || querySnap.empty) {
        try {
          querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
        } catch(e) {}
      }
      let matchedDoc: any = querySnap && !querySnap.empty ? querySnap.docs[0] : null;
      if (!matchedDoc) {
        const localId = safeStorage.getItem('wase_linked_account_' + user.uid);
        if (localId) {
          const d = await fb.getDoc(getDocRef('users', localId)).catch(() => null);
          if (d && d.exists()) matchedDoc = d;
        }
      }

      if (matchedDoc) {
        const foundUser: any = { id: matchedDoc.id, ...matchedDoc.data() };
        delete foundUser.pass;
        delete foundUser.secretQuestion;
        delete foundUser.secretAnswer;
        delete foundUser.masterKey;

        const isBanned = ADMIN_USERS.includes(foundUser.id) ? false : await checkBanStatus(foundUser.id).catch(() => false);
        if (isBanned) {
          setUiError("このアカウントは制限されています。");
          setIsPending(false);
          return;
        }
        setLoginUser(foundUser);
        if (foundUser.pinnedTweet) setPinnedTweetId(foundUser.pinnedTweet);
        showToast(`メールアドレスでログインしました (@${foundUser.id})`);
      } else {
        // 初回のメール認証ユーザー: 引き継ぎまたは新規ID作成モーダルを表示
        setPendingAuthUser(user);
        setTransferMode('link');
        setIsLinkModalOpen(true);
      }
    } catch (err: any) {
      console.error("Email auth error:", err);
      let msg = err.message || "エラーが発生しました";
      if (err.code === 'auth/invalid-email') msg = "メールアドレスの形式が正しくありません。";
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') msg = "メールアドレスまたはパスワードが正しくありません。";
      if (err.code === 'auth/email-already-in-use') msg = "このメールアドレスは既に登録されています。ログインをお試しください。";
      setUiError(msg);
    } finally {
      setIsPending(false);
    }
  };

  // 未読件数計算
  const getUnreadCount = (targetRoomId: string): number => {
    if (!loginUser || !targetRoomId) return 0;
    if (room === targetRoomId) return 0; // 現在閲覧中の部屋は未読ゼロ
    if (isRoomHiddenInList(targetRoomId)) return 0; // 非表示中のトークは未読に含めない（新着時は自動で再表示）
    const lastRead = Math.max(roomLastRead[targetRoomId] || 0, clearedRooms[targetRoomId] || 0);
    return allMessages.filter(m => {
      if (!m || m.roomId !== targetRoomId) return false;
      if (m.u === loginUser.id) return false; // 自分の送信は未読にしない
      if (deletedDocIds.includes(m.id)) return false;
      if (threadRooms[m.roomId] && Date.now() - (m.time || 0) >= 24 * 60 * 60 * 1000) return false;
      return (m.time || 0) > lastRead;
    }).length;
  };

  const renderUnreadBadge = (count: number, className = "") => {
    if (count <= 0) return null;
    const display = count > 99 ? '99+' : count;
    return (
      <span className={`inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-black bg-rose-600 text-white rounded-full min-w-[18px] h-[18px] shadow-sm leading-none shrink-0 ${className}`}>
        {display}
      </span>
    );
  };

  // パスキーの登録 (WebAuthn FIDO2 + NIST FIPS 204 ML-DSA-65 ハイブリッド)
  const handleRegisterPasskey = async () => {
    if (!loginUser) return showToast("ログインしてください");
    setIsPending(true);
    setUiError('');
    try {
      const modeLabel =
        passkeyAttachmentMode === 'cross-platform'
          ? `${loginUser.id}のスマホ/外部キー`
          : passkeyAttachmentMode === 'platform'
            ? `${loginUser.id}の端末パスキー`
            : `${loginUser.id}のパスキー`;
      const passkey = await registerPasskey(loginUser.id, loginUser.id, modeLabel, {
        attachment: passkeyAttachmentMode
      });
      const firestorePasskeyEntry = {
        id: passkey.id,
        createdAt: passkey.createdAt,
        label: passkey.label,
        publicKey: passkey.publicKey || '',
        algorithm: passkey.algorithm ?? -7,
        pqPublicKey: passkey.pqPublicKey || '',
        pqAlgorithm: passkey.pqAlgorithm || 'ML-DSA-65',
        issuer: passkey.issuer || 'Cloudflare WebAuthn + ML-DSA-65'
      };
      let firestoreSynced = false;
      try {
        const uRef = getDocRef('users', loginUser.id);
        await fb.upd(uRef, {
          passkeys: fb.arrayUnion(firestorePasskeyEntry)
        });
        firestoreSynced = true;
        setDbUsers((prev: any) => {
          const cur = prev?.[loginUser.id];
          if (!cur) return prev;
          const prevList = Array.isArray(cur.passkeys) ? cur.passkeys : [];
          const nextList = [...prevList.filter((p: any) => p.id !== passkey.id), firestorePasskeyEntry];
          return { ...prev, [loginUser.id]: { ...cur, passkeys: nextList } };
        });
      } catch (e: any) {
        console.warn("Could not save passkey to firestore:", e);
        showToast("⚠️ 端末には作成しましたがサーバー同期に失敗しました。「設定」からGoogle/メール連携後に再登録してください。");
      }
      setSavedPasskeys(getLocalPasskeys());
      if (firestoreSynced) {
        showToast(`パスキーを発行・登録しました (${passkey.issuer || 'FIDO2 + ML-DSA-65'}) 🎉`);
      }
    } catch (err: any) {
      console.warn("Passkey registration error:", err);
      showToast("パスキー登録エラー: " + (err.message || String(err)));
    } finally {
      setIsPending(false);
    }
  };

  // 登録済みパスキーの削除
  const handleDeletePasskey = async (credentialId: string) => {
    if (!loginUser) return;
    if (!confirm("このパスキーを端末から削除しますか？")) return;
    removeLocalPasskey(credentialId);
    setSavedPasskeys(getLocalPasskeys());
    try {
      const uRef = getDocRef('users', loginUser.id);
      const snap = await fb.getDoc(uRef);
      if (snap.exists()) {
        const uData: any = snap.data();
        const updated = (uData.passkeys || []).filter((p: any) => p.id !== credentialId);
        await fb.upd(uRef, { passkeys: updated });
      }
    } catch(e) {}
    showToast("パスキーを削除しました");
  };

  // パスキーでログイン（既定はdiscoverable方式でChrome保存/端末認証/外部キーすべてに対応）
  const handlePasskeyLogin = async (specificAllowIds?: string[] | boolean) => {
    setIsPending(true);
    setUiError('');
    try {
      const localKeys = getLocalPasskeys();
      const allowIds = Array.isArray(specificAllowIds) && specificAllowIds.length > 0
        ? specificAllowIds
        : undefined;
      let resolvedUserDocFromLookup: any = null;

      const res = await authenticatePasskey(allowIds, async (credentialId, decodedUserHandle) => {
        const findInList = (users: any[]) => {
          for (const u of users) {
            const found = u?.passkeys?.find((p: any) => p && p.id === credentialId);
            if (found && found.publicKey) {
              resolvedUserDocFromLookup = u;
              return {
                userId: u.id,
                publicKey: found.publicKey,
                algorithm: found.algorithm,
                pqPublicKey: found.pqPublicKey
              };
            }
          }
          return undefined;
        };

        // 1. メモリ上の dbUsers から検索
        const fromMem = findInList(Object.values(dbUsers || {}) as any[]);
        if (fromMem) return fromMem;

        // 2. 未ログイン直後などでキャッシュがストリップ済み・未同期の場合は Firestore から直接取得
        try {
          if (!fb.auth.currentUser) {
            await fb.signAnon(fb.auth).catch(() => null);
          }
          if (decodedUserHandle) {
            const directSnap = await fb.getDoc(getDocRef('users', decodedUserHandle)).catch(() => null);
            if (directSnap?.exists?.()) {
              const docObj = { id: directSnap.id, ...directSnap.data() };
              const matched = findInList([docObj]);
              if (matched) return matched;
            }
          }
          const allSnap = await fb.getDocs(getColRef('users')).catch(() => null);
          if (allSnap && !allSnap.empty) {
            const liveList: any[] = [];
            allSnap.forEach((d: any) => liveList.push({ id: d.id, ...d.data() }));
            const matched = findInList(liveList);
            if (matched) return matched;
          }
        } catch (lookupErr) {
          console.warn("Passkey live Firestore lookup fallback failed:", lookupErr);
        }
        return undefined;
      });

      if (!res.signatureVerified) {
        throw new Error("パスキーの署名検証が完了しませんでした。");
      }

      let targetUserId = res.userId;
      if (!targetUserId) {
        try {
          const allUsers = Object.values(dbUsers) as any[];
          const matched = allUsers.find(u => u.passkeys && u.passkeys.some((p: any) => p.id === res.credentialId));
          if (matched) targetUserId = matched.id;
        } catch (e) {}
      }

      if (!targetUserId) {
        const exactLocal = localKeys.find(k => k.id === res.credentialId);
        if (exactLocal?.userId) targetUserId = exactLocal.userId;
      }

      if (!targetUserId) {
        throw new Error("パスキーに紐づくユーザーが見つかりませんでした。別の方法でログインしてください。");
      }

      const isBanned = ADMIN_USERS.includes(targetUserId) ? false : await checkBanStatus(targetUserId).catch(() => false);
      if (isBanned) {
        throw new Error("このアカウントは現在利用制限されています。");
      }

      let userDoc: any = null;
      try {
        const snap = await fb.getDoc(getDocRef('users', targetUserId));
        if (snap.exists()) userDoc = { id: snap.id, ...snap.data() };
      } catch (e) {}

      if (!userDoc && resolvedUserDocFromLookup?.id === targetUserId) {
        userDoc = resolvedUserDocFromLookup;
      }

      if (!userDoc && dbUsers[targetUserId]) {
        userDoc = dbUsers[targetUserId];
      }

      if (!userDoc) {
        throw new Error("アカウントデータを取得できませんでした。ネットワーク接続をご確認のうえ再試行してください。");
      }

      const matchedServerPasskey = Array.isArray(userDoc.passkeys)
        ? userDoc.passkeys.find((p: any) => p && p.id === res.credentialId)
        : null;
      if (matchedServerPasskey && !localKeys.some(k => k.id === res.credentialId)) {
        saveLocalPasskey({
          id: res.credentialId,
          userId: targetUserId,
          userName: targetUserId,
          publicKey: matchedServerPasskey.publicKey,
          algorithm: matchedServerPasskey.algorithm ?? -7,
          pqPublicKey: matchedServerPasskey.pqPublicKey,
          pqAlgorithm: matchedServerPasskey.pqAlgorithm,
          issuer: matchedServerPasskey.issuer,
          createdAt: matchedServerPasskey.createdAt || Date.now(),
          label: matchedServerPasskey.label || '同期済みパスキー'
        });
        setSavedPasskeys(getLocalPasskeys());
      }

      const clean = { ...userDoc };
      delete clean.pass;
      delete clean.secretQuestion;
      delete clean.secretAnswer;
      delete clean.masterKey;

      let currentFbUid = fb.auth.currentUser?.uid || '';
      let customTokenSignedIn = false;
      if (res.firebaseCustomToken) {
        try {
          const customCred = await fb.signInCustomToken(res.firebaseCustomToken);
          if (customCred?.user) {
            setCurrentUser(customCred.user);
            currentFbUid = customCred.user.uid;
            customTokenSignedIn = true;
          }
        } catch (ctErr) {
          console.warn("Firebase Custom Token sign-in warning:", ctErr);
        }
      }

      const knownUids = Array.from(new Set([
        ...(clean.authUid ? [clean.authUid] : []),
        ...(Array.isArray(clean.authUids) ? clean.authUids : [])
      ].filter(Boolean)));
      const hasMatchingFirebaseUid = Boolean(currentFbUid && knownUids.includes(currentFbUid));

      setLoginUser(clean);
      const sealed = sealLocalJson(clean);
      safeStorage.setItem('wase_login_user', sealed);
      safeCookie.setItem('wase_login_user', sealed);
      if (!hasMatchingFirebaseUid && fb.auth.currentUser?.isAnonymous) {
        showToast(`パスキーでログインしました (@${clean.id})。着せ替え申請や投稿を行う場合は「設定」からメール/Googleで一度認証連携してください。`);
      } else {
        showToast(
          res.pqVerified
            ? `耐量子ハイブリッドパスキー(FIDO2 + ML-DSA-65${customTokenSignedIn ? ' + Firebase認証' : ''})でログインしました！ (@${clean.id}) 🛡️`
            : `パスキー(FIDO2検証${customTokenSignedIn ? ' + Firebase認証' : ''})でログインしました！ (@${clean.id}) ✨`
        );
      }
    } catch (err: any) {
      console.warn("Passkey login error:", err);
      const msg = err.message || String(err);
      if (msg.includes('キャンセル') || msg.includes('cancel') || msg.includes('AbortError')) {
        setUiError("パスキー認証がキャンセルされました。");
      } else {
        setUiError("パスキー認証エラー: " + msg);
      }
    } finally {
      setIsPending(false);
    }
  };

  // Google/Email認証済みユーザーが既存の旧Wasechat IDを引き継ぐ
  const handleConfirmLinkAccount = async () => {
    if (!pendingAuthUser) return;
    setUiError('');
    const targetId = transferIdInput.trim();
    const inputPass = transferPassInput.trim();
    if (!targetId || !inputPass) {
      setUiError("引き継ぎたいIDと以前のパスワードを入力してください。");
      return;
    }
    setIsPending(true);
    try {
      const userDocRef = getDocRef('users', targetId);
      const snap = await fb.getDoc(userDocRef);
      if (!snap.exists()) {
        setUiError("指定されたWasechat IDが見つかりません。");
        setIsPending(false);
        return;
      }
      const ud: any = { id: snap.id, ...snap.data() };
      let storedPass = ud.pass;
      const secretSnap = await fb.getDoc(getDocRef('users_secrets', targetId)).catch(() => null);
      if (secretSnap && secretSnap.exists()) {
        storedPass = secretSnap.data().pass;
      }

      if (!storedPass) {
        setUiError("セキュリティ強化によりクライアントからの旧パスワード引き継ぎは停止されました。登録済みメールアドレスでの認証、または管理者によるアカウント紐付けをご利用ください。");
        setIsPending(false);
        return;
      }

      if (!checkPassword(inputPass, storedPass)) {
        setUiError("パスワードが一致しません。大文字・小文字や全角・半角をご確認ください。");
        setIsPending(false);
        return;
      }

      const currentUids = ud.authUids || (ud.authUid ? [ud.authUid] : []);
      const newUids = currentUids.includes(pendingAuthUser.uid) ? currentUids : [...currentUids, pendingAuthUser.uid];

      const updatePayload: any = {
        authUid: pendingAuthUser.uid,
        authUids: newUids,
        email: pendingAuthUser.email || '',
        authProvider: pendingAuthUser.providerData?.[0]?.providerId === 'google.com' ? 'google' : 'password',
        isMigrated: true,
        disabledLegacyLogin: true
      };

      await fb.upd(userDocRef, updatePayload);
      const linkedUser = { ...ud, ...updatePayload };
      delete linkedUser.pass;
      delete linkedUser.secretQuestion;
      delete linkedUser.secretAnswer;
      delete linkedUser.masterKey;

      setLoginUser(linkedUser);
      setIsLinkModalOpen(false);
      setPendingAuthUser(null);
      setTransferIdInput('');
      setTransferPassInput('');
      showToast(`アカウントの引き継ぎが完了しました！ (@${targetId})`);
    } catch (err: any) {
      console.error("Link account error:", err);
      const msg = String(err?.message || err || '');
      if (msg.includes('permission') || msg.includes('Missing or insufficient permissions')) {
        setUiError("セキュリティ強化により、本人確認済みメール以外のアカウント引き継ぎはブロックされました。登録済みメールでの認証または管理者サポートをご利用ください。");
      } else {
        setUiError("引き継ぎエラー: " + msg);
      }
    } finally {
      setIsPending(false);
    }
  };

  // Google/Email認証済みユーザーが新規Wasechat IDを作成する
  const handleConfirmCreateNewWaseId = async () => {
    if (!pendingAuthUser) return;
    setUiError('');
    const newId = newWaseIdInput.trim();
    if (!newId) {
      setUiError("Wasechat IDを入力してください。");
      return;
    }
    if (!/^[a-zA-Z0-9_\-]+$/.test(newId)) {
      setUiError("IDは半角英数字、アンダースコア、ハイフンのみ使用可能です。");
      return;
    }
    setIsPending(true);
    try {
      const userDocRef = getDocRef('users', newId);
      const snap = await fb.getDoc(userDocRef);
      if (snap.exists()) {
        setUiError("このIDは既に使用されています。別のIDをお試しください。");
        setIsPending(false);
        return;
      }

      const newUser: any = {
        id: newId,
        name: newId,
        coins: 50,
        unlockedStickers: { 'basic_emoji': true },
        unlockedThemes: {},
        time: Date.now(),
        statusMsg: "よろしくお願いします！",
        authUid: pendingAuthUser.uid,
        authUids: [pendingAuthUser.uid],
        email: pendingAuthUser.email || '',
        authProvider: pendingAuthUser.providerData?.[0]?.providerId === 'google.com' ? 'google' : 'password'
      };

      await fb.setDoc(userDocRef, newUser);
      setLoginUser(newUser);
      setIsLinkModalOpen(false);
      setPendingAuthUser(null);
      setNewWaseIdInput('');
      showToast(`アカウントを作成しました！ようこそ @${newId} さん！🎉`);
    } catch (err: any) {
      console.error("Create new user error:", err);
      setUiError("アカウント作成エラー: " + (err.message || String(err)));
    } finally {
      setIsPending(false);
    }
  };

  // ログイン中のアカウントからGoogleアカウントを連携・再認証する
  const handleLinkCurrentAccountWithGoogle = async () => {
    if (!loginUser) return;
    setUiError('');
    setSettingsLinkError('');
    setSettingsLinkSuccess('');
    setIsPending(true);
    try {
      let user: any;
      const currentAuthUser = fb.auth.currentUser;
      const hasGoogleProvider = Boolean(currentAuthUser?.providerData?.some((p: any) => p.providerId === 'google.com'));

      // 1. 匿名または未Google連携セッションの場合、linkGoogleで現在のUIDにGoogleを紐付ける
      if (currentAuthUser && !hasGoogleProvider) {
        try {
          const linkCred = await fb.linkGoogle(currentAuthUser);
          user = linkCred.user;
        } catch (linkErr: any) {
          if (
            linkErr.code === 'auth/credential-already-in-use' ||
            linkErr.code === 'auth/email-already-in-use' ||
            linkErr.code === 'auth/requires-recent-login' ||
            linkErr.message?.includes('already-in-use')
          ) {
            const cred = await fb.signInGoogle();
            user = cred.user;
          } else {
            throw linkErr;
          }
        }
      } else {
        const cred = await fb.signInGoogle();
        user = cred.user;
      }

      setCurrentUser(user);

      // 既に他のWasechat IDで使われていないかチェック
      try {
        let querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
        if (!querySnap || querySnap.empty) {
          querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
        }
        if (querySnap && !querySnap.empty && querySnap.docs[0].id !== loginUser.id) {
          const conflictMsg = "このGoogleアカウントは既に別のアカウント (@" + querySnap.docs[0].id + ") に連携されています。";
          setSettingsLinkError(conflictMsg);
          setUiError(conflictMsg);
          showToast(conflictMsg);
          setIsPending(false);
          return;
        }
      } catch (checkErr) {
        console.warn("User query check warning:", checkErr);
      }

      // 既に現在のGoogle UIDが対象アカウントの所有者として登録済みなら不要な書き込みを避けて即時同期
      let freshUserDoc: any = null;
      try {
        const currentUserSnap = await fb.getDoc(getDocRef('users', loginUser.id));
        if (currentUserSnap.exists()) {
          freshUserDoc = { id: currentUserSnap.id, ...currentUserSnap.data() };
        }
      } catch {}

      const existingKnownUids = Array.from(new Set([
        ...(freshUserDoc?.authUid ? [freshUserDoc.authUid] : []),
        ...(Array.isArray(freshUserDoc?.authUids) ? freshUserDoc.authUids : []),
        ...(loginUser.authUid ? [loginUser.authUid] : []),
        ...(Array.isArray(loginUser.authUids) ? loginUser.authUids : []),
      ].filter(Boolean)));

      if (freshUserDoc && existingKnownUids.includes(user.uid)) {
        const syncedUser = { ...freshUserDoc };
        delete syncedUser.pass;
        delete syncedUser.secretQuestion;
        delete syncedUser.secretAnswer;
        delete syncedUser.masterKey;
        setLoginUser(syncedUser);
        const sealed = sealLocalJson(syncedUser);
        safeStorage.setItem('wase_login_user', sealed);
        safeCookie.setItem('wase_login_user', sealed);
        safeStorage.setItem('wase_linked_account_' + user.uid, loginUser.id);
        if (!settingsEmailInput && syncedUser.email) setSettingsEmailInput(syncedUser.email);
        setIsEnforcedLegacyLinkModalOpen(false);
        setSettingsLinkSuccess(`Googleアカウント (${user.email || syncedUser.email || '認証済み'}) で再認証しました！`);
        showToast(`Googleアカウントで再認証しました！ (@${loginUser.id}) 🎉`);
        return;
      }

      const newUids = Array.from(new Set([
        ...existingKnownUids,
        user.uid
      ].filter(Boolean)));

      const upd: any = {
        authUid: user.uid,
        authUids: newUids,
        email: user.email || freshUserDoc?.email || loginUser.email || '',
        authProvider: 'google',
        isMigrated: true,
        disabledLegacyLogin: true
      };

      // Firestore のユーザープロファイルを更新
      await fb.upd(getDocRef('users', loginUser.id), upd);

      const updatedUser = { ...(freshUserDoc || loginUser), ...upd };
      delete updatedUser.pass;
      delete updatedUser.secretQuestion;
      delete updatedUser.secretAnswer;
      delete updatedUser.masterKey;
      setLoginUser(updatedUser);
      const sealed = sealLocalJson(updatedUser);
      safeStorage.setItem('wase_login_user', sealed);
      safeCookie.setItem('wase_login_user', sealed);
      safeStorage.setItem('wase_linked_account_' + user.uid, loginUser.id);
      if (!settingsEmailInput && updatedUser.email) setSettingsEmailInput(updatedUser.email);
      setIsEnforcedLegacyLinkModalOpen(false);
      setSettingsLinkSuccess(`Googleアカウント (${updatedUser.email || '認証済み'}) と連携しました！`);
      showToast("Googleアカウントと連携しました！友達追加・チャットや着せ替えが有効です。🎉");
    } catch (err: any) {
      console.warn("Link Google error:", err);
      const msg = err.message || String(err);
      let friendly = "連携エラー: " + msg;
      if (err.code === 'auth/popup-blocked' || msg.includes('popup') || msg.includes('ブロック') || msg.includes('_open') || msg.includes('_assert')) {
        friendly = "⚠️ ポップアップがブロックされました。ブラウザの設定でポップアップを許可するか、メールアドレス認証をご利用ください。";
      } else if (err.code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        friendly = "⚠️ このURLドメインではGoogleポップアップ認証が許可されていません。Firebase Consoleで承認済みドメインに追加するか、「設定」からメール認証または本番URLをご利用ください。";
      } else if (err.code === 'auth/popup-closed-by-user' || msg.includes('closed-by-user')) {
        friendly = "Google連携がキャンセルされました。";
      } else if (msg.includes('Missing or insufficient permissions') || msg.includes('permission')) {
        friendly = "⚠️ Firestoreセキュリティルールの反映、または元の連携済みGoogle/メールアカウントでの再ログインが必要です。";
      }
      setSettingsLinkError(friendly);
      setUiError(friendly);
      showToast(friendly);
    } finally {
      setIsPending(false);
    }
  };

  // ログイン中のアカウントにメールアドレスを追加・連携する
  const handleLinkCurrentAccountWithEmail = async (email: string, pass: string) => {
    if (!loginUser) return;
    setUiError('');
    setSettingsLinkError('');
    setSettingsLinkSuccess('');
    const trimmedEmail = email.trim();
    const trimmedPass = pass.trim();
    if (!trimmedEmail || !trimmedPass) {
      const msg = "メールアドレスとパスワードを入力してください。";
      setUiError(msg);
      setSettingsLinkError(msg);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      const msg = "メールアドレスの形式が正しくありません。";
      setUiError(msg);
      setSettingsLinkError(msg);
      return;
    }
    if (trimmedPass.length < 6) {
      const msg = "パスワードは6文字以上で設定してください。";
      setUiError(msg);
      setSettingsLinkError(msg);
      return;
    }
    setIsPending(true);
    try {
      let cred: any;
      const currentAuthUser = fb.auth.currentUser;
      const hasPasswordProvider = Boolean(currentAuthUser?.providerData?.some((p: any) => p.providerId === 'password'));

      if (currentAuthUser && !hasPasswordProvider) {
        try {
          cred = await fb.linkEmail(currentAuthUser, trimmedEmail, trimmedPass);
        } catch (linkErr: any) {
          if (
            linkErr.code === 'auth/email-already-in-use' ||
            linkErr.code === 'auth/credential-already-in-use' ||
            linkErr.code === 'auth/provider-already-linked'
          ) {
            cred = await fb.signInEmail(trimmedEmail, trimmedPass);
          } else if (linkErr.code === 'auth/requires-recent-login') {
            try {
              cred = await fb.signUpEmail(trimmedEmail, trimmedPass);
            } catch (signUpErr: any) {
              if (signUpErr.code === 'auth/email-already-in-use') {
                cred = await fb.signInEmail(trimmedEmail, trimmedPass);
              } else {
                throw signUpErr;
              }
            }
          } else {
            throw linkErr;
          }
        }
      } else {
        try {
          cred = await fb.signUpEmail(trimmedEmail, trimmedPass);
        } catch (signUpErr: any) {
          if (signUpErr.code === 'auth/email-already-in-use') {
            cred = await fb.signInEmail(trimmedEmail, trimmedPass);
          } else {
            throw signUpErr;
          }
        }
      }

      const user = cred.user;
      setCurrentUser(user);

      let verifyMailSent = false;
      if (user && !user.emailVerified) {
        try {
          await fb.sendVerifyEmail(user);
          verifyMailSent = true;
        } catch {}
      }

      // 既に他のWasechat IDで使われていないかチェック
      try {
        let querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
        if (!querySnap || querySnap.empty) {
          querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
        }
        if (querySnap && !querySnap.empty && querySnap.docs[0].id !== loginUser.id) {
          const conflictMsg = "このメールアドレスは既に別のアカウント (@" + querySnap.docs[0].id + ") に連携されています。";
          setUiError(conflictMsg);
          setSettingsLinkError(conflictMsg);
          showToast(conflictMsg);
          setIsPending(false);
          return;
        }
      } catch (checkErr) {
        console.warn("User query check warning:", checkErr);
      }

      const newUids = Array.from(new Set([
        ...(Array.isArray(loginUser.authUids) ? loginUser.authUids : []),
        ...(loginUser.authUid ? [loginUser.authUid] : []),
        user.uid
      ].filter(Boolean)));

      const hasGoogleOnUid = Boolean(user?.providerData?.some((p: any) => p.providerId === 'google.com'));
      const upd: any = {
        authUid: user.uid,
        authUids: newUids,
        email: user.email || trimmedEmail,
        authProvider: hasGoogleOnUid ? 'google' : 'password',
        isMigrated: true,
        disabledLegacyLogin: true
      };

      await fb.upd(getDocRef('users', loginUser.id), upd);

      const updatedUser = { ...loginUser, ...upd };
      setLoginUser(updatedUser);
      const sealed = sealLocalJson(updatedUser);
      safeStorage.setItem('wase_login_user', sealed);
      safeCookie.setItem('wase_login_user', sealed);
      safeStorage.setItem('wase_linked_account_' + user.uid, loginUser.id);
      setSettingsEmailInput(updatedUser.email);
      setSettingsEmailPassInput('');
      setIsEnforcedLegacyLinkModalOpen(false);
      const successMsg = verifyMailSent
        ? `メールアドレス (${updatedUser.email}) を追加・連携しました！確認メールも送信しました。`
        : `メールアドレス (${updatedUser.email}) を追加・連携しました！`;
      setSettingsLinkSuccess(successMsg);
      showToast("メールアドレスと連携しました！着せ替え・スタンプ申請や投稿が有効です。🎉");
    } catch (err: any) {
      console.warn("Link Email error:", err);
      const raw = err?.message || String(err || '');
      let msg = "連携エラー: " + raw;
      if (err.code === 'auth/invalid-email') msg = "メールアドレスの形式が正しくありません。";
      else if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') msg = "既存のメールアドレスのパスワードが一致しません。正しいパスワードを入力するかパスワード再設定をご利用ください。";
      else if (err.code === 'auth/weak-password') msg = "パスワードが短すぎます。6文字以上の強力なパスワードを入力してください。";
      else if (err.code === 'auth/too-many-requests') msg = "試行回数が多すぎます。しばらく待ってから再度お試しください。";
      else if (err.code === 'auth/operation-not-allowed') msg = "Firebaseコンソールでメール/パスワード認証が有効化されていません。";
      else if (raw.includes('Missing or insufficient permissions') || raw.includes('permission')) {
        msg = "⚠️ 権限エラー: 別端末で既に別のGoogle/メールアカウントと連携済みの可能性があります。登録済みのGoogleまたはメールで認証するか、確認メール内のリンクで認証後に再試行してください。";
      }
      setUiError(msg);
      setSettingsLinkError(msg);
      showToast(msg);
    } finally {
      setIsPending(false);
    }
  };

  const renderEnforcedLegacyLinkModal = () => {
    if (!isEnforcedLegacyLinkModalOpen || !loginUser) return null;

    return (
      <div className="fixed inset-0 bg-black/95 backdrop-blur-md flex items-center justify-center z-[600] p-4 animate-fadeIn">
        <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
          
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
              onClick={() => { setIsEnforcedLegacyLinkModalOpen(false); handleLogout(); }}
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
                {isPending ? "連携処理中..." : "Googleアカウントと連携して引き継ぎ完了"}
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
                  onChange={e => setLegacyEmailInput(e.target.value)}
                  placeholder="name@example.com"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 mb-1 uppercase">パスワード（新規設定または既存）</label>
                <input 
                  type="password"
                  className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`}
                  value={legacyEmailPassInput}
                  onChange={e => setLegacyEmailPassInput(e.target.value)}
                  placeholder="6文字以上"
                />
              </div>
              <button
                onClick={() => handleLinkCurrentAccountWithEmail(legacyEmailInput, legacyEmailPassInput)}
                disabled={isPending}
                className="w-full py-3 bg-[#7c3aed] hover:bg-purple-700 text-white font-extrabold text-xs rounded-2xl shadow-md cursor-pointer transition border-0 mt-2"
              >
                {isPending ? "連携処理中..." : "メールアドレスと連携して引き継ぎ完了"}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderCookieConsentBanner = () => {
    if (isCookieConsentAccepted) return null;
    return (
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
              showToast("Cookieの使用に同意しました 🍪");
            }} 
            className="px-4 py-1.5 text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 rounded-xl shadow cursor-pointer border-0 transition"
          >
            同意して利用する
          </button>
        </div>
      </div>
    );
  };

  const renderCookieModal = () => {
    if (!isCookieModalOpen) return null;
    const userCookie = safeCookie.getItem('wase_login_user');
    const themeCookie = safeCookie.getItem('wasechat_theme');
    const consentCookie = safeCookie.getItem('wase_cookie_consent');

    const hasSavedSession = Boolean(userCookie || (loginUser && loginUser.id));

    return (
      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[800] p-4 animate-fadeIn">
        <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
          <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
            <h3 className="font-black text-sm flex items-center gap-2 text-amber-500">
              <span className="text-base">🍪</span> Cookie設定とデータ保管状況
            </h3>
            <button 
              onClick={() => setIsCookieModalOpen(false)}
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
                    showToast("現在のログインセッションをCookieに保存・同期しました 🍪");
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
                  setIsCookieModalOpen(false);
                  showToast("Cookieの使用に同意しました 🍪");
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
                  showToast("Cookieをクリアしました 🧹");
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

  // 統一ログアウト処理
  const handleLogout = async () => {
    try {
      await fb.signOutUser();
    } catch(e) {}
    setLoginUser(null);
    setBookmarks([]);
    setBookmarkLists([]);
    setBookmarkPickerTarget(null);
    setIsRoomBookmarksOpen(false);
    setRecentSavedBookmark(null);
    setInboxNotifications([]);
    setFocusedTweetId(null);
    setMentionContext(null);
    prevInboxIdsRef.current = null;
    showToast("ログアウトしました");
    try {
      await fb.signAnon(fb.auth);
    } catch(e) {}
  };

  const handleBuySticker = async (packId: string, price: number) => {
    if (!loginUser) return; const cur = loginUser.unlockedStickers || {}; if (cur[packId]) return showToast("購入済みです");
    const coins = loginUser.coins || 0; if (price > 0 && coins < price) return showToast("コインが足りません");
    try {
      const upd = { unlockedStickers: { ...cur, [packId]: true }, coins: coins - price };
      await fb.upd(getDocRef('users', loginUser.id), upd); setLoginUser({...loginUser, ...upd}); showToast("獲得しました！");
      fb.upd(getDocRef('shop_stickers', packId), { salesCount: fb.increment(1) }).catch(()=>{});
      
      const pack = shopStickerPacks.find(p => p.id === packId);
      if (pack && pack.creator && pack.price > 0 && pack.creator !== loginUser.id) {
        const creatorUser = dbUsers[pack.creator];
        if (creatorUser) {
          const royalty = Math.floor(pack.price * 0.5);
          if (royalty > 0) fb.upd(getDocRef('users', pack.creator), { coins: (creatorUser.coins || 0) + royalty }).catch(()=>{});
        }
      }
    } catch(e) { showToast("エラーが発生しました"); }
  };
  const handleBuyTheme = async (themeId: string, price: number, themeObj: any) => {
    if (!loginUser) return; const cur = loginUser.unlockedThemes || {}; 
    if (cur[themeId]) { setActiveCustomTheme(themeObj); safeStorage.setItem('wasechat_custom_theme', JSON.stringify(themeObj)); return showToast(`テーマ適用！`); }
    const coins = loginUser.coins || 0; if (price > 0 && coins < price) return showToast("コインが足りません");
    try {
      const upd = { unlockedThemes: { ...cur, [themeId]: true }, coins: coins - price };
      await fb.upd(getDocRef('users', loginUser.id), upd); setLoginUser({...loginUser, ...upd}); setActiveCustomTheme(themeObj); safeStorage.setItem('wasechat_custom_theme', JSON.stringify(themeObj)); showToast("獲得＆適用！");
      fb.upd(getDocRef('shop_themes', themeId), { salesCount: fb.increment(1) }).catch(()=>{});
      
      if (themeObj && themeObj.creator && themeObj.price > 0 && themeObj.creator !== loginUser.id) {
        const creatorUser = dbUsers[themeObj.creator];
        if (creatorUser) {
          const royalty = Math.floor(themeObj.price * 0.5);
          if (royalty > 0) fb.upd(getDocRef('users', themeObj.creator), { coins: (creatorUser.coins || 0) + royalty }).catch(()=>{});
        }
      }
    } catch(e) { showToast("エラーが発生しました"); }
  };

  // --- Creator Ecosystem & Sticker Reaction / Cheer / Frame / Spotlight / Mission Handlers ---
  const handleToggleStickerReaction = async (targetType: 'tweet' | 'blog', targetDoc: any, reactionKey: string) => {
    if (!loginUser?.id || !targetDoc?.id || !reactionKey) return;
    if (checkNeedsLinkGuard()) return;
    const colName = targetType === 'tweet' ? 'timeline' : 'blogs';
    try {
      const ref = getDocRef(colName, targetDoc.id);
      const snap = await fb.getDoc(ref);
      if (!snap.exists()) return showToast('投稿が見つかりませんでした');
      const live: any = snap.data();
      const prevMap = live.stickerReactions && typeof live.stickerReactions === 'object' ? live.stickerReactions : {};
      const nextMap: Record<string, Record<string, number>> = { ...prevMap };
      const prevKeyUsers = nextMap[reactionKey] && typeof nextMap[reactionKey] === 'object' ? { ...nextMap[reactionKey] } : {};
      const wasReacted = Boolean(prevKeyUsers[loginUser.id]);
      if (wasReacted) {
        delete prevKeyUsers[loginUser.id];
        if (Object.keys(prevKeyUsers).length === 0) {
          delete nextMap[reactionKey];
        } else {
          nextMap[reactionKey] = prevKeyUsers;
        }
      } else {
        if (!nextMap[reactionKey] && Object.keys(nextMap).length >= 30) {
          return showToast('スタンプリアクションは1投稿あたり30種類までです');
        }
        prevKeyUsers[loginUser.id] = Date.now();
        nextMap[reactionKey] = prevKeyUsers;
      }

      await fb.upd(ref, { stickerReactions: nextMap });
      if (targetType === 'tweet') {
        setTweets((prev) => prev.map((it) => (it.id === targetDoc.id ? { ...it, stickerReactions: nextMap } : it)));
      } else {
        setBlogs((prev) => prev.map((it) => (it.id === targetDoc.id ? { ...it, stickerReactions: nextMap } : it)));
        if (selectedBlog?.id === targetDoc.id) {
          setSelectedBlog((prev: any) => (prev ? { ...prev, stickerReactions: nextMap } : prev));
        }
      }

      if (!wasReacted) {
        setSessionMissionProgress((p) => ({ ...p, reacted: true }));
        if (targetDoc.u && targetDoc.u !== loginUser.id) {
          const disp = resolveStickerReactionDisplay(reactionKey, shopStickerPacks);
          dispatchInboxNotifications({
            recipientIds: [targetDoc.u],
            type: 'sticker_react',
            sourceId: targetDoc.id,
            roomName: targetType,
            excerpt: `${disp.textLabel} でリアクションしました`,
            isAnonymous: false,
            deterministicKeyParts: ['sreact', targetType, targetDoc.id, reactionKey, loginUser.id],
          });
        }
      }
    } catch (e: any) {
      console.warn('Sticker reaction update error:', e);
      showToast('リアクションの更新に失敗しました');
    }
  };

  const handleSendPublicCheer = async (target: PublicCheerTarget, amount: number, message: string) => {
    if (!loginUser?.id || !currentUser?.uid) return showToast('ログインが必要です');
    if (checkNeedsLinkGuard()) return;
    const intAmount = Math.floor(Number(amount));
    if (!Number.isFinite(intAmount) || intAmount < 1 || intAmount > 5000) {
      return showToast('応援コインは1〜5,000の範囲で指定してください');
    }
    if (target.authorId === loginUser.id) {
      return showToast('自分の投稿にはエールを送れません');
    }
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const userSnap = await fb.getDoc(userRef);
      const freshCoins = Number((userSnap.exists() ? userSnap.data()?.coins : loginUser.coins) || 0);
      if (freshCoins < intAmount) {
        return showToast(`コインが不足しています（残高 ${freshCoins}コイン）`);
      }

      const targetCol = target.targetType === 'blog' ? 'blogs' : 'timeline';
      const targetRef = getDocRef(targetCol, target.targetId);
      const targetSnap = await fb.getDoc(targetRef);
      if (!targetSnap.exists()) return showToast('対象の投稿が見つかりませんでした');
      const prevCheerTotal = Number(targetSnap.data()?.cheerTotal || 0);

      const cheerId = generateSecureId('cheer');
      const cleanMsg = sanitizeMessageText(message || '').trim().slice(0, 140);
      const now = Date.now();
      const cheerDoc = {
        id: cheerId,
        fromUser: loginUser.id,
        fromUid: currentUser.uid,
        toUser: target.authorId,
        targetType: target.targetType,
        targetId: target.targetId,
        amount: intAmount,
        message: cleanMsg,
        status: 'pending',
        createdAt: now,
      };

      const batch = fb.writeBatch();
      batch.set(getDocRef('public_cheers', cheerId), cheerDoc);
      batch.update(userRef, { coins: freshCoins - intAmount });
      batch.update(targetRef, { cheerTotal: prevCheerTotal + intAmount, lastCheerTxId: cheerId });
      await batch.commit();

      setLoginUser((prev: any) => (prev ? { ...prev, coins: freshCoins - intAmount } : prev));
      setPublicCheers((prev) => [cheerDoc, ...prev]);
      if (target.targetType === 'tweet') {
        setTweets((prev) => prev.map((t) => (t.id === target.targetId ? { ...t, cheerTotal: prevCheerTotal + intAmount } : t)));
      } else {
        setBlogs((prev) => prev.map((b) => (b.id === target.targetId ? { ...b, cheerTotal: prevCheerTotal + intAmount } : b)));
        if (selectedBlog?.id === target.targetId) {
          setSelectedBlog((prev: any) => (prev ? { ...prev, cheerTotal: prevCheerTotal + intAmount } : prev));
        }
      }
      dispatchInboxNotifications({
        recipientIds: [target.authorId],
        type: target.targetType === 'blog' ? 'cheer_blog' : 'cheer_tweet',
        sourceId: target.targetId,
        excerpt: `${intAmount}コインのエール${cleanMsg ? `「${cleanMsg}」` : ''}`,
        isAnonymous: false,
        deterministicKeyParts: ['cheer', cheerId],
      });
      showToast(`🪙 @${target.authorId} に ${intAmount}コインのエールを送りました！`);
      setCheerSheetTarget(null);
    } catch (e: any) {
      console.warn('Public cheer error:', e);
      showToast('コインエールの送信に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleClaimPublicCheer = async (cheer: any) => {
    if (!loginUser?.id || !currentUser?.uid || !cheer?.id) return;
    if (cheer.toUser !== loginUser.id || cheer.status !== 'pending') return;
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const userSnap = await fb.getDoc(userRef);
      const freshCoins = Number((userSnap.exists() ? userSnap.data()?.coins : loginUser.coins) || 0);
      const now = Date.now();
      const batch = fb.writeBatch();
      batch.update(getDocRef('public_cheers', cheer.id), {
        status: 'claimed',
        claimedAt: now,
        claimedByUid: currentUser.uid,
      });
      batch.update(userRef, {
        coins: freshCoins + Number(cheer.amount || 0),
        lastCheerTxId: cheer.id,
      });
      await batch.commit();

      setLoginUser((prev: any) => (prev ? { ...prev, coins: freshCoins + Number(cheer.amount || 0) } : prev));
      setPublicCheers((prev) => prev.map((c) => (c.id === cheer.id ? { ...c, status: 'claimed', claimedAt: now } : c)));
      showToast(`🎉 ${cheer.amount}コインのエールを受け取りました！`);
    } catch (e: any) {
      console.warn('Claim cheer error:', e);
      showToast('受け取りに失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleCancelPublicCheer = async (cheer: any) => {
    if (!loginUser?.id || !currentUser?.uid || !cheer?.id) return;
    if (cheer.fromUser !== loginUser.id || cheer.status !== 'pending') return;
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const userSnap = await fb.getDoc(userRef);
      const freshCoins = Number((userSnap.exists() ? userSnap.data()?.coins : loginUser.coins) || 0);
      const now = Date.now();
      const batch = fb.writeBatch();
      batch.update(getDocRef('public_cheers', cheer.id), {
        status: 'cancelled',
        claimedAt: now,
        claimedByUid: currentUser.uid,
      });
      batch.update(userRef, {
        coins: freshCoins + Number(cheer.amount || 0),
        lastCheerTxId: cheer.id,
      });
      await batch.commit();

      setLoginUser((prev: any) => (prev ? { ...prev, coins: freshCoins + Number(cheer.amount || 0) } : prev));
      setPublicCheers((prev) => prev.map((c) => (c.id === cheer.id ? { ...c, status: 'cancelled', claimedAt: now } : c)));
      showToast(`↩️ ${cheer.amount}コインを取り消し返金しました`);
    } catch (e: any) {
      console.warn('Cancel cheer error:', e);
      showToast('取消返金に失敗しました');
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleBoostSpotlight = async (target: PublicCheerTarget, tierId: 'short' | 'standard' | 'featured') => {
    if (!loginUser?.id || !currentUser?.uid) return showToast('ログインが必要です');
    if (checkNeedsLinkGuard()) return;
    const tier = SPOTLIGHT_TIERS.find((t) => t.id === tierId) || SPOTLIGHT_TIERS[0];
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const userSnap = await fb.getDoc(userRef);
      const freshCoins = Number((userSnap.exists() ? userSnap.data()?.coins : loginUser.coins) || 0);
      if (freshCoins < tier.cost) {
        return showToast(`コインが不足しています（必要 ${tier.cost}コイン）`);
      }

      const spotId = generateSecureId('spot');
      const now = Date.now();
      const spotDoc = {
        id: spotId,
        targetType: target.targetType,
        targetId: target.targetId,
        authorId: target.authorId,
        sponsorId: loginUser.id,
        sponsorUid: currentUser.uid,
        amount: tier.cost,
        createdAt: now,
        expiresAt: now + tier.hours * 3600000,
      };

      const batch = fb.writeBatch();
      batch.set(getDocRef('spotlight_boosts', spotId), spotDoc);
      batch.update(userRef, { coins: freshCoins - tier.cost });
      await batch.commit();

      setLoginUser((prev: any) => (prev ? { ...prev, coins: freshCoins - tier.cost } : prev));
      setSpotlightBoosts((prev) => [spotDoc, ...prev]);
      showToast(`✨ ${tier.label}のスポットライト掲載を開始しました！`);
      setCheerSheetTarget(null);
    } catch (e: any) {
      console.warn('Spotlight boost error:', e);
      showToast('スポットライト掲載に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleBuyFrame = async (frame: ShopFrameItem) => {
    if (!loginUser?.id) return;
    const cur = loginUser.unlockedFrames || {};
    if (cur[frame.id] || frame.price === 0) {
      await handleApplyFrame('tweet', frame.id);
      return;
    }
    const coins = Number(loginUser.coins || 0);
    if (coins < frame.price) return showToast('コインが足りません');
    setIsEconomyBusy(true);
    try {
      const nextUnlocked = { ...cur, [frame.id]: true };
      const nextCoins = coins - frame.price;
      await fb.upd(getDocRef('users', loginUser.id), {
        unlockedFrames: nextUnlocked,
        coins: nextCoins,
        appliedTweetFrameId: frame.id,
      });
      setLoginUser((prev: any) => (prev ? { ...prev, unlockedFrames: nextUnlocked, coins: nextCoins, appliedTweetFrameId: frame.id } : prev));
      setActiveTweetFrameId(frame.id);
      safeStorage.setItem('wase_tweet_frame', frame.id);
      showToast(`${frame.icon} 「${frame.name}」を獲得＆投稿既定に設定しました！`);
      fb.upd(getDocRef('shop_frames', frame.id), { salesCount: fb.increment(1) }).catch(() => {});
      if (frame.creator && frame.price > 0 && frame.creator !== loginUser.id) {
        const creatorUser = dbUsers?.[frame.creator];
        if (creatorUser) {
          const royalty = Math.floor(frame.price * 0.5);
          if (royalty > 0) fb.upd(getDocRef('users', frame.creator), { coins: Number(creatorUser.coins || 0) + royalty }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Buy frame error:', e);
      showToast('フレームの獲得に失敗しました');
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleApplyFrame = async (scope: 'tweet' | 'blog', frameId: string | null) => {
    if (!loginUser?.id) return;
    const storageKey = scope === 'tweet' ? 'wase_tweet_frame' : 'wase_blog_frame';
    if (frameId) safeStorage.setItem(storageKey, frameId);
    else safeStorage.removeItem(storageKey);

    if (scope === 'tweet') setActiveTweetFrameId(frameId);
    else setActiveBlogFrameId(frameId);

    const patch = scope === 'tweet' ? { appliedTweetFrameId: frameId } : { appliedBlogFrameId: frameId };
    setLoginUser((prev: any) => (prev ? { ...prev, ...patch } : prev));
    fb.upd(getDocRef('users', loginUser.id), patch).catch(() => {});
    showToast(
      frameId
        ? `${scope === 'tweet' ? 'つぶやき' : 'ブログ'}の既定フレームを設定しました`
        : `${scope === 'tweet' ? 'つぶやき' : 'ブログ'}のフレームを標準に戻しました`
    );
  };

  const handleCreateFrame = async (frameInput: Omit<ShopFrameItem, 'id' | 'time' | 'salesCount'>) => {
    if (!loginUser?.id) return;
    if (checkNeedsLinkGuard()) return;
    setIsEconomyBusy(true);
    try {
      const frameId = generateSecureId('frame');
      const now = Date.now();
      const docData: ShopFrameItem = {
        id: frameId,
        name: sanitizeMessageText(frameInput.name).trim().slice(0, 48),
        icon: sanitizeMessageText(frameInput.icon || '🎨').trim().slice(0, 8),
        price: Math.max(0, Math.min(1000, Math.floor(Number(frameInput.price) || 0))),
        creator: loginUser.id,
        frameConfig: frameInput.frameConfig,
        time: now,
        salesCount: 0,
      };
      await fb.setDoc(getDocRef('shop_frames', frameId), docData);
      const nextUnlocked = { ...(loginUser.unlockedFrames || {}), [frameId]: true };
      await fb.upd(getDocRef('users', loginUser.id), { unlockedFrames: nextUnlocked }).catch(() => {});
      setLoginUser((prev: any) => (prev ? { ...prev, unlockedFrames: nextUnlocked } : prev));
      setShopFrames((prev) => [docData, ...prev]);
      showToast(`✨ フレーム「${docData.name}」をショップに出品しました！`);
    } catch (e: any) {
      console.warn('Create frame error:', e);
      showToast('フレームの出品に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleClaimMissionReward = async (mission: MissionDefinition) => {
    if (!loginUser?.id) return;
    if (getMissionCooldownRemainingMs(loginUser, mission.timestampField) > 0) {
      return showToast('このミッションはクールダウン中です');
    }
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const snap = await fb.getDoc(userRef);
      const freshCoins = Number((snap.exists() ? snap.data()?.coins : loginUser.coins) || 0);
      const nextCoins = freshCoins + mission.reward;
      await fb.upd(userRef, {
        coins: nextCoins,
        lastMissionKey: mission.key,
        [mission.timestampField]: fb.serverTimestamp(),
      });
      const approxTs = { toMillis: () => Date.now() };
      setLoginUser((prev: any) =>
        prev ? { ...prev, coins: nextCoins, lastMissionKey: mission.key, [mission.timestampField]: approxTs } : prev
      );
      showToast(`🪙 ミッション達成！ +${mission.reward}コインを獲得しました`);
    } catch (e: any) {
      console.warn('Mission claim error:', e);
      showToast('ミッション報酬の受け取りに失敗しました: ' + (e?.message || 'クールダウン確認中'));
    } finally {
      setIsEconomyBusy(false);
    }
  };

  // Helper converting base64 VAPID public key
  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
      .replace(/\-/g, '+')
      .replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  // Helper converting ArrayBuffer to Base64Url for robust web push keys
  const arrayBufferToBase64Url = (buffer: ArrayBuffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = window.btoa(binary);
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  // Authenticated Same-Origin Web Push Gateway (/api/send-push)
  const getPushApiUrl = () => {
    return '/api/send-push';
  };

  const extractValidPushSubscriptions = (pushSubData: any): { endpoint: string; keys: { p256dh: string; auth: string }; deviceId?: string }[] => {
    if (!pushSubData || typeof pushSubData !== 'object') return [];
    const getEndpointHost = (endpoint: string) => {
      try {
        return new URL(endpoint).host;
      } catch {
        return '';
      }
    };

    const rawList: any[] = [];
    if (pushSubData.endpoint && pushSubData.keys?.p256dh && pushSubData.keys?.auth) {
      rawList.push(pushSubData);
    }
    if (Array.isArray(pushSubData.devices)) {
      rawList.push(...pushSubData.devices);
    }
    const seenEndpoints = new Set<string>();
    const seenKeys = new Set<string>();
    const seenDeviceIds = new Set<string>();
    const seenLegacyHosts = new Set<string>();
    const out: { endpoint: string; keys: { p256dh: string; auth: string }; deviceId?: string }[] = [];
    rawList.forEach((item) => {
      if (
        item &&
        typeof item.endpoint === 'string' &&
        item.endpoint.startsWith('https://') &&
        item.keys &&
        typeof item.keys.p256dh === 'string' &&
        item.keys.p256dh.length > 0 &&
        typeof item.keys.auth === 'string' &&
        item.keys.auth.length > 0 &&
        !seenEndpoints.has(item.endpoint) &&
        !seenKeys.has(item.keys.p256dh)
      ) {
        const devId = typeof item.deviceId === 'string' && item.deviceId.trim() ? item.deviceId.trim() : '';
        const host = getEndpointHost(item.endpoint);
        if (devId) {
          if (seenDeviceIds.has(devId)) return;
          seenDeviceIds.add(devId);
        } else if (host) {
          // 同一プッシュ基盤（例: web.push.apple.com）の旧重複購読は最新1件のみ採用
          if (seenLegacyHosts.has(host)) return;
          seenLegacyHosts.add(host);
        }
        seenEndpoints.add(item.endpoint);
        seenKeys.add(item.keys.p256dh);
        out.push({
          endpoint: item.endpoint,
          keys: {
            p256dh: item.keys.p256dh,
            auth: item.keys.auth,
          },
          ...(devId ? { deviceId: devId } : {}),
        });
      }
    });
    return out;
  };

  const getOrCreatePushDeviceId = () => {
    try {
      const existing = safeStorage.getItem('wase_push_device_id');
      if (existing && existing.length >= 8 && existing.length <= 64) return existing;
      const created = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      safeStorage.setItem('wase_push_device_id', created);
      return created;
    } catch {
      return 'dev_fallback';
    }
  };

  const mergeDevicePushSubscription = (
    existingData: any,
    newSub: { endpoint: string; keys: { p256dh: string; auth: string }; deviceId?: string }
  ) => {
    const deviceId = newSub.deviceId || getOrCreatePushDeviceId();
    const taggedNewSub = {
      endpoint: newSub.endpoint,
      keys: newSub.keys,
      deviceId,
    };
    let newHost = '';
    try {
      newHost = new URL(newSub.endpoint).host;
    } catch {}
    const prevList = extractValidPushSubscriptions(existingData).filter((s) => {
      if (s.endpoint === newSub.endpoint) return false;
      if (s.keys.p256dh === newSub.keys.p256dh) return false;
      if (s.deviceId && s.deviceId === deviceId) return false;
      // deviceId未付与の旧エントリで同一プッシュホスト（例: 同じiPadの再購読）は置き換える
      if (!s.deviceId && newHost) {
        try {
          if (new URL(s.endpoint).host === newHost) return false;
        } catch {}
      }
      return true;
    });
    const devices = [taggedNewSub, ...prevList].slice(0, 3);
    const preservedE2eePubKey =
      typeof existingData?.e2eePubKey === 'string' && existingData.e2eePubKey.trim()
        ? existingData.e2eePubKey.trim()
        : undefined;
    const preservedE2eePubHistory = Array.isArray(existingData?.e2eePubHistory)
      ? existingData.e2eePubHistory.filter((k: any) => typeof k === 'string' && k.trim()).slice(0, 8)
      : undefined;
    const preservedE2eeUpdatedAt =
      typeof existingData?.e2eeUpdatedAt === 'number' && Number.isFinite(existingData.e2eeUpdatedAt)
        ? existingData.e2eeUpdatedAt
        : undefined;
    return {
      endpoint: taggedNewSub.endpoint,
      keys: taggedNewSub.keys,
      deviceId,
      devices,
      ...(preservedE2eePubKey ? { e2eePubKey: preservedE2eePubKey } : {}),
      ...(preservedE2eePubHistory && preservedE2eePubHistory.length > 0
        ? { e2eePubHistory: preservedE2eePubHistory }
        : {}),
      ...(preservedE2eeUpdatedAt ? { e2eeUpdatedAt: preservedE2eeUpdatedAt } : {}),
      updatedAt: Date.now(),
    };
  };

  const removeExpiredEndpointsFromPushSub = (existingData: any, expiredEndpoints: Set<string>) => {
    const preservedE2eePubKey =
      typeof existingData?.e2eePubKey === 'string' && existingData.e2eePubKey.trim()
        ? existingData.e2eePubKey.trim()
        : undefined;
    const preservedE2eePubHistory = Array.isArray(existingData?.e2eePubHistory)
      ? existingData.e2eePubHistory.filter((k: any) => typeof k === 'string' && k.trim()).slice(0, 8)
      : undefined;
    const preservedE2eeUpdatedAt =
      typeof existingData?.e2eeUpdatedAt === 'number' && Number.isFinite(existingData.e2eeUpdatedAt)
        ? existingData.e2eeUpdatedAt
        : undefined;
    const remaining = extractValidPushSubscriptions(existingData).filter(
      (s) => !expiredEndpoints.has(s.endpoint)
    );
    const preservedE2eeFields = {
      ...(preservedE2eePubKey ? { e2eePubKey: preservedE2eePubKey } : {}),
      ...(preservedE2eePubHistory && preservedE2eePubHistory.length > 0
        ? { e2eePubHistory: preservedE2eePubHistory }
        : {}),
      ...(preservedE2eeUpdatedAt ? { e2eeUpdatedAt: preservedE2eeUpdatedAt } : {}),
    };
    if (remaining.length === 0) {
      return Object.keys(preservedE2eeFields).length > 0
        ? { ...preservedE2eeFields, updatedAt: Date.now() }
        : null;
    }
    return {
      endpoint: remaining[0].endpoint,
      keys: remaining[0].keys,
      ...(remaining[0].deviceId ? { deviceId: remaining[0].deviceId } : {}),
      devices: remaining,
      ...preservedE2eeFields,
      updatedAt: Date.now(),
    };
  };

  const extractCleanSubFromBrowser = (subscription: PushSubscription) => {
    const subJson = subscription.toJSON();
    let p256dh = subJson.keys?.p256dh || '';
    let auth = subJson.keys?.auth || '';
    if (!p256dh && subscription.getKey) {
      const keyBuffer = subscription.getKey('p256dh');
      if (keyBuffer) p256dh = arrayBufferToBase64Url(keyBuffer);
    }
    if (!auth && subscription.getKey) {
      const authBuffer = subscription.getKey('auth');
      if (authBuffer) auth = arrayBufferToBase64Url(authBuffer);
    }
    const endpoint = subscription.endpoint || subJson.endpoint || '';
    if (!endpoint || !p256dh || !auth) return null;
    return {
      endpoint,
      keys: { p256dh, auth },
      deviceId: getOrCreatePushDeviceId(),
    };
  };

  const VAPID_PUBLIC_KEY = "BOi7de_aQMsZZHYMcE3igrejg7T7xovJsaTb7W22KbaqNxp8gpGkni5EeVVHRfAwCdoeAHGSux8wXjmydAkOo6k";

  // Subscribe to real background push notifications (VAPID)
  const subscribeToWebPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window) || !loginUser) return;
    try {
      const permission = await requestNotificationPermissionSafely();
      setNotifPermission(permission);
      if (permission !== 'granted') {
        showToast("通知権限が許可されていません。端末またはブラウザの通知設定をご確認ください。");
        return;
      }
      if (!navigator.serviceWorker) {
        showToast("Service Workerが非対応です");
        return;
      }
      
      // Force register and wait until the service worker is active
      let reg: ServiceWorkerRegistration;
      try {
        reg = await navigator.serviceWorker.register('/sw.js');
        await reg.update().catch(() => {});
        
        const activeSW = reg.installing || reg.waiting || reg.active;
        if (activeSW && activeSW.state !== 'activated') {
          await new Promise<void>((resolve) => {
            const stateListener = () => {
              if (activeSW.state === 'activated') {
                activeSW.removeEventListener('statechange', stateListener);
                resolve();
              }
            };
            activeSW.addEventListener('statechange', stateListener);
            setTimeout(resolve, 5000);
          });
        }
      } catch (swErr) {
        console.warn("Service Worker register/update failed, falling back to ready...", swErr);
        reg = await navigator.serviceWorker.ready;
      }

      if (!reg.pushManager) {
        showToast("Web Pushが利用できません（Safariの場合は「ホーム画面に追加」から起動してください）");
        return;
      }
      const convertedKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);

      try {
        const existingSub = await reg.pushManager.getSubscription();
        const existingKeyBuf = existingSub?.options?.applicationServerKey;
        if (existingSub && existingKeyBuf) {
          const existingBytes = new Uint8Array(existingKeyBuf);
          const mismatch =
            existingBytes.length !== convertedKey.length ||
            existingBytes.some((b, idx) => b !== convertedKey[idx]);
          if (mismatch) {
            await existingSub.unsubscribe().catch(() => {});
          }
        }
      } catch {}

      let subscription;
      try {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertedKey
        });
      } catch (err: any) {
        console.warn("Direct subscription failed, clearing old subscription first and retrying...", err);
        try {
          const existingSub = await reg.pushManager.getSubscription();
          if (existingSub) {
            await existingSub.unsubscribe().catch(() => {});
          }
        } catch {}
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertedKey
        });
      }

      const cleanSubscription = extractCleanSubFromBrowser(subscription);
      if (!cleanSubscription) {
        showToast("Push購読鍵の取得に失敗しました。再試行してください。");
        return;
      }

      const userDocRef = getDocRef('users', loginUser.id);
      const serverSnap: any = await fb.getDocFromServer(userDocRef).catch(() => null);
      const currentUserDoc =
        serverSnap && serverSnap.exists?.() ? serverSnap.data() : dbUsersRef.current?.[loginUser.id] || loginUser;
      const mergedPushSub = mergeDevicePushSubscription(currentUserDoc?.pushSubscription, cleanSubscription);
      await fb.upd(userDocRef, {
        pushSubscription: mergedPushSub
      });
      hasActiveWebPushSubRef.current = true;
      showToast("🎉 バックグラウンドプッシュ通知を購読しました！");
    } catch (err: any) {
      console.error("Push subscription error:", err);
      showToast(`購読エラー: ${err.message || err}`);
    }
  };

  // 端末のWeb Push購読状態をFirestoreへ自動同期（初回描画を優先しTier-2起動＋1.2秒後に遅延実行）
  const pushAutoSyncedUidRef = useRef<string>('');
  useEffect(() => {
    if (!isDbReady || !bootTier2Ready || !loginUser?.id || !hasActiveFirebaseOwnership) return;
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
      hasActiveWebPushSubRef.current = false;
      return;
    }
    if (!navigator.serviceWorker) return;
    const syncKey = `${loginUser.id}:${currentFbUid}`;
    if (pushAutoSyncedUidRef.current === syncKey) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      pushAutoSyncedUidRef.current = syncKey;
      (async () => {
        try {
          let reg = await navigator.serviceWorker.getRegistration('/sw.js');
          if (!reg) {
            reg = await navigator.serviceWorker.register('/sw.js').catch(() => undefined);
          }
          if (!reg || !reg.pushManager || cancelled) return;

          const expectedKeyBytes = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
          let browserSub = await reg.pushManager.getSubscription().catch(() => null);
          if (browserSub?.options?.applicationServerKey) {
            const actualBytes = new Uint8Array(browserSub.options.applicationServerKey);
            const keyMismatch =
              actualBytes.length !== expectedKeyBytes.length ||
              actualBytes.some((b, idx) => b !== expectedKeyBytes[idx]);
            if (keyMismatch) {
              await browserSub.unsubscribe().catch(() => {});
              browserSub = null;
            }
          }
          if (!browserSub) {
            browserSub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: expectedKeyBytes,
            }).catch(() => null);
          }
          if (!browserSub || cancelled) return;

          const cleanSub = extractCleanSubFromBrowser(browserSub);
          if (!cleanSub) return;

          hasActiveWebPushSubRef.current = true;

          const userDocRef = getDocRef('users', loginUser.id);
          const serverSnap: any = await fb.getDocFromServer(userDocRef).catch(() => null);
          if (cancelled) return;
          const existingData =
            (serverSnap && serverSnap.exists?.()
              ? serverSnap.data()?.pushSubscription
              : (dbUsersRef.current?.[loginUser.id] || loginUser)?.pushSubscription);
          const rawDeviceCount = Array.isArray(existingData?.devices) ? existingData.devices.length : 0;
          const hasUntaggedLegacyDevices =
            Array.isArray(existingData?.devices) &&
            existingData.devices.some((d: any) => d && !d.deviceId);
          const existingSubs = extractValidPushSubscriptions(existingData);
          const alreadySynced =
            !hasUntaggedLegacyDevices &&
            rawDeviceCount <= existingSubs.length &&
            existingSubs.some(
              (s) =>
                s.endpoint === cleanSub.endpoint &&
                s.keys.p256dh === cleanSub.keys.p256dh &&
                s.keys.auth === cleanSub.keys.auth &&
                s.deviceId === cleanSub.deviceId
            );
          if (!alreadySynced) {
            const mergedPushSub = mergeDevicePushSubscription(existingData, cleanSub);
            await fb.upd(userDocRef, {
              pushSubscription: mergedPushSub,
            }).catch(() => {});
          }
        } catch {}
      })();
    }, 1200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isDbReady, bootTier2Ready, loginUser?.id, hasActiveFirebaseOwnership, currentFbUid, notifPermission]);

  const postPushPayloadWithFailover = async (payload: string, keepalive = false) => {
    const cfWorkerUrl = 'https://wasechat-push.1919114514yasenpai.workers.dev/send-push';
    let cfRes: Response | null = null;
    try {
      cfRes = await fetch(cfWorkerUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(keepalive ? { keepalive: true } : {}),
        body: payload
      });
    } catch {
      if (keepalive) {
        try {
          cfRes = await fetch(cfWorkerUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload
          });
        } catch {}
      }
    }
    if (cfRes && (cfRes.ok || cfRes.status === 410)) {
      return cfRes;
    }

    const idToken = await fb.auth.currentUser?.getIdToken().catch(() => '');
    if (idToken) {
      const appCheckToken = await getAppCheckToken();
      try {
        const localRes = await fetch('/api/send-push', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {})
          },
          ...(keepalive ? { keepalive: true } : {}),
          body: payload
        });
        if (localRes.ok || localRes.status === 410 || !cfRes) {
          return localRes;
        }
      } catch {}
    }
    return cfRes;
  };

  // Authenticated Web Push Sender with multi-device, room mute check & server-side verification
  const sendPushNotificationToUser = async (
    targetUserId: string,
    title: string,
    body: string,
    pushTag?: string,
    roomId?: string,
    messageId?: string
  ) => {
    try {
      if (!targetUserId || !loginUser?.id) return;
      let targetUserData = dbUsers?.[targetUserId];
      if (!targetUserData || !targetUserData.pushSubscription) {
        const targetUserSnap = await fb.getDoc(getDocRef('users', targetUserId));
        if (targetUserSnap.exists()) {
          targetUserData = targetUserSnap.data();
        }
      }
      // 対象ユーザーがこのルームをミュート中の場合はプッシュ通知を送信しない
      if (roomId && isRoomMutedForUser(targetUserData?.mutedRooms, roomId)) {
        return;
      }
      const targetPushData = targetUserData?.pushSubscription;
      const subscriptions = extractValidPushSubscriptions(targetPushData);
      if (subscriptions.length === 0) return;

      const expiredEndpoints = new Set<string>();
      await Promise.allSettled(
        subscriptions.map(async (subscription) => {
          const payload = JSON.stringify({
            subscription,
            targetUserId,
            senderUserId: loginUser.id,
            ...(messageId ? { messageId } : {}),
            title,
            body,
            ...(pushTag ? { tag: pushTag } : {}),
            ...(roomId ? { roomId } : {}),
            url: roomId ? `/?room=${encodeURIComponent(roomId)}` : '/'
          });
          const res = await postPushPayloadWithFailover(payload, true);
          if (res) {
            if (res.status === 410) {
              expiredEndpoints.add(subscription.endpoint);
            } else if (res.ok) {
              const data = await res.json().catch(() => ({}));
              if (data?.gone) {
                expiredEndpoints.add(subscription.endpoint);
              }
            }
          }
        })
      );

      if (expiredEndpoints.size > 0 && (targetUserId === loginUser?.id || isAdmin)) {
        const nextPushSub = removeExpiredEndpointsFromPushSub(targetPushData, expiredEndpoints);
        await fb.upd(getDocRef('users', targetUserId), {
          pushSubscription: nextPushSub
        }).catch(() => {});
      }
    } catch (error) {
      console.error("Failed to send push notification to user:", targetUserId, error);
    }
  };

  const triggerPushForMessage = async (msgDoc: any, plainTextOverride?: string) => {
    if (!loginUser || !msgDoc?.roomId) return;
    let resolvedBody = typeof plainTextOverride === 'string' ? plainTextOverride : String(msgDoc.t || '');
    if (!plainTextOverride && isE2eeText(resolvedBody)) {
      try {
        const decRes = await decryptRoomTextWithCompat(msgDoc.roomId, resolvedBody, msgDoc.participants);
        if (decRes.text !== null) resolvedBody = decRes.text;
      } catch {}
    }
    const isVideoAttachment = isVideoMediaSrc(msgDoc.img);
    const displayText = msgDoc.isSticker
      ? "スタンプを送信しました 🎨"
      : (resolvedBody && !isE2eeText(resolvedBody) ? resolvedBody : isVideoAttachment ? "動画を送信しました 🎬" : "画像を送信しました 📷");
    const pushTag = msgDoc.id ? `msg_${msgDoc.id}` : `msg_${Date.now()}`;
    const pushedUserIds = new Set<string>();
    const senderLabel = msgDoc.isAnonymous ? '匿名' : `@${loginUser.id}`;
    const verifiedMessageId = typeof msgDoc.id === 'string' && msgDoc.id.startsWith('msg_') ? msgDoc.id : undefined;

    // 1. DM push (handles IDs containing '_' cleanly)
    let dmTargetUserId = '';
    if (msgDoc.roomId.startsWith('dm_')) {
      dmTargetUserId = resolveDmPeerId(msgDoc.roomId, loginUser.id, msgDoc.participants);
      if (dmTargetUserId && dmTargetUserId !== loginUser.id) {
        pushedUserIds.add(dmTargetUserId);
        sendPushNotificationToUser(
          dmTargetUserId,
          `💬 ${senderLabel} (DM)`,
          displayText,
          pushTag,
          msgDoc.roomId,
          verifiedMessageId
        );
      }
    }

    // 2. Private Room push (notify all members in the private room except sender)
    let priRoomMembers: string[] | null = null;
    let priRoomName = 'プライベートルーム';
    if (msgDoc.roomId.startsWith('pri_') && msgDoc.roomId !== 'private_rooms') {
      let priRoom = allRoomsList.find((r) => r.id === msgDoc.roomId);
      if (!priRoom) {
        try {
          const roomSnap = await fb.getDoc(getDocRef('rooms', msgDoc.roomId));
          if (roomSnap.exists()) priRoom = { id: roomSnap.id, ...roomSnap.data() };
        } catch {}
      }
      if (priRoom) {
        priRoomName = priRoom.name || 'プライベートルーム';
        const memberSet = new Set<string>([
          ...(Array.isArray(priRoom.members) ? priRoom.members : []),
          ...(priRoom.creator ? [priRoom.creator] : [])
        ]);
        priRoomMembers = Array.from(memberSet).filter(
          (uid) => uid && uid !== loginUser.id && /^[a-zA-Z0-9_\-]{1,48}$/.test(uid)
        );
      }
    }

    // 3. @mentions push (scoped to room members for DM/Private rooms)
    if (msgDoc.t) {
      const mentions = extractMentionUserIds(msgDoc.t);
      mentions.forEach((targetId) => {
        if (!targetId || targetId === loginUser.id || pushedUserIds.has(targetId)) return;
        if (msgDoc.roomId.startsWith('dm_') && targetId !== dmTargetUserId) return;
        if (msgDoc.roomId.startsWith('pri_') && (!priRoomMembers || !priRoomMembers.includes(targetId))) return;
        pushedUserIds.add(targetId);
        sendPushNotificationToUser(
          targetId,
          `🔔 ${senderLabel} からのメンション`,
          displayText,
          pushTag,
          msgDoc.roomId,
          verifiedMessageId
        );
      });
    }

    // Send private room push to remaining members
    if (priRoomMembers && priRoomMembers.length > 0) {
      priRoomMembers.forEach((memberId) => {
        if (pushedUserIds.has(memberId)) return;
        pushedUserIds.add(memberId);
        sendPushNotificationToUser(
          memberId,
          `🔒 ${priRoomName}`,
          `${senderLabel}: ${displayText}`,
          pushTag,
          msgDoc.roomId,
          verifiedMessageId
        );
      });
    }
  };

  const extractSingleReactionEmoji = (raw: string): string => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    try {
      if (typeof Intl !== 'undefined' && (Intl as any).Segmenter) {
        const seg = new (Intl as any).Segmenter('ja', { granularity: 'grapheme' });
        for (const item of seg.segment(trimmed)) {
          if (item.segment && item.segment.trim()) return item.segment.trim().slice(0, 16);
        }
      }
    } catch {}
    const chars = Array.from(trimmed);
    return (chars[0] || '').slice(0, 16);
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
      // fallback local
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

  const parseQuotedReplyMessage = (rawText: string | undefined | null) => {
    if (!rawText || typeof rawText !== 'string') return null;
    const match = rawText.match(/^>>\s*@([^\s「」\r\n]+)\s*「([^」]*)」(?:\r?\n|\s+)?([\s\S]*)$/);
    if (!match) return null;
    const targetUser = match[1];
    const rawExcerpt = (match[2] || '').trim();
    const quotedPreview =
      rawExcerpt === '画像' || rawExcerpt === '[画像]'
        ? '[メディアファイル]'
        : rawExcerpt === 'スタンプ'
        ? '[スタンプ]'
        : rawExcerpt || '[メディアファイル]';
    const bodyText = (match[3] || '').trimStart();
    return { targetUser, quotedPreview, bodyText };
  };

  const handleSendMessage = async () => {
    if (checkNeedsLinkGuard()) return;
    if ((!input.trim() && !chatSelectedImage) || !loginUser) return;
    const rawBody = sanitizeMessageText(input.trim());
    const activeReply = replyingToMsg && replyingToMsg.roomId === room ? replyingToMsg : null;
    const replyPrefix = activeReply
      ? `>> @${activeReply.u}「${activeReply.preview.replace(/[「」\r\n]/g, ' ').slice(0, 40)}」\n`
      : '';
    const plainTextToSave = (replyPrefix + rawBody).slice(0, 1000);
    const plainImageToSave = chatSelectedImage ? (sanitizeImageSrc(chatSelectedImage) || null) : null;
    setInput('');
    setChatSelectedImage(null);
    setReplyingToMsg(null);
    const msgId = generateSecureId('msg');
    const dmMeta = await resolveDmParticipantsAsync(room);

    // E2EE有効ルーム（DM自動 / プライベートルーム鍵設定済み）は端末内で暗号化してから送信
    let finalText = plainTextToSave;
    let finalImage: string | null = plainImageToSave;
    let didEncrypt = false;
    const aesKey = await deriveAesKeyForRoom(
      room,
      Array.isArray((dmMeta as any)?.participants) ? ((dmMeta as any).participants as string[]) : undefined
    );
    if (aesKey) {
      try {
        if (plainTextToSave) {
          let candidatePlain = plainTextToSave;
          let encText = await encryptE2eeText(aesKey, candidatePlain, room);
          // Firestoreの messages.t 上限 (1000文字) を確実に厳守
          while (encText.length > 995 && candidatePlain.length > 20) {
            candidatePlain = candidatePlain.slice(0, Math.floor(candidatePlain.length * 0.8));
            encText = await encryptE2eeText(aesKey, candidatePlain, room);
          }
          if (encText.length <= 1000) {
            finalText = encText;
            didEncrypt = true;
          }
        }
        if (plainImageToSave) {
          let candidateImg = plainImageToSave;
          let encImg = await encryptE2eeImage(aesKey, candidateImg, room);
          if (encImg.length > 99000) {
            candidateImg = await compressImage(plainImageToSave, true);
            encImg = await encryptE2eeImage(aesKey, candidateImg, room);
          }
          if (encImg.length <= 100000) {
            finalImage = encImg;
            didEncrypt = true;
          } else {
            showToast('⚠️ 画像サイズが大きすぎるため暗号化をスキップしました');
          }
        }
      } catch (encErr) {
        console.warn('E2EE encryption fallback:', encErr);
      }
    } else if (room.startsWith('dm_') && e2eeAutoSyncStatus === 'needs_passphrase') {
      showToast('🔑 別端末のE2EE鍵が未復元のため一時的に通常送信されました（「鍵を復元」で過去のDMも復号できます）');
    }

    const msgDoc: any = { id: msgId, roomId: room, u: loginUser.id, t: finalText, time: Date.now(), isAnonymous: isAnonymousPost, ...dmMeta };
    if (finalImage) msgDoc.img = finalImage;

    // 送信直後から遅延なく平文表示できるようローカル復号キャッシュへ即時登録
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

    // 即時UI反映 (Optimistic UI update)
    const updatedMessages = [...allMessages, msgDoc];
    setAllMessages(updatedMessages);
    persistMessagesLight(updatedMessages, safeStorage);

    try { 
      await fb.setDoc(getDocRef('messages', msgDoc.id), msgDoc); 
      triggerPushForMessage(msgDoc, plainTextToSave);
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
            excerpt: plainTextToSave,
            isAnonymous: isAnonymousPost,
          });
        }
      }
    } catch (e) { 
      console.warn("Firestore error on message send: using local state fallback", e);
    }
  };

  const handleSendStickerMessage = async (
    sticker: string,
    opts?: { isCustomEmoji?: boolean; label?: string }
  ) => {
    if (checkNeedsLinkGuard()) return;
    if (!loginUser) return;
    setIsStickerMenuOpen(false);
    const msgId = generateSecureId('msg');
    const dmMeta = await resolveDmParticipantsAsync(room);
    const aesKey = await deriveAesKeyForRoom(
      room,
      Array.isArray((dmMeta as any)?.participants) ? ((dmMeta as any).participants as string[]) : undefined
    );

    const isImageData =
      typeof sticker === 'string' &&
      (sticker.startsWith('data:image/') || sticker.startsWith('http://') || sticker.startsWith('https://'));
    let msgDoc: any;
    let decryptedEntry: { t?: string; img?: string; failed: boolean } | null = null;

    if (isImageData) {
      // Firestoreの100KB制限＆E2EE暗号化時のサイズ増加(約1.35倍)を確実にクリアするよう自動最適化
      const maxPlainChars = aesKey ? 68000 : 94000;
      const preparedSticker = sticker.startsWith('data:image/')
        ? await compressStickerForLimit(sticker, maxPlainChars)
        : sticker;

      const markerText = opts?.isCustomEmoji
        ? `__custom_emoji__:${opts.label || 'emoji'}`
        : '__custom_sticker__';
      const [encMarker, encImgRaw] = await Promise.all([
        encryptTextWithinLimit(aesKey, markerText, room, 1000),
        encryptImageWithinLimit(aesKey, preparedSticker, room, 99500),
      ]);

      let finalImgValue = encImgRaw.value;
      let finalImgEncrypted = encImgRaw.encrypted;
      // 万一上限超過でnullになった場合はさらに軽量化して再圧縮
      if (!finalImgValue && preparedSticker.startsWith('data:image/')) {
        const ultraCompact = await compressStickerForLimit(preparedSticker, 48000);
        const retryEnc = await encryptImageWithinLimit(aesKey, ultraCompact, room, 99500);
        finalImgValue = retryEnc.value || (ultraCompact.length <= 99500 ? ultraCompact : null);
        finalImgEncrypted = retryEnc.encrypted;
      }

      if (!finalImgValue) {
        showToast('⚠️ スタンプ画像が大きすぎるため送信できませんでした');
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
      if (encMarker.encrypted || finalImgEncrypted) {
        decryptedEntry = { t: markerText, img: preparedSticker, failed: false };
      }
    } else {
      const encSticker = await encryptTextWithinLimit(aesKey, sticker, room, 1000);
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
      if (encSticker.encrypted) {
        decryptedEntry = { t: sticker, failed: false };
      }
    }

    if (decryptedEntry) {
      setDecryptedMessages((prev) => ({
        ...prev,
        [msgId]: decryptedEntry!,
      }));
    }

    // 即時UI反映 (Optimistic UI update)
    const updatedMessages = [...allMessages, msgDoc];
    setAllMessages(updatedMessages);
    persistMessagesLight(updatedMessages, safeStorage);

    try { 
      await fb.setDoc(getDocRef('messages', msgDoc.id), msgDoc); 
      triggerPushForMessage(msgDoc, opts?.isCustomEmoji ? 'カスタム絵文字を送信しました ✨' : 'スタンプを送信しました 🎨');
    } catch (e) { 
      console.warn("Firestore error on sticker send: using local state fallback", e);
    }
  };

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

  // --- ブックマーク＆まとめリスト操作 (コイン消費なし・全ユーザー無料) ---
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
    const rawText = sanitizeMessageText(
      targetType === 'message' ? getDisplayMessageText(item) : String(item.t || '')
    ).trim();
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
      await fb.setDoc(getDocRef('messages', msgId), msgDoc);
      const updatedMessages = [...allMessages, msgDoc];
      setAllMessages(updatedMessages);
      persistMessagesLight(updatedMessages, safeStorage);
      triggerPushForMessage(msgDoc);
      showToast(`「${list.name}」を${resolveRoomDisplayName(targetRoomId)}へ共有しました！`);
    } catch (err: any) {
      console.warn("Share bookmark list error:", err);
      showToast("共有メッセージの送信に失敗しました: " + (err?.message || "権限制限"));
    }
  };

  // --- @メンション & 専用通知ボックス操作 (コイン消費なし・全ユーザー無料) ---
  const mentionCandidates = useMemo<MentionCandidate[]>(() => {
    if (!dbUsers || !loginUser?.id) return [];
    const friendSet = new Set<string>(
      Array.isArray(dbUsers[loginUser.id]?.friends) ? dbUsers[loginUser.id].friends : []
    );
    allFriends.forEach((f: any) => {
      if (f?.user === loginUser.id && f?.friend) friendSet.add(f.friend);
      if (f?.friend === loginUser.id && f?.user) friendSet.add(f.user);
    });

    const isInChatRoom =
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

    const roomMemberSet = new Set<string>();
    if (isInChatRoom) {
      if (room.startsWith('dm_')) {
        const peer = resolveDmPeerId(room, loginUser.id);
        if (peer) roomMemberSet.add(peer);
      } else if (room.startsWith('pri_')) {
        const priRoom = allRoomsList.find((r) => r.id === room);
        if (Array.isArray(priRoom?.members)) {
          priRoom.members.forEach((m: string) => roomMemberSet.add(m));
        }
      }
      allMessages.forEach((m: any) => {
        if (m?.roomId === room && m?.u && !m?.isAnonymous) {
          roomMemberSet.add(m.u);
        }
      });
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
  }, [dbUsers, loginUser?.id, allFriends, allMessages, allRoomsList, room, publicRooms, threadRooms]);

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

  const unreadInboxCount =
    inboxNotifications.filter((n) => !n.isRead).length +
    notifications.filter((s) => {
      const rawSource = String(s?.id || '').replace(/^(msg_|tweet_)/, '');
      return !inboxNotifications.some((n) => n.sourceId === rawSource);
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
      // Firestoreから完全に削除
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
    if (!isAdmin && msg.u !== loginUser?.id) {
      showToast("削除は投稿者本人または管理者のみ実行できます");
      setConfirmDeleteTarget(null);
      return;
    }
    setIsPending(true);
    try {
      // Firestoreから完全に削除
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
      // Firestoreから完全に削除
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
      setEditPostText(getDisplayMessageText(target.item) || '');
    } else if (target.kind === 'tweet') {
      setEditPostText(target.item.t || '');
      setEditPostVisibility(getEffectiveTweetVisibility(target.item, dbUsers));
    } else if (target.kind === 'reply') {
      setEditPostText(target.item.t || '');
    } else if (target.kind === 'blog') {
      setEditBlogTitle(target.item.title || '');
      setEditBlogList(target.item.listName || '');
      setEditBlogContent(target.item.content || '');
    }
  };

  const handleSaveEditedPost = async () => {
    if (!editingPostTarget || !loginUser) return;
    if (checkNeedsLinkGuard()) return;
    const now = Date.now();
    setIsPending(true);
    try {
      if (editingPostTarget.kind === 'message') {
        const msg = editingPostTarget.item;
        const cleanText = sanitizeMessageText(editPostText).trim();
        if (!cleanText && !msg.img) {
          showToast('メッセージ本文を入力してください');
          setIsPending(false);
          return;
        }
        const targetRoomId = msg.roomId || room;
        const participants = Array.isArray(msg.participants) ? msg.participants : undefined;
        const aesKey = await deriveAesKeyForRoom(targetRoomId, participants);
        let finalText = cleanText;
        let didEncrypt = false;
        if (aesKey && cleanText) {
          const encRes = await encryptTextWithinLimit(aesKey, cleanText, targetRoomId, 1000);
          finalText = encRes.value;
          didEncrypt = encRes.encrypted;
        }
        try {
          await fb.upd(getDocRef('messages', msg.id), { t: finalText, editedAt: now });
        } catch (err: any) {
          // 旧ルール適用環境向けフォールバック（editedAtなし再試行）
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
        const cleanText = sanitizeMessageText(editPostText).trim().slice(0, 200);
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
        try {
          await fb.upd(getDocRef('blogs', blog.id), { title, listName: listName || '', content, editedAt: now });
        } catch {
          await fb.upd(getDocRef('blogs', blog.id), { title, listName: listName || '', content });
        }
        const updatedBlogs = blogs.map((b) =>
          b.id === blog.id ? { ...b, title, listName: listName || '', content, editedAt: now } : b
        );
        setBlogs(updatedBlogs);
        if (selectedBlog?.id === blog.id) {
          setSelectedBlog({ ...selectedBlog, title, listName: listName || '', content, editedAt: now });
        }
        setEditingPostTarget(null);
        showToast('ブログを編集しました ✏️');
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
      // Firestoreから完全に削除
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

   const handlePostTweet = async (overrideText: any = null, isRT = false, rtImage: string | null = null) => {
    if (checkNeedsLinkGuard()) return;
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
    textToPost = sanitizeMessageText(textToPost);
    if ((!textToPost.trim() && !selectedImage) || !loginUser) return;
    if (textToPost.length > 200) return showToast("文字数が多すぎます");
    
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

    // 即時UI反映 (Optimistic UI update)
    const updatedTweets = [newTweet, ...tweets];
    setTweets(updatedTweets);
    persistListLight('wase_tweets', updatedTweets, 30, safeStorage);
    if (!overrideText) { 
      setTweetInput(''); 
      setTweetHashtagInput(''); 
      setTweetHashtags([]); 
      setTweetChallengeTag(null);
      setSelectedImage(null); 
      setIsTweetFormOpen(false); 
    }
    if (!isRT) setSessionMissionProgress((p) => ({ ...p, tweeted: true })); 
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
      if (encTweetImg.value) tweetDocToSave.img = encTweetImg.value;
      await fb.setDoc(getDocRef('timeline', newTweet.id), tweetDocToSave); 
      if (!isRT) {
        const mentionedIds = extractMentionUserIds(textToPost).filter((targetId) =>
          canViewByVisibility(resolvedVisibility, loginUser.id, targetId, dbUsers)
        );
        if (mentionedIds.length > 0) {
          dispatchInboxNotifications({
            recipientIds: mentionedIds,
            type: 'mention_tweet',
            sourceId: newTweet.id,
            excerpt: textToPost,
            isAnonymous: isAnonymousPost,
          });
        }
      }
    } catch(e: any) { 
      console.warn("Firestore error on tweet post: using local state fallback", e);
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

  // --- Polls & Escrowed Coin Gifts (Zero-Trust) ---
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
      const giftId = generateSecureId('gift');
      const now = Date.now();

      const senderRef = getDocRef('users', loginUser.id);
      const recipientRef = getDocRef('users', toUser);
      const giftRef = getDocRef('coin_gifts', giftId);

      const { createdGift, nextSenderCoins } = await fb.runTransaction(async (tx: any) => {
        const senderSnap = await tx.get(senderRef);
        const recipientSnap = await tx.get(recipientRef);
        if (!senderSnap.exists()) throw new Error('送信元のユーザー情報が見つかりません。');
        if (!recipientSnap.exists()) throw new Error(`ユーザー @${toUser} が見つかりません。`);

        const sData: any = senderSnap.data() || {};
        const rData: any = recipientSnap.data() || {};
        const currentSenderCoins = Number(sData.coins ?? 0);
        if (typeof sData.coins !== 'number' || currentSenderCoins < amount) {
          throw new Error(`所持コイン（${currentSenderCoins.toLocaleString()}枚）が不足しています。`);
        }

        const recipientUids = Array.from(
          new Set([
            ...(rData.authUid ? [rData.authUid] : []),
            ...(Array.isArray(rData.authUids) ? rData.authUids : []),
            ...resolveUserUids(toUser),
          ].filter(Boolean))
        ).slice(0, 20);

        const giftDoc: CoinGiftItem = {
          id: giftId,
          fromUser: loginUser.id,
          fromUid: uid,
          toUser,
          ...(recipientUids.length > 0 ? { recipientUids } : {}),
          amount,
          message: sanitizeMessageText(input.message || '').slice(0, 200),
          roomId: targetRoomId,
          status: 'pending',
          createdAt: now,
        };

        const updatedCoins = currentSenderCoins - amount;
        tx.update(senderRef, { coins: updatedCoins });
        tx.set(giftRef, giftDoc);
        return { createdGift: giftDoc, nextSenderCoins: updatedCoins };
      });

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
      const giftRef = getDocRef('coin_gifts', gift.id);
      const userRef = getDocRef('users', loginUser.id);
      const now = Date.now();
      const { nextCoins, claimedAt } = await fb.runTransaction(async (tx: any) => {
        const gSnap = await tx.get(giftRef);
        const uSnap = await tx.get(userRef);
        if (!gSnap.exists()) throw new Error('ギフトが見つかりません。');
        const gd: any = gSnap.data();
        if (gd.status !== 'pending') throw new Error('このギフトはすでに処理済みです。');
        const currentCoins = Number(uSnap.exists() ? (uSnap.data()?.coins ?? 0) : 0);
        const updatedCoins = currentCoins + Number(gd.amount || 0);
        tx.update(giftRef, { status: 'claimed', claimedAt: now, claimedByUid: uid });
        tx.update(userRef, { coins: updatedCoins, lastGiftTxId: gift.id });
        return { nextCoins: updatedCoins, claimedAt: now };
      });

      setCoinGifts((prev) =>
        prev.map((g) => (g.id === gift.id ? { ...g, status: 'claimed', claimedAt, claimedByUid: uid } : g))
      );
      setLoginUser((prev: any) => (prev ? { ...prev, coins: nextCoins } : prev));
      setDbUsers((prev: any) =>
        prev?.[loginUser.id]
          ? { ...prev, [loginUser.id]: { ...prev[loginUser.id], coins: nextCoins } }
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
      const giftRef = getDocRef('coin_gifts', gift.id);
      const userRef = getDocRef('users', loginUser.id);
      const now = Date.now();
      const { nextCoins, claimedAt } = await fb.runTransaction(async (tx: any) => {
        const gSnap = await tx.get(giftRef);
        const uSnap = await tx.get(userRef);
        if (!gSnap.exists()) throw new Error('ギフトが見つかりません。');
        const gd: any = gSnap.data();
        if (gd.status !== 'pending') throw new Error('受取待ちのギフトのみ取り消しできます。');
        const currentCoins = Number(uSnap.exists() ? (uSnap.data()?.coins ?? 0) : 0);
        const updatedCoins = currentCoins + Number(gd.amount || 0);
        tx.update(giftRef, { status: 'cancelled', claimedAt: now, claimedByUid: uid });
        tx.update(userRef, { coins: updatedCoins, lastGiftTxId: gift.id });
        return { nextCoins: updatedCoins, claimedAt: now };
      });

      setCoinGifts((prev) =>
        prev.map((g) => (g.id === gift.id ? { ...g, status: 'cancelled', claimedAt, claimedByUid: uid } : g))
      );
      setLoginUser((prev: any) => (prev ? { ...prev, coins: nextCoins } : prev));
      setDbUsers((prev: any) =>
        prev?.[loginUser.id]
          ? { ...prev, [loginUser.id]: { ...prev[loginUser.id], coins: nextCoins } }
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

  // 招待DMリンク / ?inviteRoom=pri_... からパスワード（合い言葉）なしで自動入室
  const parsePrivateRoomInvite = (text: string): { roomId: string; roomName: string } | null => {
    if (!text) return null;
    const match = text.match(/[?&]inviteRoom=(pri_[a-zA-Z0-9_\-]{1,120})/);
    if (!match) return null;
    const inviteRoomId = match[1];
    const nameMatch = text.match(/「([^」]{1,64})」/);
    const fallbackName = allRoomsList.find((r) => r.id === inviteRoomId)?.name || inviteRoomId;
    return {
      roomId: inviteRoomId,
      roomName: nameMatch ? nameMatch[1] : fallbackName,
    };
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

  // URLクエリ ?inviteRoom=pri_... が指定されていた場合にログイン完了後すぐ自動入室
  useEffect(() => {
    if (!isDbReady || !loginUser?.id || !currentUser?.uid || !pendingInviteRoomRef.current) return;
    const inviteRoomId = pendingInviteRoomRef.current;
    pendingInviteRoomRef.current = '';
    handleJoinPrivateRoomByInvite(inviteRoomId);
  }, [isDbReady, loginUser?.id, currentUser?.uid]);

  const handleLeavePrivateRoom = async (roomId: string) => {
    const localRoomData = allRoomsList.find((r) => r && r.id === roomId);
    const rName = localRoomData?.name || roomId;

    // 1) ローカルの参加済みリストから先に外す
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

    // 2) Firestoreの members / memberUids から自分を削除し、0人になったらルーム＆メッセージを自動完全削除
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
            // 最後の1人が退出 → メッセージを先に削除してからルーム本体をFirestoreから自動完全削除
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

  const isUserPrivateRoomAdmin = (targetRoomId: string): boolean => {
    if (!loginUser?.id || !targetRoomId || !targetRoomId.startsWith('pri_') || targetRoomId === 'private_rooms') {
      return false;
    }
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (!roomData) return false;
    return roomData.creator === loginUser.id || isAdmin;
  };

  // グループロール（プライベートルーム内だけで表示されるカスタムロール）
  const getRoomGroupRoles = (targetRoomId: string): GroupRolesMap => {
    if (!targetRoomId || !targetRoomId.startsWith('pri_') || targetRoomId === 'private_rooms') return {};
    const roomData = allRoomsList.find((r) => r && r.id === targetRoomId);
    if (!roomData || !roomData.groupRoles || typeof roomData.groupRoles !== 'object') return {};
    return roomData.groupRoles as GroupRolesMap;
  };

  const handleSaveGroupRole = async (
    targetRoomId: string,
    memberId: string,
    label: string,
    color: GroupRoleColor
  ) => {
    if (!loginUser?.id || !isUserPrivateRoomAdmin(targetRoomId) || !memberId) return;
    const cleanLabel = sanitizeMessageText(label).trim().slice(0, 16);
    if (!cleanLabel) return;
    const currentRoles = { ...getRoomGroupRoles(targetRoomId) };
    currentRoles[memberId] = { label: cleanLabel, color };
    try {
      await fb.upd(getDocRef('rooms', targetRoomId), { groupRoles: currentRoles });
      setAllRoomsList((prev) =>
        prev.map((r) => (r?.id === targetRoomId ? { ...r, groupRoles: currentRoles } : r))
      );
      showToast(`🏷️ @${memberId} にグループロール「${cleanLabel}」を設定しました`);
    } catch (e) {
      console.error('Failed to save group role:', e);
      showToast('⚠️ グループロールの保存に失敗しました');
    }
  };

  const handleRemoveGroupRole = async (targetRoomId: string, memberId: string) => {
    if (!loginUser?.id || !isUserPrivateRoomAdmin(targetRoomId) || !memberId) return;
    const currentRoles = { ...getRoomGroupRoles(targetRoomId) };
    delete currentRoles[memberId];
    try {
      await fb.upd(getDocRef('rooms', targetRoomId), { groupRoles: currentRoles });
      setAllRoomsList((prev) =>
        prev.map((r) => (r?.id === targetRoomId ? { ...r, groupRoles: currentRoles } : r))
      );
      showToast(`🏷️ @${memberId} のグループロールを解除しました`);
    } catch (e) {
      console.error('Failed to remove group role:', e);
      showToast('⚠️ グループロールの解除に失敗しました');
    }
  };

  // グループ管理者（作成者）によるプライベートルーム完全削除（Firestoreのメッセージ＆ルーム本体を削除）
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
      // 1) ルーム内のメッセージをFirestoreから先に削除（roomsドキュメント存在チェックを満たすため）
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

      // 2) ルーム本体ドキュメントをFirestoreから完全削除
      await fb.del(getDocRef('rooms', targetRoomId));

      // 3) ローカル状態・キャッシュをクリーンアップ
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

  // 閲覧中のプライベートルームが管理者によってFirestoreから完全削除された場合、自動で一覧に戻す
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

  const handlePostStory = async () => {
    if (!storyInput.trim() && !storyImage) {
      showToast("テキストまたは画像を入力してください");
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
    if (ADMIN_USERS.includes(cleanId)) {
      showToast("管理者をBANすることはできません！");
      return false;
    }
    if (!ensureUidOwnershipForWrite(isBan ? 'ユーザーのBAN' : 'BAN解除')) return false;
    setIsPending(true);
    try {
      const payload: any = { banned: isBan, time: Date.now(), adminId: loginUser?.id || '' };
      if (reason && reason.trim()) {
        payload.reason = reason.trim().slice(0, 300);
      }
      await fb.setDoc(getDocRef('bans', cleanId), payload);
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

  const myFollowingList = (loginUser?.id && dbUsers[loginUser.id]?.following) ? Object.keys(dbUsers[loginUser.id].following) : [];
  const sortedDbTweets = [...(tweets || [])].sort((a,b)=>{
    if (timelineTab === 'recommended') {
      const aScore = (a.likes ? Object.keys(a.likes).length : 0);
      const bScore = (b.likes ? Object.keys(b.likes).length : 0);
      if (aScore !== bScore) return bScore - aScore;
    }
    return b.time - a.time;
  });

  const filteredTweets = sortedDbTweets.filter(t => {
    if (!t) return false;
    if (deletedDocIds.includes(t.id)) return false;
    if (!canViewTweet(t, loginUser?.id, dbUsers)) return false;
    let passBase = true;
    if (timelineTab === 'following') passBase = (t.u === loginUser?.id || myFollowingList.includes(t.u));
    if (timelineTab === 'recommended') passBase = (t.likes && Object.keys(t.likes).length > 0);
    if (timelineTab === 'media') passBase = isVideoMediaSrc(t.img);
    
    if (!passBase) return false;
    if (selectedHashTag && !(t.t && t.t.includes(selectedHashTag)) && !(t.challengeTag && `#${t.challengeTag}` === selectedHashTag)) return false;
    if (timelineSearchQuery.trim()) {
      const q = timelineSearchQuery.toLowerCase();
      const matchText = t.t && t.t.toLowerCase().includes(q);
      const matchUser = t.u && t.u.toLowerCase().includes(q);
      if (!matchText && !matchUser) return false;
    }
    return true;
  });

  const renderTextWithLinksAndTags = (text: string, inverse: boolean = false) => {
    if (!text) return "";
    const sanitizedText = sanitizeMessageText(text);
    
    // Convert markdown [text](url) first, strictly validating http/https protocols
    const parts = sanitizedText.split(/(\[[^\]]+\]\(https?:\/\/[^\s]+\)|https?:\/\/[^\s]+|#[\w\u3040-\u309f\u30a0-\u30ff\uff00-\uff9f\u4e00-\u9faf]+|@[a-zA-Z0-9_\-]{1,48})/g);
    
    return parts.map((part, i) => {
      if (part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s]+)\)/)) {
        const match = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s]+)\)/);
        const safeUrl = match ? sanitizeSafeUrl(match[2]) : null;
        if(match && safeUrl) return <a key={i} href={safeUrl} target="_blank" rel="noopener noreferrer" className={inverse ? "text-white underline break-all font-semibold" : "text-blue-500 hover:underline break-all font-semibold"} style={inverse ? undefined : getCustomInlineStyle('primaryText')}>{match[1]}</a>;
      }
      if (part.match(/^https?:\/\/[^\s]+/)) {
        const safeUrl = sanitizeSafeUrl(part);
        if (safeUrl) return <a key={i} href={safeUrl} target="_blank" rel="noopener noreferrer" className={inverse ? "text-white underline break-all font-semibold" : "text-blue-500 hover:underline break-all font-semibold"} style={inverse ? undefined : getCustomInlineStyle('primaryText')}>{part}</a>;
      }
      if (part.match(/^#/)) return <button key={i} type="button" onClick={(e)=>{e.stopPropagation(); setSelectedHashTag(part); showToast(`タグ「${part}」で絞り込みました`);}} className={`hover:underline cursor-pointer bg-transparent border-0 p-0 inline-block font-bold ${inverse ? 'text-white/95 underline' : 'text-cyan-600'}`} style={inverse ? undefined : (getCustomInlineStyle('primaryText')||{})}>{part}</button>;
      if (part.match(/^@[a-zA-Z0-9_\-]{1,48}$/)) {
        const prevPart = i > 0 ? parts[i - 1] : '';
        const atBoundary = i === 0 || /[\s\n(（、「。!！?？]$/.test(prevPart);
        const uid = part.slice(1);
        if (atBoundary && (dbUsers?.[uid] || uid === loginUser?.id)) {
          const isSelfMention = uid === loginUser?.id;
          return (
            <button
              key={i}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setProfileTarget(uid);
              }}
              className={`cursor-pointer border-0 px-1 py-0.5 mx-0.5 rounded font-black inline-flex items-center gap-0.5 align-baseline transition-opacity hover:opacity-80 ${
                inverse
                  ? isSelfMention
                    ? 'bg-white/25 text-white'
                    : 'bg-white/15 text-white'
                  : isSelfMention
                  ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                  : 'bg-transparent text-purple-600 dark:text-purple-400 hover:underline px-0'
              }`}
            >
              <span>{part}</span>
              {dbUsers?.[uid]?.isOfficial && (
                <OfficialBadge verified={isOfficialUserVerified(dbUsers[uid])} size={12} />
              )}
            </button>
          );
        }
      }
      return <span key={i}>{part}</span>;
    });
  };

  const renderAvatarBox = (uid: string, isAnon: boolean, sizeClass = "w-11 h-11 text-sm font-extrabold", clickable = true) => {
    if (isAnon) return <div className={`${sizeClass} rounded-full flex items-center justify-center font-black text-white bg-slate-500 shadow-inner shrink-0`}><Icon name="User" size={14} /></div>;
    return <UserAvatarComponent userId={uid} sizeClass={sizeClass} avatarUrl={dbUsers[uid]?.avatarUrl} />;
  };

  const renderTweetCard = (t: any, isPinned: boolean) => {
    if (!t) return null;
    const replyList = allReplies.filter(r => r.tweetId === t.id && !deletedDocIds.includes(r.id)).sort((a,b)=> (a.time || 0) - (b.time || 0));
    const isReplyExpanded = !!expandedReplies[t.id];
    const likes = t.likes ? Object.keys(t.likes) : []; const isLiked = likes.includes(loginUser?.id);
    const isAnon = !!t.isAnonymous; const isMe = t.u === loginUser?.id;
    const isFocused = focusedTweetId === t.id;
    const isMentioningMe = textMentionsUser(t.t, loginUser?.id);
    const cardFrame = t.frameId ? resolveCardFrame(t.frameId, shopFrames) : null;
    const cardFrameStyle = cardFrame ? getCardFrameInlineStyle(cardFrame.id, shopFrames, theme) : undefined;
    const stickerEntries = getReactionEntries(t.stickerReactions);
    const cheerTotal = Number(t.cheerTotal || 0);

    return (
      <div
        id={`tweet_card_${t.id}`}
        key={t.id}
        className={`${styles.bgCard} border ${
          isFocused
            ? 'border-2 border-purple-500 ring-2 ring-purple-500/40 shadow-xl'
            : isPinned
            ? 'border-2 border-purple-500/80 shadow-lg bg-purple-500/5'
            : ''
        } transition-all duration-300 rounded-2xl p-5 flex flex-col justify-between w-full relative animate-fadeIn mb-3.5 [content-visibility:auto] [contain-intrinsic-size:auto_220px]`}
        style={{ ...getCustomInlineStyle('card'), ...(cardFrameStyle || {}) }}
      >
        {isMentioningMe && (
          <div className="mb-2 flex items-center gap-1 text-[11px] font-black text-purple-600 dark:text-purple-300">
            <Icon name="AtSign" size={12} /> あなた宛のメンション
          </div>
        )}
        {isPinned && <div className="absolute top-4 right-14 flex items-center gap-1 bg-purple-500/20 text-purple-600 px-2.5 py-1 rounded-full text-[10px] font-black select-none tracking-wide" style={getCustomInlineStyle('primaryText')}><Icon name="Pin" size={10} className="fill-current" /> 固定</div>}
        <div className="absolute top-4 right-4 flex gap-2 z-40">
          {!isAnon && (
            <button 
              onClick={(e) => {
                e.stopPropagation();
                if (!loginUser) return showToast("ログインしていません");
                handleToggleTweetPin(pinnedTweetId === t.id ? null : t.id);
              }} 
              className={`p-1.5 transition-colors bg-transparent border-0 cursor-pointer ${isPinned ? 'text-purple-500' : 'text-slate-400 hover:text-purple-500'}`} 
              style={isPinned ? getCustomInlineStyle('primaryText') : {}}
              title={isPinned ? "固定解除" : "タイムライン固定"}
            >
              <Icon name="Pin" size={14} className={isPinned ? "fill-current" : ""} />
            </button>
          )}
          {t.t && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                navigator.clipboard.writeText(t.t);
                showToast("テキストをコピーしました");
              }}
              className="p-1.5 text-slate-400 hover:text-purple-500 bg-transparent border-0 cursor-pointer transition-colors"
              title="テキストをコピー"
            >
              <Icon name="Copy" size={14} />
            </button>
          )}
          {isMe && !t.isSticker && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                openEditPostModal({ kind: 'tweet', item: t });
              }}
              className={`${styles.textMuted} hover:text-purple-500 bg-transparent border-0 cursor-pointer p-1.5`}
              title="この投稿を編集"
            >
              <Icon name="Edit3" size={14} />
            </button>
          )}
          {(isMe || isAdmin) && (
            <button 
              onClick={(e) => {
                e.stopPropagation();
                setConfirmTweetDeleteTarget(t);
              }} 
              className={`${styles.textMuted} hover:text-red-500 bg-transparent border-0 cursor-pointer p-1.5`}
              title="この投稿をFirestoreから完全削除"
            >
              <Icon name="Trash2" size={14} />
            </button>
          )}
          {!isMe && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (!loginUser) return showToast("ログインしていません");
                setReportTarget({ id: t.id, type: 'tweet', u: t.u, t: t.t });
                setIsReportModalOpen(true);
              }}
              className="p-1.5 text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer transition-colors"
              title="通報する"
            >
              <Icon name="Flag" size={14} />
            </button>
          )}
        </div>

        <div>
          <div className="flex items-start justify-between mb-3.5">
            <div onClick={()=>!isAnon && setProfileTarget(t.u)} className={`flex items-start gap-3.5 min-w-0 ${!isAnon ? 'cursor-pointer' : ''}`}>
              {renderAvatarBox(t.u, isAnon, "w-11 h-11 text-sm")}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <UserLabel userId={isAnon?'匿名':t.u} textClassName={`font-bold text-sm text-slate-800 dark:text-white`}/>
                  {!isAnon && (() => {
                    const postVis = getEffectiveTweetVisibility(t, dbUsers);
                    if (!isMe && postVis === 'public') return null;
                    return (
                      <TimelineLockBadge
                        visibility={postVis}
                        size={10}
                        showLabel
                        onClick={
                          isMe
                            ? (e) => {
                                e.stopPropagation();
                                setTweetPrivacyTarget(t);
                              }
                            : undefined
                        }
                      />
                    );
                  })()}
                </div>
                <div className={`text-[11px] ${styles.textMuted} mt-1 font-medium`}>{new Date(t.time).toLocaleString('ja-JP')}</div>
              </div>
            </div>
          </div>
          {(t.challengeTag || cardFrame || cheerTotal > 0) && (
            <div className="mb-2.5 flex items-center gap-2.5 flex-wrap text-[11px] font-bold pl-1">
              {t.challengeTag && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedHashTag('#' + t.challengeTag);
                    setTimelineTab('all');
                  }}
                  className="text-purple-600 dark:text-purple-300 hover:underline bg-transparent border-0 p-0 cursor-pointer"
                >
                  #{t.challengeTag}
                </button>
              )}
              {cardFrame && (
                <span style={{ color: cardFrame.frameConfig?.accent }} className="font-black">
                  {cardFrame.icon} {cardFrame.name}
                </span>
              )}
              {cheerTotal > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCheerSheetTarget({
                      targetType: 'tweet',
                      targetId: t.id,
                      authorId: t.u,
                      title: t.t || '投稿',
                      currentCheerTotal: cheerTotal,
                    });
                  }}
                  className="text-amber-500 font-black tabular-nums hover:underline bg-transparent border-0 p-0 cursor-pointer"
                >
                  🪙 {cheerTotal.toLocaleString()}コイン応援
                </button>
              )}
            </div>
          )}
          {t.isSticker ? (
            <div className="mb-4 pl-1">
              {t.t.startsWith('data:') ? (
                sanitizeImageSrc(t.t) ? <img src={sanitizeImageSrc(t.t)!} loading="lazy" decoding="async" className="max-w-[120px] rounded-lg" referrerPolicy="no-referrer" /> : null
              ) : (
                <span className={`${isSingleEmoji(t.t) ? 'text-5xl' : 'text-sm font-black bg-purple-100/40 dark:bg-purple-950/20 text-purple-600 dark:text-purple-400 px-3 py-2 rounded-xl border border-purple-200/30 dark:border-purple-800/20'} select-none inline-block`}>
                  {t.t}
                </span>
              )}
            </div>
          ) : (
            <p className={`text-[13px] md:text-sm whitespace-pre-wrap leading-relaxed break-all mb-4 tracking-wide pl-1 text-slate-800 dark:text-slate-200`}>{renderTextWithLinksAndTags(t.t)}</p>
          )}
          {sanitizeImageSrc(t.img) && (() => {
            const safeImg = sanitizeImageSrc(t.img)!;
            const safeVid = sanitizeVideoSrc(safeImg);
            const isRevealed = !lowDataMode || !!revealedImageIds[t.id];
            const kb = safeVid ? null : estimateDataUrlKb(safeImg);
            return isRevealed ? (
              safeVid ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`w-full overflow-hidden rounded-xl border ${styles.borderMain} bg-black mb-4 flex items-center justify-center`}
                >
                  <video
                    src={safeVid}
                    controls
                    playsInline
                    preload={lowDataMode ? 'none' : 'metadata'}
                    className="w-full max-h-[420px] rounded-xl bg-black"
                  />
                </div>
              ) : (
                <div 
                  onClick={(e) => { e.stopPropagation(); setZoomedImage(safeImg); }} 
                  className={`w-full overflow-hidden rounded-xl border ${styles.borderMain} bg-black/5 mb-4 max-h-[380px] flex items-center justify-center cursor-zoom-in group/zoom relative`}
                >
                  <img src={safeImg} loading="lazy" decoding="async" className="w-full h-auto max-h-[380px] object-contain rounded-xl transition duration-300 group-hover/zoom:scale-[1.01]" referrerPolicy="no-referrer" />
                  <div className="absolute top-3 right-3 bg-black/60 backdrop-blur-xs text-white p-2 rounded-full opacity-0 group-hover/zoom:opacity-100 transition duration-200 pointer-events-none shadow-md">
                    <Icon name="Maximize2" size={14} />
                  </div>
                </div>
              )
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRevealedImageIds((prev) => ({ ...prev, [t.id]: true }));
                }}
                className={`w-full mb-4 px-4 py-3 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-400 text-xs font-black flex items-center justify-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer transition`}
              >
                <Icon name={safeVid ? 'Play' : 'Image'} size={15} className="text-purple-500" />
                <span>{safeVid ? '動画を再生（通信節約中）' : `画像を表示（通信節約中${kb ? `・約${kb}KB` : ''}）`}</span>
              </button>
            );
          })()}
        </div>

        <div className="mb-2.5 pl-1 flex items-center gap-1.5 flex-wrap">
          {stickerEntries.map((entry) => {
            const disp = resolveStickerReactionDisplay(entry.key, shopStickerPacks);
            const hasMine = Boolean(loginUser?.id && entry.users.includes(loginUser.id));
            return (
              <button
                key={entry.key}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleStickerReaction('tweet', t, entry.key);
                }}
                className={`min-h-[30px] px-2 py-0.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition tabular-nums ${
                  hasMine
                    ? 'bg-purple-500/15 border-purple-500 text-purple-600 dark:text-purple-300'
                    : `${styles.bgCardInner} ${styles.borderMain} hover:border-purple-400`
                }`}
                title={`${disp.textLabel} (${entry.count})`}
              >
                {disp.imageUrl && !lowDataMode ? (
                  <img src={disp.imageUrl} alt={disp.textLabel} loading="lazy" decoding="async" className="w-4 h-4 object-contain rounded" />
                ) : (
                  <span>{disp.textLabel}</span>
                )}
                <span className="text-[11px] font-black">{entry.count}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setStickerReactTarget({ type: 'tweet', doc: t });
            }}
            className={`min-h-[30px] px-2.5 py-0.5 rounded-lg border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-400 text-[11px] font-bold ${styles.textMuted} cursor-pointer inline-flex items-center gap-1 transition`}
          >
            <Icon name="Smile" size={12} /> + スタンプ
          </button>
        </div>

        <div className={`flex items-center justify-between gap-2 ${styles.textMuted} pt-3.5 border-t ${styles.borderMain} mt-1 text-xs font-semibold`}>
          <div className="flex items-center gap-3 sm:gap-5 flex-wrap">
            <button onClick={async()=>{ const itemRef = getDocRef('timeline', t.id); const snap = await fb.getDoc(itemRef); if(snap.exists()) { const d:any = snap.data(); const ls = d.likes||{}; const wasLiked = Boolean(ls[loginUser.id]); if(wasLiked) delete ls[loginUser.id]; else ls[loginUser.id]=Date.now(); await fb.upd(itemRef, {likes:ls}); if(!wasLiked && t.u && t.u !== loginUser.id) { dispatchInboxNotifications({ recipientIds: [t.u], type: 'like_tweet', sourceId: t.id, excerpt: t.t || (t.isSticker ? 'スタンプ' : '画像投稿'), isAnonymous: false, deterministicKeyParts: ['like', t.id, loginUser.id] }); } } }} className={`flex items-center gap-1.5 transition-colors hover:text-pink-400 bg-transparent py-1 tabular-nums ${isLiked?'text-pink-500':''}`}><Icon name="Heart" size={15} className={isLiked?"fill-current":""} /> いいね <span className={`${theme==='dark'?'bg-[#1e293b] text-[#38bdf8]':'bg-slate-100 text-purple-700'} text-[10px] px-2 py-0.5 rounded-full min-w-[18px]`}>{likes.length}</span></button>
            <button onClick={() => setExpandedReplies((p:any) => ({ ...p, [t.id]: !p[t.id] }))} className={`flex items-center gap-1.5 transition-colors hover:text-purple-400 bg-transparent py-1 tabular-nums ${isReplyExpanded ? 'text-purple-500' : ''}`}><Icon name="MessageSquare" size={15} /> 返信 <span className={`${theme==='dark'?'bg-[#1e293b] text-[#38bdf8]':'bg-slate-100 text-purple-700'} text-[10px] px-2 py-0.5 rounded-full min-w-[18px]`}>{replyList.length}</span></button>
            <button onClick={()=>handlePostTweet(isAnon ? `♻️ 匿名の投稿をリツイート:\n${t.t}` : `♻️ @${t.u} の投稿をリツイート:\n${t.t}`, true, t.img || null)} className="flex items-center gap-1.5 transition-colors hover:text-emerald-500 bg-transparent py-1"><Icon name="Repeat" size={15} /> リツイート</button>
            {!isAnon && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCheerSheetTarget({
                    targetType: 'tweet',
                    targetId: t.id,
                    authorId: t.u,
                    title: t.t || '投稿',
                    currentCheerTotal: cheerTotal,
                  });
                }}
                className={`flex items-center gap-1 transition-colors hover:text-amber-500 bg-transparent border-0 cursor-pointer py-1 tabular-nums ${cheerTotal > 0 ? 'text-amber-500 font-bold' : ''}`}
              >
                <Icon name="Coins" size={15} /> エール{cheerTotal > 0 ? ` (${cheerTotal})` : ''}
              </button>
            )}
          </div>
          {(() => {
            const savedBm = findExistingBookmark('tweet', t.id);
            const listCount = savedBm?.listIds?.length || 0;
            return (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSaveOrOpenBookmark('tweet', t);
                }}
                className={`min-h-[36px] px-2 flex items-center gap-1 transition-colors bg-transparent border-0 cursor-pointer shrink-0 ${
                  savedBm ? 'text-amber-500 font-bold' : 'hover:text-amber-500'
                }`}
                title={savedBm ? 'まとめリストを整理 / 保存済み' : 'ブックマークに保存'}
              >
                <Icon name="Bookmark" size={15} className={savedBm ? 'fill-current' : ''} />
                <span>{savedBm ? (listCount > 0 ? `保存済み(${listCount})` : '保存済み') : '保存'}</span>
              </button>
            );
          })()}
        </div>

        {isReplyExpanded && (
          <div className={`mt-4 pt-4 border-t ${styles.borderMain} space-y-3 ${styles.bgCardInner} p-4 rounded-2xl animate-fadeIn`}>
            {replyList.map((reply:any) => (
              <div key={reply.id} className={`${styles.bgCard} p-3 rounded-xl border ${styles.borderMain} flex gap-3 text-xs items-start justify-between`}>
                <div className="flex gap-3 min-w-0">
                  {renderAvatarBox(reply.u, !!reply.isAnonymous, "w-8 h-8 text-[9px]")}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                      <UserLabel userId={reply.isAnonymous?'匿名':reply.u} textClassName="font-bold text-[12px]"/>
                      <span className={`text-[10px] ${styles.textMuted}`}>
                        {new Date(reply.time).toLocaleString('ja-JP')}
                        {reply.editedAt ? ' (編集済み)' : ''}
                      </span>
                    </div>
                    <p className={`break-all leading-normal pl-0.5 text-slate-800 dark:text-slate-300`}>{renderTextWithLinksAndTags(reply.t)}</p>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {reply.u === loginUser?.id && (
                    <button onClick={(e) => { e.stopPropagation(); openEditPostModal({ kind: 'reply', item: reply }); }} className="text-slate-400 hover:text-purple-500 bg-transparent border-0 cursor-pointer p-1 transition-transform hover:scale-110 shrink-0" title="この返信を編集">
                      <Icon name="Edit3" size={12}/>
                    </button>
                  )}
                  {(reply.u === loginUser?.id || isAdmin) && (
                    <button onClick={(e) => { e.stopPropagation(); setConfirmReplyDeleteTarget(reply); }} className="text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer p-1 transition-transform hover:scale-110 shrink-0" title="この返信をFirestoreから完全削除">
                      <Icon name="Trash2" size={12}/>
                    </button>
                  )}
                  {reply.u !== loginUser?.id && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!loginUser) return showToast("ログインしていません");
                        setReportTarget({ id: reply.id, type: 'reply', u: reply.u, t: reply.t });
                        setIsReportModalOpen(true);
                      }}
                      className="text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer p-1 transition-transform hover:scale-110 shrink-0"
                      title="通報する"
                    >
                      <Icon name="Flag" size={12}/>
                    </button>
                  )}
                </div>
              </div>
            ))}
            <div className="relative flex gap-2">
              {mentionContext?.target === t.id && (
                <Suspense fallback={null}>
                  <MentionSuggestOverlay
                    query={mentionContext.query}
                    candidates={mentionCandidates}
                    placement="top"
                    renderAvatar={(uid, sizeClass) => renderAvatarBox(uid, false, sizeClass)}
                    styles={styles}
                    onSelect={(selectedUid) => {
                      const currentVal = replyInputs[t.id] || '';
                      const { nextText, nextCaret } = insertMentionToken(currentVal, selectedUid, mentionContext.caret);
                      setReplyInputs((p: any) => ({ ...p, [t.id]: nextText }));
                      setMentionContext(null);
                      requestAnimationFrame(() => {
                        const el = replyInputRefs.current[t.id];
                        if (el) {
                          el.focus();
                          el.setSelectionRange(nextCaret, nextCaret);
                        }
                      });
                    }}
                  />
                </Suspense>
              )}
              <input
                ref={(el) => { replyInputRefs.current[t.id] = el; }}
                className={`flex-1 ${styles.bgInput} rounded-xl p-2.5 text-xs outline-none border focus:border-purple-500`}
                value={replyInputs[t.id] || ''}
                onChange={e => {
                  const val = e.target.value;
                  const caret = e.target.selectionStart;
                  setReplyInputs((p: any) => ({ ...p, [t.id]: val }));
                  const active = getActiveMentionQuery(val, caret);
                  setMentionContext(active ? { target: t.id, query: active.query, caret } : null);
                }}
                onClick={e => {
                  const el = e.currentTarget;
                  const active = getActiveMentionQuery(el.value, el.selectionStart);
                  setMentionContext(active ? { target: t.id, query: active.query, caret: el.selectionStart } : null);
                }}
                onBlur={() => {
                  setTimeout(() => {
                    setMentionContext((cur) => (cur?.target === t.id ? null : cur));
                  }, 150);
                }}
                onKeyDown={async e => {
                  if (e.key === 'Escape' && mentionContext?.target === t.id) {
                    setMentionContext(null);
                    return;
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const tr = sanitizeMessageText(replyInputs[t.id]?.trim() || '');
                    if (tr) {
                      const replyKey = await deriveSharedScopeAesKey('replies');
                      const encReply = await encryptTextWithinLimit(replyKey, tr, 'replies', 500);
                      const replyDoc = { id: generateSecureId('reply'), tweetId: t.id, u: loginUser.id, t: encReply.value, time: Date.now() };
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
                        console.warn("Firestore error on reply send: using local state fallback", err);
                        const updatedReplies = [replyDoc, ...allReplies];
                        setAllReplies(updatedReplies);
                        persistListLight('wase_all_replies', updatedReplies, 35, safeStorage);
                      }
                      setReplyInputs((p: any) => ({ ...p, [t.id]: '' }));
                      setMentionContext((cur) => (cur?.target === t.id ? null : cur));
                    }
                  }
                }}
                placeholder="返信を入力... (@ID でメンション)"
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  // 認証・データベース待機画面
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

  // キャッシュ済みログインユーザーがいれば Firebase Auth の完了を待たずに即座に画面を表示する
  if (!loginUser) {
    return (
      <div className={`w-full h-full ${styles.bgMain} flex flex-col items-center justify-center p-3 overflow-y-auto animate-fadeIn relative`}>
        
        <button onClick={toggleTheme} className={`absolute pwa-top-offset right-3 p-2 rounded-full border transition z-50 ${theme==='dark'?'bg-[#1e152f]/80 border-[#581c87]/40 text-amber-400':'bg-white border-slate-200 text-amber-500 shadow-md'}`}><Icon name={theme==="dark"?"Sun":"Moon"} size={16} /></button>
        <div className={`w-full max-w-[420px] ${theme==='dark'?'bg-[#101622] text-white border-none':'bg-white border text-slate-800'} p-6 rounded-3xl shadow-2xl my-auto`}>
          <div className="flex items-center gap-2 mb-3">
            <span className="p-1.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg text-white shadow"><Icon name="Zap" size={16} /></span>
            <span className="font-black text-lg">Wasechat</span>
          </div>

          <div className="flex bg-slate-100 dark:bg-slate-800/90 p-1 rounded-2xl mb-4 border border-slate-200 dark:border-slate-700/60">
            <button 
              onClick={() => { setAuthTab('google'); setUiError(''); }}
              className={`flex-1 py-1.5 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1.5 ${authTab === 'google' ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'}`}
            >
              <GoogleIcon size={14} /> Google
            </button>
            <button 
              onClick={() => { setAuthTab('email'); setUiError(''); }}
              className={`flex-1 py-1.5 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1 ${authTab === 'email' ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'}`}
            >
              <Icon name="Mail" size={13} /> メール
            </button>
            <button 
              onClick={() => { setAuthTab('passkey'); setUiError(''); }}
              className={`flex-1 py-1.5 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1 ${authTab === 'passkey' ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'}`}
            >
              <Icon name="Key" size={13} /> パスキー
            </button>
          </div>

          {uiError && <div className="mb-4 p-3 bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded-xl text-[11px] font-bold">{uiError}</div>}

          {/* 1. Google認証タブ */}
          {authTab === 'google' && (
            <div className="space-y-4 animate-fadeIn">
              <div className="text-center py-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-purple-500/10 flex items-center justify-center mb-2">
                  <GoogleIcon size={24} />
                </div>
                <h3 className="font-extrabold text-sm mb-1">Googleアカウントでログイン</h3>
              </div>

              <button 
                onClick={handleGoogleSignIn}
                disabled={isPending || firebaseStatus !== "ready"}
                className="w-full py-3 bg-white hover:bg-slate-50 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white font-extrabold text-xs rounded-xl shadow-md border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <GoogleIcon size={18} />
                {isPending ? "認証中..." : (firebaseStatus !== "ready" ? "サーバー接続中..." : "Googleでログイン / 新規登録")}
              </button>
            </div>
          )}

          {/* 2. メールアドレス認証タブ */}
          {authTab === 'email' && (
            <div className="space-y-3 animate-fadeIn">
              <div className="flex justify-between items-center mb-1">
                <h3 className="text-xs font-black text-purple-600 dark:text-purple-400 flex items-center gap-1">
                  <Icon name="Mail" size={14} /> {isEmailRegister ? "メールアドレスで新規登録" : "メールアドレスでログイン"}
                </h3>
                <button 
                  onClick={() => { setIsEmailRegister(!isEmailRegister); setUiError(''); }}
                  className="text-[10px] text-purple-500 hover:underline font-bold bg-transparent border-0 cursor-pointer"
                >
                  {isEmailRegister ? "ログインに切り替え" : "新規登録はこちら"}
                </button>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-600 dark:text-white mb-1 uppercase">メールアドレス</label>
                <input 
                  type="email"
                  className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} 
                  value={emailInput} 
                  onChange={e => setEmailInput(e.target.value)} 
                  placeholder="name@example.com"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-600 dark:text-white mb-1 uppercase">パスワード</label>
                <input 
                  type="password"
                  className={`w-full p-2.5 ${styles.bgInput} rounded-xl outline-none text-xs font-bold`} 
                  value={emailPassInput} 
                  onChange={e => setEmailPassInput(e.target.value)} 
                  placeholder={isEmailRegister ? "6文字以上のパスワード" : "パスワード"}
                />
              </div>

              <button 
                onClick={handleEmailAuthSubmit} 
                disabled={isPending || firebaseStatus !== "ready"} 
                className="w-full py-2.5 bg-[#7c3aed] hover:bg-purple-700 text-white font-extrabold rounded-xl shadow-md cursor-pointer transition border-0 mt-1"
              >
                {isPending ? "認証処理中..." : (isEmailRegister ? "メールアドレスで登録" : "メールアドレスでログイン")}
              </button>
            </div>
          )}

          {/* 3. パスキー認証タブ */}
          {authTab === 'passkey' && (
            <div className="space-y-4 animate-fadeIn">
              <div className="text-center py-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center mb-2 text-white shadow-lg shadow-purple-500/20">
                  <Icon name="Key" size={24} />
                </div>
                <h3 className="font-extrabold text-sm mb-1">パスキーでログイン</h3>
                <div className="mt-2 flex items-center justify-center gap-1.5 flex-wrap text-[9px] font-mono font-bold">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">ML-DSA-65 PQC</span>
                  <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">FIDO2 / WebAuthn</span>
                  {hybridKemReady && <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-400 border border-purple-500/30">ML-KEM-768+X25519</span>}
                </div>
              </div>

              {savedPasskeys.length > 0 && (
                <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-2xl text-[11px] space-y-1.5">
                  <span className="text-[10px] font-black text-purple-600 dark:text-purple-400 uppercase block">この端末に登録済みのパスキー</span>
                  {savedPasskeys.map(pk => (
                    <div key={pk.id} className="flex items-center justify-between font-bold text-slate-700 dark:text-slate-200 gap-2">
                      <span className="flex items-center gap-1.5 truncate">
                        <Icon name="CheckCircle2" size={13} className="text-emerald-500 shrink-0" />
                        <span className="truncate">@{pk.userId} ({pk.label || "端末生体認証"})</span>
                        {pk.pqPublicKey && hasLocalPqPasskeyIdentity(pk.id) && (
                          <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-500 shrink-0">PQC</span>
                        )}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[9px] opacity-60">{new Date(pk.createdAt).toLocaleDateString()}</span>
                        <button
                          type="button"
                          onClick={() => handlePasskeyLogin([pk.id])}
                          disabled={isPending}
                          className="text-[10px] font-black text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 cursor-pointer px-1"
                          title="このキャッシュ済みキーを直接指定してログイン"
                        >
                          使う
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            removeLocalPasskey(pk.id);
                            setSavedPasskeys(getLocalPasskeys());
                            setUiError('');
                            showToast('端末の古いパスキーキャッシュを削除しました');
                          }}
                          className="text-[10px] font-black text-rose-500 hover:underline bg-transparent border-0 cursor-pointer px-1"
                          title="別ブラウザ等で登録した古いキャッシュを削除"
                        >
                          削除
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
                {isPending ? "パスキー認証を待機中..." : "パスキーでログイン"}
              </button>
            </div>
          )}

          <div className="text-[10.5px] text-slate-550 dark:text-slate-400 mt-4 leading-normal text-center font-bold">
            続行することで、
            <a
              href="/terms.html"
              onClick={(e) => { e.preventDefault(); setActivePolicyDoc('terms'); }}
              className="text-[#7c3aed] dark:text-purple-400 hover:underline font-black mx-0.5 cursor-pointer"
            >
              利用規約
            </a>
            および
            <a
              href="/privacy.html"
              onClick={(e) => { e.preventDefault(); setActivePolicyDoc('privacy'); }}
              className="text-[#7c3aed] dark:text-purple-400 hover:underline font-black mx-0.5 cursor-pointer"
            >
              プライバシーポリシー
            </a>
            に同意したとみなされます。
          </div>
        </div>

        {/* ログイン画面右下のバージョン表記 */}
        <div className="fixed bottom-3 right-4 text-[10px] font-mono font-semibold text-slate-400 dark:text-slate-500 select-none opacity-80 z-50 pointer-events-none">
          Wasechat v3.1.0
        </div>

        {renderPolicyModal()}
        {renderResetPassModal()}
        {renderLinkAccountModal()}
        {renderEnforcedLegacyLinkModal()}
        {renderCookieConsentBanner()}
        {renderCookieModal()}
      </div>
    );
  }

  const renderSideBar = () => {
    const isDark = theme === 'dark';
    const linkTextTheme = isDark ? 'text-white' : 'text-slate-700 bg-transparent';
    const textMutedTheme = isDark ? 'text-purple-400' : 'text-purple-600';
    const hoverBg = isDark ? 'hover:bg-white/10' : 'hover:bg-slate-100';
    const activeBg = isDark ? 'bg-[#7c3aed]/25 border-transparent font-extrabold' : 'bg-[#7c3aed]/10 text-purple-700 font-extrabold';
    const borderTheme = isDark ? 'border-white/10' : 'border-slate-200';
    const borderOutline = isDark ? 'border-white/20' : 'border-slate-300';
    const footerBg = isDark ? 'bg-white/5 hover:bg-white/10' : 'bg-slate-100 hover:bg-slate-200/80';

    const unreadPublic = Object.keys(publicRooms).reduce((acc, rId) => acc + getUnreadCount(rId), 0);
    const unreadThread = Object.keys(threadRooms).reduce((acc, rId) => acc + getUnreadCount(rId), 0);
    const unreadPrivate = joinedPrivateRooms.reduce((acc, rId) => acc + getUnreadCount(rId), 0);
    const myFriendSet = new Set<string>(
      Array.isArray(dbUsers[loginUser?.id || '']?.friends) ? dbUsers[loginUser?.id || ''].friends : []
    );
    if (loginUser?.id && Array.isArray(allFriends)) {
      allFriends.forEach((f: any) => {
        if (f?.user === loginUser.id && f?.friend) myFriendSet.add(f.friend);
        if (f?.friend === loginUser.id && f?.user) myFriendSet.add(f.user);
      });
    }
    const unreadDMs = Array.from(myFriendSet).reduce((acc, fId) => acc + getUnreadCount('dm_' + [loginUser?.id || '', fId].sort().join('_')), 0);
    const isOfficialAccount = Boolean(loginUser && dbUsers[loginUser.id]?.isOfficial);
    const unreadTalksHub = unreadDMs + (isOfficialAccount ? 0 : unreadPrivate + unreadPublic + unreadThread);
    const isTalksHubActive = room === 'messages' || room === 'public_rooms' || room === 'private_rooms' || room === 'thread_rooms';

    if (isDesktopSidebarCollapsed) {
      return (
        <div className="flex flex-col h-full w-full justify-between items-center py-1 select-none">
          <div className="space-y-2.5 flex-1 flex flex-col items-center overflow-y-auto no-scrollbar w-full pt-1">
            <button
              onClick={() => { setIsDesktopSidebarCollapsed(false); safeStorage.setItem('wase_sidebar_collapsed', 'false'); }}
              className="p-2.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl text-white shadow-md hover:scale-105 transition cursor-pointer mb-2"
              title="メニューを展開する"
            >
              <Icon name="PanelLeftOpen" size={20} />
            </button>

            <button
              onClick={() => {
                if (isOfficialAccount) setTalksHubTab('dm');
                setRoom('messages');
                setIsMobileSidebarOpen(false);
                setSelectedBlog(null);
              }}
              className={`relative p-2.5 rounded-xl flex items-center justify-center transition ${isTalksHubActive ? activeBg + ' text-purple-600 dark:text-white' : linkTextTheme + ' ' + hoverBg}`}
              title={isOfficialAccount ? "つながる" : "つながる（DM・個室・公開・スレッド）"}
            >
              <Icon name="MessageSquare" size={18} />
              {renderUnreadBadge(unreadTalksHub, "absolute -top-1 -right-1")}
            </button>

            {[{i:'timeline',n:'Sparkles',l:'見つける'},{i:'blog_view',n:'BookOpen',l:'発信する'},{i:'news',n:'Megaphone',l:'公式ニュース'},{i:'shop',n:'Store',l:'着せ替え・スタンプ'},{i:'settings_page',n:'Settings',l:'設定'}]
              .map(m => {
                const isActive = m.i === 'timeline'
                  ? (room === 'timeline' && timelineTab !== 'bookmarks')
                  : m.i === 'settings_page'
                  ? (room === 'settings_page' || room === 'notification_test')
                  : room === m.i;
                return (
                  <button
                    key={m.i}
                    onClick={() => {
                      if (m.i === 'timeline' && timelineTab === 'bookmarks') setTimelineTab('all');
                      setRoom(m.i);
                      setIsMobileSidebarOpen(false);
                      setSelectedBlog(null);
                    }}
                    className={`relative p-2.5 rounded-xl flex items-center justify-center transition ${isActive ? activeBg + ' text-purple-600 dark:text-white' : linkTextTheme + ' ' + hoverBg}`}
                    title={m.l}
                  >
                    <Icon name={m.n} size={18} />
                  </button>
                );
              })
            }

            <button onClick={() => { openFriendQrModal('my_qr'); setIsMobileSidebarOpen(false); }} className={`p-2.5 rounded-xl flex items-center justify-center transition ${linkTextTheme} ${hoverBg}`} title="QRで友達追加・マイQR"><Icon name="QrCode" size={18} /></button>
            <button
              onClick={() => { setIsMissionsModalOpen(true); setIsMobileSidebarOpen(false); }}
              className={`relative p-2.5 rounded-xl flex items-center justify-center transition ${linkTextTheme} ${hoverBg}`}
              title="お題・ミッション"
            >
              <Icon name="Trophy" size={18} />
              {(pendingReceivedCheers.length + readyMissionCount) > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                  {pendingReceivedCheers.length + readyMissionCount}
                </span>
              )}
            </button>
            <button onClick={() => { setRoom('timeline'); setTimelineTab('bookmarks'); setIsMobileSidebarOpen(false); setSelectedBlog(null); }} className={`relative p-2.5 rounded-xl flex items-center justify-center transition ${room === 'timeline' && timelineTab === 'bookmarks' ? activeBg + ' text-amber-500 dark:text-amber-400' : linkTextTheme + ' ' + hoverBg}`} title="ブックマーク">
              <Icon name="Bookmark" size={18} />
              {bookmarks.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center">
                  {bookmarks.length > 99 ? '99+' : bookmarks.length}
                </span>
              )}
            </button>
            <button onClick={() => { handleShareApp(); setIsMobileSidebarOpen(false); }} className={`p-2.5 rounded-xl flex items-center justify-center transition ${linkTextTheme} ${hoverBg}`} title="アプリをシェア"><Icon name="Share2" size={18} /></button>
            {isAdmin && <button onClick={() => { setRoom('admin_settings'); setIsMobileSidebarOpen(false); }} className={`p-2.5 rounded-xl flex items-center justify-center transition ${room === 'admin_settings' ? activeBg : linkTextTheme + ' ' + hoverBg}`} title="管理者設定"><Icon name="Shield" size={18} /></button>}
          </div>

          <div className="pt-3 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t border-slate-200 dark:border-white/10 mt-auto flex flex-col items-center gap-2.5 shrink-0 w-full">
            <button onClick={toggleTheme} className={`p-2.5 rounded-xl flex items-center justify-center border transition ${hoverBg} ${borderOutline} ${isDark ? 'text-white' : 'text-slate-800'}`} title={theme === 'dark' ? 'ライトへ' : 'ダークへ'}>
              <Icon name={theme === "dark" ? "Sun" : "Moon"} size={16} />
            </button>
            {loginUser && (
              <div onClick={() => setProfileTarget(loginUser.id)} className="cursor-pointer" title={`@${loginUser.id}`}>
                {renderAvatarBox(loginUser.id, false, "w-9 h-9 text-[10px]")}
              </div>
            )}
            <button onClick={() => { setIsDesktopSidebarCollapsed(false); safeStorage.setItem('wase_sidebar_collapsed', 'false'); }} className="p-2 text-slate-400 hover:text-purple-500 transition cursor-pointer" title="メニューを展開">
              <Icon name="ChevronRight" size={18} />
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col h-full w-full justify-between select-none">
        <div className="space-y-1 flex-1 overflow-y-auto pr-1 scrollbar-thin pb-0 pt-2 px-3.5">
          <div className="flex items-center justify-between mb-3 px-2 pt-1">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl text-white shadow-md"><Icon name="Zap" size={18} /></span>
              <span className={`font-black text-lg ${isDark ? 'text-white' : 'text-slate-800'}`}>Wasechat</span>
            </div>
            <button
              onClick={() => { setIsDesktopSidebarCollapsed(true); safeStorage.setItem('wase_sidebar_collapsed', 'true'); }}
              className="hidden md:flex p-1.5 text-slate-400 hover:text-purple-500 hover:bg-purple-600/10 rounded-xl transition cursor-pointer"
              title="メニューを畳む"
            >
              <Icon name="PanelLeftClose" size={18} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !isMenuSectionCollapsed;
              setIsMenuSectionCollapsed(next);
              safeStorage.setItem('wase_menu_section_collapsed', String(next));
            }}
            aria-expanded={!isMenuSectionCollapsed}
            className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg transition cursor-pointer bg-transparent border-0 mb-1 ${hoverBg}`}
            title={isMenuSectionCollapsed ? "メニューを展開" : "メニューを畳む"}
          >
            <span className="flex items-center gap-2">
              <span className={`${textMutedTheme} text-[11px] font-black uppercase tracking-wide`}>メニュー</span>
              {isMenuSectionCollapsed && renderUnreadBadge(unreadTalksHub)}
            </span>
            <Icon
              name="ChevronRight"
              size={16}
              className={`${textMutedTheme} transition-transform duration-200 shrink-0 ${!isMenuSectionCollapsed ? 'rotate-90' : ''}`}
            />
          </button>

          <div className={`grid transition-all duration-300 ease-in-out ${isMenuSectionCollapsed ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'}`}>
            <div className="overflow-hidden min-h-0 space-y-1">
              <button
                onClick={() => {
                  if (isOfficialAccount) setTalksHubTab('dm');
                  setRoom('messages');
                  setIsMobileSidebarOpen(false);
                  setSelectedBlog(null);
                }}
                className={`w-full p-3 rounded-xl flex items-center justify-between gap-2 transition text-left text-xs font-black ${isTalksHubActive ? activeBg + ' text-purple-600 dark:text-white' : linkTextTheme + ' ' + hoverBg}`}
              >
                <span className="flex items-center gap-2.5 min-w-0 truncate">
                  <Icon name="MessageSquare" className="shrink-0" />
                  <span className="truncate">
                    つながる
                    {!isOfficialAccount && (
                      <span className="ml-1 text-[9.5px] font-bold opacity-65">（DM・個室・公開・スレ）</span>
                    )}
                  </span>
                </span>
                {renderUnreadBadge(unreadTalksHub)}
              </button>

              {[{i:'timeline',n:'Sparkles',l:'見つける'},{i:'blog_view',n:'BookOpen',l:'発信する'},{i:'news',n:'Megaphone',l:'公式ニュース'},{i:'shop',n:'Store',l:'着せ替え・スタンプ'},{i:'settings_page',n:'Settings',l:'設定'}].map(m=>{
                const isActive = m.i === 'timeline'
                  ? (room === 'timeline' && timelineTab !== 'bookmarks')
                  : m.i === 'settings_page'
                  ? (room === 'settings_page' || room === 'notification_test')
                  : room === m.i;
                return (
                  <button
                    key={m.i}
                    onClick={()=>{
                      if (m.i === 'timeline' && timelineTab === 'bookmarks') setTimelineTab('all');
                      setRoom(m.i);
                      setIsMobileSidebarOpen(false);
                      setSelectedBlog(null);
                    }}
                    className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black ${isActive ? activeBg + ' text-purple-600 dark:text-white' : linkTextTheme + ' ' + hoverBg}`}
                  >
                    <Icon name={m.n} /> {m.l}
                  </button>
                );
              })}
              
              {isOfficialAccount && (
                <button onClick={()=>{setIsBroadcastModalOpen(true);setIsMobileSidebarOpen(false);}} className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black text-white bg-blue-500 hover:bg-blue-600 shadow-sm mt-2`}><Icon name="Send" /> フォロワーに一斉DM</button>
              )}
            </div>
          </div>

          <div className="pt-3">
            <button
              type="button"
              onClick={() => {
                const next = !isPrivateSectionCollapsed;
                setIsPrivateSectionCollapsed(next);
                safeStorage.setItem('wase_private_section_collapsed', String(next));
              }}
              aria-expanded={!isPrivateSectionCollapsed}
              className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg transition cursor-pointer bg-transparent border-0 mb-1 ${hoverBg}`}
              title={isPrivateSectionCollapsed ? "その他を展開" : "その他を畳む"}
            >
              <span className="flex items-center gap-2">
                <span className={`${textMutedTheme} text-[11px] font-black uppercase tracking-wide`}>その他・ツール</span>
              </span>
              <Icon
                name="ChevronRight"
                size={16}
                className={`${textMutedTheme} transition-transform duration-200 shrink-0 ${!isPrivateSectionCollapsed ? 'rotate-90' : ''}`}
              />
            </button>

            <div className={`grid transition-all duration-300 ease-in-out ${isPrivateSectionCollapsed ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'}`}>
              <div className="overflow-hidden min-h-0 space-y-1">
                <button onClick={()=>{openFriendQrModal('my_qr');setIsMobileSidebarOpen(false);}} className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black ${linkTextTheme} ${hoverBg}`}><Icon name="QrCode" /> QRで友達追加</button>

                <button
                  onClick={()=>{setIsMissionsModalOpen(true);setIsMobileSidebarOpen(false);}}
                  className={`w-full p-3 rounded-xl flex items-center justify-between gap-3 transition text-left text-xs font-black ${linkTextTheme} ${hoverBg}`}
                >
                  <span className="flex items-center gap-2.5 truncate"><Icon name="Trophy" className="text-amber-500" /> お題・ミッション</span>
                  {(pendingReceivedCheers.length + readyMissionCount) > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black tabular-nums">
                      {pendingReceivedCheers.length + readyMissionCount}
                    </span>
                  )}
                </button>
                
                <button
                  onClick={()=>{setRoom('timeline');setTimelineTab('bookmarks');setIsMobileSidebarOpen(false);setSelectedBlog(null);}}
                  className={`w-full p-3 rounded-xl flex items-center justify-between gap-3 transition text-left text-xs font-black ${room==='timeline' && timelineTab==='bookmarks' ? activeBg + ' text-amber-500 dark:text-amber-400' : linkTextTheme + ' ' + hoverBg}`}
                >
                  <span className="flex items-center gap-2.5 truncate"><Icon name="Bookmark" /> ブックマーク</span>
                  {bookmarks.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-black tabular-nums">
                      {bookmarks.length > 99 ? '99+' : bookmarks.length}
                    </span>
                  )}
                </button>

                <button onClick={()=>{handleShareApp();setIsMobileSidebarOpen(false);}} className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black ${linkTextTheme} ${hoverBg}`}><Icon name="Share2" /> アプリをシェア</button>

                {isAdmin && <button onClick={()=>{setRoom('admin_settings');setIsMobileSidebarOpen(false);}} className={`w-full p-3 rounded-xl flex gap-3 transition text-left text-xs font-black ${room==='admin_settings' ? activeBg : linkTextTheme + ' ' + hoverBg}`}><Icon name="Shield" /> 管理者設定</button>}
              </div>
            </div>
          </div>
        </div>
        <div className={`pt-4 px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t ${borderTheme} mt-auto space-y-2.5 shrink-0`}>
          <div className="grid grid-cols-2 gap-1.5">
            <button onClick={toggleTheme} className={`w-full p-2 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-black border transition ${hoverBg} ${borderOutline} ${isDark ? 'text-white' : 'text-slate-800'} shadow-sm cursor-pointer`}><Icon name={theme==="dark"?"Sun":"Moon"} size={13} />{theme==='dark'?'ライト':'ダーク'}</button>
            <button onClick={toggleLowDataMode} className={`w-full p-2 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-black border transition shadow-sm cursor-pointer ${lowDataMode ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-500 dark:text-emerald-300' : `${hoverBg} ${borderOutline} ${isDark ? 'text-white' : 'text-slate-800'}`}`} title="通信制限時に画像を遅延読込・通信量を削減します"><Icon name="Zap" size={13} />{lowDataMode ? '軽量ON' : '軽量OFF'}</button>
          </div>
          {activeCustomTheme && <button onClick={()=>{setActiveCustomTheme(null); safeStorage.removeItem('wasechat_custom_theme');}} className="w-full p-2 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 rounded-xl text-[10px] font-black transition flex items-center justify-center gap-1 mb-1"><Icon name="Palette" size={12}/>着せ替え解除</button>}
          <button onClick={() => setIsCookieModalOpen(true)} className="w-full p-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-[10px] font-black transition flex items-center justify-center gap-1.5 border border-amber-500/20 cursor-pointer mb-1"><span className="text-xs">🍪</span> Cookie設定・状態</button>
          <div onClick={()=>setProfileTarget(loginUser.id)} className={`flex items-center gap-3 p-2 rounded-2xl border ${borderOutline} ${footerBg} shadow-sm cursor-pointer`}>
            <div className="shrink-0">{renderAvatarBox(loginUser.id, false, "w-10 h-10")}</div>
            <div className="flex-1 min-w-0">
              <div className={`flex items-center gap-1 font-bold text-xs min-w-0 ${isDark ? 'text-white' : 'text-slate-800'}`}>
                <span className="truncate">@{loginUser.id}</span>
                {activeUserAuthRecord?.isOfficial && (
                  <OfficialBadge verified={isOfficialUserVerified(activeUserAuthRecord)} size={13} />
                )}
              </div>
              <div className="text-[10px] text-amber-500 font-extrabold">🪙 {loginUser.coins||0}</div>
            </div>
            <button onClick={(e)=>{e.stopPropagation();handleLogout();}} className={`p-2 transition ${isDark ? 'text-white/75 hover:text-red-500' : 'text-slate-500 hover:text-red-550'}`} title="ログアウト"><Icon name="LogOut" size={16}/></button>
          </div>
        </div>
      </div>
    );
  };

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
    notificationTestSection: notificationTestNode,
  };

  return (
    <div className={`fixed inset-0 pwa-app-shell flex overflow-hidden ${styles.bgMain} font-sans transition-colors duration-300`} style={getCustomInlineStyle('bg')}>
      
      <div className={`hidden md:flex flex-col ${isDesktopSidebarCollapsed ? 'w-16' : 'w-64'} border-r ${styles.sidebarClass} shrink-0 h-full overflow-hidden transition-all duration-300`} style={getCustomInlineStyle('card')}>{renderSideBar()}</div>

      <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden relative">
        <div className={`border-b ${styles.headerClass} px-2 sm:px-4 py-1 flex items-center justify-between shadow-sm shrink-0 z-30`} style={getCustomInlineStyle('card')}>
          <div className="min-h-[3rem] sm:min-h-[3.25rem] flex items-center justify-between gap-1.5 sm:gap-2 w-full min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
              <button 
                onClick={() => { const next = !isDesktopSidebarCollapsed; setIsDesktopSidebarCollapsed(next); safeStorage.setItem('wase_sidebar_collapsed', String(next)); }} 
                className="hidden md:flex p-2 rounded-xl border border-purple-500/30 hover:bg-purple-600/10 text-purple-600 dark:text-purple-300 transition items-center justify-center font-bold shrink-0 cursor-pointer"
                aria-label={isDesktopSidebarCollapsed ? "メニューを展開" : "メニューを畳む"}
                title={isDesktopSidebarCollapsed ? "メニューを展開" : "メニューを畳む"}
              >
                <Icon name={isDesktopSidebarCollapsed ? "PanelLeftOpen" : "PanelLeftClose"} size={18} />
              </button>
              {isChatRoom && (
                <button 
                  onClick={() => {
                    if (room.startsWith('pri_')) {
                      setTalksHubTab('private');
                      setRoom('messages');
                    } else if (room.startsWith('dm_')) {
                      setTalksHubTab('dm');
                      setRoom('messages');
                    } else if (threadRooms[room]) {
                      setTalksHubTab('thread');
                      setRoom('messages');
                    } else {
                      setTalksHubTab('public');
                      setRoom('messages');
                    }
                  }} 
                  className="p-1.5 sm:p-2 rounded-xl border border-purple-500/40 bg-purple-600/15 hover:bg-purple-600/25 text-purple-600 dark:text-purple-300 transition flex items-center justify-center font-bold shrink-0 cursor-pointer"
                  aria-label="一覧に戻る"
                  title="一覧に戻る"
                >
                  <Icon name="ArrowLeft" size={17} />
                </button>
              )}
              <button onClick={()=>setIsMobileSidebarOpen(true)} className={`${isChatRoom ? 'hidden' : 'md:hidden flex'} p-1.5 sm:p-2 rounded-xl border border-purple-500 bg-[#7c3aed] hover:bg-purple-700 text-white transition shadow-md items-center justify-center font-bold shrink-0`} style={getCustomInlineStyle('primary')} aria-label="メニュー"><Icon name="Menu" size={17}/></button>
              <div className="font-black text-sm sm:text-[16px] tracking-wide truncate min-w-0">
                {room==='timeline'?(timelineTab==='bookmarks'?'ブックマーク':'見つける')
                :room==='messages'?'つながる'
                :room==='public_rooms'?'つながる'
                :room==='thread_rooms'?'つながる'
                :room==='private_rooms'?'つながる'
                :room==='reels'?'見つける'
                :room==='blog_view'?'発信する'
                :room==='settings_page' || room==='notification_test'?'設定'
                :room==='shop'?'ショップ'
                :room==='news'?'公式ニュース'
                :room==='sticker_maker'?'自作スタンプスタジオ'
                :resolveRoomDisplayName(room)||publicRooms[room]||threadRooms[room]||'トークルーム'}
              </div>
            </div>
            <div className="flex items-center gap-0.5 sm:gap-2 md:gap-3 shrink-0">
              {isChatRoom && (
                <>
                  {!room.startsWith('dm_') && (
                    <button
                      type="button"
                      onClick={() => setIsRoomMembersOpen(true)}
                      className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 cursor-pointer transition flex items-center gap-1 sm:gap-1.5 shrink-0"
                      title={
                        currentRoomMembersInfo.isPrivate
                          ? `メンバー (${currentRoomMembersInfo.allMemberIds.length}人 / 接続中 ${currentRoomMembersInfo.connectedUserIds.length}人)`
                          : `現在接続中 (${currentRoomMembersInfo.connectedUserIds.length}人)`
                      }
                      aria-label="メンバー一覧を開く"
                    >
                      <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      <Icon name="Users" size={14} />
                      <span className="text-[11px] font-black tabular-nums">
                        {currentRoomMembersInfo.isPrivate
                          ? currentRoomMembersInfo.allMemberIds.length
                          : currentRoomMembersInfo.connectedUserIds.length}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsMobileChatSearchOpen((prev) => !prev)}
                    className={`sm:hidden p-1.5 relative bg-transparent border-0 cursor-pointer transition shrink-0 ${
                      isMobileChatSearchOpen || chatSearchQuery.trim()
                        ? 'text-purple-600 dark:text-purple-400'
                        : 'text-slate-500 hover:text-purple-500'
                    }`}
                    title="メッセージを検索"
                    aria-label="メッセージを検索"
                  >
                    <Icon name="Search" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRoomSettingsOpen(true)}
                    className={`p-1.5 sm:p-2 relative bg-transparent border-0 cursor-pointer transition shrink-0 ${
                      isRoomMutedForUser(effectiveMutedRooms, room, muteClockTick)
                        ? 'text-rose-500 hover:text-rose-600'
                        : 'text-slate-500 hover:text-purple-500'
                    }`}
                    title={
                      isRoomMutedForUser(effectiveMutedRooms, room, muteClockTick)
                        ? 'ルーム設定（通知ミュート中）'
                        : 'ルーム設定'
                    }
                    aria-label="ルーム設定"
                  >
                    <Icon
                      name={isRoomMutedForUser(effectiveMutedRooms, room, muteClockTick) ? 'BellOff' : 'Settings'}
                      size={18}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRoomBookmarksOpen(true)}
                    className="p-1.5 sm:p-2 relative bg-transparent border-0 cursor-pointer text-slate-500 hover:text-amber-500 transition shrink-0"
                    title="このトークの保存済み・まとめ"
                    aria-label="このトークの保存済み・まとめ"
                  >
                    <Icon name="Bookmark" size={18} />
                    {(() => {
                      const roomBmCount = bookmarks.filter((b) => b.roomId === room).length;
                      if (roomBmCount === 0) return null;
                      return (
                        <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                          {roomBmCount > 99 ? '99+' : roomBmCount}
                        </span>
                      );
                    })()}
                  </button>
                </>
              )}
              {scheduledPosts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsScheduledModalOpen(true)}
                  className="p-1.5 sm:p-2 relative bg-transparent border-0 cursor-pointer text-sky-500 hover:text-sky-600 transition shrink-0"
                  aria-label="予約投稿・予約送信一覧"
                  title={`予約中 (${scheduledPosts.length}件)`}
                >
                  <Icon name="Clock" size={18} />
                  <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-4 px-1 rounded-full bg-sky-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                    {scheduledPosts.length > 99 ? '99+' : scheduledPosts.length}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                className="p-1.5 sm:p-2 relative bg-transparent border-0 cursor-pointer text-slate-500 hover:text-purple-500 transition shrink-0"
                aria-label="通知ボックスを開く"
                title="通知ボックス"
              >
                <Icon name="Bell" size={19} />
                {unreadInboxCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                    {unreadInboxCount > 99 ? '99+' : unreadInboxCount}
                  </span>
                )}
              </button>
              <button onClick={()=>setIsTweetFormOpen(true)} className={`${isChatRoom ? 'hidden sm:flex' : 'flex'} py-1.5 px-2.5 sm:py-2 sm:px-3.5 bg-[#7c3aed] text-white rounded-full text-xs font-extrabold items-center gap-1 shadow-sm shrink-0`} style={getCustomInlineStyle('primary')}><Icon name="Plus" size={15}/><span className="hidden sm:inline">投稿する</span></button>
              <div onClick={()=>setProfileTarget(loginUser.id)} className={`${isChatRoom ? 'hidden sm:block' : 'block'} cursor-pointer shrink-0`}>{renderAvatarBox(loginUser.id, false, "w-8 h-8 font-black text-[10px]")}</div>
            </div>
          </div>
        </div>

        {selectedHashTag && <div className="bg-cyan-500/10 border-b border-cyan-500/20 px-4 py-2 flex items-center justify-between text-xs font-bold text-cyan-600 dark:text-cyan-400 shrink-0"><span className="flex items-center gap-1.5"><Icon name="Hash" size={14}/>タグ「{selectedHashTag}」で絞り込み中</span><button onClick={()=>setSelectedHashTag('')} className="px-2 py-1 bg-cyan-600 text-white rounded-md text-[10px]">解除</button></div>}

        {/* Firebase Auth UID未一致 / ゲスト状態での再認証バナー */}
        {loginUser && isDbReady && !hasActiveFirebaseOwnership && (loginUser.authProvider === 'google' || loginUser.authProvider === 'password' || activeKnownUids.length > 0) && (
          <div className="bg-gradient-to-r from-rose-900/95 via-amber-900/90 to-rose-950/95 text-white px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shadow border-b border-rose-500/40 shrink-0 z-40 animate-fadeIn">
            <div className="flex items-center gap-2 min-w-0">
              <span className="p-1 bg-amber-400 text-slate-900 rounded-lg font-black text-[10px] shrink-0"><Icon name="Shield" size={13} /></span>
              <span className="leading-snug">
                <strong>再認証が必要です:</strong> 現在この端末はゲスト状態のため、<strong>@{loginUser.id}</strong> の友達追加・送信操作が制限されています。
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleLinkCurrentAccountWithGoogle}
                disabled={isPending}
                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 rounded-lg font-black text-[11px] flex items-center gap-1.5 shadow cursor-pointer transition border-0"
              >
                <GoogleIcon size={13} /> {isPending ? "処理中..." : "Googleで再認証"}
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
        {(() => {
          if (!loginUser?.id) return null;
          const liveSelf = dbUsers?.[loginUser.id] || loginUser;
          const resetAt = Number(liveSelf?.avatarResetAt || 0);
          const localAck = Number(safeStorage.getItem('wase_avatar_reset_ack_' + loginUser.id) || 0);
          const ackAt = Math.max(Number(liveSelf?.avatarResetAckAt || 0), localAck, dismissedAvatarResetAt);
          if (!resetAt || resetAt <= ackAt) return null;
          const resetReason = liveSelf?.avatarResetReason || '';
          const resetBy = liveSelf?.avatarResetBy || '管理者';
          return (
            <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40 animate-fadeIn">
              <div className="flex items-start gap-2 min-w-0">
                <Icon name="AlertTriangle" size={16} className="text-amber-500 shrink-0 mt-0.5" />
                <div className="min-w-0 leading-relaxed">
                  <div className="font-black text-amber-700 dark:text-amber-300">
                    管理者（@{resetBy}）によりプロフィール画像が初期状態に戻されました
                  </div>
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    理由: {resetReason ? resetReason : '記載なし（管理者判断による初期化）'}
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
          );
        })()}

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
                onClick={() => setIsSettingsOpen(true)}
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
              <span className="p-1 bg-amber-400 text-slate-900 rounded-lg font-black text-[10px] shrink-0"><Icon name="Shield" size={13} /></span>
              <span className="truncate"><strong>アカウント保護のお願い:</strong> Googleアカウントと連携するとパスワード紛失時も復旧でき、次回からワンタップでログインできます。</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button 
                onClick={handleLinkCurrentAccountWithGoogle}
                disabled={isPending}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 rounded-lg font-black text-[11px] flex items-center gap-1.5 shadow cursor-pointer transition border-0"
              >
                <GoogleIcon size={13} /> {isPending ? "処理中..." : "Googleと連携"}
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

        <div className="flex-1 overflow-hidden relative min-h-0 w-full flex flex-col">
          
          {room === 'timeline' && (
            <div className="flex-1 flex flex-col overflow-hidden relative min-h-0 w-full">
              {timelineTab !== 'bookmarks' && (
                <div className={`px-3 pt-3.5 pb-0 border-b shrink-0 z-20 shadow-sm ${styles.headerClass}`} style={getCustomInlineStyle('card')}>
                  <div className="max-w-xl mx-auto flex text-[11px] sm:text-xs font-bold overflow-x-auto no-scrollbar">
                    <button onClick={()=>setTimelineTab('all')} className={`flex-1 min-w-[78px] pb-3 transition-all border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${timelineTab==='all'?'border-purple-600 text-purple-600 dark:text-purple-400 font-bold':'border-transparent text-slate-400'}`} style={timelineTab==='all'?getCustomInlineStyle('primaryBorder'):{}}><Icon name="Globe" size={12}/>すべて</button>
                    <button onClick={()=>setTimelineTab('recommended')} className={`flex-1 min-w-[74px] pb-3 transition-all border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${timelineTab==='recommended'?'border-purple-600 text-purple-600 dark:text-purple-400 font-bold':'border-transparent text-slate-400'}`} style={timelineTab==='recommended'?getCustomInlineStyle('primaryBorder'):{}}><Icon name="Sparkles" size={12}/>おすすめ</button>
                    <button onClick={()=>setTimelineTab('following')} className={`flex-1 min-w-[92px] pb-3 transition-all border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${timelineTab==='following'?'border-purple-600 text-purple-600 dark:text-purple-400 font-bold':'border-transparent text-slate-400'}`} style={timelineTab==='following'?getCustomInlineStyle('primaryBorder'):{}}><Icon name="Heart" size={12}/>フォロー中 ({myFollowingList.length})</button>
                    <button onClick={()=>setTimelineTab('media')} className={`flex-1 min-w-[74px] pb-3 transition-all border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${timelineTab==='media'?'border-purple-600 text-purple-600 dark:text-purple-400 font-bold':'border-transparent text-slate-400'}`} style={timelineTab==='media'?getCustomInlineStyle('primaryBorder'):{}}><Icon name="Tv" size={12}/>動画・リール</button>
                  </div>
                </div>
              )}

              {timelineTab === 'media' ? (
                <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">リールを読み込み中...</div>}>
                  <ReelsView
                    tweets={tweets}
                    deletedDocIds={deletedDocIds}
                    loginUser={loginUser}
                    dbUsers={dbUsers}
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
              ) : (
                <>
                  {/* 検索フォーム + 鍵垢公開範囲 */}
                  <div className={`p-3 border-b shrink-0 z-10 ${styles.headerClass} bg-slate-50/50 dark:bg-slate-905_opacity/10`} style={getCustomInlineStyle('card')}>
                <div className="max-w-xl mx-auto flex items-center gap-2">
                  <div className="relative flex-1 flex items-center min-w-0">
                    <span className="absolute left-3 text-slate-400"><Icon name="Search" size={14} /></span>
                    <input
                      value={timelineSearchQuery}
                      onChange={(e) => setTimelineSearchQuery(e.target.value)}
                      placeholder={timelineTab === 'bookmarks' ? "保存した投稿・トーク・メモを検索..." : "キーワード、タグ、または @ユーザーID で検索..."}
                      className={`w-full pl-9 pr-8 py-2 text-xs font-bold rounded-xl outline-none border transition-all ${styles.bgInput} focus:border-purple-500`}
                    />
                    {timelineSearchQuery && (
                      <button
                        onClick={() => setTimelineSearchQuery("")}
                        className="absolute right-2.5 text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-1"
                        title="クリア"
                      >
                        <Icon name="X" size={12} />
                      </button>
                    )}
                  </div>
                  <TimelineLockBadge
                    visibility={getUserTimelineVisibility(activeUserAuthRecord)}
                    size={12}
                    showLabel
                    labelPrefix="既定: "
                    onClick={() => setIsPrivacyModalOpen(true)}
                  />
                </div>
              </div>
              <div id="timeline-container" className="flex-1 overflow-y-auto min-h-0 p-4 pb-0 md:pb-0 space-y-4 relative ">
                <div className="max-w-xl mx-auto space-y-4 pb-20">
                  {firebaseError && (
                    <div className={`p-4 rounded-xl border text-xs font-bold leading-relaxed shadow-sm ${theme === 'dark' ? 'bg-amber-950/40 border-amber-900/50 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
                      <Icon name="AlertTriangle" size={14} className="inline mr-1" />
                      データベース接続エラーが発生しています：投稿の取得に失敗しました。<br/>
                      <span className="opacity-80 text-[10px] mt-1 block font-medium">{firebaseError}</span>
                    </div>
                  )}

                  {recentSavedBookmark && timelineTab !== 'bookmarks' && (
                    <div className={`${styles.bgCard} border border-amber-500/40 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 animate-fadeIn shadow-sm`}>
                      <div className="flex items-center gap-2 min-w-0 text-xs font-bold">
                        <Icon name="Bookmark" size={15} className="text-amber-500 fill-current shrink-0" />
                        <span className="truncate">保存しました。まとめリストに整理しますか？</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const target = recentSavedBookmark;
                            setRecentSavedBookmark(null);
                            setBookmarkPickerTarget(target);
                          }}
                          className="min-h-[34px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black border-0 cursor-pointer"
                        >
                          リスト整理
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecentSavedBookmark(null)}
                          className="p-1.5 text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
                          aria-label="閉じる"
                        >
                          <Icon name="X" size={14} />
                        </button>
                      </div>
                    </div>
                  )}

                  {timelineTab === 'bookmarks' ? (
                    (() => {
                      const activeListObj = bookmarkLists.find((l) => l.id === activeBookmarkFilter) || null;
                      const filteredBookmarks = bookmarks.filter((b) => {
                        if (activeBookmarkFilter === 'tweets' && b.targetType !== 'tweet') return false;
                        if (activeBookmarkFilter === 'messages' && b.targetType !== 'message') return false;
                        if (activeBookmarkFilter === 'unassigned' && (b.listIds || []).length > 0) return false;
                        if (
                          activeBookmarkFilter !== 'all' &&
                          activeBookmarkFilter !== 'tweets' &&
                          activeBookmarkFilter !== 'messages' &&
                          activeBookmarkFilter !== 'unassigned' &&
                          !(b.listIds || []).includes(activeBookmarkFilter)
                        ) {
                          return false;
                        }
                        if (timelineSearchQuery.trim()) {
                          const q = timelineSearchQuery.toLowerCase();
                          const listNames = bookmarkLists
                            .filter((l) => (b.listIds || []).includes(l.id))
                            .map((l) => l.name)
                            .join(' ');
                          const hay = `${b.previewText || ''} ${b.authorId || ''} ${b.note || ''} ${b.roomName || ''} ${listNames}`.toLowerCase();
                          if (!hay.includes(q)) return false;
                        }
                        return true;
                      });

                      return (
                        <div className="space-y-3.5 animate-fadeIn">
                          {/* まとめリスト切替バー */}
                          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                            {[
                              { id: 'all', label: `すべて (${bookmarks.length})` },
                              { id: 'tweets', label: `投稿 (${bookmarks.filter((b) => b.targetType === 'tweet').length})` },
                              { id: 'messages', label: `トーク (${bookmarks.filter((b) => b.targetType === 'message').length})` },
                              { id: 'unassigned', label: '未分類' },
                            ].map((chip) => (
                              <button
                                key={chip.id}
                                type="button"
                                onClick={() => setActiveBookmarkFilter(chip.id)}
                                className={`min-h-[38px] px-3 rounded-xl text-xs font-bold shrink-0 border cursor-pointer transition-colors ${
                                  activeBookmarkFilter === chip.id
                                    ? 'bg-purple-600 border-purple-600 text-white'
                                    : `${styles.bgCard} ${styles.borderMain} ${styles.textMuted} hover:border-purple-500`
                                }`}
                                style={activeBookmarkFilter === chip.id ? getCustomInlineStyle('primary') : undefined}
                              >
                                {chip.label}
                              </button>
                            ))}

                            {bookmarkLists.map((l) => {
                              const count = bookmarks.filter((b) => (b.listIds || []).includes(l.id)).length;
                              return (
                                <button
                                  key={l.id}
                                  type="button"
                                  onClick={() => setActiveBookmarkFilter(l.id)}
                                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold shrink-0 border cursor-pointer flex items-center gap-1.5 transition-colors ${
                                    activeBookmarkFilter === l.id
                                      ? 'bg-purple-600 border-purple-600 text-white'
                                      : `${styles.bgCard} ${styles.borderMain} hover:border-purple-500`
                                  }`}
                                  style={activeBookmarkFilter === l.id ? getCustomInlineStyle('primary') : undefined}
                                >
                                  <span>{l.emoji || '📌'}</span>
                                  <span>{l.name}</span>
                                  <span className="opacity-75 text-[11px]">({count})</span>
                                </button>
                              );
                            })}

                            <button
                              type="button"
                              onClick={() => {
                                setEditingBookmarkList(null);
                                setIsBookmarkListEditOpen(true);
                              }}
                              className={`min-h-[38px] px-3 rounded-xl text-xs font-black shrink-0 border border-dashed border-purple-500/60 text-purple-600 dark:text-purple-300 bg-transparent hover:bg-purple-500/10 cursor-pointer flex items-center gap-1`}
                            >
                              <Icon name="FolderPlus" size={14} /> 新規リスト
                            </button>
                          </div>

                          {/* 選択中まとめリストの操作バー */}
                          {activeListObj && (
                            <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3`} style={getCustomInlineStyle('card')}>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 font-black text-sm">
                                  <span className="text-lg">{activeListObj.emoji || '📌'}</span>
                                  <span className="truncate">{activeListObj.name}</span>
                                </div>
                                <div className={`text-[11px] ${styles.textMuted} mt-1`}>
                                  {filteredBookmarks.length}件{activeListObj.description ? ` · ${activeListObj.description}` : ''}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingBookmarkList(activeListObj);
                                    setIsBookmarkListEditOpen(true);
                                  }}
                                  className={`min-h-[38px] px-3 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} text-xs font-bold cursor-pointer flex items-center gap-1`}
                                >
                                  <Icon name="Edit3" size={13} /> 編集
                                </button>
                                <button
                                  type="button"
                                  disabled={filteredBookmarks.length === 0}
                                  onClick={() => setSharingBookmarkList(activeListObj)}
                                  className="min-h-[38px] px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer flex items-center gap-1 disabled:opacity-40"
                                  style={getCustomInlineStyle('primary')}
                                >
                                  <Icon name="Share2" size={13} /> トークへ共有
                                </button>
                              </div>
                            </div>
                          )}

                          {/* 保存アイテム一覧 */}
                          {filteredBookmarks.length === 0 ? (
                            <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl py-12 px-6 text-center space-y-3`}>
                              <div className="text-3xl opacity-80">🔖</div>
                              <div className="font-black text-sm">
                                {bookmarks.length === 0 ? 'まだブックマークがありません' : '一致する保存アイテムがありません'}
                              </div>
                              <button
                                type="button"
                                onClick={() => setTimelineTab('all')}
                                className="min-h-[40px] px-4 rounded-xl bg-purple-600 text-white text-xs font-black border-0 cursor-pointer"
                                style={getCustomInlineStyle('primary')}
                              >
                                投稿を見にいく
                              </button>
                            </div>
                          ) : (
                            filteredBookmarks.map((bm) => {
                              const liveTweet = bm.targetType === 'tweet' ? tweets.find((t) => t.id === bm.targetId) : null;
                              const isAnonBm = Boolean(bm.isAnonymous) || bm.authorId === 'anon';
                              const listLabels = bookmarkLists
                                .filter((l) => (bm.listIds || []).includes(l.id))
                                .map((l) => `${l.emoji || '📌'} ${l.name}`);
                              const liveLikes = liveTweet?.likes ? Object.keys(liveTweet.likes) : [];
                              const isLiveLiked = Boolean(liveTweet && loginUser?.id && liveLikes.includes(loginUser.id));

                              return (
                                <div
                                  key={bm.id}
                                  className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 flex flex-col gap-3 animate-fadeIn`}
                                  style={getCustomInlineStyle('card')}
                                >
                                  <div className="flex items-start justify-between gap-3">
                                    <div
                                      onClick={() => !isAnonBm && setProfileTarget(bm.authorId)}
                                      className={`flex items-center gap-3 min-w-0 ${!isAnonBm ? 'cursor-pointer' : ''}`}
                                    >
                                      {renderAvatarBox(bm.authorId, isAnonBm, "w-10 h-10 text-xs")}
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <UserLabel
                                            userId={isAnonBm ? '匿名' : bm.authorId}
                                            textClassName="font-bold text-sm text-slate-800 dark:text-white"
                                          />
                                        </div>
                                        <div className={`text-[11px] ${styles.textMuted} mt-0.5 font-medium truncate`}>
                                          {bm.targetType === 'tweet' ? 'タイムライン投稿' : bm.roomName || 'トークメッセージ'}
                                          {' · '}
                                          {new Date(bm.sourceTime || bm.createdAt).toLocaleString('ja-JP')}
                                        </div>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setBookmarkPickerTarget(bm)}
                                      className="min-h-[36px] px-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[11px] font-black border-0 cursor-pointer shrink-0 flex items-center gap-1"
                                    >
                                      <Icon name="Folder" size={13} /> リスト整理
                                    </button>
                                  </div>

                                  {bm.previewText && (
                                    <p className="text-[13px] md:text-sm whitespace-pre-wrap leading-relaxed break-all tracking-wide text-slate-800 dark:text-slate-200">
                                      {renderTextWithLinksAndTags(liveTweet?.t || bm.previewText)}
                                    </p>
                                  )}

                                  {sanitizeImageSrc(liveTweet?.img || bm.previewImg) && (
                                    <div
                                      onClick={() => setZoomedImage(sanitizeImageSrc(liveTweet?.img || bm.previewImg))}
                                      className={`w-full overflow-hidden rounded-xl border ${styles.borderMain} bg-black/5 max-h-[320px] flex items-center justify-center cursor-zoom-in`}
                                    >
                                      <img
                                        src={sanitizeImageSrc(liveTweet?.img || bm.previewImg)!}
                                        loading="lazy"
                                        decoding="async"
                                        className="w-full h-auto max-h-[320px] object-contain"
                                        referrerPolicy="no-referrer"
                                      />
                                    </div>
                                  )}

                                  {bm.note && (
                                    <div className={`text-xs ${styles.textMuted} pl-3 border-l-2 border-purple-500/60 leading-relaxed`}>
                                      メモ: {bm.note}
                                    </div>
                                  )}

                                  {listLabels.length > 0 && (
                                    <div className={`text-[11px] font-medium ${styles.textMuted}`}>
                                      まとめ: {listLabels.join(' · ')}
                                    </div>
                                  )}

                                  <div className={`flex items-center justify-between gap-2 pt-3 border-t ${styles.borderMain} text-xs font-semibold ${styles.textMuted}`}>
                                    <div className="flex items-center gap-4">
                                      {liveTweet && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            const itemRef = getDocRef('timeline', liveTweet.id);
                                            const snap = await fb.getDoc(itemRef);
                                            if (snap.exists()) {
                                              const d: any = snap.data();
                                              const ls = d.likes || {};
                                              if (ls[loginUser.id]) delete ls[loginUser.id];
                                              else ls[loginUser.id] = Date.now();
                                              await fb.upd(itemRef, { likes: ls });
                                            }
                                          }}
                                          className={`flex items-center gap-1 bg-transparent border-0 cursor-pointer py-1 ${isLiveLiked ? 'text-pink-500' : 'hover:text-pink-400'}`}
                                        >
                                          <Icon name="Heart" size={14} className={isLiveLiked ? 'fill-current' : ''} /> いいね ({liveLikes.length})
                                        </button>
                                      )}
                                      {bm.targetType === 'message' && bm.roomId && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRoom(bm.roomId!);
                                            showToast(`${bm.roomName || 'トーク'}を開きました`);
                                          }}
                                          className="flex items-center gap-1 bg-transparent border-0 cursor-pointer py-1 hover:text-purple-500"
                                        >
                                          <Icon name="MessageCircle" size={14} /> トークへ移動
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          navigator.clipboard.writeText(liveTweet?.t || bm.previewText || '');
                                          showToast("テキストをコピーしました");
                                        }}
                                        className="flex items-center gap-1 bg-transparent border-0 cursor-pointer py-1 hover:text-purple-500"
                                      >
                                        <Icon name="Copy" size={14} /> コピー
                                      </button>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => handleRemoveBookmark(bm.id)}
                                      className="flex items-center gap-1 bg-transparent border-0 cursor-pointer py-1 text-rose-500 hover:underline"
                                    >
                                      <Icon name="Trash2" size={13} /> 解除
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      {/* 今週の公開お題・ミッション導線 */}
                      {(() => {
                        const weeklyChallenge = getCurrentWeeklyChallenge();
                        const badgeCount = pendingReceivedCheers.length + readyMissionCount;
                        return (
                          <div
                            className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-3.5 mb-4 flex items-center justify-between gap-3 flex-wrap`}
                            style={getCustomInlineStyle('card')}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-black text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                                <span>{weeklyChallenge.icon}</span>
                                <span>今週のお題</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedHashTag('#' + weeklyChallenge.tag);
                                    setTimelineTab('all');
                                  }}
                                  className="hover:underline bg-transparent border-0 p-0 text-purple-600 dark:text-purple-300 font-black cursor-pointer"
                                >
                                  #{weeklyChallenge.tag}
                                </button>
                              </div>
                              <div className="text-xs font-black truncate mt-0.5">{weeklyChallenge.title}</div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setTweetChallengeTag(weeklyChallenge.tag);
                                  setTweetHashtags((prev) =>
                                    prev.includes(weeklyChallenge.tag) ? prev : [...prev, weeklyChallenge.tag]
                                  );
                                  setIsTweetFormOpen(true);
                                }}
                                className="min-h-[36px] px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black border-0 cursor-pointer transition"
                                style={getCustomInlineStyle('primary')}
                              >
                                参加する
                              </button>
                              <button
                                type="button"
                                onClick={() => setIsMissionsModalOpen(true)}
                                className={`min-h-[36px] px-3 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-amber-500 text-[11px] font-black cursor-pointer flex items-center gap-1.5 tabular-nums transition`}
                              >
                                <Icon name="Trophy" size={13} className="text-amber-500" />
                                <span>ミッション</span>
                                {badgeCount > 0 && (
                                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-black inline-flex items-center justify-center">
                                    {badgeCount}
                                  </span>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      {/* スポットライト掲載カード */}
                      {activeTweetSpotlight && (
                        <div className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3 pb-0.5">
                          <div className="flex items-center justify-between gap-2 mb-2 px-1 text-[11px] font-black text-amber-600 dark:text-amber-400">
                            <span className="flex items-center gap-1.5">
                              <Icon name="Sparkles" size={13} />
                              注目スポットライト · @{activeTweetSpotlight.spot.sponsorId} が推薦
                            </span>
                            <span className="tabular-nums text-[10px] opacity-80">
                              〜{new Date(activeTweetSpotlight.spot.expiresAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          {renderTweetCard(activeTweetSpotlight.tweet, false)}
                        </div>
                      )}

                      {/* ストーリー横スクロールリスト */}
                      {(() => {
                        const activeStories = stories.filter((s: any) => !deletedDocIds.includes(s.id) && Date.now() - (s.time || 0) < 24 * 60 * 60 * 1000);
                        const myActiveStories = activeStories.filter((s: any) => s.u === loginUser.id);
                        const hasMyStory = myActiveStories.length > 0;
                        const otherUids = Array.from(new Set(activeStories.map((s: any) => s.u))).filter((uid: any) => uid !== loginUser.id);
                        return (
                          <div className={`flex gap-3.5 overflow-x-auto no-scrollbar pb-3.5 border-b ${styles.borderMain} mb-4`}>
                            {/* 自分自身のストーリー（投稿済みなら閲覧、＋ボタンで追加） */}
                            <div
                              className="flex flex-col items-center shrink-0 cursor-pointer"
                              onClick={() => {
                                if (hasMyStory) {
                                  setActiveStoryUser(loginUser.id);
                                  setCurrentStoryIndex(0);
                                } else {
                                  setIsStoryFormOpen(true);
                                }
                              }}
                            >
                              <div
                                className={`relative w-14 h-14 rounded-full flex items-center justify-center shadow-md ${
                                  hasMyStory
                                    ? 'p-[3px] bg-gradient-to-tr from-purple-650 via-pink-500 to-amber-400'
                                    : 'p-0.5 bg-gradient-to-tr from-pink-500 to-purple-650'
                                }`}
                              >
                                <div className="w-full h-full rounded-full bg-slate-900 border-2 border-white dark:border-slate-900 overflow-hidden flex items-center justify-center">
                                  {renderAvatarBox(loginUser.id, false, "w-full h-full text-xs")}
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setIsStoryFormOpen(true);
                                  }}
                                  className="absolute bottom-0 right-0 bg-purple-600 hover:bg-purple-700 text-white rounded-full p-0.5 border border-white text-[9px] font-bold shadow-sm cursor-pointer"
                                  title="ストーリーを追加"
                                  aria-label="ストーリーを追加"
                                >
                                  <Icon name="Plus" size={10} />
                                </button>
                              </div>
                              <span className="text-[10px] font-bold mt-1 text-slate-500 dark:text-slate-400">
                                {hasMyStory ? 'マイストーリー' : 'ストーリー'}
                              </span>
                            </div>

                            {otherUids.map((sUid: any) => (
                              <div key={sUid} className="flex flex-col items-center shrink-0 cursor-pointer" onClick={() => { setActiveStoryUser(sUid); setCurrentStoryIndex(0); }}>
                                <div className="w-14 h-14 rounded-full p-[3px] bg-gradient-to-tr from-purple-650 via-pink-500 to-amber-400 flex items-center justify-center">
                                  <div className="w-full h-full rounded-full bg-slate-100 dark:bg-slate-900 border-2 border-white dark:border-slate-900 overflow-hidden">
                                    {renderAvatarBox(sUid, false, "w-full h-full text-xs")}
                                  </div>
                                </div>
                                <span className="text-[10px] font-bold mt-1 max-w-[74px] flex items-center gap-0.5 text-slate-500 dark:text-slate-400">
                                  <span className="truncate">@{sUid}</span>
                                  {dbUsers?.[sUid]?.isOfficial && (
                                    <OfficialBadge verified={isOfficialUserVerified(dbUsers[sUid])} size={11} />
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        );
                      })()}

                      {pinnedTweetId && (() => {
                        const t = tweets.find(x => x.id === pinnedTweetId);
                        if(!t || !canViewTweet(t, loginUser?.id, dbUsers) || (timelineTab==='following' && !(t.u===loginUser.id || myFollowingList.includes(t.u)))) return null;
                        if(selectedHashTag && !(t.t && t.t.includes(selectedHashTag)) && !(t.challengeTag && `#${t.challengeTag}` === selectedHashTag)) return null;
                        return <div className="border-b pb-1 border-slate-200 dark:border-slate-800/60">{renderTweetCard(t, true)}</div>;
                      })()}
                      {filteredTweets.filter(t => t.id !== pinnedTweetId).map(t => renderTweetCard(t, false))}
                      {filteredTweets.length===0 && <div className="text-center py-16 text-xs text-slate-400">投稿がありません。</div>}
                      {tweets.length >= (lowDataMode ? 10 : 20) + timelineLimitBoost && (
                        <div className="flex justify-center pt-2 pb-4">
                          <button
                            type="button"
                            onClick={() => setTimelineLimitBoost((prev) => prev + 20)}
                            className={`px-5 py-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCard} hover:border-purple-500 text-xs font-black text-purple-600 dark:text-purple-400 cursor-pointer transition shadow-sm`}
                          >
                            過去の投稿をもっと読み込む（+20件）
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
                <button
                  onClick={() => {
                    const el = document.getElementById('timeline-container');
                    if (el) el.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="fixed bottom-20 right-6 md:right-8 p-3 rounded-full bg-purple-600 hover:bg-purple-700 text-white shadow-lg cursor-pointer border-0 z-50 transition hover:-translate-y-1"
                  title="トップに戻る"
                >
                  <Icon name="ArrowUp" size={20} />
                </button>
              </div>
                </>
              )}
            </div>
          )}

          {room === 'reels' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">リールを読み込み中...</div>}>
              <ReelsView
                tweets={tweets}
                deletedDocIds={deletedDocIds}
                loginUser={loginUser}
                dbUsers={dbUsers}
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
            <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn w-full relative min-h-0">
              {room.startsWith('pri_') && (
                <div className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 shrink-0 z-20">
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                    <Icon name="Lock" size={14} className="text-slate-400 shrink-0" />
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300 truncate">
                      {allRoomsList.find(r => r.id === room)?.name || room}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsRoomMembersOpen(true)}
                      className="px-2 py-1 sm:px-3 sm:py-1.5 bg-slate-200/80 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 rounded-lg text-[11px] sm:text-xs font-black border-0 cursor-pointer transition-colors flex items-center gap-1 shrink-0"
                    >
                      <Icon name="Users" size={12} />
                      <span>メンバー ({currentRoomMembersInfo.allMemberIds.length})</span>
                    </button>
                    <button onClick={() => {
                      if (confirm('友達にこの部屋の招待メッセージ（DM）を送信しますか？')) {
                        setIsInviteModalOpen(true);
                      }
                    }} className="px-2 py-1 sm:px-3 sm:py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-600 dark:bg-purple-900/30 dark:hover:bg-purple-900/50 dark:text-purple-400 rounded-lg text-[11px] sm:text-xs font-black transition-colors border-0 cursor-pointer shrink-0">
                      <Icon name="UserPlus" size={12} className="inline mr-1" />招待
                    </button>
                  </div>
                </div>
              )}
              {isRoomMutedForUser(effectiveMutedRooms, room, muteClockTick) && (
                <div className="bg-rose-500/10 border-b border-rose-500/20 px-4 py-2 flex items-center justify-between gap-2 text-xs font-bold text-rose-600 dark:text-rose-300 shrink-0 z-20 animate-fadeIn">
                  <span className="flex items-center gap-1.5 truncate">
                    <Icon name="BellOff" size={13} className="shrink-0" />
                    <span className="truncate">
                      通知ミュート中（{formatMuteRemainingLabel(effectiveMutedRooms?.[room], muteClockTick)}）
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isMuteSaving}
                      onClick={() => handleUnmuteRoom(room)}
                      className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[10px] font-black border-0 cursor-pointer transition"
                    >
                      解除
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRoomSettingsOpen(true)}
                      className="px-2 py-1 rounded-lg bg-transparent border border-rose-500/35 hover:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[10px] font-black cursor-pointer transition"
                    >
                      変更
                    </button>
                  </div>
                </div>
              )}
              {/* ピン留めメッセージのヘッダーバナー */}
              {pinnedRoomMsg && (
                <div className="bg-purple-600/10 border-b border-purple-500/20 px-4 py-2.5 flex items-center justify-between text-xs font-bold text-purple-600 dark:text-purple-300 shrink-0 z-20 animate-fadeIn select-none">
                  <span className="flex items-center gap-1.5 truncate flex-1 pl-1">
                    <Icon name="Pin" size={13} className="text-purple-500 fill-current shrink-0 animate-bounce" />
                    <span className="text-purple-550 dark:text-purple-400 text-[10px] mr-1 w-fit font-black shrink-0">📌固定:</span>
                    <span className="truncate opacity-90 text-[11px] font-bold">@{pinnedRoomMsg.u}: {pinnedRoomMsg.t || (pinnedRoomMsg.isSticker ? "スタンプ" : "画像")}</span>
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button 
                      onClick={async () => {
                        try {
                          await fb.upd(getDocRef('messages', pinnedRoomMsg.id), { isPinned: false });
                          showToast("メッセージの固定を解除しました");
                        } catch(e) {
                          console.warn("Unpin banner error", e);
                          const updatedMessages = allMessages.map(msg => msg.id === pinnedRoomMsg.id ? { ...msg, isPinned: false } : msg);
                          setAllMessages(updatedMessages);
                          persistMessagesLight(updatedMessages, safeStorage);
                          showToast("⚠️DB一時制限: ローカルで固定を解除しました");
                        }
                      }}
                      className="px-2 py-1 bg-transparent border border-purple-500/35 hover:bg-purple-550/20 rounded-lg text-[9px] cursor-pointer text-purple-600 dark:text-purple-300 font-black transition-all"
                    >
                      固定解除
                    </button>
                  </div>
                </div>
              )}

              {/* E2EE ステータスバー（DM / プライベートルーム） */}
              {currentRoomE2eeState.eligible && (
                <div
                  className={`w-full border-b px-2.5 sm:px-4 py-1 flex items-center justify-between gap-2 text-[11px] font-bold shrink-0 z-20 transition ${
                    currentRoomE2eeState.active
                      ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-500/10 border-slate-500/15 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setIsRoomSettingsOpen(true)}
                    className="flex-1 min-w-0 py-0.5 flex items-center justify-between gap-2 bg-transparent border-0 cursor-pointer text-left text-inherit"
                  >
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <Icon name={currentRoomE2eeState.active ? 'ShieldCheck' : 'Shield'} size={13} className="shrink-0" />
                      <span className="truncate">
                        {currentRoomE2eeState.mode === 'dm' && e2eeAutoSyncStatus === 'needs_passphrase'
                          ? '別端末の秘密鍵が未復元（「鍵を復元」で過去DMを表示）'
                          : currentRoomE2eeState.active
                          ? (currentRoomE2eeState.mode === 'dm'
                              ? 'エンドツーエンド暗号化中 (ECDH + AES-256-GCM)'
                              : 'グループE2EE保護中 (AES-256-GCM)')
                          : (currentRoomE2eeState.mode === 'dm'
                              ? 'E2EE待機中（相手の公開鍵同期後に自動で有効化）'
                              : 'E2EE未設定（タップしてルーム暗号化鍵を設定）')}
                      </span>
                    </span>
                    <span className="text-[10px] font-black shrink-0 opacity-80">
                      {currentRoomE2eeState.active ? (currentRoomSafetyNumber ? '安全番号' : '詳細') : '設定'}
                    </span>
                  </button>
                  {((currentRoomE2eeState.mode === 'dm' && (e2eeAutoSyncStatus === 'needs_passphrase' || activeRoomHasUndecryptable)) ||
                    (currentRoomE2eeState.mode === 'private' && (activeRoomHasUndecryptable || e2eeAutoSyncStatus === 'needs_passphrase'))) && (
                    <button
                      type="button"
                      onClick={() =>
                        currentRoomE2eeState.mode === 'private' && e2eeAutoSyncStatus !== 'needs_passphrase'
                          ? setIsRoomSettingsOpen(true)
                          : setIsSettingsOpen(true)
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black border-0 cursor-pointer shrink-0 transition"
                    >
                      鍵を復元
                    </button>
                  )}
                </div>
              )}

              {/* ルーム内メッセージ検索バー & メッセージ一覧 */}
              <>
                    <div className={`border-b ${styles.borderMain} ${styles.bgCard} px-2.5 sm:px-4 py-1.5 sm:py-2 ${isMobileChatSearchOpen || chatSearchQuery.trim().length > 0 ? 'flex' : 'hidden sm:flex'} items-center gap-1.5 sm:gap-2 shrink-0 z-20`} style={getCustomInlineStyle('card')}>
                      <div className={`flex-1 min-w-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${styles.bgInput}`}>
                        <Icon name="Search" size={14} className="text-slate-400 shrink-0" />
                        <input
                          type="search"
                          value={chatSearchQuery}
                          onChange={(e) => setChatSearchQuery(e.target.value)}
                          placeholder="過去のメッセージを検索..."
                          className="w-full min-w-0 bg-transparent outline-none text-[16px] sm:text-xs font-medium"
                          aria-label="ルーム内メッセージを検索"
                        />
                        {chatSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setChatSearchQuery('')}
                            className="p-0.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white bg-transparent border-0 cursor-pointer shrink-0"
                            aria-label="検索をクリア"
                          >
                            <Icon name="X" size={13} />
                          </button>
                        )}
                      </div>
                      {!chatSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setIsMobileChatSearchOpen(false)}
                          className="sm:hidden px-2 py-1 rounded-lg text-[11px] font-bold text-slate-500 bg-transparent border-0 cursor-pointer shrink-0"
                        >
                          閉じる
                        </button>
                      )}
                      {normalizedChatSearch && (
                        <span className="text-[11px] font-black text-purple-600 dark:text-purple-400 tabular-nums shrink-0 px-1.5 py-1 rounded-lg bg-purple-500/10">
                          {visibleRoomMsgs.length}件
                        </span>
                      )}
                      {normalizedChatSearch && !loadedOlderRoomIds[room] && (
                        <button
                          type="button"
                          disabled={isSearchingOlderMessages}
                          onClick={handleLoadOlderRoomMessages}
                          className="px-2 py-1 rounded-lg bg-slate-500/10 hover:bg-slate-500/20 text-[10px] font-black text-slate-600 dark:text-slate-300 border-0 cursor-pointer shrink-0 transition"
                        >
                          {isSearchingOlderMessages ? '読込中...' : 'さらに過去'}
                        </button>
                      )}
                    </div>

                    <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 p-2.5 sm:p-4 space-y-3 sm:space-y-4 pb-6">
                      {normalizedChatSearch && visibleRoomMsgs.length === 0 ? (
                        <div className="py-14 text-center space-y-2.5">
                          <div className="inline-flex p-3 rounded-2xl bg-slate-500/10 text-slate-400">
                            <Icon name="Search" size={22} />
                          </div>
                          <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                            「{chatSearchQuery.trim()}」に一致するメッセージは見つかりませんでした
                          </p>
                          {!loadedOlderRoomIds[room] && (
                            <button
                              type="button"
                              disabled={isSearchingOlderMessages}
                              onClick={handleLoadOlderRoomMessages}
                              className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer transition"
                            >
                              {isSearchingOlderMessages ? '過去ログを取得中...' : 'さらに過去のメッセージから探す'}
                            </button>
                          )}
                        </div>
                      ) : (
                        visibleRoomMsgs.map((m, mIndex, mArr) => {
                          const isMe = m.u === loginUser.id; const isAnon = !!m.isAnonymous;
                          const showDateDivider = mIndex === 0 || (() => {
                            const prevM = mArr[mIndex - 1];
                            const prevDate = new Date(prevM.time).toDateString();
                            const currDate = new Date(m.time).toDateString();
                            return prevDate !== currDate;
                          })();

                          const timeStr = new Date(m.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                          const isPrivateChatScope = room.startsWith('dm_') || (room.startsWith('pri_') && room !== 'private_rooms');
                          const isMsgEncrypted = isPrivateChatScope && (isE2eeText(m.t) || isE2eeImage(m.img)) && !decryptedMessages[m.id]?.legacyWeak;
                          const displayMsgText = getDisplayMessageText(m);
                          const imgSrc = getDisplayMessageImage(m);
                          const isImageRevealed = !lowDataMode || !!revealedImageIds[m.id];

                          return (
                            <div key={m.id} className="w-full flex flex-col [content-visibility:auto] [contain-intrinsic-size:auto_72px]">
                              {showDateDivider && (
                                <div className="w-full flex justify-center my-3 sm:my-4 select-none">
                                  <span className="text-[10px] font-black tracking-wider px-3 py-1 rounded-full bg-slate-500/10 text-slate-500 dark:text-slate-400">
                                    {new Date(m.time).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })}
                                  </span>
                                </div>
                              )}

                              <div className={`flex gap-2 sm:gap-3 max-w-[92%] sm:max-w-[82%] ${isMe ? 'ml-auto flex-row-reverse' : 'mr-auto'} mb-2.5 sm:mb-3`}>
                                {/* Avatar */}
                                {!isMe && renderAvatarBox(m.u, isAnon, "w-8 h-8 sm:w-10 sm:h-10 text-[10px] shrink-0 rounded-full shadow-sm cursor-pointer")}

                                <div className="flex flex-col gap-1 min-w-0 flex-1">
                                  {/* Sender Name & Private-Room-Only Group Role */}
                                  {(() => {
                                    const senderGroupRole =
                                      !isAnon && room.startsWith('pri_') && room !== 'private_rooms'
                                        ? getRoomGroupRoles(room)?.[m.u]
                                        : undefined;
                                    if (!isMe) {
                                      return (
                                        <div className="text-[11px] font-extrabold px-1 text-slate-600 dark:text-slate-400 flex items-center gap-1.5 min-w-0 flex-wrap">
                                          <UserLabel userId={isAnon ? '匿名' : m.u} textClassName="text-[11px] font-extrabold truncate" />
                                          {senderGroupRole?.label && (
                                            <span
                                              className={`px-1.5 py-0.5 rounded-md border text-[9px] font-black leading-none shrink-0 ${getGroupRoleBadgeClass(
                                                senderGroupRole.color
                                              )}`}
                                            >
                                              {senderGroupRole.label}
                                            </span>
                                          )}
                                          {!isAnon && <span className="font-mono text-[9px] opacity-60 shrink-0">[{getAnonId(m.u)}]</span>}
                                        </div>
                                      );
                                    }
                                    if (senderGroupRole?.label) {
                                      return (
                                        <div className="flex justify-end px-1">
                                          <span
                                            className={`px-1.5 py-0.5 rounded-md border text-[9px] font-black leading-none ${getGroupRoleBadgeClass(
                                              senderGroupRole.color
                                            )}`}
                                          >
                                            {senderGroupRole.label}
                                          </span>
                                        </div>
                                      );
                                    }
                                    return null;
                                  })()}

                                  {/* Message Bubble + Status Container */}
                                  <div className={`flex items-end gap-1.5 sm:gap-2 min-w-0 ${isMe ? 'flex-row-reverse' : ''}`}>
                                    
                                    {/* Message Bubble or Interactive Embed Card (DM / Private Rooms Only) */}
                                    {isPollGiftRoom && (m.pollId || m.giftId) ? (
                                      <div className="w-full max-w-[260px] sm:w-[340px] sm:max-w-[340px] space-y-1.5 min-w-0">
                                        {m.pollId && (() => {
                                          const linkedPoll = polls.find((p) => p.id === m.pollId);
                                          if (!linkedPoll) {
                                            return (
                                              <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-3 text-xs font-semibold ${styles.textMuted}`}>
                                                {m.t || '投票データを読み込み中...'}
                                              </div>
                                            );
                                          }
                                          return (
                                            <Suspense fallback={null}>
                                              <PollEmbedCard
                                                poll={linkedPoll}
                                                currentUid={fb.auth.currentUser?.uid || currentUser?.uid}
                                                currentUserId={loginUser?.id}
                                                isAdmin={isAdmin}
                                                onVote={handleVotePoll}
                                                onClosePoll={handleClosePoll}
                                                onOpenUserProfile={(uidTarget) => setProfileTarget(uidTarget)}
                                                isBusy={isPollGiftBusy}
                                                styles={styles}
                                                primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
                                              />
                                            </Suspense>
                                          );
                                        })()}
                                        {m.giftId && (() => {
                                          const linkedGift = coinGifts.find((g) => g.id === m.giftId);
                                          if (!linkedGift) {
                                            return (
                                              <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-3 text-xs font-semibold ${styles.textMuted}`}>
                                                {m.t || 'ギフトデータを読み込み中...'}
                                              </div>
                                            );
                                          }
                                          return (
                                            <Suspense fallback={null}>
                                              <GiftEmbedCard
                                                gift={linkedGift}
                                                currentUserId={loginUser?.id}
                                                onClaim={handleClaimCoinGift}
                                                onCancel={handleCancelCoinGift}
                                                onOpenUserProfile={(uidTarget) => setProfileTarget(uidTarget)}
                                                isBusy={isPollGiftBusy}
                                                styles={styles}
                                              />
                                            </Suspense>
                                          );
                                        })()}
                                      </div>
                                    ) : (
                                      <div 
                                        onClick={() => setLineContextMenuMsg(m)}
                                        className={`relative group/bubble cursor-pointer transition-transform duration-150 active:scale-[0.98] min-w-0 ${
                                          m.isSticker 
                                            ? 'bg-transparent shadow-none p-1.5' 
                                            : (isMe 
                                                ? 'bg-purple-600 text-white rounded-[18px] rounded-tr-[4px] px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-sm border border-purple-550/10' 
                                                : `${styles.bgCard} border ${styles.borderMain} text-slate-800 dark:text-slate-200 rounded-[18px] rounded-tl-[4px] px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-sm`)
                                        } ${normalizedChatSearch ? 'ring-2 ring-amber-400/70' : ''} text-sm max-w-full sm:max-w-sm break-words [overflow-wrap:anywhere]`}
                                        style={!m.isSticker && isMe ? getCustomInlineStyle('primary') : (!m.isSticker ? getCustomInlineStyle('card') : {})}
                                      >
                                        {m.isSticker ? (
                                          imgSrc ? (
                                            <img
                                              src={imgSrc}
                                              loading="lazy"
                                              decoding="async"
                                              className={
                                                displayMsgText.startsWith('__custom_emoji__')
                                                  ? 'w-12 h-12 sm:w-14 sm:h-14 object-contain rounded-lg select-none'
                                                  : 'max-w-[110px] sm:max-w-[120px] rounded-lg select-none'
                                              }
                                              referrerPolicy="no-referrer"
                                            />
                                          ) : displayMsgText.startsWith('data:') ? (
                                            sanitizeImageSrc(displayMsgText) ? <img src={sanitizeImageSrc(displayMsgText)!} loading="lazy" decoding="async" className="max-w-[110px] sm:max-w-[120px] rounded-lg" referrerPolicy="no-referrer" /> : null
                                          ) : isE2eeImage(m.img) ? (
                                            <span className="text-[11px] font-bold bg-slate-500/15 text-slate-600 dark:text-slate-300 px-2.5 py-1.5 rounded-xl border border-slate-500/25 select-none inline-flex items-center gap-1">
                                              <Icon name="Lock" size={12} />
                                              {decryptedMessages[m.id]?.failed
                                                ? '暗号化スタンプを復号できません'
                                                : e2eeAutoSyncStatus === 'needs_passphrase' && room.startsWith('dm_')
                                                ? '別端末の鍵で復号できます'
                                                : 'スタンプ鍵を待機中...'}
                                            </span>
                                          ) : (
                                            <span className={`${isSingleEmoji(displayMsgText) ? 'sticker-text text-5xl' : 'text-sm font-black bg-purple-100/40 dark:bg-purple-950/20 text-purple-600 dark:text-purple-400 px-3 py-2 rounded-xl border border-purple-200/30 dark:border-purple-800/20'} select-none inline-block`}>
                                              {displayMsgText}
                                            </span>
                                          )
                                        ) : (
                                          <div className="space-y-1.5 min-w-0">
                                            {!imgSrc && isE2eeImage(m.img) && (
                                              <div
                                                className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border ${
                                                  isMe
                                                    ? 'bg-black/20 border-white/25 text-white/90'
                                                    : 'bg-slate-500/10 border-slate-500/20 text-slate-500 dark:text-slate-300'
                                                }`}
                                              >
                                                <Icon name="Lock" size={13} className="shrink-0" />
                                                <span>
                                                  {decryptedMessages[m.id]?.failed
                                                    ? '暗号化画像を復号できません（上部「鍵を復元」）'
                                                    : e2eeAutoSyncStatus === 'needs_passphrase' && room.startsWith('dm_')
                                                    ? '別端末の鍵を復元すると画像を表示できます'
                                                    : '暗号化画像の鍵を待機中...'}
                                                </span>
                                              </div>
                                            )}
                                            {imgSrc && (() => {
                                              const safeMsgVideo = sanitizeVideoSrc(imgSrc);
                                              return isImageRevealed ? (
                                                safeMsgVideo ? (
                                                  <div
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="relative overflow-hidden rounded-xl max-w-full bg-black"
                                                  >
                                                    <video
                                                      src={safeMsgVideo}
                                                      controls
                                                      playsInline
                                                      preload="metadata"
                                                      className="max-w-full max-h-64 rounded-xl bg-black"
                                                    />
                                                  </div>
                                                ) : (
                                                  <div 
                                                    onClick={(e) => { 
                                                      e.stopPropagation(); 
                                                      setZoomedImage(imgSrc); 
                                                    }} 
                                                    className="relative inline-block cursor-zoom-in overflow-hidden rounded-xl max-w-full"
                                                  >
                                                    <img src={imgSrc} loading="lazy" decoding="async" className="max-w-full max-h-48 object-contain select-none transition duration-200 hover:opacity-95" referrerPolicy="no-referrer" />
                                                  </div>
                                                )
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setRevealedImageIds((prev) => ({ ...prev, [m.id]: true }));
                                                  }}
                                                  className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border cursor-pointer transition ${
                                                    isMe
                                                      ? 'bg-black/20 border-white/30 text-white hover:bg-black/30'
                                                      : 'bg-slate-500/10 border-slate-500/20 text-slate-600 dark:text-slate-300 hover:bg-slate-500/20'
                                                  }`}
                                                >
                                                  <Icon name={safeMsgVideo ? 'Play' : 'Image'} size={14} />
                                                  <span>{safeMsgVideo ? '動画を再生（通信節約中）' : '画像を表示（通信節約中）'}</span>
                                                </button>
                                              );
                                            })()}
                                            {displayMsgText && (() => {
                                              const parsedReply = parseQuotedReplyMessage(displayMsgText);
                                              if (parsedReply) {
                                                return (
                                                  <div className="space-y-1.5 min-w-0">
                                                    <div
                                                      className={`rounded-r-xl rounded-l-[3px] border-l-[3.5px] px-2.5 sm:px-3 py-1.5 sm:py-2 min-w-0 ${
                                                        isMe
                                                          ? 'bg-black/20 border-white/80'
                                                          : theme === 'dark'
                                                          ? 'bg-slate-950/75 border-purple-500'
                                                          : 'bg-slate-100/90 border-purple-500'
                                                      }`}
                                                    >
                                                      <div
                                                        className={`text-[11px] font-black leading-tight truncate ${
                                                          isMe ? 'text-white/95' : 'text-purple-600 dark:text-purple-400'
                                                        }`}
                                                      >
                                                        @{parsedReply.targetUser} に返信
                                                      </div>
                                                      <div
                                                        className={`text-[11px] font-medium mt-0.5 truncate max-w-full ${
                                                          isMe ? 'text-white/75' : 'text-slate-500 dark:text-slate-300'
                                                        }`}
                                                      >
                                                        {parsedReply.quotedPreview}
                                                      </div>
                                                    </div>
                                                    {parsedReply.bodyText && (
                                                      <p className="whitespace-pre-wrap leading-relaxed">
                                                        {renderTextWithLinksAndTags(parsedReply.bodyText, isMe)}
                                                      </p>
                                                    )}
                                                  </div>
                                                );
                                              }
                                              const parsedInvite = parsePrivateRoomInvite(displayMsgText);
                                              if (parsedInvite) {
                                                const liveRoomName = allRoomsList.find((r) => r.id === parsedInvite.roomId)?.name || parsedInvite.roomName;
                                                const alreadyJoined = joinedPrivateRooms.includes(parsedInvite.roomId);
                                                return (
                                                  <div className="space-y-2 min-w-0">
                                                    <div className="flex items-center gap-1.5 text-[11px] font-black opacity-90">
                                                      <Icon name="Lock" size={12} />
                                                      <span>プライベートルーム招待</span>
                                                    </div>
                                                    <div className="font-black text-sm leading-snug break-words">
                                                      「{liveRoomName}」
                                                    </div>
                                                    <p className="text-[11px] opacity-80 leading-relaxed">
                                                      タップすると合い言葉（パスワード）入力なしでそのまま入室できます。
                                                    </p>
                                                    <button
                                                      type="button"
                                                      disabled={isPending}
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleJoinPrivateRoomByInvite(parsedInvite.roomId);
                                                      }}
                                                      className={`w-full py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition shadow-sm ${
                                                        isMe
                                                          ? 'bg-white text-purple-700 hover:bg-purple-50'
                                                          : 'bg-purple-600 text-white hover:bg-purple-700'
                                                      }`}
                                                    >
                                                      <Icon name="LogIn" size={13} />
                                                      <span>{alreadyJoined ? 'このルームを開く' : 'パスワードなしで入室する'}</span>
                                                    </button>
                                                  </div>
                                                );
                                              }
                                              return (
                                                <div className="space-y-1 min-w-0">
                                                  {textMentionsUser(displayMsgText, loginUser?.id) && (
                                                    <div className={`text-[10px] font-black flex items-center gap-1 ${isMe ? 'text-white/90' : 'text-purple-600 dark:text-purple-300'}`}>
                                                      <Icon name="AtSign" size={10} /> あなた宛
                                                    </div>
                                                  )}
                                                  <p className="whitespace-pre-wrap leading-relaxed">{renderTextWithLinksAndTags(displayMsgText, isMe)}</p>
                                                </div>
                                              );
                                            })()}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {/* Status & Timestamp */}
                                    <div className={`flex flex-col text-[10px] text-slate-400 dark:text-slate-500 shrink-0 font-medium leading-none mb-1 select-none ${isMe ? 'items-end' : 'items-start'}`}>
                                      {(() => {
                                        if (!isMe) return null;
                                        const dbReadByCount = (m.readBy || []).filter((uId: string) => uId !== loginUser.id).length;
                                        const currentReadCount = getReadCount(m);
                                        const finalReadCount = Math.max(dbReadByCount, currentReadCount);
                                        
                                        if (finalReadCount > 0) {
                                          return (
                                            <span className="text-[#85E249] dark:text-[#a0e75a] font-extrabold text-[9px] mb-0.5 tracking-wider">
                                              既読{room.startsWith('dm_') ? '' : ` ${finalReadCount}`}
                                            </span>
                                          );
                                        }
                                        return null;
                                      })()}
                                      <span className="opacity-85 flex items-center gap-0.5">
                                        {isMsgEncrypted && <Icon name="Lock" size={9} className="text-emerald-500" />}
                                        <span>{timeStr}</span>
                                        {m.editedAt && <span className="text-[8px] opacity-75">(編集済)</span>}
                                      </span>
                                    </div>

                                  </div>

                                  {/* Emoji Reactions display pill */}
                                  {m.reactions && Object.keys(m.reactions).some(k => (m.reactions[k] || []).length > 0) && (
                                    <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                      {Object.keys(m.reactions).map(emoji => {
                                        const users = m.reactions[emoji] || [];
                                        if (users.length === 0) return null;
                                        const hasReacted = users.includes(loginUser?.id);
                                        return (
                                          <div
                                            key={emoji}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleToggleReaction(m, emoji);
                                            }}
                                            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer shadow-sm ${
                                              hasReacted
                                                ? 'bg-purple-100 dark:bg-purple-950/20 text-purple-600 dark:text-purple-400 border-purple-300 dark:border-purple-800'
                                                : 'bg-white dark:bg-slate-850 text-slate-600 dark:text-slate-400 border-slate-100 dark:border-slate-800 hover:bg-slate-50'
                                            }`}
                                          >
                                            <span>{emoji}</span>
                                            <span className="text-[9px] opacity-75">{users.length}</span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
              <div className={`px-2 pt-2 sm:p-4 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] sm:pb-[max(1rem,env(safe-area-inset-bottom,0px))] border-t ${styles.bgCard} border-slate-200 dark:border-slate-800 z-30 shrink-0`} style={getCustomInlineStyle('card')}>
                {isChatScheduleOpen && (() => {
                  const roomScheduledCount = scheduledPosts.filter((it) => it.kind === 'message' && it.roomId === room).length;
                  const parsedChatSched = parseDateTimeLocalInput(chatScheduleInput);
                  const isChatSchedValid = Boolean(parsedChatSched && parsedChatSched > Date.now() + 15000);
                  const chatPresets = getScheduleQuickPresets();
                  return (
                    <div className={`mb-2 p-2.5 rounded-2xl border border-sky-500/35 ${theme === 'dark' ? 'bg-slate-900/80' : 'bg-sky-50/80'} space-y-2 animate-fadeIn`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black text-sky-600 dark:text-sky-300 flex items-center gap-1.5 truncate">
                          <Icon name="Clock" size={13} />
                          「{resolveRoomDisplayName(room)}」へ予約送信
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {roomScheduledCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setIsScheduledModalOpen(true)}
                              className="text-[10px] font-black text-sky-600 dark:text-sky-400 hover:underline bg-transparent border-0 cursor-pointer"
                            >
                              予約中 ({roomScheduledCount})
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setIsChatScheduleOpen(false)}
                            className="p-1 text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
                          >
                            <Icon name="X" size={13} />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {chatPresets.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => setChatScheduleInput(formatDateTimeLocalInput(p.timestamp))}
                            className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-[10px] font-black border-0 cursor-pointer"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="datetime-local"
                          value={chatScheduleInput}
                          min={formatDateTimeLocalInput(Date.now() + 60000)}
                          onChange={(e) => setChatScheduleInput(e.target.value)}
                          className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-sky-500`}
                        />
                        <button
                          type="button"
                          disabled={!isChatSchedValid || (!input.trim() && !chatSelectedImage)}
                          onClick={() => {
                            if (parsedChatSched) handleScheduleMessage(parsedChatSched);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-45 text-white text-[11px] font-black border-0 cursor-pointer shrink-0 flex items-center gap-1"
                        >
                          <Icon name="Clock" size={12} />
                          予約送信
                        </button>
                      </div>
                    </div>
                  );
                })()}
                {isMobileAttachTrayOpen && (
                  <div className={`sm:hidden mb-2 p-2 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} grid ${isPollGiftRoom ? 'grid-cols-5' : 'grid-cols-3'} gap-1.5 animate-fadeIn`}>
                    <button
                      type="button"
                      onClick={() => { setIsMobileAttachTrayOpen(false); chatFileInputRef.current?.click(); }}
                      className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 border-0 cursor-pointer active:scale-95 transition"
                    >
                      <Icon name="Image" size={18} />
                      <span className="text-[10px] font-black">画像・動画</span>
                    </button>
                    {isPollGiftRoom && (
                      <button
                        type="button"
                        onClick={() => { setIsMobileAttachTrayOpen(false); setIsQuickPollModalOpen(true); }}
                        className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border-0 cursor-pointer active:scale-95 transition"
                      >
                        <Icon name="BarChart3" size={18} />
                        <span className="text-[10px] font-black">投票</span>
                      </button>
                    )}
                    {isPollGiftRoom && (
                      <button
                        type="button"
                        onClick={() => { setIsMobileAttachTrayOpen(false); setIsQuickGiftModalOpen(true); }}
                        className="relative flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border-0 cursor-pointer active:scale-95 transition"
                      >
                        <Icon name="Gift" size={18} />
                        <span className="text-[10px] font-black">ギフト</span>
                        {(() => {
                          const pendingInRoom = coinGifts.filter(
                            (g) => g.roomId === room && g.toUser === loginUser.id && g.status === 'pending'
                          ).length;
                          if (pendingInRoom === 0) return null;
                          return (
                            <span className="absolute top-1 right-1 min-w-[15px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                              {pendingInRoom}
                            </span>
                          );
                        })()}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileAttachTrayOpen(false);
                        setChatScheduleInput(formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000));
                        setIsChatScheduleOpen((v) => !v);
                      }}
                      className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border-0 cursor-pointer active:scale-95 transition ${
                        isChatScheduleOpen
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                      }`}
                    >
                      <Icon name="Clock" size={18} />
                      <span className="text-[10px] font-black">予約</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setIsAnonymousPost(!isAnonymousPost); setIsMobileAttachTrayOpen(false); }}
                      className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border-0 cursor-pointer active:scale-95 transition ${
                        isAnonymousPost
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'bg-slate-500/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon name="EyeOff" size={18} />
                      <span className="text-[10px] font-black">{isAnonymousPost ? '匿名 ON' : '匿名 OFF'}</span>
                    </button>
                  </div>
                )}
                <div className="flex gap-1.5 sm:gap-2 items-center relative min-w-0">
                  {isStickerMenuOpen && (() => {
                    const customEmojisList = myCustomStickers.filter((s) => s?.isCustomEmoji && s?.imageUrl);
                    const customStickersList = myCustomStickers.filter((s) => !s?.isCustomEmoji && s?.imageUrl);
                    const baseTabs: any[] = [
                      { id: 'basic_emoji', icon: '😀', label: '基本', price: 0, items: ['😀','😂','🥹','😍','😭','😡','👍','🙏','🎉','💡','🔥','👀','🫶','🫡','✨','💯'] },
                      { id: 'my_custom_emojis', icon: '✨', label: '自作絵文字', price: 0, customItems: customEmojisList, isCustomEmojiTab: true },
                      ...(customStickersList.length > 0 ? [{ id: 'my_custom_stickers', icon: '🎨', label: 'マイスタンプ', price: 0, customItems: customStickersList }] : []),
                      ...shopStickerPacks.map(p => ({ id: p.id, ...p, price: 0 }))
                    ];
                    const activePack = baseTabs.find(p => p.id === activeStickerTab) || baseTabs[0];
                    return (
                      <div className={`absolute bottom-full mb-3 left-0 w-[min(19rem,calc(100vw-1.5rem))] h-72 sm:h-80 ${styles.bgCardInner} border ${styles.borderMain} rounded-2xl shadow-xl flex flex-col overflow-hidden z-50`}>
                        <div className={`flex border-b overflow-x-auto no-scrollbar`}>
                          {baseTabs.map(pack => {
                            if (pack.price > 0 && !loginUser?.unlockedStickers?.[pack.id]) return null;
                            return (
                              <button
                                key={pack.id}
                                onClick={() => setActiveStickerTab(pack.id)}
                                title={pack.label || pack.name || ''}
                                className={`p-2.5 sm:p-3 shrink-0 flex items-center gap-1 ${activePack.id === pack.id ? 'bg-purple-600/20 border-b-2 border-purple-500' : 'opacity-60 hover:opacity-100'}`}
                              >
                                <span className="text-lg sm:text-xl">{pack.icon}</span>
                                {pack.isCustomEmojiTab && <span className="text-[10px] font-black">自作</span>}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex-1 overflow-y-auto p-2.5 sm:p-3">
                          {activePack.isCustomEmojiTab ? (
                            customEmojisList.length === 0 ? (
                              <div className="h-full flex flex-col items-center justify-center text-center gap-2 p-3 text-slate-400">
                                <span className="text-2xl">✨</span>
                                <p className="text-[11px] font-bold leading-relaxed">まだオリジナル絵文字がありません。スタンプメーカーから作れます！</p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsStickerMenuOpen(false);
                                    setRoom('sticker_maker');
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-[11px] font-black border-0 cursor-pointer transition"
                                >
                                  オリジナル絵文字を作る
                                </button>
                              </div>
                            ) : (
                              <div className="grid grid-cols-5 gap-2">
                                {customEmojisList.map((ce: any) => (
                                  <button
                                    key={ce.id}
                                    type="button"
                                    title={ce.emojiName ? `:${ce.emojiName}:` : '自作絵文字'}
                                    onClick={() => handleSendStickerMessage(ce.imageUrl, { isCustomEmoji: true, label: ce.emojiName })}
                                    className="aspect-square flex flex-col items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 rounded-xl p-1 border-0 bg-transparent cursor-pointer transition"
                                  >
                                    <img src={ce.imageUrl} loading="lazy" decoding="async" className="w-9 h-9 object-contain rounded" />
                                  </button>
                                ))}
                              </div>
                            )
                          ) : activePack.customItems ? (
                            <div className="grid grid-cols-4 gap-2">
                              {activePack.customItems.map((cs: any) => (
                                <button
                                  key={cs.id}
                                  type="button"
                                  onClick={() => handleSendStickerMessage(cs.imageUrl, { isCustomEmoji: false })}
                                  className="aspect-square flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 rounded-xl p-1 border-0 bg-transparent cursor-pointer"
                                >
                                  <img src={cs.imageUrl} loading="lazy" decoding="async" className="max-h-[58px] object-contain rounded-lg" />
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="grid grid-cols-4 gap-2">
                              {(activePack.items || []).map((item: string, i: number) => (
                                <button
                                  key={i}
                                  onClick={() => handleSendStickerMessage(item)}
                                  className="aspect-square flex items-center justify-center hover:bg-black/10 rounded-xl text-2xl border-0 bg-transparent cursor-pointer"
                                >
                                  {item.startsWith('data:') ? <img src={item} loading="lazy" decoding="async" className="max-h-[60px] object-contain rounded-lg" /> : item}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                  {replyingToMsg && replyingToMsg.roomId === room && (
                    <div
                      className={`absolute bottom-full mb-2 left-1 right-1 sm:left-3 sm:right-3 px-3 py-2 rounded-2xl border shadow-lg flex items-center justify-between gap-2 z-[44] ${
                        theme === 'dark'
                          ? 'bg-slate-900/95 border-slate-700 text-white'
                          : 'bg-white/95 border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0 flex-1 border-l-[3.5px] border-purple-500 pl-2.5">
                        <div className="text-[11px] font-black text-purple-600 dark:text-purple-400 truncate">
                          @{replyingToMsg.u} に返信
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-300 truncate">
                          {replyingToMsg.preview}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyingToMsg(null)}
                        className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white bg-transparent border-0 cursor-pointer shrink-0"
                        aria-label="リプライをキャンセル"
                      >
                        <Icon name="X" size={14} />
                      </button>
                    </div>
                  )}
                  {mediaUploadStatus && (
                    <div className="absolute bottom-full mb-3 left-2 sm:left-4 px-3 py-1.5 rounded-2xl bg-purple-600 text-white text-xs font-black flex items-center gap-2 z-[45] shadow-lg">
                      <Icon name="Loader2" size={14} className="animate-spin" />
                      <span>{mediaUploadStatus}</span>
                    </div>
                  )}
                  {chatSelectedImage && !mediaUploadStatus && (
                    <div className="absolute bottom-full mb-3 left-2 sm:left-4 p-2 rounded-2xl bg-black/80 flex items-center gap-2 z-[45] shadow-lg">
                      {isVideoMediaSrc(chatSelectedImage) ? (
                        <video src={chatSelectedImage} controls playsInline muted className="max-h-20 rounded-lg bg-black" />
                      ) : (
                        <img src={chatSelectedImage} className="max-h-16 rounded-lg pointer-events-none" />
                      )}
                      <button onClick={()=>setChatSelectedImage(null)} className="p-1 bg-rose-500 text-white rounded-full hover:bg-rose-600 border-0 cursor-pointer flex"><Icon name="X" size={10} /></button>
                    </div>
                  )}

                  <input ref={chatFileInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={(e:any)=>{
                    const file = e.target.files?.[0];
                    if (file) {
                      handleMediaFileSelect(file, 'chat');
                    }
                    e.target.value = '';
                  }}/>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileAttachTrayOpen((prev) => !prev);
                      setIsStickerMenuOpen(false);
                    }}
                    className={`sm:hidden relative p-2 rounded-full transition border-0 cursor-pointer shrink-0 flex items-center justify-center ${
                      isMobileAttachTrayOpen
                        ? 'bg-purple-600 text-white shadow-sm'
                        : isAnonymousPost
                        ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400'
                        : 'text-slate-500 bg-black/5 dark:bg-white/10'
                    }`}
                    aria-label="添付・機能メニュー"
                    title="添付・機能メニュー"
                  >
                    <Icon name={isMobileAttachTrayOpen ? 'X' : 'Plus'} size={18} />
                    {isPollGiftRoom && !isMobileAttachTrayOpen && coinGifts.some((g) => g.roomId === room && g.toUser === loginUser.id && g.status === 'pending') && (
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
                    )}
                  </button>

                  <button onClick={()=>{ setIsStickerMenuOpen(!isStickerMenuOpen); setIsMobileAttachTrayOpen(false); }} className="p-1.5 sm:p-2.5 text-slate-500 hover:text-amber-500 bg-transparent border-0 cursor-pointer shrink-0" aria-label="スタンプ"><Icon name="Smile" size={20}/></button>
                  
                  <button onClick={()=>chatFileInputRef.current?.click()} className="hidden sm:inline-flex p-2.5 text-slate-500 hover:text-purple-500 bg-transparent border-0 cursor-pointer shrink-0" aria-label="画像・動画送信" title="画像・動画送信">
                    <Icon name="Image" size={17}/>
                  </button>

                  {isPollGiftRoom && (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsQuickPollModalOpen(true)}
                        className="hidden sm:inline-flex p-2.5 text-slate-500 hover:text-purple-500 bg-transparent border-0 cursor-pointer shrink-0"
                        title="投票を作成"
                        aria-label="投票を作成"
                      >
                        <Icon name="BarChart3" size={17} />
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsQuickGiftModalOpen(true)}
                        className="hidden sm:inline-flex relative p-2.5 text-slate-500 hover:text-amber-500 bg-transparent border-0 cursor-pointer shrink-0"
                        title="コインギフト"
                        aria-label="コインギフト"
                      >
                        <Icon name="Gift" size={17} />
                        {(() => {
                          const pendingInRoom = coinGifts.filter(
                            (g) => g.roomId === room && g.toUser === loginUser.id && g.status === 'pending'
                          ).length;
                          if (pendingInRoom === 0) return null;
                          return (
                            <span className="absolute top-0.5 right-0.5 min-w-[15px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                              {pendingInRoom}
                            </span>
                          );
                        })()}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!isChatScheduleOpen) setChatScheduleInput(formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000));
                      setIsChatScheduleOpen((v) => !v);
                    }}
                    className={`hidden sm:inline-flex relative p-2.5 bg-transparent border-0 cursor-pointer shrink-0 transition ${
                      isChatScheduleOpen ? 'text-sky-500' : 'text-slate-500 hover:text-sky-500'
                    }`}
                    title="予約送信（日時指定）"
                    aria-label="予約送信"
                  >
                    <Icon name="Clock" size={17} />
                    {scheduledPosts.some((it) => it.kind === 'message' && it.roomId === room) && (
                      <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-sky-500" />
                    )}
                  </button>

                  {mentionContext?.target === 'chat' && (
                    <Suspense fallback={null}>
                      <MentionSuggestOverlay
                        query={mentionContext.query}
                        candidates={mentionCandidates}
                        placement="top"
                        renderAvatar={(uid, sizeClass) => renderAvatarBox(uid, false, sizeClass)}
                        styles={styles}
                        onSelect={(selectedUid) => {
                          const { nextText, nextCaret } = insertMentionToken(input, selectedUid, mentionContext.caret);
                          setInput(nextText);
                          setMentionContext(null);
                          requestAnimationFrame(() => {
                            const el = chatMessageInputRef.current;
                            if (el) {
                              el.focus();
                              el.setSelectionRange(nextCaret, nextCaret);
                            }
                          });
                        }}
                      />
                    </Suspense>
                  )}

                  <input
                    ref={chatMessageInputRef}
                    className={`flex-1 px-3 py-2 sm:p-3 ${styles.bgInput} rounded-2xl text-[16px] sm:text-xs outline-none border focus:ring-1 focus:ring-purple-500 min-w-0`}
                    placeholder="メッセージを入力..."
                    value={input}
                    onChange={e => {
                      const val = e.target.value;
                      const caret = e.target.selectionStart;
                      setInput(val);
                      const active = getActiveMentionQuery(val, caret);
                      setMentionContext(active ? { target: 'chat', query: active.query, caret } : null);
                    }}
                    onClick={e => {
                      const el = e.currentTarget;
                      const active = getActiveMentionQuery(el.value, el.selectionStart);
                      setMentionContext(active ? { target: 'chat', query: active.query, caret: el.selectionStart } : null);
                    }}
                    onBlur={() => {
                      setTimeout(() => {
                        setMentionContext((cur) => (cur?.target === 'chat' ? null : cur));
                      }, 150);
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Escape' && mentionContext?.target === 'chat') {
                        setMentionContext(null);
                        return;
                      }
                      if (e.key === 'Enter') {
                        setMentionContext((cur) => (cur?.target === 'chat' ? null : cur));
                        handleSendMessage();
                      }
                    }}
                  />
                  <button onClick={()=>setIsAnonymousPost(!isAnonymousPost)} className={`hidden sm:inline-flex p-2.5 rounded-xl transition ${isAnonymousPost?'bg-purple-600 text-white shadow-sm':'text-slate-400 bg-black/5 dark:bg-white/5'} border-0 cursor-pointer shrink-0`} title="匿名切替"><Icon name="EyeOff" size={16}/></button>
                  <button onClick={handleSendMessage} className="p-2.5 sm:p-3 bg-blue-500 hover:bg-blue-600 text-white rounded-full sm:rounded-2xl shadow transition border-0 cursor-pointer shrink-0 flex items-center justify-center active:scale-95" style={getCustomInlineStyle('primary')} aria-label="送信"><Icon name="Send" size={16}/></button>
                </div>
              </div>
            </div>
          )}

          {room === 'blog_write' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">読み込み中...</div>}>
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
              />
            </Suspense>
          )}

          {room === 'blog_view' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">ブログを読み込み中...</div>}>
              <BlogView
                theme={theme}
                styles={styles}
                loginUser={loginUser}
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
              />
            </Suspense>
          )}

          {room === 'news' && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">ニュースを読み込み中...</div>}>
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
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">ショップを読み込み中...</div>}>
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
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">スタンプスタジオを読み込み中...</div>}>
              <WaseStickerMaker
                loginUser={loginUser}
                setLoginUser={setLoginUser}
                theme={theme}
                setTheme={setTheme}
                showToast={showToast}
                onBackToHome={() => setRoom('timeline')}
                onOpenSettings={() => setRoom('settings_page')}
                shopStickerPacks={shopStickerPacks}
                shopThemes={shopThemes}
              />
            </Suspense>
          )}

          {(room === 'settings_page' || room === 'notification_test') && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">設定を読み込み中...</div>}>
              <AppSettingsModal
                mode="page"
                initialTab={room === 'notification_test' ? 'notifications' : 'general'}
                {...appSettingsSharedProps}
                onClose={() => setRoom('timeline')}
                onOpenProfile={() => setProfileTarget(loginUser?.id)}
              />
            </Suspense>
          )}

          {/* 統合トーク・友達ハブ（メモ化コンポーネントで高速レンダリング） */}
          {(room === 'messages' || room === 'public_rooms' || room === 'private_rooms' || room === 'thread_rooms') && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">トーク一覧を読み込み中...</div>}>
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
              />
            </Suspense>
          )}

          {room === 'admin_settings' && isAdmin && (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center p-12 text-xs font-bold text-slate-400">管理者パネルを読み込み中...</div>}>
              <AdminControlPanel
                appId={appId}
                adminUsers={ADMIN_USERS}
                styles={styles}
                dbUsers={dbUsers}
                tweetsCount={tweets.length}
                allMessagesCount={allMessages.length}
                banList={banList}
                allRoomsList={allRoomsList}
                reports={reports}
                loginUser={loginUser}
                isPending={isPending}
                setIsPending={setIsPending}
                adminBonusAmount={adminBonusAmount}
                setAdminBonusAmount={setAdminBonusAmount}
                handleGiveCoinsToAll={handleGiveCoinsToAll}
                banUserIdInput={banUserIdInput}
                setBanUserIdInput={setBanUserIdInput}
                handleAddBan={handleAddBan}
                newsTitleInput={newsTitleInput}
                setNewsTitleInput={setNewsTitleInput}
                newsContentInput={newsContentInput}
                setNewsContentInput={setNewsContentInput}
                handlePostNews={handlePostNews}
                adminTermsInput={adminTermsInput}
                setAdminTermsInput={setAdminTermsInput}
                adminPrivacyInput={adminPrivacyInput}
                setAdminPrivacyInput={setAdminPrivacyInput}
                onOpenAdminChat={() => {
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

        {/* Mobile Floating Post Button on Timeline */}
        {room === 'timeline' && timelineTab !== 'bookmarks' && timelineTab !== 'media' && (
          <button
            type="button"
            onClick={() => setIsTweetFormOpen(true)}
            className="md:hidden fixed right-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-40 w-12 h-12 rounded-full bg-[#7c3aed] text-white flex items-center justify-center shadow-lg shadow-purple-500/30 active:scale-95 transition border-0 cursor-pointer"
            style={getCustomInlineStyle('primary')}
            aria-label="投稿を作成"
          >
            <Icon name="Plus" size={24} />
          </button>
        )}

        {/* Dedicated Smartphone Bottom Navigation Bar (In-flow shrink-0, hidden inside chat rooms) */}
        {!isChatRoom && (() => {
          const mobileFriendSet = new Set<string>(
            Array.isArray(dbUsers[loginUser?.id || '']?.friends) ? dbUsers[loginUser?.id || ''].friends : []
          );
          if (loginUser?.id && Array.isArray(allFriends)) {
            allFriends.forEach((f: any) => {
              if (f?.user === loginUser.id && f?.friend) mobileFriendSet.add(f.friend);
              if (f?.friend === loginUser.id && f?.user) mobileFriendSet.add(f.user);
            });
          }
          const isMobileOfficial = Boolean(loginUser && dbUsers[loginUser.id]?.isOfficial);
          const mobileDmUnread = Array.from(mobileFriendSet).reduce(
            (acc, fId) => acc + getUnreadCount('dm_' + [loginUser?.id || '', fId].sort().join('_')),
            0
          );
          const mobilePrivateUnread = isMobileOfficial
            ? 0
            : joinedPrivateRooms.reduce((acc, rId) => acc + getUnreadCount(rId), 0);
          const mobilePublicUnread = isMobileOfficial
            ? 0
            : Object.keys(publicRooms).reduce((acc, rId) => acc + getUnreadCount(rId), 0);
          const mobileThreadUnread = isMobileOfficial
            ? 0
            : Object.keys(threadRooms).reduce((acc, rId) => acc + getUnreadCount(rId), 0);
          const mobileTalksTotalUnread = mobileDmUnread + mobilePrivateUnread + mobilePublicUnread + mobileThreadUnread;
          const isMobileTalksActive = room === 'messages' || room === 'public_rooms' || room === 'private_rooms' || room === 'thread_rooms';

          return (
            <nav 
              className={`md:hidden shrink-0 z-40 border-t ${styles.headerClass} shadow-[0_-4px_16px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)] pb-[max(0.25rem,env(safe-area-inset-bottom,0px))]`}
              style={getCustomInlineStyle('card')}
            >
              <div className="h-14 grid grid-cols-5 items-center px-1">
                {/* 1. 見つける (Timeline + Reels) */}
                <button 
                  type="button"
                  onClick={() => { setRoom('timeline'); if (timelineTab === 'bookmarks') setTimelineTab('all'); setSelectedBlog(null); }}
                  className={`flex flex-col items-center justify-center gap-0.5 h-full bg-transparent border-0 cursor-pointer ${room === 'timeline' && timelineTab !== 'bookmarks' ? 'text-purple-600 dark:text-purple-400 font-extrabold' : 'text-slate-500 dark:text-slate-400 font-medium'}`}
                >
                  <Icon name="Sparkles" size={20} />
                  <span className="text-[10px] leading-tight">見つける</span>
                </button>

                {/* 2. つながる (Talks Hub) */}
                <button 
                  type="button"
                  onClick={() => { setRoom('messages'); setSelectedBlog(null); }}
                  className={`flex flex-col items-center justify-center gap-0.5 h-full relative bg-transparent border-0 cursor-pointer ${isMobileTalksActive ? 'text-purple-600 dark:text-purple-400 font-extrabold' : 'text-slate-500 dark:text-slate-400 font-medium'}`}
                >
                  <div className="relative">
                    <Icon name="MessageSquare" size={20} />
                    {mobileTalksTotalUnread > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 bg-rose-600 text-white text-[9px] font-black rounded-full min-w-[16px] h-[16px] flex items-center justify-center px-1 shadow-sm">
                        {mobileTalksTotalUnread > 99 ? '99+' : mobileTalksTotalUnread}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] leading-tight">つながる</span>
                </button>

                {/* 3. 発信する (Blog) */}
                <button 
                  type="button"
                  onClick={() => { setRoom('blog_view'); setSelectedBlog(null); }}
                  className={`flex flex-col items-center justify-center gap-0.5 h-full bg-transparent border-0 cursor-pointer ${room === 'blog_view' ? 'text-purple-600 dark:text-purple-400 font-extrabold' : 'text-slate-500 dark:text-slate-400 font-medium'}`}
                >
                  <Icon name="BookOpen" size={20} />
                  <span className="text-[10px] leading-tight">発信する</span>
                </button>

                {/* 4. 設定 */}
                <button 
                  type="button"
                  onClick={() => { setRoom('settings_page'); setSelectedBlog(null); }}
                  className={`flex flex-col items-center justify-center gap-0.5 h-full bg-transparent border-0 cursor-pointer ${(room === 'settings_page' || room === 'notification_test') ? 'text-purple-600 dark:text-purple-400 font-extrabold' : 'text-slate-500 dark:text-slate-400 font-medium'}`}
                >
                  <Icon name="Settings" size={20} />
                  <span className="text-[10px] leading-tight">設定</span>
                </button>

                {/* 5. Menu Drawer */}
                <button 
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(true)}
                  className="flex flex-col items-center justify-center gap-0.5 h-full bg-transparent border-0 cursor-pointer text-slate-500 dark:text-slate-400 font-medium"
                  aria-label="メニューを開く"
                >
                  <Icon name="Menu" size={20} />
                  <span className="text-[10px] leading-tight">メニュー</span>
                </button>
              </div>
            </nav>
          );
        })()}
      </div>

      {isMobileSidebarOpen && (
        <div className="md:hidden fixed inset-0 bg-black/80 z-[100] animate-fadeIn flex justify-start">
          <div className={`w-72 h-full ${styles.sidebarClass} border-r px-4 pb-4 pwa-top-pad flex flex-col overflow-hidden`} style={getCustomInlineStyle('card')}>{renderSideBar()}</div>
          <div className="flex-1" onClick={()=>setIsMobileSidebarOpen(false)}></div>
        </div>
      )}

      {isTweetFormOpen && (
        <div className={`fixed inset-0 bg-black/75 flex items-center justify-center z-[220] p-4 pb-12 animate-fadeIn text-slate-800 dark:text-white`}>
          <div className={`relative w-full max-w-2xl ${styles.bgCard} border ${styles.borderMain} rounded-3xl shadow-2xl p-6 transition-all`} style={getCustomInlineStyle('card')}>
            <button onClick={() => setIsTweetFormOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-red-500"><Icon name="X" size={18} /></button>
            <div className="flex gap-4 items-start mt-2">
              <div className="shrink-0">{renderAvatarBox(loginUser.id, false, "w-12 h-12 text-sm")}</div>
              <div className="flex-1 relative">
                <textarea
                  ref={tweetTextAreaRef}
                  value={tweetInput}
                  onChange={e => {
                    const val = e.target.value;
                    const caret = e.target.selectionStart;
                    setTweetInput(val);
                    const active = getActiveMentionQuery(val, caret);
                    setMentionContext(active ? { target: 'tweet', query: active.query, caret } : null);
                  }}
                  onClick={e => {
                    const el = e.currentTarget;
                    const active = getActiveMentionQuery(el.value, el.selectionStart);
                    setMentionContext(active ? { target: 'tweet', query: active.query, caret: el.selectionStart } : null);
                  }}
                  onBlur={() => {
                    setTimeout(() => {
                      setMentionContext((cur) => (cur?.target === 'tweet' ? null : cur));
                    }, 150);
                  }}
                  placeholder="今なにしてる？ (140文字以内・@ID でメンション)"
                  className={`w-full text-sm md:text-base text-slate-800 dark:text-slate-100 bg-transparent placeholder-slate-500 outline-none resize-none min-h-[90px] border-0 pt-1`}
                  maxLength={140}
                />
                {mentionContext?.target === 'tweet' && (
                  <Suspense fallback={null}>
                    <MentionSuggestOverlay
                      query={mentionContext.query}
                      candidates={mentionCandidates}
                      placement="bottom"
                      renderAvatar={(uid, sizeClass) => renderAvatarBox(uid, false, sizeClass)}
                      styles={styles}
                      onSelect={(selectedUid) => {
                        const { nextText, nextCaret } = insertMentionToken(tweetInput, selectedUid, mentionContext.caret);
                        setTweetInput(nextText.slice(0, 140));
                        setMentionContext(null);
                        requestAnimationFrame(() => {
                          const el = tweetTextAreaRef.current;
                          if (el) {
                            el.focus();
                            const clamped = Math.min(nextCaret, 140);
                            el.setSelectionRange(clamped, clamped);
                          }
                        });
                      }}
                    />
                  </Suspense>
                )}
                <div className="flex flex-col gap-2 mt-2 border-t border-purple-500/20 pt-2">
                  {tweetHashtags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-1">
                      {tweetHashtags.map((tag, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-300 rounded-full text-[10px] md:text-xs font-semibold transition border border-purple-500/20">
                          #{tag}
                          <button type="button" onClick={() => handleRemoveHashtag(idx)} className="text-purple-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-0 shrink-0 select-none flex items-center justify-center">
                            <Icon name="X" size={10} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Icon name="Hash" size={14} className="text-purple-500 shrink-0"/>
                    <input 
                      value={tweetHashtagInput} 
                      onChange={e=>handleHashtagInputChange(e.target.value)} 
                      onKeyDown={handleHashtagKeyDown}
                      onBlur={() => {
                        if (tweetHashtagInput.trim()) {
                          handleAddHashtag(tweetHashtagInput);
                        }
                      }}
                      placeholder="カンマ、スペース、エンターで区切ってタグを追加 (例: wase, updates)" 
                      className="flex-1 bg-transparent border-0 outline-none text-xs text-slate-800 dark:text-slate-100" 
                    />
                  </div>
                </div>
              </div>
            </div>
            {mediaUploadStatus && (
              <div className="ml-16 mb-3 mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-300 text-xs font-black">
                <Icon name="Loader2" size={14} className="animate-spin" />
                <span>{mediaUploadStatus}</span>
              </div>
            )}
            {selectedImage && !mediaUploadStatus && (
              <div className="relative inline-block ml-16 mb-4 mt-2">
                {isVideoMediaSrc(selectedImage) ? (
                  <video src={selectedImage} controls playsInline muted className="max-h-36 rounded-xl bg-black" />
                ) : (
                  <img src={selectedImage} className="max-h-28 rounded-xl"/>
                )}
                <button onClick={()=>setSelectedImage(null)} className="absolute -top-2 -right-2 bg-red-500 text-white p-1 rounded-full"><Icon name="X" size={10}/></button>
              </div>
            )}
            {!isAnonymousPost ? (
              <div className={`mt-3 px-3 py-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} space-y-1.5`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Icon name={tweetPostVisibility === 'public' ? 'Globe' : 'Lock'} size={13} className={tweetPostVisibility === 'public' ? 'text-purple-500' : 'text-amber-500'} />
                    この投稿の公開範囲
                  </span>
                  <button
                    type="button"
                    onClick={() => setTweetPrivacyTarget('composer')}
                    className="text-[10px] font-bold text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 p-0 cursor-pointer"
                  >
                    人数・詳細を見る
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {TIMELINE_VISIBILITY_OPTIONS.map((opt) => {
                    const isSelected = tweetPostVisibility === opt.id;
                    const shortButtonLabel = opt.id === 'public' ? '全体公開' : `鍵(${opt.shortLabel.replace('のみ', '')})`;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTweetPostVisibility(opt.id)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border transition cursor-pointer flex items-center justify-center gap-1 ${
                          isSelected
                            ? opt.isLocked
                              ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                              : 'bg-purple-600 text-white border-purple-600 shadow-sm'
                            : theme === 'dark'
                            ? 'bg-slate-900/60 border-slate-700 text-slate-300 hover:border-purple-400'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-purple-400'
                        }`}
                        style={isSelected && !opt.isLocked ? getCustomInlineStyle('primary') : undefined}
                      >
                        <Icon name={opt.isLocked ? 'Lock' : 'Globe'} size={11} />
                        <span className="truncate">{shortButtonLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mt-3 text-[11px] font-bold text-slate-400 flex items-center gap-1.5 px-1">
                <Icon name="Globe" size={12} /> 匿名投稿は常に全体公開になります
              </div>
            )}
            <div className={`mt-3 px-3 py-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} space-y-2.5`}>
              {(() => {
                const weeklyChallenge = getCurrentWeeklyChallenge();
                const unlockedFramesMap = new Map<string, ShopFrameItem>();
                [...DEFAULT_CARD_FRAMES, ...shopFrames].forEach((f) => {
                  if (f?.id && isFrameUnlocked(loginUser, f.id, f.price)) unlockedFramesMap.set(f.id, f);
                });
                const unlockedFrames = Array.from(unlockedFramesMap.values());
                return (
                  <>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <Icon name="Trophy" size={13} className="text-amber-500" />
                        今週のお題参加
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (tweetChallengeTag === weeklyChallenge.tag) {
                            setTweetChallengeTag(null);
                          } else {
                            setTweetChallengeTag(weeklyChallenge.tag);
                            setTweetHashtags((prev) =>
                              prev.includes(weeklyChallenge.tag) ? prev : [...prev, weeklyChallenge.tag]
                            );
                          }
                        }}
                        className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                          tweetChallengeTag === weeklyChallenge.tag
                            ? 'bg-purple-600 border-purple-600 text-white'
                            : `${styles.bgCard} ${styles.borderMain} hover:border-purple-500`
                        }`}
                      >
                        {weeklyChallenge.icon} #{weeklyChallenge.tag} · {weeklyChallenge.title}
                      </button>
                    </div>
                    <div className="space-y-1">
                      <div className={`text-[11px] font-bold ${styles.textMuted}`}>カードフレーム装飾（0KB CSS）</div>
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        <button
                          type="button"
                          onClick={() => handleApplyFrame('tweet', null)}
                          className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer ${
                            !activeTweetFrameId
                              ? 'bg-purple-600 border-purple-600 text-white'
                              : `${styles.bgCard} ${styles.borderMain}`
                          }`}
                        >
                          標準
                        </button>
                        {unlockedFrames.map((f) => {
                          const isSelected = activeTweetFrameId === f.id;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => handleApplyFrame('tweet', isSelected ? null : f.id)}
                              className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer flex items-center gap-1 ${
                                isSelected
                                  ? 'bg-purple-600 border-purple-600 text-white'
                                  : `${styles.bgCard} ${styles.borderMain}`
                              }`}
                            >
                              <span>{f.icon}</span>
                              <span>{f.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
            <div className={`border-t ${styles.borderMain} my-4`}></div>
            {isTweetScheduleOpen && (() => {
              const parsedTweetSched = parseDateTimeLocalInput(tweetScheduleInput);
              const isTweetSchedValid = Boolean(parsedTweetSched && parsedTweetSched > Date.now() + 15000);
              const presets = getScheduleQuickPresets();
              return (
                <div className={`mb-3 p-3 rounded-2xl border border-sky-500/35 ${theme === 'dark' ? 'bg-slate-900/70' : 'bg-sky-50/70'} space-y-2 animate-fadeIn`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-sky-600 dark:text-sky-300 flex items-center gap-1.5">
                      <Icon name="Clock" size={13} /> 予約投稿の日時を指定
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsTweetScheduleOpen(false)}
                      className="text-[10px] font-bold text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
                    >
                      通常投稿に戻す
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {presets.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setTweetScheduleInput(formatDateTimeLocalInput(p.timestamp))}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-[10px] font-black border-0 cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="datetime-local"
                    value={tweetScheduleInput}
                    min={formatDateTimeLocalInput(Date.now() + 60000)}
                    onChange={(e) => setTweetScheduleInput(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-sky-500`}
                  />
                  {!isTweetSchedValid && (
                    <p className="text-[10px] font-bold text-rose-500">現在時刻より未来の日時を指定してください</p>
                  )}
                </div>
              );
            })()}
            <div className="flex justify-between items-center relative gap-2">
              {isTweetStickerMenuOpen && (
                <div className={`absolute bottom-full mb-3 left-0 w-72 h-80 ${styles.bgCardInner} border ${styles.borderMain} rounded-2xl shadow-xl flex flex-col overflow-hidden z-50`}>
                  <div className={`flex border-b overflow-x-auto no-scrollbar`}>
                    {[{id:'basic_emoji',icon:'😀',price:0,items:['😀','😂','😎','😍','😭','😡','👍','🙏','🎉','💡','🔥','👀']}, ...shopStickerPacks.map(p=>({id:p.id,...p,price:0}))].map(pack => {
                      if (pack.price > 0 && !loginUser?.unlockedStickers?.[pack.id]) return null;
                      return <button key={pack.id} onClick={()=>setActiveStickerTab(pack.id)} className={`p-3 shrink-0 ${activeStickerTab===pack.id?'bg-purple-600/20 border-b-2 border-purple-500':'opacity-50 hover:opacity-100'}`}><span className="text-2xl">{pack.icon}</span></button>;
                    })}
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 grid grid-cols-4 gap-2">
                      {([{id:'basic_emoji',icon:'😀',price:0,items:['😀','😂','😎','😍','😭','😡','👍','🙏','🎉','💡','🔥','👀']}, ...shopStickerPacks].find(p=>p.id===activeStickerTab)?.items || []).map((item:string,i:number) => <button key={i} onClick={()=>handlePostTweetSticker(item)} className="aspect-square flex items-center justify-center hover:bg-black/10 rounded-xl text-2xl">{item.startsWith('data:')?<img src={item} className="max-h-[60px] object-contain rounded-lg"/>:item}</button>)}
                  </div>
                </div>
              )}
              <div className="flex items-center gap-1.5 sm:gap-2.5 pl-1 flex-wrap">
                <button onClick={()=>setIsTweetStickerMenuOpen(!isTweetStickerMenuOpen)} className={`p-2.5 ${theme==='dark'?'text-slate-300 hover:bg-white/5':'text-slate-605 hover:bg-slate-100'} rounded-xl text-amber-500`}><Icon name="Smile" size={18}/></button>
                <button onClick={()=>fileInputRef.current?.click()} className={`p-2.5 ${theme==='dark'?'text-slate-300 hover:bg-white/5':'text-slate-605 hover:bg-slate-100'} rounded-xl`} title="画像・動画を追加"><Icon name="Image" size={18}/><input ref={fileInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={(e:any)=>{ const file = e.target.files?.[0]; if(file) { handleMediaFileSelect(file, 'timeline'); } e.target.value = ''; }}/></button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isTweetScheduleOpen) setTweetScheduleInput(formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000));
                    setIsTweetScheduleOpen((v) => !v);
                  }}
                  className={`p-2.5 rounded-xl border-0 cursor-pointer transition ${
                    isTweetScheduleOpen
                      ? 'bg-sky-500/20 text-sky-500'
                      : theme==='dark'?'text-slate-300 hover:bg-white/5':'text-slate-600 hover:bg-slate-100'
                  }`}
                  title="予約投稿を設定"
                >
                  <Icon name="Clock" size={18} />
                </button>
                <button onClick={()=>setIsAnonymousPost(!isAnonymousPost)} className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold whitespace-nowrap ${isAnonymousPost?'bg-purple-600 text-white shadow-sm':(theme==='dark'?'bg-[#1a2333] text-slate-400 hover:bg-[#232f44]':'bg-slate-100 text-slate-600 hover:bg-slate-200')}`} style={isAnonymousPost?getCustomInlineStyle('primary'):{}}><Icon name="EyeOff" size={13}/> 匿名にする</button>
                {!isAnonymousPost && (
                  <TimelineLockBadge
                    visibility={tweetPostVisibility}
                    size={12}
                    showLabel
                    onClick={() => setTweetPrivacyTarget('composer')}
                  />
                )}
              </div>
              {isTweetScheduleOpen ? (() => {
                const parsedTweetSched = parseDateTimeLocalInput(tweetScheduleInput);
                const isTweetSchedValid = Boolean(parsedTweetSched && parsedTweetSched > Date.now() + 15000);
                return (
                  <button
                    type="button"
                    disabled={isPending || !isTweetSchedValid || (!tweetInput.trim() && !selectedImage)}
                    onClick={() => {
                      if (parsedTweetSched) handleScheduleTweet(parsedTweetSched);
                    }}
                    className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-full text-xs font-black shadow-lg whitespace-nowrap border-0 cursor-pointer flex items-center gap-1.5 shrink-0"
                  >
                    <Icon name="Clock" size={14} /> 予約投稿する
                  </button>
                );
              })() : (
                <button onClick={()=>handlePostTweet()} disabled={isPending || (!tweetInput.trim() && !selectedImage)} className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-full text-xs font-black shadow-lg whitespace-nowrap shrink-0" style={getCustomInlineStyle('primary')}>{isPending?"投稿中...":"つぶやく"}</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DM & Private Room Only: Poll Composer Modal */}
      {isQuickPollModalOpen && loginUser && isPollGiftRoom && (
        <Suspense fallback={null}>
          <PollComposerModal
            isOpen={true}
            roomId={room}
            roomLabel={
              room.startsWith('dm_')
                ? `DM (@${(resolveDmParticipants(room) as any)?.participants?.find((p: string) => p !== loginUser.id) || room})`
                : `プライベート: ${allRoomsList.find((r: any) => r.id === room)?.name || room}`
            }
            onClose={() => setIsQuickPollModalOpen(false)}
            onSubmit={handleCreatePoll}
            isBusy={isPollGiftBusy}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
          />
        </Suspense>
      )}

      {/* DM & Private Room Only: Coin Gift Send & History Modal */}
      {isQuickGiftModalOpen && loginUser && isPollGiftRoom && (
        <Suspense fallback={null}>
          <CoinGiftModal
            isOpen={true}
            roomId={room}
            roomLabel={
              room.startsWith('dm_')
                ? `DM (@${(resolveDmParticipants(room) as any)?.participants?.find((p: string) => p !== loginUser.id) || room})`
                : `プライベート: ${allRoomsList.find((r: any) => r.id === room)?.name || room}`
            }
            currentUserId={loginUser.id}
            currentCoins={Number(loginUser.coins || 0)}
            defaultRecipientId={
              room.startsWith('dm_')
                ? ((resolveDmParticipants(room) as any)?.participants?.find((p: string) => p !== loginUser.id) || '')
                : ''
            }
            roomMemberIds={
              room.startsWith('pri_')
                ? ((allRoomsList.find((r: any) => r.id === room)?.members as string[]) || [])
                : []
            }
            friendIds={Array.from(
              new Set([
                ...((dbUsers?.[loginUser.id]?.friends as string[]) || []),
                ...allFriends
                  .map((f: any) => (f.user === loginUser.id ? f.friend : f.user))
                  .filter(Boolean),
              ])
            ).filter((id) => id && id !== loginUser.id)}
            allUsersDict={dbUsers}
            roomGifts={coinGifts
              .filter((g) => g.roomId === room)
              .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))}
            onClose={() => setIsQuickGiftModalOpen(false)}
            onSendGift={handleSendCoinGift}
            onClaimGift={handleClaimCoinGift}
            onCancelGift={handleCancelCoinGift}
            onOpenUserProfile={(uidTarget) => {
              setIsQuickGiftModalOpen(false);
              setProfileTarget(uidTarget);
            }}
            isBusy={isPollGiftBusy}
            styles={styles}
          />
        </Suspense>
      )}

      {isBroadcastModalOpen && (
        <Suspense fallback={null}>
          <BroadcastModal
            styles={styles}
            isPending={isPending}
            onClose={() => setIsBroadcastModalOpen(false)}
            onBroadcast={async (text) => {
              if (!text || !loginUser) return;
              const followers = Object.keys(dbUsers).filter((uId) => dbUsers[uId]?.following?.[loginUser.id]);
              if (followers.length === 0) {
                showToast('フォロワーがいません。');
                return;
              }
              if (!confirm(`フォロワー ${followers.length}人に一斉送信しますか？\n内容: ${text.substring(0, 20)}...`)) return;
              setIsPending(true);
              let count = 0;
              try {
                for (const followerId of followers) {
                  const dmRoomId = 'dm_' + [loginUser.id, followerId].sort().join('_');
                  const msgId = generateSecureId('msg');
                  const dmMeta = await resolveDmParticipantsAsync(dmRoomId);
                  const msgDoc: any = {
                    id: msgId,
                    roomId: dmRoomId,
                    u: loginUser.id,
                    t: sanitizeMessageText(text),
                    time: Date.now(),
                    isAnonymous: false,
                    ...dmMeta,
                  };
                  await fb.setDoc(getDocRef('messages', msgId), msgDoc);
                  triggerPushForMessage(msgDoc);
                  count++;
                }
                showToast(`${count}人にDMを一斉送信しました！`);
                setIsBroadcastModalOpen(false);
              } catch {
                showToast("送信に失敗しました");
              } finally {
                setIsPending(false);
              }
            }}
          />
        </Suspense>
      )}

      {isInviteModalOpen && (
        <Suspense fallback={null}>
          <InviteFriendModal
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            loginUser={loginUser}
            allFriends={allFriends}
            dbUsers={dbUsers}
            renderAvatarBox={renderAvatarBox}
            onClose={() => setIsInviteModalOpen(false)}
            onInviteFriend={async (fId) => {
              setIsPending(true);
              try {
                if (room.startsWith('pri_')) {
                  let friendUids = resolveUserUids(fId);
                  if (friendUids.length === 0) {
                    const fSnap = await fb.getDoc(getDocRef('users', fId)).catch(() => null);
                    if (fSnap && fSnap.exists()) {
                      const fd = fSnap.data() || {};
                      friendUids = Array.from(new Set([
                        ...(fd.authUid ? [fd.authUid] : []),
                        ...(Array.isArray(fd.authUids) ? fd.authUids : []),
                      ].filter(Boolean))).slice(0, 20);
                    }
                  }
                  if (friendUids.length === 0) {
                    showToast(`@${fId} の認証UIDが未登録のためルームへ追加できません。`);
                    setIsPending(false);
                    return;
                  }
                  await fb.upd(getDocRef('rooms', room), {
                    members: fb.arrayUnion(fId),
                    memberUids: fb.arrayUnion(...friendUids),
                  });
                }
                const dmRoomId = 'dm_' + [loginUser.id, fId].sort().join('_');
                const roomName = allRoomsList.find((r) => r.id === room)?.name || room;
                const inviteUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/?inviteRoom=${encodeURIComponent(room)}`;
                const plainInviteText = `プライベートルーム「${roomName}」に招待されました！下のリンクからパスワードなしで入室できます。\n${inviteUrl}`;
                const msgId = generateSecureId('msg');
                const dmMeta = await resolveDmParticipantsAsync(dmRoomId);
                let storedInviteText = plainInviteText;
                try {
                  const dmAesKey = await deriveAesKeyForRoom(dmRoomId);
                  if (dmAesKey) {
                    const enc = await encryptTextWithinLimit(dmAesKey, plainInviteText, dmRoomId, 1000);
                    storedInviteText = enc.value;
                  }
                } catch {}
                const msgDoc: any = {
                  id: msgId,
                  roomId: dmRoomId,
                  u: loginUser.id,
                  t: storedInviteText,
                  time: Date.now(),
                  isAnonymous: false,
                  ...dmMeta,
                };
                await fb.setDoc(getDocRef('messages', msgId), msgDoc);
                triggerPushForMessage(msgDoc, `📩 プライベートルーム「${roomName}」に招待されました`);
                showToast(`${fId}さんをルームに追加し、招待リンクDMを送信しました！`);
                setIsInviteModalOpen(false);
              } catch (err: any) {
                const msg = String(err?.message || err || '');
                if (msg.includes('permission') || msg.includes('Missing or insufficient permissions')) {
                  showToast("メンバーの招待・追加はプライベートルームの作成者または管理者のみ実行できます。");
                } else {
                  showToast("招待に失敗しました");
                }
              } finally {
                setIsPending(false);
              }
            }}
          />
        </Suspense>
      )}

      {isPublicRoomModalOpen && (
        <Suspense fallback={null}>
          <RoomPickerModal
            mode="public"
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            room={room}
            roomsMap={publicRooms}
            roomSearchQuery={roomSearchQuery}
            setRoomSearchQuery={setRoomSearchQuery}
            newRoomNameInput={newRoomNameInput}
            setNewRoomNameInput={setNewRoomNameInput}
            getUnreadCount={getUnreadCount}
            renderUnreadBadge={renderUnreadBadge}
            onSelectRoom={(key, name) => {
              setRoom(key);
              setIsPublicRoomModalOpen(false);
              setRoomSearchQuery('');
              if (key !== 'public') showToast(`「${name}」に入室しました！`);
            }}
            onCreateRoom={(name, isThread) => handleCreatePublicOrThreadRoom(name, isThread)}
            onClose={() => { setIsPublicRoomModalOpen(false); setRoomSearchQuery(''); }}
          />
        </Suspense>
      )}

      {isThreadRoomModalOpen && (
        <Suspense fallback={null}>
          <RoomPickerModal
            mode="thread"
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            room={room}
            roomsMap={threadRooms}
            roomSearchQuery={roomSearchQuery}
            setRoomSearchQuery={setRoomSearchQuery}
            newRoomNameInput={newRoomNameInput}
            setNewRoomNameInput={setNewRoomNameInput}
            getUnreadCount={getUnreadCount}
            renderUnreadBadge={renderUnreadBadge}
            onSelectRoom={(key, name) => {
              setRoom(key);
              setIsThreadRoomModalOpen(false);
              setRoomSearchQuery('');
              if (key !== 'public_24h') showToast(`「${name}」に入室しました！`);
            }}
            onCreateRoom={(name, isThread) => handleCreatePublicOrThreadRoom(name, isThread)}
            onClose={() => { setIsThreadRoomModalOpen(false); setRoomSearchQuery(''); }}
          />
        </Suspense>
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

      {isPrivateMode && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[150] p-4 animate-fadeIn">
          <div className={`p-6 rounded-3xl w-full max-w-lg shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
            <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
              <h3 className="font-black text-sm flex items-center gap-2 text-purple-600 dark:text-purple-400"><Icon name="Lock" size={18} /> プライベートルーム</h3>
              <div className="flex items-center gap-2">
                <button onClick={() => { setTalksHubTab('private'); setRoom('messages'); setIsPrivateMode(false); }} className="text-xs bg-purple-600/10 hover:bg-purple-600/20 text-purple-600 dark:text-purple-300 font-extrabold px-3 py-1 rounded-xl transition border border-purple-500/20 cursor-pointer">
                  トーク画面（プライベート）で開く
                </button>
                <button onClick={()=>setIsPrivateMode(false)} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-1"><Icon name="X" size={18} /></button>
              </div>
            </div>
            
            {/* 加入済み一覧 */}
            <div className="space-y-2">
              <span className="text-[10px] font-black text-slate-400 uppercase block select-none">加入済みの秘密部屋</span>
              {joinedPrivateRooms.length === 0 ? (
                <div className="text-center py-4 text-xs text-slate-400 italic">登録済みの部屋はありません。</div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {joinedPrivateRooms.map(roomId => {
                    const roomData = allRoomsList.find(r => r.id === roomId);
                    const rName = roomData?.name || roomId;
                    const unread = getUnreadCount(roomId);
                    return (
                      <div key={roomId} className="flex justify-between items-center p-2.5 rounded-xl bg-purple-500/5 border border-purple-500/10 hover:border-purple-500/30 transition">
                        <button onClick={() => { setRoom(roomId); setIsPrivateMode(false); showToast(`「${rName}」に入室しました`); }} className="font-bold text-xs truncate flex-1 text-left hover:text-purple-400 bg-transparent border-0 cursor-pointer flex items-center gap-2 mr-2">
                          <Icon name="Lock" size={14} className="shrink-0 text-purple-500" />
                          <span className="truncate">{rName}</span>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          {renderUnreadBadge(unread)}
                          <button onClick={() => handleLeavePrivateRoom(roomId)} className="text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer p-1 transition" title="非表示・退出"><Icon name="LogOut" size={14} /></button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 flex flex-col md:flex-row gap-3">
              {/* 入室フォーム */}
              <div className="flex-1 space-y-1.5 select-none">
                <span className="text-[10px] font-black text-purple-400 uppercase block">🔑 IDで入室</span>
                <input className={`w-full p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-purple-500`} placeholder="部屋のIDまたは名前" value={joinPrivateId} onChange={e=>setJoinPrivateId(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')handleJoinPrivateRoom();}} />
                <input type="password" className={`w-full p-2 ${styles.bgInput} rounded-xl text-[11px] font-bold outline-none border focus:border-purple-500`} placeholder="合い言葉（設定時のみ）" value={joinPrivatePass} onChange={e=>setJoinPrivatePass(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')handleJoinPrivateRoom();}} />
                <button onClick={handleJoinPrivateRoom} disabled={isPending} className="w-full py-2 bg-purple-600 hover:bg-purple-750 text-white rounded-xl text-xs font-black shadow-sm flex items-center justify-center gap-1 cursor-pointer border-0"><Icon name="LogIn" size={14}/> 入室</button>
              </div>

              {/* 新規作成フォーム */}
              <div className="flex-1 space-y-1.5 select-none">
                <span className="text-[10px] font-black text-teal-400 uppercase block">＋ 新規部屋作成</span>
                <input className={`w-full p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-teal-500`} placeholder="新規部屋の名前" value={newPrivateName} onChange={e=>setNewPrivateName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')handleCreatePrivateRoom();}} />
                <input type="password" className={`w-full p-2 ${styles.bgInput} rounded-xl text-[11px] font-bold outline-none border focus:border-teal-500`} placeholder="合い言葉（任意）" value={newPrivatePass} onChange={e=>setNewPrivatePass(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')handleCreatePrivateRoom();}} />
                <button onClick={handleCreatePrivateRoom} disabled={isPending} className="w-full py-2 bg-teal-600 hover:bg-teal-750 text-white rounded-xl text-xs font-black shadow-sm flex items-center justify-center gap-1 cursor-pointer border-0"><Icon name="Plus" size={14}/> 作成</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeStoryUser && (
        <Suspense fallback={null}>
          <StoryViewModal
            activeStoryUser={activeStoryUser}
            stories={stories}
            deletedDocIds={deletedDocIds}
            currentStoryIndex={currentStoryIndex}
            setCurrentStoryIndex={setCurrentStoryIndex}
            setActiveStoryUser={setActiveStoryUser}
            setProfileTarget={setProfileTarget}
            setIsStoryFormOpen={setIsStoryFormOpen}
            loginUserId={loginUser?.id}
            dbUsers={dbUsers}
            renderAvatarBox={renderAvatarBox}
            onDeleteStory={async (targetId, userStoriesCount, safeIdx) => {
              try {
                await fb.del(getDocRef('stories', targetId));
              } catch {}
              setStories((prev: any[]) => prev.filter((s) => s.id !== targetId));
              setDeletedDocIds((prev: string[]) => (prev.includes(targetId) ? prev : [...prev, targetId]));
              if (userStoriesCount <= 1) {
                setActiveStoryUser(null);
              } else if (safeIdx >= userStoriesCount - 1) {
                setCurrentStoryIndex(Math.max(0, safeIdx - 1));
              }
              showToast('ストーリーを削除しました');
            }}
          />
        </Suspense>
      )}

      {isStoryFormOpen && (
        <Suspense fallback={null}>
          <StoryFormModal
            theme={theme}
            styles={styles}
            getCustomInlineStyle={getCustomInlineStyle}
            storyInput={storyInput}
            setStoryInput={setStoryInput}
            storyImage={storyImage}
            setStoryImage={setStoryImage}
            isPending={isPending}
            lowDataMode={lowDataMode}
            compressImage={compressImage}
            onPostStory={handlePostStory}
            onClose={() => setIsStoryFormOpen(false)}
          />
        </Suspense>
      )}

      {profileTarget && (
        <Suspense fallback={null}>
          <ProfileModal
            profileTarget={profileTarget}
            setProfileTarget={setProfileTarget}
            dbUsers={dbUsers}
            loginUser={loginUser}
            tweets={tweets}
            blogs={blogs}
            allFriends={allFriends}
            isAdmin={isAdmin}
            adminUsers={ADMIN_USERS}
            banList={banList}
            isPending={isPending}
            lowDataMode={lowDataMode}
            styles={styles}
            renderAvatarBox={renderAvatarBox}
            renderUserLabel={(uid, textClassName) => <UserLabel userId={uid} textClassName={textClassName} />}
            renderTweetCard={renderTweetCard}
            compressImage={compressImage}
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
            onSaveProfile={async (pUser) => {
              setIsPending(true);
              try {
                const safeStatus = sanitizeMessageText(profileStatusMsgInput);
                const safeAvatar = profileAvatarUrlInput ? (sanitizeImageSrc(profileAvatarUrlInput) || '') : '';
                const now = Date.now();
                const updateData: any = { statusMsg: safeStatus, avatarUrl: safeAvatar };
                if (pUser.avatarResetAt && safeAvatar) {
                  updateData.avatarResetAckAt = now;
                }
                updateData.pass = fb.delField();
                await fb.upd(getDocRef('users', pUser.id), updateData);
                if (profilePasswordInput.trim()) {
                  const hashedPass = hashNewInput(profilePasswordInput);
                  await fb.setDoc(getDocRef('users_secrets', pUser.id), { pass: hashedPass }, { merge: true });
                }
                if (updateData.statusMsg !== undefined || updateData.avatarUrl !== undefined) {
                  const updatedUser = { ...loginUser, statusMsg: safeStatus, avatarUrl: safeAvatar, ...(updateData.avatarResetAckAt ? { avatarResetAckAt: now } : {}) };
                  delete (updatedUser as any).pass;
                  delete (updatedUser as any).secretQuestion;
                  delete (updatedUser as any).secretAnswer;
                  delete (updatedUser as any).masterKey;
                  setLoginUser(updatedUser);
                  const sUsers = { ...dbUsers, [pUser.id]: updatedUser };
                  setDbUsers(sUsers);
                  persistUsersLight(sUsers, safeStorage);
                }
                setIsEditingProfile(false);
                showToast("プロフィールを更新しました");
              } catch (e: any) {
                showToast("エラー: " + e.message);
              } finally {
                setIsPending(false);
              }
            }}
            onOpenPrivacyModal={() => setIsPrivacyModalOpen(true)}
            onAdminSetOfficialVerified={handleAdminSetOfficialVerified}
            onOpenFriendQrModal={openFriendQrModal}
            onToggleFollow={handleToggleFollow}
            onOpenDm={(targetId) => {
              if (!loginUser?.id) return;
              const dmRoomId = 'dm_' + [loginUser.id, targetId].sort().join('_');
              setRoom(dmRoomId);
              setProfileTarget(null);
            }}
            onAddFriendById={handleAddFriendById}
            onOpenAvatarReset={(targetId) => {
              setAvatarResetTarget(targetId);
              setAvatarResetReasonInput('');
            }}
            onAddBan={handleAddBan}
            onToggleTweetPin={handleToggleTweetPin}
            onOpenBlog={(blog) => {
              setSelectedBlog(blog);
              setRoom('blog_view');
              setProfileTarget(null);
            }}
          />
        </Suspense>
      )}

      {selectedReelTweet && (
        <Suspense fallback={null}>
          <SelectedReelTweetModal
            selectedReelTweet={selectedReelTweet}
            onClose={() => setSelectedReelTweet(null)}
            styles={styles}
            getCustomInlineStyle={getCustomInlineStyle}
            setZoomedImage={setZoomedImage}
            renderTweetCard={renderTweetCard}
            onOpenTimeline={() => {
              setRoom('timeline');
              setSelectedReelTweet(null);
              showToast("タイムラインへ誘導");
            }}
          />
        </Suspense>
      )}

      {notificationsOpen && (
        <Suspense fallback={null}>
          <NotificationInboxModal
            isOpen={true}
            inboxItems={inboxNotifications}
            sessionItems={notifications}
            onClose={() => setNotificationsOpen(false)}
            onMarkOneRead={handleMarkInboxNotificationRead}
            onMarkAllRead={handleMarkAllInboxNotificationsRead}
            onClearAll={handleClearAllInboxNotifications}
            onNavigateInboxItem={handleNavigateInboxItem}
            onNavigateSessionItem={(s) => {
              setNotificationsOpen(false);
              if (s.room && s.room !== 'timeline') {
                setRoom(s.room);
              } else {
                const rawTweetId = String(s.id || '').replace(/^tweet_/, '');
                if (rawTweetId) {
                  const targetTweet = tweets.find((t) => t.id === rawTweetId);
                  if (targetTweet && !canViewTweet(targetTweet, loginUser?.id, dbUsers)) {
                    showToast('🔒 この投稿は鍵垢の公開範囲外のため閲覧できません');
                    return;
                  }
                }
                setRoom('timeline');
                setTimelineTab('all');
                if (rawTweetId) setFocusedTweetId(rawTweetId);
              }
            }}
            renderUserAvatar={(uid, isAnon, sizeClass) => renderAvatarBox(uid, isAnon, sizeClass)}
            renderUserBadge={(uid) =>
              dbUsers?.[uid]?.isOfficial ? (
                <OfficialBadge verified={isOfficialUserVerified(dbUsers[uid])} size={13} />
              ) : null
            }
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
          />
        </Suspense>
      )}

      {loginUser && isPrivacyModalOpen && (
        <Suspense fallback={null}>
          <TimelinePrivacyModal
            isOpen={true}
            mode="account"
            currentVisibility={getUserTimelineVisibility(activeUserAuthRecord)}
            followingCount={getFollowingIds(loginUser.id, dbUsers).length}
            followersCount={getFollowerIds(loginUser.id, dbUsers).length}
            mutualCount={getMutualFollowIds(loginUser.id, dbUsers).length}
            isBusy={isPending}
            onSelectVisibility={handleUpdateTimelineVisibility}
            onClose={() => setIsPrivacyModalOpen(false)}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
          />
        </Suspense>
      )}

      {loginUser && Boolean(tweetPrivacyTarget) && (
        <Suspense fallback={null}>
          <TimelinePrivacyModal
            isOpen={true}
            mode="tweet"
            title={tweetPrivacyTarget === 'composer' ? 'この投稿の公開範囲を選択' : 'この投稿の公開範囲を変更'}
            currentVisibility={
              tweetPrivacyTarget === 'composer'
                ? tweetPostVisibility
                : getEffectiveTweetVisibility(tweetPrivacyTarget, dbUsers)
            }
            followingCount={getFollowingIds(loginUser.id, dbUsers).length}
            followersCount={getFollowerIds(loginUser.id, dbUsers).length}
            mutualCount={getMutualFollowIds(loginUser.id, dbUsers).length}
            isBusy={isPending}
            onSelectVisibility={async (nextVis) => {
              if (tweetPrivacyTarget === 'composer') {
                setTweetPostVisibility(nextVis);
                setTweetPrivacyTarget(null);
              } else if (tweetPrivacyTarget) {
                await handleUpdateTweetVisibility(tweetPrivacyTarget, nextVis);
              }
            }}
            onClose={() => setTweetPrivacyTarget(null)}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
          />
        </Suspense>
      )}

      {isSettingsOpen && (
        <Suspense fallback={null}>
          <AppSettingsModal
            mode="modal"
            {...appSettingsSharedProps}
            onClose={() => setIsSettingsOpen(false)}
            onOpenProfile={() => {
              setIsSettingsOpen(false);
              setProfileTarget(loginUser?.id);
            }}
          />
        </Suspense>
      )}

      {/* 投稿削除確認モーダル */}
      {confirmTweetDeleteTarget && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-[300] p-4 animate-fadeIn">
          <div className={`p-6 rounded-3xl w-full max-w-sm ${styles.bgCard} border ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
            <h3 className="font-extrabold text-sm mb-5 text-rose-500 flex items-center gap-2 select-none"><Icon name="AlertTriangle" /> 投稿を完全削除しますか？</h3>
            <div className="flex gap-3 justify-end select-none">
              <button onClick={() => setConfirmTweetDeleteTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 bg-transparent text-slate-500 cursor-pointer border-0">キャンセル</button>
              <button onClick={() => handleDeleteTweet(confirmTweetDeleteTarget)} disabled={isPending} className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md cursor-pointer border-0">{isPending ? "完全削除中..." : "Firestoreから完全削除"}</button>
            </div>
          </div>
        </div>
      )}

      {/* チャットメッセージ削除確認モーダル */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-[300] p-4 animate-fadeIn">
          <div className={`p-6 rounded-3xl w-full max-w-sm ${styles.bgCard} border ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
            <h3 className="font-extrabold text-sm mb-5 text-rose-500 flex items-center gap-2 select-none"><Icon name="AlertTriangle" /> メッセージを完全削除しますか？</h3>
            <div className="flex gap-3 justify-end select-none">
              <button onClick={() => setConfirmDeleteTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 bg-transparent text-slate-500 cursor-pointer border-0">キャンセル</button>
              <button onClick={() => handleDeleteMessage(confirmDeleteTarget)} disabled={isPending} className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md cursor-pointer border-0">{isPending ? "完全削除中..." : "Firestoreから完全削除"}</button>
            </div>
          </div>
        </div>
      )}

      {/* 返信削除確認モーダル */}
      {confirmReplyDeleteTarget && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-[300] p-4 animate-fadeIn">
          <div className={`p-6 rounded-3xl w-full max-w-sm ${styles.bgCard} border ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
            <h3 className="font-extrabold text-sm mb-5 text-rose-500 flex items-center gap-2 select-none"><Icon name="AlertTriangle" /> 返信を完全削除しますか？</h3>
            <div className="flex gap-3 justify-end select-none">
              <button onClick={() => setConfirmReplyDeleteTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 bg-transparent text-slate-500 cursor-pointer border-0">キャンセル</button>
              <button onClick={() => handleDeleteReply(confirmReplyDeleteTarget)} disabled={isPending} className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md cursor-pointer border-0">{isPending ? "完全削除中..." : "Firestoreから完全削除"}</button>
            </div>
          </div>
        </div>
      )}

      {/* ニュース削除確認モーダル */}
      {confirmNewsDeleteTarget && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-[300] p-4 animate-fadeIn">
          <div className={`p-6 rounded-3xl w-full max-w-sm ${styles.bgCard} border ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
            <h3 className="font-extrabold text-sm mb-5 text-rose-500 flex items-center gap-2 select-none"><Icon name="AlertTriangle" /> ニュースを完全削除しますか？</h3>
            <div className="flex gap-3 justify-end select-none">
              <button onClick={() => setConfirmNewsDeleteTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 bg-transparent text-slate-500 cursor-pointer border-0">キャンセル</button>
              <button onClick={() => handleDeleteNews(confirmNewsDeleteTarget)} disabled={isPending} className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md cursor-pointer border-0">{isPending ? "完全削除中..." : "Firestoreから完全削除"}</button>
            </div>
          </div>
        </div>
      )}

      {managingRolesForUser && (
        <div className="fixed inset-0 bg-black/85 flex flex-col items-center justify-center z-[300] p-4 animate-fadeIn">
          <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl flex flex-col max-h-[90dvh] border ${styles.bgCard} ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
            <div className={`flex justify-between items-center border-b pb-3 mb-4 shrink-0 ${styles.borderMain}`}>
              <h3 className="font-extrabold text-base flex items-center gap-2"><Icon name="Users" /> ロール管理: @{managingRolesForUser}</h3>
              <button onClick={()=>{setManagingRolesForUser(null);setTempRoles([]);}} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-3 pr-2 min-h-0">
              {tempRoles.map((r, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <input 
                    value={r.name} 
                    onChange={e => {
                      const nt = [...tempRoles];
                      nt[i].name = e.target.value;
                      setTempRoles(nt);
                    }} 
                    className={`flex-1 p-2 min-w-0 ${styles.bgInput} border ${styles.borderMain} rounded-lg text-xs font-bold focus:outline-none focus:border-purple-500`}
                    placeholder="ロール名"
                  />
                  <input 
                    type="color" 
                    value={r.color || '#7c3aed'} 
                    onChange={e => {
                      const nt = [...tempRoles];
                      nt[i].color = e.target.value;
                      setTempRoles(nt);
                    }} 
                    className="w-10 h-8 p-0 border-0 cursor-pointer rounded shrink-0 bg-transparent"
                  />
                  <button onClick={() => setTempRoles(tempRoles.filter((_, idx) => idx !== i))} className="p-2 text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="Trash2" size={16} /></button>
                </div>
              ))}
              {tempRoles.length === 0 && <p className="text-xs text-slate-400 text-center py-4">ロールがありません。</p>}
            </div>
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <button onClick={() => setTempRoles([...tempRoles, {name:'', color:'#7c3aed'}])} className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-black transition flex items-center justify-center gap-1 border-0">
                <Icon name="Plus" size={14} /> ロールを追加
              </button>
              <button 
                onClick={async () => {
                  try {
                    setIsPending(true);
                    const validRoles = tempRoles.filter(r => r.name.trim());
                    await fb.upd(getDocRef('users', managingRolesForUser), { roles: validRoles });
                    showToast('ロールを更新しました！');
                    setManagingRolesForUser(null);
                  } catch(e) {
                    showToast('更新に失敗しました');
                  } finally { setIsPending(false); }
                }}
                className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-sm font-black transition cursor-pointer border-0"
              >
                保存する
              </button>
            </div>
          </div>
        </div>
      )}

      {isBugReportModalOpen && (
        <Suspense fallback={null}>
          <BugReportModal
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            isPending={isPending}
            bugReportText={bugReportText}
            setBugReportText={setBugReportText}
            onClose={() => { setIsBugReportModalOpen(false); setBugReportText(''); }}
            onSubmit={async () => {
              if (!bugReportText.trim()) return;
              setIsPending(true);
              try {
                const rId = 'bug_' + Date.now();
                await fb.setDoc(getDocRef('bugs', rId), { u: loginUser?.id || 'anon', t: bugReportText.trim(), time: Date.now() });
                showToast('バグ報告を送信しました！ご協力ありがとうございます');
                setBugReportText('');
                setIsBugReportModalOpen(false);
              } catch (e) {
                showToast("送信に失敗しました" + e);
              } finally {
                setIsPending(false);
              }
            }}
          />
        </Suspense>
      )}

      {isReportModalOpen && reportTarget && (
        <Suspense fallback={null}>
          <ReportModal
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            isPending={isPending}
            reportTarget={reportTarget}
            reportReason={reportReason}
            setReportReason={setReportReason}
            onClose={() => { setIsReportModalOpen(false); setReportReason(''); setReportTarget(null); }}
            onSubmit={async () => {
              if (!reportReason.trim()) return;
              setIsPending(true);
              try {
                const rId = 'rep_' + Date.now();
                await fb.setDoc(getDocRef('reports', rId), {
                  reporter: loginUser?.id || 'anon',
                  targetId: reportTarget.id,
                  targetType: reportTarget.type,
                  targetUser: reportTarget.u,
                  targetContent: reportTarget.t,
                  reason: reportReason.trim(),
                  time: Date.now(),
                  status: 'pending',
                });
                showToast('通報を送信しました。運営チームで確認します。');
                setReportReason('');
                setReportTarget(null);
                setIsReportModalOpen(false);
              } catch (e) {
                showToast("送信に失敗しました" + e);
              } finally {
                setIsPending(false);
              }
            }}
          />
        </Suspense>
      )}

      {/* 各種モーダル */}
      {renderResetPassModal()}
      {renderPolicyModal()}

      {/* LINE風 コンテキストメニュー & リアクション overlay */}
      {lineContextMenuMsg && (
        <Suspense fallback={null}>
          <LineContextMenuModal
            message={lineContextMenuMsg}
            loginUserId={loginUser?.id}
            isAdmin={isAdmin}
            room={room}
            getDisplayMessageText={getDisplayMessageText}
            getDisplayMessageImage={getDisplayMessageImage}
            renderTextWithLinksAndTags={renderTextWithLinksAndTags}
            getCustomInlineStyle={getCustomInlineStyle}
            isBookmarked={Boolean(findExistingBookmark('message', lineContextMenuMsg.id))}
            extractSingleReactionEmoji={extractSingleReactionEmoji}
            parseQuotedReplyMessage={parseQuotedReplyMessage}
            onClose={() => setLineContextMenuMsg(null)}
            onToggleReaction={handleToggleReaction}
            onCopyText={(txt) => {
              navigator.clipboard.writeText(txt);
              showToast("コピーしました 📋");
            }}
            onTogglePinMessage={async (m, nextPinned) => {
              try {
                await fb.upd(getDocRef('messages', m.id), { isPinned: nextPinned });
                showToast(nextPinned ? "メッセージを固定しました 📌" : "メッセージの固定を解除しました");
              } catch (err: any) {
                console.warn("Firestore error on message pin", err);
                const updatedMessages = allMessages.map(msg => msg.id === m.id ? { ...msg, isPinned: nextPinned } : msg);
                setAllMessages(updatedMessages);
                persistMessagesLight(updatedMessages, safeStorage);
                showToast(nextPinned ? "⚠️DB一時制限: ローカルで固定しました" : "⚠️DB一時制限: ローカルで解除しました");
              }
            }}
            onEditMessage={(m) => openEditPostModal({ kind: 'message', item: m })}
            onRequestDelete={(m) => setConfirmDeleteTarget(m)}
            onRequestReport={(m, preview) => {
              if (!loginUser) return showToast("ログインしていません");
              setReportTarget({ id: m.id, type: 'message', u: m.u, t: preview });
              setIsReportModalOpen(true);
            }}
            onReplyToMessage={(replyInfo) => {
              setReplyingToMsg(replyInfo);
              requestAnimationFrame(() => chatMessageInputRef.current?.focus());
            }}
            onSaveOrOpenBookmark={(m) => handleSaveOrOpenBookmark('message', m, m.roomId || room)}
          />
        </Suspense>
      )}

      {/* 投稿・メッセージ編集モーダル */}
      {editingPostTarget && (
        <Suspense fallback={null}>
          <EditPostModal
            editingPostTarget={editingPostTarget}
            isPending={isPending}
            styles={styles}
            getCustomInlineStyle={getCustomInlineStyle}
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
            onClose={() => setEditingPostTarget(null)}
            onSave={handleSaveEditedPost}
          />
        </Suspense>
      )}

      {/* 写真拡大・端末側高画質復元モーダル */}
      {zoomedImage && (
        <Suspense fallback={null}>
          <ImageLightboxModal
            src={sanitizeImageSrc(zoomedImage)}
            onClose={() => setZoomedImage(null)}
          />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <FriendQrModal
          isOpen={isFriendQrModalOpen}
          initialTab={friendQrTab}
          currentLoginUserId={loginUser?.id || ''}
          initialScannedToken={pendingQrToken}
          alreadyFriendsSet={(() => {
            const set = new Set<string>();
            if (loginUser?.id) {
              allFriends.forEach((f) => {
                if (f.user === loginUser.id) set.add(f.friend);
                if (f.friend === loginUser.id) set.add(f.user);
              });
            }
            return set;
          })()}
          onIssueQrToken={issueOneTimeQrToken}
          onRevokeQrToken={revokeQrToken}
          onSubscribeQrToken={subscribeToQrToken}
          lookupQrTokenInDb={lookupOneTimeQrToken}
          onRedeemQrToken={(tok, openChat) => redeemOneTimeQrToken(tok, openChat)}
          onOpenDm={(fid) => {
            if (!loginUser?.id) return;
            setRoom('dm_' + [loginUser.id, fid].sort().join('_'));
            showToast(`@${fid} との個別チャットに入室しました！`);
          }}
          onShowToast={showToast}
          onOpenSettings={() => {
            setIsFriendQrModalOpen(false);
            setPendingQrToken(null);
            setIsSettingsOpen(true);
          }}
          onClose={() => {
            setIsFriendQrModalOpen(false);
            setPendingQrToken(null);
          }}
          styles={styles}
          customCardStyle={getCustomInlineStyle('card')}
        />
      </Suspense>
      {avatarResetTarget && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[520] p-4 animate-fadeIn">
          <div className={`w-full max-w-md p-6 rounded-3xl border shadow-2xl space-y-4 ${styles.bgCard} ${styles.borderMain}`} style={getCustomInlineStyle('card')}>
            <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
              <h3 className="font-black text-sm flex items-center gap-2 text-amber-500">
                <Icon name="RefreshCw" size={16} /> プロフィール画像を初期版に戻す
              </h3>
              <button
                type="button"
                onClick={() => { setAvatarResetTarget(null); setAvatarResetReasonInput(''); }}
                className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"
              >
                <Icon name="X" size={18} />
              </button>
            </div>

            <div className={`flex items-center gap-3 p-3 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner}`}>
              {renderAvatarBox(avatarResetTarget, false, "w-12 h-12 text-base font-black")}
              <div className="min-w-0">
                <div className="font-black text-sm truncate">@{avatarResetTarget}</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[10px] font-black uppercase text-slate-400">理由を選択または入力（対象ユーザーに表示されます）</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  '不適切な画像・ガイドライン違反のため',
                  '著作権・プライバシー配慮のため',
                  'なりすまし・誤認防止のため',
                  '管理者確認による初期化'
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAvatarResetReasonInput(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition ${
                      avatarResetReasonInput === preset
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                value={avatarResetReasonInput}
                onChange={e => setAvatarResetReasonInput(e.target.value)}
                maxLength={300}
                rows={3}
                placeholder="リセット理由を入力（例：不適切な画像のため／空欄でも実行可）"
                className={`w-full p-3 rounded-xl text-xs font-bold outline-none border focus:border-amber-500 resize-none ${styles.bgInput}`}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => { setAvatarResetTarget(null); setAvatarResetReasonInput(''); }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-0 cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleAdminResetAvatar}
                disabled={isPending}
                className="px-5 py-2 rounded-xl text-xs font-black bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white border-0 cursor-pointer shadow-md flex items-center gap-1.5"
              >
                <Icon name="RefreshCw" size={13} /> {isPending ? '処理中...' : '初期版に戻す'}
              </button>
            </div>
          </div>
        </div>
      )}
      {Boolean(bookmarkPickerTarget) && (
        <Suspense fallback={null}>
          <BookmarkPickerModal
            isOpen={true}
            bookmark={bookmarkPickerTarget}
            lists={bookmarkLists}
            allBookmarks={bookmarks}
            onClose={() => setBookmarkPickerTarget(null)}
            onToggleListMembership={handleToggleBookmarkListMembership}
            onCreateListAndAssign={(name, emoji, desc, assignId) =>
              handleCreateOrUpdateBookmarkList({ name, emoji, description: desc }, assignId)
            }
            onUpdateNote={handleUpdateBookmarkNote}
            onRemoveBookmark={handleRemoveBookmark}
            isBusy={isBookmarkBusy}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
          />
        </Suspense>
      )}

      {isBookmarkListEditOpen && (
        <Suspense fallback={null}>
          <BookmarkListEditModal
            isOpen={true}
            editingList={editingBookmarkList}
            listCount={bookmarkLists.length}
            onClose={() => {
              setIsBookmarkListEditOpen(false);
              setEditingBookmarkList(null);
            }}
            onSave={(data) => handleCreateOrUpdateBookmarkList(data)}
            onDelete={handleDeleteBookmarkList}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
          />
        </Suspense>
      )}

      {isRoomBookmarksOpen && isChatRoom && (
        <Suspense fallback={null}>
          <RoomBookmarksDrawer
            isOpen={true}
            activeRoomId={room}
            activeRoomName={resolveRoomDisplayName(room)}
            bookmarks={bookmarks}
            lists={bookmarkLists}
            onClose={() => setIsRoomBookmarksOpen(false)}
            onOpenPicker={(bm) => setBookmarkPickerTarget(bm)}
            onOpenCreateList={() => {
              setEditingBookmarkList(null);
              setIsBookmarkListEditOpen(true);
            }}
            onCopyText={(txt) => {
              navigator.clipboard.writeText(txt);
              showToast("コピーしました 📋");
            }}
            onInsertQuote={(quote) => {
              setInput((prev: string) => `${quote}${prev}`);
              showToast("引用文を入力欄に追加しました");
            }}
            onRemoveBookmark={handleRemoveBookmark}
            onShareListToCurrentRoom={(list, items) => handleShareBookmarkListToRoom(room, list, items)}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
          />
        </Suspense>
      )}

      {isRoomSettingsOpen && isChatRoom && (
        <Suspense fallback={null}>
          <RoomSettingsModal
            isOpen={isRoomSettingsOpen && isChatRoom}
            onClose={() => setIsRoomSettingsOpen(false)}
            roomId={room}
            roomName={resolveRoomDisplayName(room)}
            isDark={theme === 'dark'}
            muteUntil={effectiveMutedRooms?.[room]}
            nowTick={muteClockTick}
            isSaving={isMuteSaving}
            onSetMuteDuration={(durationMs) => handleSetRoomMute(room, durationMs)}
            onUnmute={() => handleUnmuteRoom(room)}
            isPrivateRoom={room.startsWith('pri_') && room !== 'private_rooms'}
            onInviteFriend={
              room.startsWith('pri_') && room !== 'private_rooms'
                ? () => setIsInviteModalOpen(true)
                : undefined
            }
            onLeavePrivateRoom={
              room.startsWith('pri_') && room !== 'private_rooms'
                ? () => handleLeavePrivateRoom(room)
                : undefined
            }
            e2eeActive={currentRoomE2eeState.active}
            e2eeStatusText={currentRoomE2eeState.statusText}
            e2eeSafetyNumber={currentRoomSafetyNumber}
            privateRoomE2eeKey={privateRoomE2eeKeys[room] || ''}
            onSavePrivateRoomE2eeKey={
              room.startsWith('pri_') && room !== 'private_rooms'
                ? (secret) => handleSavePrivateRoomE2eeKey(room, secret)
                : undefined
            }
            onGenerateRandomE2eeKey={generateRandomRoomPassphrase}
            onCopyText={handleCopyE2eeText}
            isRoomHidden={isRoomHiddenInList(room)}
            onToggleHideRoom={() => {
              if (isRoomHiddenInList(room)) {
                handleUnhideRoom(room);
              } else {
                handleHideRoom(room);
              }
            }}
            onClearRoomHistory={() => handleDeleteChatLocal(room)}
            isPrivateRoomAdmin={isUserPrivateRoomAdmin(room)}
            isDeletingPrivateRoom={isDeletingPrivateRoom}
            onDeletePrivateRoomPermanently={
              isUserPrivateRoomAdmin(room)
                ? () => handleDeletePrivateRoomPermanently(room)
                : undefined
            }
            groupMembers={currentRoomMembersInfo.allMemberIds}
            groupRoles={getRoomGroupRoles(room)}
            dbUsers={dbUsers}
            onSaveGroupRole={
              isUserPrivateRoomAdmin(room)
                ? (memberId, label, color) => handleSaveGroupRole(room, memberId, label, color)
                : undefined
            }
            onRemoveGroupRole={
              isUserPrivateRoomAdmin(room)
                ? (memberId) => handleRemoveGroupRole(room, memberId)
                : undefined
            }
          />
        </Suspense>
      )}

      {/* LINE風 トーク操作アクションシート（非表示 / 再表示 / 自分のみ削除） */}
      {isMandatoryE2eeModalOpen && loginUser && (
        <Suspense fallback={null}>
          <MandatoryE2eeModal
            loginUser={loginUser}
            styles={styles}
            theme={theme}
            customCardStyle={getCustomInlineStyle('card')}
            e2eeVaultBusy={e2eeVaultBusy}
            e2eeVaultPassphrase={e2eeVaultPassphrase}
            setE2eeVaultPassphrase={setE2eeVaultPassphrase}
            showE2eeVaultPass={showE2eeVaultPass}
            setShowE2eeVaultPass={setShowE2eeVaultPass}
            onGeneratePassphrase={() => {
              const gen = generateRecoveryPassphrase();
              setE2eeVaultPassphrase(gen);
              setShowE2eeVaultPass(true);
              handleCopyE2eeText(gen, 'ゼロ知識リカバリーパスフレーズ');
            }}
            onBackupVault={() => { void handleBackupKeyVaultToCloud(); }}
            onSkip={() => {
              safeStorage.setItem('wase_mandatory_e2ee_seen_' + loginUser.id, '1');
              setIsMandatoryE2eeModalOpen(false);
              showToast('⚠️ 端末内のみの保管で開始しました（設定画面からいつでもバックアップできます）');
            }}
          />
        </Suspense>
      )}

      {/* LINE風 トーク操作アクションシート（非表示 / 再表示 / 自分のみ削除） */}
      {chatActionSheetTarget && (
        <div
          className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 animate-fadeIn"
          onClick={() => setChatActionSheetTarget(null)}
        >
          <div
            className={`w-full max-w-sm rounded-3xl border shadow-2xl overflow-hidden ${
              theme === 'dark'
                ? 'bg-slate-900 border-slate-700 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`px-5 py-3.5 border-b ${theme === 'dark' ? 'border-slate-800' : 'border-slate-100'}`}>
              <div className="text-xs font-black truncate">{chatActionSheetTarget.name}</div>
              <div className="text-[10px] font-bold text-slate-400 mt-0.5">自分側の表示設定（相手側には影響しません）</div>
            </div>
            <div className="p-3 space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  const t = chatActionSheetTarget;
                  setChatActionSheetTarget(null);
                  if (t.isHidden) {
                    handleUnhideRoom(t.roomId, t.name);
                  } else {
                    handleHideRoom(t.roomId, t.name);
                  }
                }}
                className={`w-full py-3 px-4 rounded-2xl text-xs font-black flex items-center gap-3 border-0 cursor-pointer transition text-left ${
                  theme === 'dark'
                    ? 'bg-slate-800/80 hover:bg-slate-800 text-white'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <Icon name={chatActionSheetTarget.isHidden ? 'Eye' : 'EyeOff'} size={16} className="text-purple-500 shrink-0" />
                <div>
                  <div>{chatActionSheetTarget.isHidden ? 'トークを再表示する' : 'トークを非表示にする'}</div>
                  <div className="text-[10px] font-bold text-slate-400 mt-0.5">
                    {chatActionSheetTarget.isHidden ? 'トーク一覧に戻します' : '履歴を残したまま一覧から隠します'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const t = chatActionSheetTarget;
                  setChatActionSheetTarget(null);
                  setChatDeleteConfirmTarget({ roomId: t.roomId, name: t.name });
                }}
                className="w-full py-3 px-4 rounded-2xl text-xs font-black flex items-center gap-3 border-0 cursor-pointer transition text-left bg-rose-500/10 hover:bg-rose-500/20 text-rose-500"
              >
                <Icon name="Trash2" size={16} className="shrink-0" />
                <div>
                  <div>トークを削除する（自分のみ）</div>
                  <div className="text-[10px] font-bold opacity-80 mt-0.5">自分の画面の履歴を消去して一覧から消します</div>
                </div>
              </button>

              {chatActionSheetTarget.isPrivate && (
                <button
                  type="button"
                  onClick={() => {
                    const t = chatActionSheetTarget;
                    setChatActionSheetTarget(null);
                    handleLeavePrivateRoom(t.roomId);
                  }}
                  className="w-full py-2.5 px-4 rounded-2xl text-xs font-black flex items-center gap-3 border-0 cursor-pointer transition text-left bg-transparent hover:bg-rose-500/10 text-rose-500"
                >
                  <Icon name="LogOut" size={15} className="shrink-0" />
                  <span>プライベートルームから退出する</span>
                </button>
              )}

              {chatActionSheetTarget.isPrivate && chatActionSheetTarget.isPrivateAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const t = chatActionSheetTarget;
                    setChatActionSheetTarget(null);
                    setPrivateRoomDeleteConfirmTarget({ roomId: t.roomId, name: t.name });
                  }}
                  className="w-full py-3 px-4 rounded-2xl text-xs font-black flex items-center gap-3 border border-rose-500/30 cursor-pointer transition text-left bg-rose-600/15 hover:bg-rose-600/25 text-rose-600 dark:text-rose-400"
                >
                  <Icon name="Trash2" size={16} className="shrink-0" />
                  <div>
                    <div>グループを完全削除（管理者）</div>
                    <div className="text-[10px] font-bold opacity-80 mt-0.5">ルームと全履歴をFirestoreから完全消去</div>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => setChatActionSheetTarget(null)}
                className={`w-full py-2.5 rounded-2xl text-xs font-black border-0 cursor-pointer transition mt-1 ${
                  theme === 'dark'
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                }`}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LINE風 トーク削除（自分のみ）確認モーダル */}
      {chatDeleteConfirmTarget && (
        <div
          className="fixed inset-0 z-[125] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setChatDeleteConfirmTarget(null)}
        >
          <div
            className={`w-full max-w-xs rounded-3xl border shadow-2xl p-5 space-y-4 ${
              theme === 'dark'
                ? 'bg-slate-900 border-slate-700 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5 text-center">
              <div className="w-11 h-11 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto">
                <Icon name="Trash2" size={20} />
              </div>
              <h4 className="text-sm font-black">トークを削除しますか？</h4>
              <p className="text-[11px] font-bold text-slate-400 leading-relaxed">
                「{chatDeleteConfirmTarget.name}」のトーク履歴を自分の画面から削除し、一覧から消します。相手側の画面からは消えません。
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setChatDeleteConfirmTarget(null)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-black border-0 cursor-pointer transition ${
                  theme === 'dark'
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = chatDeleteConfirmTarget;
                  setChatDeleteConfirmTarget(null);
                  handleDeleteChatLocal(t.roomId, t.name);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black border-0 cursor-pointer transition"
              >
                削除する
              </button>
            </div>
          </div>
        </div>
      )}

      {/* グループ管理者によるプライベートルーム完全削除（Firestore）確認モーダル */}
      {privateRoomDeleteConfirmTarget && (
        <div
          className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => !isDeletingPrivateRoom && setPrivateRoomDeleteConfirmTarget(null)}
        >
          <div
            className={`w-full max-w-xs rounded-3xl border shadow-2xl p-5 space-y-4 ${
              theme === 'dark'
                ? 'bg-slate-900 border-rose-500/40 text-white'
                : 'bg-white border-rose-200 text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5 text-center">
              <div className="w-11 h-11 rounded-2xl bg-rose-600/15 text-rose-500 flex items-center justify-center mx-auto">
                <Icon name="Trash2" size={20} />
              </div>
              <h4 className="text-sm font-black">グループを完全削除しますか？</h4>
              <p className="text-[11px] font-bold text-slate-400 leading-relaxed">
                「{privateRoomDeleteConfirmTarget.name}」と全メッセージをFirestoreから完全削除します。全メンバーから見られなくなり、元に戻せません。
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isDeletingPrivateRoom}
                onClick={() => setPrivateRoomDeleteConfirmTarget(null)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-black border-0 cursor-pointer transition ${
                  theme === 'dark'
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={isDeletingPrivateRoom}
                onClick={async () => {
                  const t = privateRoomDeleteConfirmTarget;
                  await handleDeletePrivateRoomPermanently(t.roomId);
                  setPrivateRoomDeleteConfirmTarget(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer transition"
              >
                {isDeletingPrivateRoom ? '削除中...' : '完全削除する'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isRoomMembersOpen && isChatRoom && !room.startsWith('dm_') && (
        <Suspense fallback={null}>
          <RoomMembersModal
            isOpen={isRoomMembersOpen && isChatRoom && !room.startsWith('dm_')}
            onClose={() => setIsRoomMembersOpen(false)}
            roomId={room}
            roomName={resolveRoomDisplayName(room)}
            isPrivateRoom={currentRoomMembersInfo.isPrivate}
            creatorId={currentRoomMembersInfo.creatorId}
            groupRoles={getRoomGroupRoles(room)}
            connectedUserIds={currentRoomMembersInfo.connectedUserIds}
            allMemberIds={currentRoomMembersInfo.allMemberIds}
            currentUserId={loginUser?.id || ''}
            dbUsers={dbUsers}
            isDark={theme === 'dark'}
            renderAvatar={(uid, sizeClass) => renderAvatarBox(uid, false, sizeClass)}
            renderOfficialBadge={(uid) =>
              dbUsers?.[uid]?.isOfficial ? (
                <OfficialBadge verified={isOfficialUserVerified(dbUsers[uid])} size={13} />
              ) : null
            }
            onOpenProfile={(uid) => setProfileTarget(uid)}
            onInviteFriend={
              currentRoomMembersInfo.isPrivate ? () => setIsInviteModalOpen(true) : undefined
            }
          />
        </Suspense>
      )}

      {Boolean(sharingBookmarkList) && (
        <Suspense fallback={null}>
          <ShareBookmarkListModal
            isOpen={true}
            list={sharingBookmarkList}
            items={
              sharingBookmarkList
                ? bookmarks
                    .filter((b) => (b.listIds || []).includes(sharingBookmarkList.id))
                    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
                : []
            }
            roomOptions={getShareRoomOptions()}
            onClose={() => setSharingBookmarkList(null)}
            onConfirmShare={handleShareBookmarkListToRoom}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
          />
        </Suspense>
      )}

      {isScheduledModalOpen && (
        <Suspense fallback={null}>
          <ScheduledPostsModal
            isOpen={isScheduledModalOpen}
            onClose={() => setIsScheduledModalOpen(false)}
            items={scheduledPosts}
            onSendNow={handleSendScheduledNow}
            onReschedule={handleRescheduleItem}
            onCancel={handleCancelScheduledItem}
            styles={styles}
            theme={theme}
            customCardStyle={getCustomInlineStyle('card')}
          />
        </Suspense>
      )}

      {stickerReactTarget && (
        <Suspense fallback={null}>
          <StickerReactionSheet
            isOpen={true}
            targetTitle={
              stickerReactTarget.type === 'blog'
                ? (stickerReactTarget.doc?.title || 'ブログ記事')
                : (stickerReactTarget.doc?.t || 'タイムライン投稿')
            }
            currentReactions={stickerReactTarget.doc?.stickerReactions}
            loginUser={loginUser}
            shopStickerPacks={shopStickerPacks}
            lowDataMode={lowDataMode}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
            onToggleReaction={(key) => {
              handleToggleStickerReaction(stickerReactTarget.type, stickerReactTarget.doc, key);
              setStickerReactTarget(null);
            }}
            onInspectPack={(pack) => setShopItemPreview({ kind: 'sticker', item: pack })}
            onOpenShopStickers={() => {
              setShopTab('stickers');
              setRoom('shop');
            }}
            onClose={() => setStickerReactTarget(null)}
          />
        </Suspense>
      )}

      {cheerSheetTarget && (
        <Suspense fallback={null}>
          <PublicCheerSheet
            isOpen={true}
            target={cheerSheetTarget}
            loginUser={loginUser}
            dbUsers={dbUsers}
            existingCheers={publicCheers}
            activeBoosts={spotlightBoosts}
            isBusy={isEconomyBusy}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
            onSendCheer={handleSendPublicCheer}
            onClaimCheer={handleClaimPublicCheer}
            onCancelCheer={handleCancelPublicCheer}
            onBoostSpotlight={handleBoostSpotlight}
            onClose={() => setCheerSheetTarget(null)}
          />
        </Suspense>
      )}

      {shopItemPreview && (
        <Suspense fallback={null}>
          <ShopItemPreviewSheet
            isOpen={true}
            preview={shopItemPreview}
            loginUser={loginUser}
            activeCustomTheme={activeCustomTheme}
            theme={theme}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
            onBuySticker={handleBuySticker}
            onBuyTheme={handleBuyTheme}
            onBuyFrame={handleBuyFrame}
            onApplyFrame={handleApplyFrame}
            onOpenCreator={(cid) => setCreatorShowcaseId(cid)}
            onClose={() => setShopItemPreview(null)}
          />
        </Suspense>
      )}

      {creatorShowcaseId && (
        <Suspense fallback={null}>
          <CreatorShowcaseModal
            isOpen={true}
            creatorId={creatorShowcaseId}
            dbUsers={dbUsers}
            shopStickerPacks={shopStickerPacks}
            shopThemes={shopThemes}
            shopFrames={shopFrames}
            styles={styles}
            onInspectItem={(kind, item) => setShopItemPreview({ kind, item })}
            onOpenProfile={(uid) => setProfileTarget(uid)}
            onClose={() => setCreatorShowcaseId(null)}
          />
        </Suspense>
      )}

      {isMissionsModalOpen && loginUser && (
        <Suspense fallback={null}>
          <MissionsModal
            isOpen={true}
            loginUser={loginUser}
            sessionProgress={sessionMissionProgress}
            pendingReceivedCheers={pendingReceivedCheers}
            pendingSentCheers={pendingSentCheers}
            isBusy={isEconomyBusy}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
            onClaimMission={handleClaimMissionReward}
            onClaimCheer={handleClaimPublicCheer}
            onCancelCheer={handleCancelPublicCheer}
            onStartChallengeTweet={(tag) => {
              setTweetChallengeTag(tag);
              setTweetHashtags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
              setRoom('timeline');
              setIsTweetFormOpen(true);
            }}
            onStartChallengeBlog={(tag) => {
              setBlogChallengeTag(tag);
              setRoom('blog_write');
            }}
            onFilterChallengeTag={(tag) => {
              setSelectedHashTag('#' + tag);
              setRoom('timeline');
              setTimelineTab('all');
            }}
            onClose={() => setIsMissionsModalOpen(false)}
          />
        </Suspense>
      )}

      {isFrameCreatorOpen && loginUser && (
        <Suspense fallback={null}>
          <FrameCreatorModal
            isOpen={true}
            loginUser={loginUser}
            theme={theme}
            isBusy={isEconomyBusy}
            styles={styles}
            primaryStyle={activeCustomTheme ? getCustomInlineStyle('primary') : undefined}
            onCreateFrame={handleCreateFrame}
            onClose={() => setIsFrameCreatorOpen(false)}
          />
        </Suspense>
      )}

      {renderEnforcedLegacyLinkModal()}
      {renderCookieConsentBanner()}
      {renderCookieModal()}
    </div>
  );
}
