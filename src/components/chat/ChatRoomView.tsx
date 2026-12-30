import React, { Suspense } from 'react';
import Icon from '../common/Icon';
import { confirmDialog } from '../../lib/ui/appDialog';
import PolicyWarningBanner from '../common/PolicyWarningBanner';
import { UserLabel, getAnonId, isSingleEmoji } from '../common/UserIdentity';
import { AppThemeStyles } from '../../lib/constants/themeStyles';
import { sanitizeImageSrc } from '../../lib/security/quantumCrypto';
import { isE2eeImage, isE2eeText } from '../../lib/security/e2ee';
import { formatDateTimeLocalInput, parseDateTimeLocalInput, getScheduleQuickPresets } from '../../lib/social/draftsAndSchedule';
import {
  isRoomMutedForUser,
  formatMuteRemainingLabel,
  getGroupRoleBadgeClass,
  parseQuotedReplyMessage,
  parsePrivateRoomInvite,
  type MutedRoomsMap,
  type GroupRolesMap,
} from '../../lib/chat/roomHelpers';
import {
  textMentionsUser,
  getActiveMentionQuery,
  insertMentionToken,
  type MentionCandidate,
} from '../../lib/chat/mentionHelpers';
import type { PollItem, CoinGiftItem } from './modals/PollsGiftsModals';
import {
  getMessageReadEntries,
  type ReadReceiptEntry,
} from '../../lib/chat/readReceiptHelpers';
import {
  canUserOpenViewOnce,
  getViewOnceOpenedUsers,
  isViewOnceConsumedForUser,
  isViewOnceMessage,
} from '../../lib/chat/viewOnceMessage';
import { useI18n } from '../../lib/i18n/useI18n';
import {
  DISAPPEARING_TIMER_OPTIONS,
  formatDisappearingRemaining,
  formatDisappearingTtlLabel,
  isDisappearingEligibleRoom,
} from '../../lib/chat/disappearingMessages';
import type { PeerKeyTrustStatus } from '../../lib/security/safetyVerification';
import { isBetaFeatureEnabled } from '../../lib/constants/appVersion';
import { lazyWithRetry } from '../../lib/network/lazyWithRetry';
import { parseBlogWebhookCardMessage } from '../../lib/social/blogWebhookCard';
import { stripSubThreadPrefix } from '../../lib/chat/subThread';
import BlogWebhookCard from './BlogWebhookCard';
import { SpoilerImage } from '../common/SpoilerContent';
import {
  formatSpoilerPreview,
  parseSpoilerImageText,
  wrapSelectionWithSpoiler,
} from '../../lib/chat/spoiler';

const PollEmbedCard = lazyWithRetry(() => import('./modals/PollsGiftsModals').then((m) => ({ default: m.PollEmbedCard })));
const GiftEmbedCard = lazyWithRetry(() => import('./modals/PollsGiftsModals').then((m) => ({ default: m.GiftEmbedCard })));
const MentionSuggestOverlay = lazyWithRetry(() => import('./modals/MentionsInboxModals').then((m) => ({ default: m.MentionSuggestOverlay })));
const ReadReceiptModal = lazyWithRetry(() => import('./modals/ReadReceiptModal'));
const SubThreadDrawer = lazyWithRetry(() => import('./SubThreadDrawer'));

export interface ChatRoomViewProps {
  room: string;
  setRoom: (r: string) => void;
  loginUser: any;
  currentUserUid?: string;
  isAdmin: boolean;
  isPending: boolean;
  theme: string;
  styles: AppThemeStyles;
  getCustomInlineStyle: (type: string) => React.CSSProperties;
  activeCustomTheme: any;
  allRoomsList: any[];
  joinedPrivateRooms: string[];
  resolveRoomDisplayName: (roomId?: string) => string;
  currentRoomMembersInfo: {
    isPrivate: boolean;
    allMemberIds: string[];
    connectedUserIds: string[];
    creatorId?: string;
  };
  setIsRoomMembersOpen: (v: boolean) => void;
  setIsInviteModalOpen: (v: boolean) => void;
  effectiveMutedRooms: MutedRoomsMap;
  muteClockTick: number;
  isMuteSaving: boolean;
  handleUnmuteRoom: (roomId: string) => void;
  setIsRoomSettingsOpen: (v: boolean) => void;
  pinnedRoomMsg: any;
  onUnpinRoomMsg: (msg: any) => Promise<void>;
  currentRoomE2eeState: {
    eligible: boolean;
    active: boolean;
    mode: string;
    statusText: string;
  };
  currentRoomSafetyNumber: string | null;
  currentPeerTrustStatus?: PeerKeyTrustStatus;
  activeDisappearingTtlMs?: number;
  msgDisappearingOverrideMs?: number | null;
  setMsgDisappearingOverrideMs?: (ttlMs: number | null) => void;
  disappearingClockTick?: number;
  e2eeAutoSyncStatus: string;
  activeRoomHasUndecryptable: boolean;
  setIsSettingsOpen: (v: boolean) => void;
  isMobileChatSearchOpen: boolean;
  setIsMobileChatSearchOpen: (v: boolean) => void;
  chatSearchQuery: string;
  setChatSearchQuery: (q: string) => void;
  normalizedChatSearch: string;
  loadedOlderRoomIds: Record<string, boolean>;
  isSearchingOlderMessages: boolean;
  handleLoadOlderRoomMessages: () => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  visibleRoomMsgs: any[];
  decryptedMessages: Record<string, { text?: string; img?: string; failed?: boolean; legacyWeak?: boolean }>;
  getDisplayMessageText: (m: any) => string;
  getDisplayMessageImage: (m: any) => string | null;
  lowDataMode: boolean;
  revealedImageIds: Record<string, boolean>;
  setRevealedImageIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  getRoomGroupRoles: (roomId: string) => GroupRolesMap | undefined;
  getReadCount: (m: any) => number;
  getReadUsers?: (m: any) => ReadReceiptEntry[];
  dbUsers?: Record<string, any>;
  isPollGiftRoom: boolean;
  polls: PollItem[];
  coinGifts: CoinGiftItem[];
  isPollGiftBusy: boolean;
  handleVotePoll: (poll: PollItem, optionIndex: number) => Promise<void> | void;
  handleClosePoll: (poll: PollItem) => Promise<void> | void;
  handleClaimCoinGift: (gift: CoinGiftItem) => Promise<void> | void;
  handleCancelCoinGift: (gift: CoinGiftItem) => Promise<void> | void;
  setProfileTarget: (uid: string) => void;
  setLineContextMenuMsg: (msg: any) => void;
  setZoomedImage: (src: string | null) => void;
  handleJoinPrivateRoomByInvite: (roomId: string) => Promise<void>;
  handleToggleReaction: (msg: any, emoji: string) => void;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  renderTextWithLinksAndTags: (text: string, inverse?: boolean) => React.ReactNode;
  isChatScheduleOpen: boolean;
  setIsChatScheduleOpen: React.Dispatch<React.SetStateAction<boolean>>;
  chatScheduleInput: string;
  setChatScheduleInput: (v: string) => void;
  scheduledPosts: any[];
  setIsScheduledModalOpen: (v: boolean) => void;
  handleScheduleMessage: (ts: number) => void;
  isMobileAttachTrayOpen: boolean;
  setIsMobileAttachTrayOpen: React.Dispatch<React.SetStateAction<boolean>>;
  chatFileInputRef: React.RefObject<HTMLInputElement | null>;
  handleMediaFileSelect: (file: File | undefined | null, target: 'chat' | 'timeline') => void;
  setIsQuickPollModalOpen: (v: boolean) => void;
  setIsQuickGiftModalOpen: (v: boolean) => void;
  isAnonymousPost: boolean;
  setIsAnonymousPost: (v: boolean) => void;
  isStickerMenuOpen: boolean;
  setIsStickerMenuOpen: (v: boolean) => void;
  activeStickerTab: string;
  setActiveStickerTab: (tab: string) => void;
  myCustomStickers: any[];
  shopStickerPacks: any[];
  handleSendStickerMessage: (item: string, opts?: { isCustomEmoji?: boolean; label?: string }) => void;
  replyingToMsg: { id?: string; u: string; preview: string; roomId: string } | null;
  setReplyingToMsg: (v: any) => void;
  mediaUploadStatus: string | null;
  chatSelectedImage: string | null;
  setChatSelectedImage: (v: string | null) => void;
  chatImageSpoiler?: boolean;
  setChatImageSpoiler?: (v: boolean) => void;
  mentionContext: { target: string; query: string; caret: number } | null;
  setMentionContext: React.Dispatch<React.SetStateAction<{ target: string; query: string; caret: number } | null>>;
  mentionCandidates: MentionCandidate[];
  chatMessageInputRef: React.RefObject<HTMLInputElement | null>;
  input: string;
  setInput: (v: string) => void;
  handleSendMessage: () => void;
  blockedDmPartnerId?: string | null;
  onUnblockDmPartner?: (targetId: string) => void;
  canSendMessages?: boolean;
  canInviteMembers?: boolean;
  canPinMessages?: boolean;
  canCallPrivateRoom?: boolean;
  activePrivateRoomCallPeerCount?: number;
  onStartPrivateAudioCall?: () => void;
  onStartPrivateVideoCall?: () => void;
  isViewOncePost?: boolean;
  setIsViewOncePost?: (v: boolean) => void;
  onOpenViewOnceMessage?: (msg: any) => Promise<{ text: string; img: string | null } | null>;
  onOpenBotManager?: () => void;
  subThreadRepliesByRootId?: Map<string, any[]>;
  activeSubThreadRootId?: string | null;
  onOpenSubThread?: (msg: any) => void;
  onCloseSubThread?: () => void;
  onSendSubThreadReply?: (rootMsg: any, text: string) => Promise<void>;
  onDeleteSubThreadReply?: (msg: any) => void;
  onOpenBlogFromCard?: (blogId: string, card: any) => void;
  typingIndicatorText?: string;
  onChatInputTyping?: (text: string) => void;
  onChatTypingStop?: () => void;
  showDevRoomInfo?: boolean;
  showDevMessageIds?: boolean;
  onCopyDevText?: (text: string, label: string) => void;
}

export const ChatRoomView: React.FC<ChatRoomViewProps> = ({
  room,
  setRoom,
  loginUser,
  currentUserUid,
  isAdmin,
  isPending,
  theme,
  styles,
  getCustomInlineStyle,
  activeCustomTheme,
  allRoomsList,
  joinedPrivateRooms,
  resolveRoomDisplayName,
  currentRoomMembersInfo,
  setIsRoomMembersOpen,
  setIsInviteModalOpen,
  effectiveMutedRooms,
  muteClockTick,
  isMuteSaving,
  handleUnmuteRoom,
  setIsRoomSettingsOpen,
  pinnedRoomMsg,
  onUnpinRoomMsg,
  currentRoomE2eeState,
  currentRoomSafetyNumber,
  currentPeerTrustStatus = 'none',
  activeDisappearingTtlMs = 0,
  msgDisappearingOverrideMs = null,
  setMsgDisappearingOverrideMs,
  disappearingClockTick,
  e2eeAutoSyncStatus,
  activeRoomHasUndecryptable,
  setIsSettingsOpen,
  isMobileChatSearchOpen,
  setIsMobileChatSearchOpen,
  chatSearchQuery,
  setChatSearchQuery,
  normalizedChatSearch,
  loadedOlderRoomIds,
  isSearchingOlderMessages,
  handleLoadOlderRoomMessages,
  scrollRef,
  visibleRoomMsgs,
  decryptedMessages,
  getDisplayMessageText,
  getDisplayMessageImage,
  lowDataMode,
  revealedImageIds,
  setRevealedImageIds,
  getRoomGroupRoles,
  getReadCount,
  getReadUsers,
  dbUsers = {},
  isPollGiftRoom,
  polls,
  coinGifts,
  isPollGiftBusy,
  handleVotePoll,
  handleClosePoll,
  handleClaimCoinGift,
  handleCancelCoinGift,
  setProfileTarget,
  setLineContextMenuMsg,
  setZoomedImage,
  handleJoinPrivateRoomByInvite,
  handleToggleReaction,
  renderAvatarBox,
  renderTextWithLinksAndTags,
  isChatScheduleOpen,
  setIsChatScheduleOpen,
  chatScheduleInput,
  setChatScheduleInput,
  scheduledPosts,
  setIsScheduledModalOpen,
  handleScheduleMessage,
  isMobileAttachTrayOpen,
  setIsMobileAttachTrayOpen,
  chatFileInputRef,
  handleMediaFileSelect,
  setIsQuickPollModalOpen,
  setIsQuickGiftModalOpen,
  isAnonymousPost,
  setIsAnonymousPost,
  isStickerMenuOpen,
  setIsStickerMenuOpen,
  activeStickerTab,
  setActiveStickerTab,
  myCustomStickers,
  shopStickerPacks,
  handleSendStickerMessage,
  replyingToMsg,
  setReplyingToMsg,
  mediaUploadStatus,
  chatSelectedImage,
  setChatSelectedImage,
  chatImageSpoiler = false,
  setChatImageSpoiler,
  mentionContext,
  setMentionContext,
  mentionCandidates,
  chatMessageInputRef,
  input,
  setInput,
  handleSendMessage,
  blockedDmPartnerId = null,
  onUnblockDmPartner,
  canSendMessages = true,
  canInviteMembers = true,
  canPinMessages = true,
  canCallPrivateRoom = false,
  activePrivateRoomCallPeerCount = 0,
  onStartPrivateAudioCall,
  onStartPrivateVideoCall,
  isViewOncePost = false,
  setIsViewOncePost,
  onOpenViewOnceMessage,
  onOpenBotManager,
  subThreadRepliesByRootId,
  activeSubThreadRootId = null,
  onOpenSubThread,
  onCloseSubThread,
  onSendSubThreadReply,
  onDeleteSubThreadReply,
  onOpenBlogFromCard,
  typingIndicatorText = '',
  onChatInputTyping,
  onChatTypingStop,
  showDevRoomInfo = false,
  showDevMessageIds = false,
  onCopyDevText,
}) => {
  const { t } = useI18n();
  const [readReceiptModalMsg, setReadReceiptModalMsg] = React.useState<any | null>(null);
  const [isMsgTimerMenuOpen, setIsMsgTimerMenuOpen] = React.useState(false);
  const [activeViewOncePayload, setActiveViewOncePayload] = React.useState<{
    msgId: string;
    sender: string;
    text: string;
    img: string | null;
  } | null>(null);
  const [isOpeningViewOnce, setIsOpeningViewOnce] = React.useState(false);
  const liveReadReceiptMsg = readReceiptModalMsg
    ? visibleRoomMsgs.find((item) => item?.id === readReceiptModalMsg.id) || readReceiptModalMsg
    : null;
  const resolveReadEntries = React.useCallback(
    (msg: any): ReadReceiptEntry[] => {
      if (!msg) return [];
      if (getReadUsers) return getReadUsers(msg);
      return getMessageReadEntries(msg, { excludeUserId: msg.u, dbUsers });
    },
    [getReadUsers, dbUsers]
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn w-full relative min-h-0">
      {room.startsWith('pri_') && (
        <div className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 shrink-0 z-20">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <Icon name="Lock" size={14} className="text-slate-400 shrink-0" />
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 truncate">
              {allRoomsList.find((r) => r.id === room)?.name || room}
            </span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {canCallPrivateRoom && onStartPrivateAudioCall && onStartPrivateVideoCall && (
              <>
                <button
                  type="button"
                  onClick={onStartPrivateAudioCall}
                  className="p-1.5 sm:px-2.5 sm:py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 rounded-lg text-[11px] font-black border-0 cursor-pointer transition-colors flex items-center gap-1 shrink-0"
                  title="音声通話を開始・参加"
                  aria-label="音声通話を開始・参加"
                >
                  <Icon name="Phone" size={13} />
                  <span className="hidden sm:inline">通話</span>
                </button>
                <button
                  type="button"
                  onClick={onStartPrivateVideoCall}
                  className="p-1.5 sm:px-2.5 sm:py-1.5 bg-purple-500/15 hover:bg-purple-500/25 text-purple-700 dark:text-purple-300 rounded-lg text-[11px] font-black border-0 cursor-pointer transition-colors flex items-center gap-1 shrink-0"
                  title="ビデオ通話を開始・参加"
                  aria-label="ビデオ通話を開始・参加"
                >
                  <Icon name="Video" size={13} />
                  <span className="hidden sm:inline">ビデオ</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setIsRoomMembersOpen(true)}
              className="px-2 py-1 sm:px-3 sm:py-1.5 bg-slate-200/80 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 rounded-lg text-[11px] sm:text-xs font-black border-0 cursor-pointer transition-colors flex items-center gap-1 shrink-0"
            >
              <Icon name="Users" size={12} />
              <span>メンバー ({currentRoomMembersInfo.allMemberIds.length})</span>
            </button>
            {canInviteMembers && (
              <button
                onClick={async () => {
                  if (await confirmDialog({ title: 'ルーム招待', message: '友達にこの部屋の招待メッセージ（DM）を送信しますか？', confirmLabel: '招待する' })) {
                    setIsInviteModalOpen(true);
                  }
                }}
                className="px-2 py-1 sm:px-3 sm:py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-600 dark:bg-purple-900/30 dark:hover:bg-purple-900/50 dark:text-purple-400 rounded-lg text-[11px] sm:text-xs font-black transition-colors border-0 cursor-pointer shrink-0"
              >
                <Icon name="UserPlus" size={12} className="inline mr-1" />
                招待
              </button>
            )}
          </div>
        </div>
      )}

      {room.startsWith('pri_') && canCallPrivateRoom && activePrivateRoomCallPeerCount > 0 && (
        <div className="bg-emerald-500/15 border-b border-emerald-500/30 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0 z-20 animate-fadeIn">
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <Icon name="PhoneCall" size={13} className="shrink-0" />
            <span className="truncate">
              ルーム通話中（{activePrivateRoomCallPeerCount}人参加中）
            </span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {onStartPrivateAudioCall && (
              <button
                type="button"
                onClick={onStartPrivateAudioCall}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black border-0 cursor-pointer transition flex items-center gap-1"
              >
                <Icon name="Phone" size={11} />
                <span>音声で参加</span>
              </button>
            )}
            {onStartPrivateVideoCall && (
              <button
                type="button"
                onClick={onStartPrivateVideoCall}
                className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black border-0 cursor-pointer transition flex items-center gap-1"
              >
                <Icon name="Video" size={11} />
                <span>ビデオ</span>
              </button>
            )}
          </div>
        </div>
      )}

      {blockedDmPartnerId && (
        <div className="bg-rose-500/15 border-b border-rose-500/30 px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-rose-600 dark:text-rose-300 shrink-0 z-20 animate-fadeIn">
          <span className="flex items-center gap-1.5 min-w-0">
            <Icon name="Ban" size={14} className="shrink-0" />
            <span className="truncate">
              @{blockedDmPartnerId} をブロック中です（メッセージ送受信・通知が停止されています）
            </span>
          </span>
          {onUnblockDmPartner && (
            <button
              type="button"
              onClick={() => onUnblockDmPartner(blockedDmPartnerId)}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black border-0 cursor-pointer shrink-0 transition"
            >
              ブロック解除
            </button>
          )}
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

      {pinnedRoomMsg && (
        <div className="bg-purple-600/10 border-b border-purple-500/20 px-4 py-2.5 flex items-center justify-between text-xs font-bold text-purple-600 dark:text-purple-300 shrink-0 z-20 animate-fadeIn select-none">
          <span className="flex items-center gap-1.5 truncate flex-1 pl-1">
            <Icon name="Pin" size={13} className="text-purple-500 fill-current shrink-0 animate-bounce" />
            <span className="text-purple-550 dark:text-purple-400 text-[10px] mr-1 w-fit font-black shrink-0">📌固定:</span>
            <span className="truncate opacity-90 text-[11px] font-bold">
              @{pinnedRoomMsg.u}: {isViewOnceMessage(pinnedRoomMsg) ? t('talks.viewOncePreview') : (pinnedRoomMsg.t || (pinnedRoomMsg.isSticker ? 'スタンプ' : '画像'))}
            </span>
          </span>
          {canPinMessages && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => onUnpinRoomMsg(pinnedRoomMsg)}
                className="px-2 py-1 bg-transparent border border-purple-500/35 hover:bg-purple-550/20 rounded-lg text-[9px] cursor-pointer text-purple-600 dark:text-purple-300 font-black transition-all"
              >
                固定解除
              </button>
            </div>
          )}
        </div>
      )}

      {currentRoomE2eeState.eligible && (() => {
        const safetyQrEnabled = isBetaFeatureEnabled('safety_qr_verify');
        const disappearingEnabled = isBetaFeatureEnabled('disappearing_messages');
        const isKeyChanged = safetyQrEnabled && currentRoomE2eeState.mode === 'dm' && currentPeerTrustStatus === 'key_changed';
        const isVerified = safetyQrEnabled && currentRoomE2eeState.mode === 'dm' && currentPeerTrustStatus === 'verified';
        return (
          <div
            className={`w-full border-b px-2.5 sm:px-4 py-1 flex items-center justify-between gap-2 text-[11px] font-bold shrink-0 z-20 transition ${
              isKeyChanged
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                : currentRoomE2eeState.active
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
                <Icon
                  name={isKeyChanged ? 'AlertTriangle' : currentRoomE2eeState.active ? 'ShieldCheck' : 'Shield'}
                  size={13}
                  className="shrink-0"
                />
                <span className="truncate">
                  {isKeyChanged
                    ? '相手の公開鍵が変更されました（タップしてQR再照合）'
                    : currentRoomE2eeState.mode === 'dm' && e2eeAutoSyncStatus === 'needs_passphrase'
                    ? '別端末の秘密鍵が未復元（「鍵を復元」で過去DMを表示）'
                    : currentRoomE2eeState.active
                    ? currentRoomE2eeState.mode === 'dm'
                      ? isVerified
                        ? 'E2EE保護中・本人確認済み'
                        : 'エンドツーエンド暗号化中 (ECDH + AES-256-GCM)'
                      : 'グループE2EE保護中 (AES-256-GCM)'
                    : currentRoomE2eeState.mode === 'dm'
                    ? 'E2EE待機中（相手の公開鍵同期後に自動で有効化）'
                    : 'E2EE未設定（タップしてルーム暗号化鍵を設定）'}
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {disappearingEnabled && activeDisappearingTtlMs > 0 && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-600 dark:text-sky-300 text-[9px] font-black">
                    <Icon name="Timer" size={10} />
                    {formatDisappearingTtlLabel(activeDisappearingTtlMs)}
                  </span>
                )}
                <span className="text-[10px] font-black opacity-80">
                  {isKeyChanged
                    ? '再照合'
                    : currentRoomE2eeState.active
                    ? currentRoomSafetyNumber
                      ? isVerified
                        ? '確認済'
                        : '安全番号'
                      : '詳細'
                    : '設定'}
                </span>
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
            {onOpenBotManager && (
              <button
                type="button"
                onClick={onOpenBotManager}
                className="px-2 py-1 rounded-lg bg-purple-600/15 hover:bg-purple-600/25 text-purple-700 dark:text-purple-300 text-[10px] font-black border-0 cursor-pointer shrink-0 transition flex items-center gap-1"
                title={t('bot.title')}
                aria-label={t('bot.title')}
              >
                <Icon name="Bot" size={12} />
                <span>Bot</span>
              </button>
            )}
          </div>
        );
      })()}

      {showDevRoomInfo && (
        <div
          className={`px-2.5 sm:px-4 py-1 border-b text-[10px] font-mono font-bold flex flex-wrap items-center gap-x-3 gap-y-0.5 ${
            theme === 'dark'
              ? 'bg-slate-950/90 border-emerald-900/50 text-emerald-300'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <button
            type="button"
            onClick={() => onCopyDevText?.(room, 'ルームID')}
            className="bg-transparent border-0 p-0 text-inherit font-mono font-bold cursor-pointer hover:underline flex items-center gap-1"
            title="ルームIDをコピー"
          >
            <Icon name="Terminal" size={10} />
            <span>room:{room}</span>
          </button>
          <span className="opacity-80">mode:{currentRoomE2eeState.mode || 'public'}</span>
          <span className="opacity-80">msgs:{visibleRoomMsgs.length}</span>
          <span className="opacity-80">e2ee:{currentRoomE2eeState.active ? 'on' : 'off'}</span>
        </div>
      )}

      <div
        className={`border-b ${styles.borderMain} ${styles.bgCard} px-2.5 sm:px-4 py-1.5 sm:py-2 ${
          isMobileChatSearchOpen || chatSearchQuery.trim().length > 0 ? 'flex' : 'hidden sm:flex'
        } items-center gap-1.5 sm:gap-2 shrink-0 z-20`}
        style={getCustomInlineStyle('card')}
      >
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
            const isMe = m.u === loginUser.id;
            const isAnon = !!m.isAnonymous;
            const showDateDivider =
              mIndex === 0 ||
              (() => {
                const prevM = mArr[mIndex - 1];
                const prevDate = new Date(prevM.time).toDateString();
                const currDate = new Date(m.time).toDateString();
                return prevDate !== currDate;
              })();

            const timeStr = new Date(m.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const isPrivateChatScope = room.startsWith('dm_') || (room.startsWith('pri_') && room !== 'private_rooms');
            const isMsgEncrypted = isPrivateChatScope && (isE2eeText(m.t) || isE2eeImage(m.img)) && !decryptedMessages[m.id]?.legacyWeak;
            const rawDisplayMsgText = getDisplayMessageText(m);
            const { isSpoilerImage, bodyText: displayMsgText } = parseSpoilerImageText(rawDisplayMsgText);
            const imgSrc = getDisplayMessageImage(m);
            const isImageRevealed = !lowDataMode || !!revealedImageIds[m.id];

            return (
              <div key={m.id} className="w-full flex flex-col [content-visibility:auto] [contain-intrinsic-size:auto_72px]">
                {showDateDivider && (
                  <div className="w-full flex justify-center my-3 sm:my-4 select-none">
                    <span className="text-[10px] font-black tracking-wider px-3 py-1 rounded-full bg-slate-500/10 text-slate-500 dark:text-slate-400">
                      {new Date(m.time).toLocaleDateString('ja-JP', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                        weekday: 'short',
                      })}
                    </span>
                  </div>
                )}

                <div className={`flex gap-2 sm:gap-3 max-w-[92%] sm:max-w-[82%] ${isMe ? 'ml-auto flex-row-reverse' : 'mr-auto'} mb-2.5 sm:mb-3`}>
                  {!isMe && renderAvatarBox(m.u, isAnon, 'w-8 h-8 sm:w-10 sm:h-10 text-[10px] shrink-0 rounded-full shadow-sm cursor-pointer')}

                  <div className="flex flex-col gap-1 min-w-0 flex-1">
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

                    <div className={`flex items-end gap-1.5 sm:gap-2 min-w-0 ${isMe ? 'flex-row-reverse' : ''}`}>
                      {isPollGiftRoom && (m.pollId || m.giftId) ? (
                        <div className="w-full max-w-[260px] sm:w-[340px] sm:max-w-[340px] space-y-1.5 min-w-0">
                          {m.pollId &&
                            (() => {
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
                                    currentUid={currentUserUid}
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
                          {m.giftId &&
                            (() => {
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
                          onTouchStart={(e) => {
                            const touch = e.touches[0];
                            (e.currentTarget as any)._touchStartX = touch.clientX;
                            (e.currentTarget as any)._touchStartY = touch.clientY;
                          }}
                          onTouchEnd={(e) => {
                            const touch = e.changedTouches[0];
                            const startX = (e.currentTarget as any)._touchStartX || 0;
                            const startY = (e.currentTarget as any)._touchStartY || 0;
                            const diffX = touch.clientX - startX;
                            const diffY = touch.clientY - startY;
                            if (diffX > 60 && Math.abs(diffY) < 40) {
                              e.stopPropagation();
                              const isVo = isViewOnceMessage(m);
                              const previewText = isVo
                                ? t('talks.viewOncePreview')
                                : formatSpoilerPreview(getDisplayMessageText(m), t('spoiler.previewLabel'));
                              const snippet = previewText.length > 30 ? previewText.slice(0, 30) + '...' : previewText;
                              setReplyingToMsg({
                                id: m.id,
                                u: m.u,
                                preview: snippet || '画像/メディア',
                                roomId: room,
                              });
                              requestAnimationFrame(() => {
                                chatMessageInputRef.current?.focus();
                              });
                            }
                          }}
                          className={`relative group/bubble cursor-pointer transition-transform duration-150 active:scale-[0.98] min-w-0 select-none ${
                            m.isSticker
                              ? 'bg-transparent shadow-none p-1.5'
                              : isViewOnceMessage(m)
                              ? 'bg-transparent shadow-none p-0'
                              : isMe
                              ? 'bg-purple-600 text-white rounded-[18px] rounded-tr-[4px] px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-sm border border-purple-550/10'
                              : `${styles.bgCard} border ${styles.borderMain} text-slate-800 dark:text-slate-200 rounded-[18px] rounded-tl-[4px] px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-sm`
                          } ${normalizedChatSearch ? 'ring-2 ring-amber-400/70' : ''} text-sm max-w-full sm:max-w-sm break-words [overflow-wrap:anywhere]`}
                          style={!m.isSticker && !isViewOnceMessage(m) && isMe ? getCustomInlineStyle('primary') : !m.isSticker && !isViewOnceMessage(m) ? getCustomInlineStyle('card') : {}}
                        >
                          {isViewOnceMessage(m) ? (() => {
                            const openedUsers = getViewOnceOpenedUsers(m);
                            const consumedForMe = isViewOnceConsumedForUser(m, loginUser?.id);
                            const canOpenNow = canUserOpenViewOnce(m, loginUser?.id);
                            if (consumedForMe) {
                              return (
                                <div className={`px-3.5 py-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} flex items-center gap-2 text-xs font-bold opacity-70`}>
                                  <span className="w-6 h-6 rounded-full border border-dashed border-slate-400 flex items-center justify-center text-[11px] font-black text-slate-400 shrink-0">1</span>
                                  <span>{t('chat.viewOnceOpened')}</span>
                                </div>
                              );
                            }
                            if (isMe) {
                              return (
                                <div className="px-3.5 py-2.5 rounded-2xl bg-indigo-600/90 text-white border border-indigo-400/40 flex items-center gap-2.5 text-xs font-bold shadow-sm">
                                  <span className="w-6 h-6 rounded-full border-2 border-white/80 flex items-center justify-center text-[11px] font-black shrink-0">1</span>
                                  <div className="min-w-0">
                                    <div className="font-black">{t('chat.viewOnceBadge')}</div>
                                    <div className="text-[10px] opacity-85">{t('chat.viewOnceSentStatus', { count: openedUsers.length })}</div>
                                  </div>
                                </div>
                              );
                            }
                            if (canOpenNow) {
                              return (
                                <button
                                  type="button"
                                  disabled={isOpeningViewOnce}
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    if (!onOpenViewOnceMessage || isOpeningViewOnce) return;
                                    setIsOpeningViewOnce(true);
                                    try {
                                      const res = await onOpenViewOnceMessage(m);
                                      if (res) {
                                        setActiveViewOncePayload({
                                          msgId: m.id,
                                          sender: m.isAnonymous ? '匿名' : m.u,
                                          text: res.text,
                                          img: res.img,
                                        });
                                      }
                                    } finally {
                                      setIsOpeningViewOnce(false);
                                    }
                                  }}
                                  className="px-4 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 text-white border border-white/20 shadow-md flex items-center gap-2.5 text-xs font-black cursor-pointer transition active:scale-95"
                                >
                                  <span className="w-7 h-7 rounded-full border-2 border-white flex items-center justify-center text-xs font-black shrink-0 bg-white/15">1</span>
                                  <span className="text-left">
                                    <span className="block">{t('chat.viewOnceBadge')}</span>
                                    <span className="block text-[10px] font-bold opacity-85">{t('chat.viewOnceTapToOpen')}</span>
                                  </span>
                                </button>
                              );
                            }
                            return (
                              <div className={`px-3.5 py-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} flex items-center gap-2 text-xs font-bold opacity-70`}>
                                <span className="w-6 h-6 rounded-full border border-dashed border-slate-400 flex items-center justify-center text-[11px] font-black text-slate-400 shrink-0">1</span>
                                <span>{t('chat.viewOnceOpened')}</span>
                              </div>
                            );
                          })() : m.isSticker ? (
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
                              sanitizeImageSrc(displayMsgText) ? (
                                <img
                                  src={sanitizeImageSrc(displayMsgText)!}
                                  loading="lazy"
                                  decoding="async"
                                  className="max-w-[110px] sm:max-w-[120px] rounded-lg"
                                  referrerPolicy="no-referrer"
                                />
                              ) : null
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
                              <span
                                className={`${
                                  isSingleEmoji(displayMsgText)
                                    ? 'sticker-text text-5xl'
                                    : 'text-sm font-black bg-purple-100/40 dark:bg-purple-950/20 text-purple-600 dark:text-purple-400 px-3 py-2 rounded-xl border border-purple-200/30 dark:border-purple-800/20'
                                } select-none inline-block`}
                              >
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
                              {imgSrc &&
                                (isImageRevealed ? (
                                  <SpoilerImage
                                    src={imgSrc}
                                    isSpoiler={isSpoilerImage}
                                    imgClassName="max-w-full max-h-48 object-contain select-none transition duration-200 hover:opacity-95"
                                    containerClassName="relative inline-block overflow-hidden rounded-xl max-w-full"
                                    onZoomImage={setZoomedImage}
                                  />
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
                                    <Icon name="Image" size={14} />
                                    <span>画像を表示（通信節約中）</span>
                                  </button>
                                ))}
                              {displayMsgText &&
                                (() => {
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
                                            {formatSpoilerPreview(parsedReply.quotedPreview, t('spoiler.previewLabel'))}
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
                                  const parsedInvite = parsePrivateRoomInvite(displayMsgText, allRoomsList);
                                  if (parsedInvite) {
                                    const liveRoomName =
                                      allRoomsList.find((r) => r.id === parsedInvite.roomId)?.name || parsedInvite.roomName;
                                    const alreadyJoined = joinedPrivateRooms.includes(parsedInvite.roomId);
                                    return (
                                      <div className="space-y-2 min-w-0">
                                        <div className="flex items-center gap-1.5 text-[11px] font-black opacity-90">
                                          <Icon name="Lock" size={12} />
                                          <span>プライベートルーム招待</span>
                                        </div>
                                        <div className="font-black text-sm leading-snug break-words">「{liveRoomName}」</div>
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
                                            isMe ? 'bg-white text-purple-700 hover:bg-purple-50' : 'bg-purple-600 text-white hover:bg-purple-700'
                                          }`}
                                        >
                                          <Icon name="LogIn" size={13} />
                                          <span>{alreadyJoined ? 'このルームを開く' : 'パスワードなしで入室する'}</span>
                                        </button>
                                      </div>
                                    );
                                  }
                                  const parsedBlogCard = parseBlogWebhookCardMessage(displayMsgText);
                                  if (parsedBlogCard) {
                                    return (
                                      <BlogWebhookCard
                                        card={parsedBlogCard}
                                        isMe={isMe}
                                        styles={styles}
                                        onOpenBlog={(blogId, card) => onOpenBlogFromCard?.(blogId, card)}
                                      />
                                    );
                                  }
                                  return (
                                    <div className="space-y-1 min-w-0">
                                      {textMentionsUser(displayMsgText, loginUser?.id) && (
                                        <div
                                          className={`text-[10px] font-black flex items-center gap-1 ${
                                            isMe ? 'text-white/90' : 'text-purple-600 dark:text-purple-300'
                                          }`}
                                        >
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

                      <div
                        className={`flex flex-col text-[10px] text-slate-400 dark:text-slate-500 shrink-0 font-medium leading-none mb-1 select-none ${
                          isMe ? 'items-end' : 'items-start'
                        }`}
                      >
                        {(() => {
                          if (!isMe) return null;
                          const readEntries = resolveReadEntries(m);
                          const finalReadCount = Math.max(readEntries.length, getReadCount(m));

                          if (finalReadCount > 0) {
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReadReceiptModalMsg(m);
                                }}
                                title="既読したユーザーを表示"
                                aria-label={`既読したユーザーを表示（${finalReadCount}人）`}
                                className="text-[#85E249] dark:text-[#a0e75a] hover:bg-[#85E249]/10 hover:underline active:opacity-75 font-extrabold text-[10px] mb-0.5 px-1 py-0.5 -mr-1 rounded-md tracking-wider whitespace-nowrap bg-transparent border-0 cursor-pointer transition-colors"
                              >
                                既読{room.startsWith('dm_') ? '' : ` ${finalReadCount}`}
                              </button>
                            );
                          }
                          return null;
                        })()}
                        <span className="opacity-85 flex items-center gap-0.5">
                          {m.sealed && (
                            <span title={t('chat.sealedBadge')} aria-label={t('chat.sealedBadge')} className="inline-flex">
                              <Icon name="ShieldCheck" size={9} className="text-indigo-400" />
                            </span>
                          )}
                          {isMsgEncrypted && <Icon name="Lock" size={9} className="text-emerald-500" />}
                          {isBetaFeatureEnabled('disappearing_messages') && typeof m.expiresAt === 'number' && m.expiresAt > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 text-sky-500 dark:text-sky-400 font-black mr-0.5"
                              title="自動消滅メッセージ"
                            >
                              <Icon name="Timer" size={9} />
                              <span className="text-[8px]">{formatDisappearingRemaining(m.expiresAt, disappearingClockTick ?? muteClockTick)}</span>
                            </span>
                          )}
                          <span>{timeStr}</span>
                          {m.editedAt && <span className="text-[8px] opacity-75">(編集済)</span>}
                        </span>
                        {showDevMessageIds && m.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCopyDevText?.(String(m.id), 'メッセージID');
                            }}
                            title={`ID: ${String(m.id)} / time: ${String(m.time || '')}`}
                            className="mt-0.5 px-1 py-0.5 rounded bg-slate-500/15 hover:bg-emerald-500/20 text-[8.5px] font-mono text-slate-500 dark:text-emerald-300 border-0 cursor-pointer leading-none transition"
                          >
                            #{String(m.id).slice(0, 8)}·{typeof m.time === 'number' ? m.time % 100000 : ''}
                          </button>
                        )}
                      </div>
                    </div>

                    {m.reactions && Object.keys(m.reactions).some((k) => (m.reactions[k] || []).length > 0) && (
                      <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                        {Object.keys(m.reactions).map((emoji) => {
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
                    {(() => {
                      const thReplies = subThreadRepliesByRootId?.get(m.id);
                      if (!thReplies || thReplies.length === 0 || !onOpenSubThread) return null;
                      const latestReply = thReplies[thReplies.length - 1];
                      const latestText = formatSpoilerPreview(
                        stripSubThreadPrefix(getDisplayMessageText(latestReply) || '').trim(),
                        t('spoiler.previewLabel')
                      );
                      const latestAuthor = latestReply?.isAnonymous
                        ? '匿名'
                        : dbUsers?.[latestReply?.u]?.name || latestReply?.u || '';
                      return (
                        <div className={`flex mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenSubThread(m);
                            }}
                            className={`max-w-[260px] px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition hover:border-indigo-500 ${styles.borderMain} ${
                              theme === 'dark' ? 'bg-slate-900/75 text-indigo-300' : 'bg-indigo-50/80 text-indigo-700'
                            }`}
                          >
                            <Icon name="MessageSquare" size={12} className="shrink-0 text-indigo-500" />
                            <span className="font-black shrink-0 tabular-nums">{thReplies.length}件の返信</span>
                            {latestText && (
                              <span className={`truncate font-medium ${styles.textMuted}`}>
                                {latestAuthor ? `${latestAuthor}: ` : ''}{latestText}
                              </span>
                            )}
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {blockedDmPartnerId ? (
        <div
          className={`px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-t ${styles.bgCard} border-slate-200 dark:border-slate-800 z-30 shrink-0 flex items-center justify-between gap-3`}
          style={getCustomInlineStyle('card')}
        >
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Icon name="Ban" size={14} className="text-rose-500 shrink-0" />
            ブロック中のためメッセージを送信できません
          </span>
          {onUnblockDmPartner && (
            <button
              type="button"
              onClick={() => onUnblockDmPartner(blockedDmPartnerId)}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black border-0 cursor-pointer shrink-0 transition"
            >
              ブロック解除
            </button>
          )}
        </div>
      ) : !canSendMessages ? (
        <div
          className={`px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-t ${styles.bgCard} border-slate-200 dark:border-slate-800 z-30 shrink-0 flex items-center justify-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400`}
          style={getCustomInlineStyle('card')}
        >
          <Icon name="Lock" size={14} className="text-amber-500 shrink-0" />
          <span>現在のロール権限ではこのルームにメッセージを送信できません（閲覧専用）</span>
        </div>
      ) : (
      <div
        className={`px-2 pt-2 sm:p-4 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] sm:pb-[max(1rem,env(safe-area-inset-bottom,0px))] border-t ${styles.bgCard} border-slate-200 dark:border-slate-800 z-30 shrink-0`}
        style={getCustomInlineStyle('card')}
      >
        {isChatScheduleOpen &&
          (() => {
            const roomScheduledCount = scheduledPosts.filter((it) => it.kind === 'message' && it.roomId === room).length;
            const parsedChatSched = parseDateTimeLocalInput(chatScheduleInput);
            const isChatSchedValid = Boolean(parsedChatSched && parsedChatSched > Date.now() + 15000);
            const chatPresets = getScheduleQuickPresets();
            return (
              <div
                className={`mb-2 p-2.5 rounded-2xl border border-sky-500/35 ${
                  theme === 'dark' ? 'bg-slate-900/80' : 'bg-sky-50/80'
                } space-y-2 animate-fadeIn`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-sky-600 dark:text-sky-300 flex items-center gap-1.5 truncate">
                    <Icon name="Clock" size={13} />「{resolveRoomDisplayName(room)}」へ予約送信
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
                    className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-[16px] sm:text-xs font-bold border outline-none ${styles.bgInput} focus:border-sky-500`}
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

        {isMsgTimerMenuOpen &&
          isBetaFeatureEnabled('disappearing_messages') &&
          isDisappearingEligibleRoom(room) &&
          setMsgDisappearingOverrideMs && (
            <div className={`mb-2 p-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} space-y-2 animate-fadeIn`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-black text-sky-600 dark:text-sky-400">
                  <Icon name="Timer" size={13} />
                  <span>次の1通だけの消滅タイマー</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsMsgTimerMenuOpen(false)}
                  className="p-1 text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
                >
                  <Icon name="X" size={13} />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setMsgDisappearingOverrideMs(null);
                    setIsMsgTimerMenuOpen(false);
                  }}
                  className={`py-1.5 px-1 rounded-xl text-[10px] font-black border cursor-pointer transition ${
                    msgDisappearingOverrideMs === null
                      ? 'bg-sky-600 text-white border-sky-500'
                      : `${styles.bgInput} ${styles.borderMain} text-slate-600 dark:text-slate-300`
                  }`}
                >
                  部屋設定({formatDisappearingTtlLabel(activeDisappearingTtlMs)})
                </button>
                {DISAPPEARING_TIMER_OPTIONS.map((opt) => {
                  const selected = msgDisappearingOverrideMs === opt.ms;
                  return (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => {
                        setMsgDisappearingOverrideMs(opt.ms);
                        setIsMsgTimerMenuOpen(false);
                      }}
                      className={`py-1.5 px-1 rounded-xl text-[10px] font-black border cursor-pointer transition ${
                        selected
                          ? 'bg-sky-600 text-white border-sky-500'
                          : `${styles.bgInput} ${styles.borderMain} text-slate-600 dark:text-slate-300`
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        <PolicyWarningBanner
          text={input}
          options={{
            context: 'message',
            isConfidential: room.startsWith('dm_') || room.startsWith('pri_'),
          }}
          compact
          className="mb-2"
        />

        {isMobileAttachTrayOpen && (
          <div
            className={`sm:hidden mb-2 p-2 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} grid ${
              isPollGiftRoom ? 'grid-cols-5' : 'grid-cols-3'
            } gap-1.5 animate-fadeIn`}
          >
            <button
              type="button"
              onClick={() => {
                setIsMobileAttachTrayOpen(false);
                chatFileInputRef.current?.click();
              }}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 border-0 cursor-pointer active:scale-95 transition"
            >
              <Icon name="Image" size={18} />
              <span className="text-[10px] font-black">画像</span>
            </button>
            {isPollGiftRoom && (
              <button
                type="button"
                onClick={() => {
                  setIsMobileAttachTrayOpen(false);
                  setIsQuickPollModalOpen(true);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border-0 cursor-pointer active:scale-95 transition"
              >
                <Icon name="BarChart3" size={18} />
                <span className="text-[10px] font-black">投票</span>
              </button>
            )}
            {isPollGiftRoom && (
              <button
                type="button"
                onClick={() => {
                  setIsMobileAttachTrayOpen(false);
                  setIsQuickGiftModalOpen(true);
                }}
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
                isChatScheduleOpen ? 'bg-sky-600 text-white shadow-sm' : 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
              }`}
            >
              <Icon name="Clock" size={18} />
              <span className="text-[10px] font-black">予約</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAnonymousPost(!isAnonymousPost);
                setIsMobileAttachTrayOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border-0 cursor-pointer active:scale-95 transition ${
                isAnonymousPost ? 'bg-purple-600 text-white shadow-sm' : 'bg-slate-500/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Icon name="EyeOff" size={18} />
              <span className="text-[10px] font-black">{isAnonymousPost ? '名前非表示 ON' : '名前非表示 OFF'}</span>
            </button>
            {isBetaFeatureEnabled('disappearing_messages') &&
              isDisappearingEligibleRoom(room) &&
              setMsgDisappearingOverrideMs && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileAttachTrayOpen(false);
                    setIsMsgTimerMenuOpen((v) => !v);
                  }}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border-0 cursor-pointer active:scale-95 transition ${
                    msgDisappearingOverrideMs !== null || isMsgTimerMenuOpen
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                  }`}
                >
                  <Icon name="Timer" size={18} />
                  <span className="text-[10px] font-black">
                    {msgDisappearingOverrideMs !== null
                      ? formatDisappearingTtlLabel(msgDisappearingOverrideMs)
                      : '消滅'}
                  </span>
                </button>
              )}
            {room.startsWith('dm_') && setIsViewOncePost && (
              <button
                type="button"
                onClick={() => {
                  setIsViewOncePost(!isViewOncePost);
                  setIsMobileAttachTrayOpen(false);
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border-0 cursor-pointer active:scale-95 transition ${
                  isViewOncePost ? 'bg-indigo-600 text-white shadow-sm' : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                }`}
              >
                <span className="w-[18px] h-[18px] rounded-full border-2 border-current flex items-center justify-center text-[10px] font-black leading-none">1</span>
                <span className="text-[10px] font-black">{t('chat.viewOnceToggle')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsMobileAttachTrayOpen(false);
                const el = chatMessageInputRef.current;
                const start = el?.selectionStart ?? input.length;
                const end = el?.selectionEnd ?? input.length;
                const { nextText, nextStart, nextEnd } = wrapSelectionWithSpoiler(input, start, end);
                setInput(nextText.slice(0, 1000));
                requestAnimationFrame(() => {
                  const target = chatMessageInputRef.current;
                  if (target) {
                    target.focus();
                    target.setSelectionRange(Math.min(nextStart, 1000), Math.min(nextEnd, 1000));
                  }
                });
              }}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border-0 cursor-pointer active:scale-95 transition bg-slate-500/10 text-slate-700 dark:text-slate-200"
            >
              <span className="text-[13px] font-mono font-black leading-[18px]">||</span>
              <span className="text-[10px] font-black">{t('spoiler.imageToggleShort')}</span>
            </button>
          </div>
        )}

        <div className="flex gap-1.5 sm:gap-2 items-center relative min-w-0">
          {isStickerMenuOpen &&
            (() => {
              const customEmojisList = myCustomStickers.filter((s) => s?.isCustomEmoji && s?.imageUrl);
              const customStickersList = myCustomStickers.filter((s) => !s?.isCustomEmoji && s?.imageUrl);
              const baseTabs: any[] = [
                {
                  id: 'basic_emoji',
                  icon: '😀',
                  label: '基本',
                  price: 0,
                  items: ['😀', '😂', '🥹', '😍', '😭', '😡', '👍', '🙏', '🎉', '💡', '🔥', '👀', '🫶', '🫡', '✨', '💯'],
                },
                {
                  id: 'my_custom_emojis',
                  icon: '✨',
                  label: '自作絵文字',
                  price: 0,
                  customItems: customEmojisList,
                  isCustomEmojiTab: true,
                },
                ...(customStickersList.length > 0
                  ? [{ id: 'my_custom_stickers', icon: '🎨', label: 'マイスタンプ', price: 0, customItems: customStickersList }]
                  : []),
                ...shopStickerPacks.map((p) => ({ id: p.id, ...p, price: 0 })),
              ];
              const activePack = baseTabs.find((p) => p.id === activeStickerTab) || baseTabs[0];
              return (
                <div
                  className={`absolute bottom-full mb-3 left-0 w-[min(19rem,calc(100vw-1.5rem))] h-72 sm:h-80 ${styles.bgCardInner} border ${styles.borderMain} rounded-2xl shadow-xl flex flex-col overflow-hidden z-50`}
                >
                  <div className="flex border-b overflow-x-auto no-scrollbar">
                    {baseTabs.map((pack) => {
                      if (pack.price > 0 && !loginUser?.unlockedStickers?.[pack.id]) return null;
                      return (
                        <button
                          key={pack.id}
                          onClick={() => setActiveStickerTab(pack.id)}
                          title={pack.label || pack.name || ''}
                          className={`p-2.5 sm:p-3 shrink-0 flex items-center gap-1 ${
                            activePack.id === pack.id ? 'bg-purple-600/20 border-b-2 border-purple-500' : 'opacity-60 hover:opacity-100'
                          }`}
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
                          <p className="text-[11px] font-bold leading-relaxed">
                            まだオリジナル絵文字がありません。スタンプメーカーから作れます！
                          </p>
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
                            {item.startsWith('data:') ? (
                              <img src={item} loading="lazy" decoding="async" className="max-h-[60px] object-contain rounded-lg" />
                            ) : (
                              item
                            )}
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
                theme === 'dark' ? 'bg-slate-900/95 border-slate-700 text-white' : 'bg-white/95 border-slate-200 text-slate-800'
              }`}
            >
              <div className="min-w-0 flex-1 border-l-[3.5px] border-purple-500 pl-2.5">
                <div className="text-[11px] font-black text-purple-600 dark:text-purple-400 truncate">@{replyingToMsg.u} に返信</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-300 truncate">{replyingToMsg.preview}</div>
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

          {typingIndicatorText && !replyingToMsg && !chatSelectedImage && !mediaUploadStatus && (
            <div
              role="status"
              aria-live="polite"
              className={`absolute bottom-full mb-1.5 left-3 sm:left-4 px-2.5 py-1 rounded-full border shadow-sm flex items-center gap-1.5 text-[10.5px] font-bold pointer-events-none z-[42] animate-fadeIn ${
                theme === 'dark'
                  ? 'bg-slate-900/90 border-slate-700/80 text-purple-300'
                  : 'bg-white/90 border-slate-200 text-purple-600'
              }`}
            >
              <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                <span className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '300ms' }} />
              </span>
              <span className="truncate max-w-[240px]">{typingIndicatorText}</span>
            </div>
          )}

          {chatSelectedImage && !mediaUploadStatus && (
            <div className="absolute bottom-full mb-3 left-2 sm:left-4 p-2 rounded-2xl bg-black/85 border border-white/10 flex items-center gap-2 z-[45] shadow-lg">
              <div className="relative overflow-hidden rounded-lg">
                <img
                  src={chatSelectedImage}
                  className={`max-h-16 rounded-lg pointer-events-none transition duration-200 ${
                    chatImageSpoiler ? 'blur-md brightness-75 scale-105' : ''
                  }`}
                />
              </div>
              {setChatImageSpoiler && (
                <button
                  type="button"
                  onClick={() => setChatImageSpoiler(!chatImageSpoiler)}
                  aria-pressed={chatImageSpoiler}
                  title={t('spoiler.imageToggle')}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer flex items-center gap-1 transition ${
                    chatImageSpoiler
                      ? 'bg-purple-600 border-purple-400 text-white shadow-sm'
                      : 'bg-white/10 border-white/20 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <Icon name={chatImageSpoiler ? 'EyeOff' : 'Eye'} size={12} />
                  <span>{t('spoiler.imageToggleShort')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setChatSelectedImage(null);
                  setChatImageSpoiler?.(false);
                }}
                className="p-1 bg-rose-500 text-white rounded-full hover:bg-rose-600 border-0 cursor-pointer flex"
              >
                <Icon name="X" size={10} />
              </button>
            </div>
          )}

          <input
            ref={chatFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e: any) => {
              const file = e.target.files?.[0];
              if (file) {
                handleMediaFileSelect(file, 'chat');
              }
              e.target.value = '';
            }}
          />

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
            {isPollGiftRoom &&
              !isMobileAttachTrayOpen &&
              coinGifts.some((g) => g.roomId === room && g.toUser === loginUser.id && g.status === 'pending') && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
              )}
          </button>

          <button
            onClick={() => {
              setIsStickerMenuOpen(!isStickerMenuOpen);
              setIsMobileAttachTrayOpen(false);
            }}
            className="p-1.5 sm:p-2.5 text-slate-500 hover:text-amber-500 bg-transparent border-0 cursor-pointer shrink-0"
            aria-label="スタンプ"
          >
            <Icon name="Smile" size={20} />
          </button>

          <button
            onClick={() => chatFileInputRef.current?.click()}
            className="hidden sm:inline-flex p-2.5 text-slate-500 hover:text-purple-500 bg-transparent border-0 cursor-pointer shrink-0"
            aria-label="画像送信"
            title="画像送信"
          >
            <Icon name="Image" size={17} />
          </button>

          <button
            type="button"
            onClick={() => {
              const el = chatMessageInputRef.current;
              const start = el?.selectionStart ?? input.length;
              const end = el?.selectionEnd ?? input.length;
              const { nextText, nextStart, nextEnd } = wrapSelectionWithSpoiler(input, start, end);
              setInput(nextText.slice(0, 1000));
              requestAnimationFrame(() => {
                const target = chatMessageInputRef.current;
                if (target) {
                  target.focus();
                  target.setSelectionRange(Math.min(nextStart, 1000), Math.min(nextEnd, 1000));
                }
              });
            }}
            className="hidden sm:inline-flex items-center justify-center px-2 py-1.5 rounded-xl text-slate-500 hover:text-purple-500 hover:bg-black/5 dark:hover:bg-white/5 bg-transparent border-0 cursor-pointer shrink-0 font-mono text-xs font-black"
            title={t('spoiler.wrapBtn')}
            aria-label={t('spoiler.wrapBtn')}
          >
            ||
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

          {isBetaFeatureEnabled('disappearing_messages') &&
            isDisappearingEligibleRoom(room) &&
            setMsgDisappearingOverrideMs && (
              <button
                type="button"
                onClick={() => setIsMsgTimerMenuOpen((v) => !v)}
                className={`hidden sm:inline-flex items-center gap-1 relative px-2 py-2 rounded-xl bg-transparent border-0 cursor-pointer shrink-0 transition ${
                  msgDisappearingOverrideMs !== null || isMsgTimerMenuOpen
                    ? 'text-sky-500 bg-sky-500/10'
                    : 'text-slate-500 hover:text-sky-500'
                }`}
                title="次のメッセージの消滅タイマーを設定"
                aria-label="メッセージごとの消滅タイマー"
              >
                <Icon name="Timer" size={17} />
                {msgDisappearingOverrideMs !== null && (
                  <span className="text-[10px] font-black leading-none">
                    {formatDisappearingTtlLabel(msgDisappearingOverrideMs)}
                  </span>
                )}
              </button>
            )}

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
            onChange={(e) => {
              const val = e.target.value;
              const caret = e.target.selectionStart;
              setInput(val);
              onChatInputTyping?.(val);
              const active = getActiveMentionQuery(val, caret);
              setMentionContext(active ? { target: 'chat', query: active.query, caret } : null);
            }}
            onClick={(e) => {
              const el = e.currentTarget;
              const active = getActiveMentionQuery(el.value, el.selectionStart);
              setMentionContext(active ? { target: 'chat', query: active.query, caret: el.selectionStart } : null);
            }}
            onBlur={() => {
              onChatTypingStop?.();
              setTimeout(() => {
                setMentionContext((cur) => (cur?.target === 'chat' ? null : cur));
              }, 150);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && mentionContext?.target === 'chat') {
                setMentionContext(null);
                return;
              }
              if (e.key === 'Enter') {
                onChatTypingStop?.();
                setMentionContext((cur) => (cur?.target === 'chat' ? null : cur));
                handleSendMessage();
              }
            }}
          />
          {room.startsWith('dm_') && setIsViewOncePost && (
            <button
              type="button"
              onClick={() => setIsViewOncePost(!isViewOncePost)}
              className={`hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-xl transition border-0 cursor-pointer shrink-0 ${
                isViewOncePost
                  ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/50'
                  : 'text-slate-400 hover:text-indigo-500 bg-black/5 dark:bg-white/5'
              }`}
              title={t('chat.viewOnceToggle')}
              aria-label={t('chat.viewOnceToggle')}
            >
              <span className="w-5 h-5 rounded-full border-2 border-current flex items-center justify-center text-[10px] font-black leading-none">1</span>
            </button>
          )}
          <button
            onClick={() => setIsAnonymousPost(!isAnonymousPost)}
            className={`hidden sm:inline-flex p-2.5 rounded-xl transition ${
              isAnonymousPost ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-400 bg-black/5 dark:bg-white/5'
            } border-0 cursor-pointer shrink-0`}
            title="表示名を非表示（内部IDは記録）"
          >
            <Icon name="EyeOff" size={16} />
          </button>
          <button
            onClick={handleSendMessage}
            className="p-2.5 sm:p-3 bg-blue-500 hover:bg-blue-600 text-white rounded-full sm:rounded-2xl shadow transition border-0 cursor-pointer shrink-0 flex items-center justify-center active:scale-95"
            style={getCustomInlineStyle('primary')}
            aria-label="送信"
          >
            <Icon name="Send" size={16} />
          </button>
        </div>
      </div>
      )}
      {liveReadReceiptMsg && (
        <Suspense fallback={null}>
          <ReadReceiptModal
            isOpen={Boolean(liveReadReceiptMsg)}
            entries={resolveReadEntries(liveReadReceiptMsg)}
            messagePreview={
              isViewOnceMessage(liveReadReceiptMsg)
                ? t('talks.viewOncePreview')
                : liveReadReceiptMsg.isSticker
                ? '[スタンプ]'
                : formatSpoilerPreview(getDisplayMessageText(liveReadReceiptMsg), t('spoiler.previewLabel')) ||
                  (getDisplayMessageImage(liveReadReceiptMsg) ? '[画像・メディア]' : '')
            }
            dbUsers={dbUsers}
            styles={styles}
            renderAvatarBox={renderAvatarBox}
            onSelectUser={(uidTarget) => setProfileTarget(uidTarget)}
            onClose={() => setReadReceiptModalMsg(null)}
          />
        </Suspense>
      )}
      {activeViewOncePayload && (
        <div
          className="fixed inset-0 z-[99995] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setActiveViewOncePayload(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-slate-950 border border-indigo-500/40 rounded-3xl p-5 shadow-2xl space-y-4 text-white"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-full border-2 border-indigo-400 flex items-center justify-center text-xs font-black text-indigo-300 shrink-0">1</span>
                <div className="min-w-0">
                  <div className="text-sm font-black truncate">{t('chat.viewOnceModalTitle')}</div>
                  <div className="text-[11px] text-slate-400 truncate">@{activeViewOncePayload.sender}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveViewOncePayload(null)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white border-0 cursor-pointer"
                aria-label={t('chat.viewOnceClose')}
              >
                <Icon name="X" size={16} />
              </button>
            </div>
            <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-[11px] font-bold text-amber-200 flex items-center gap-2">
              <Icon name="AlertTriangle" size={14} className="shrink-0" />
              <span>{t('chat.viewOnceWarning')}</span>
            </div>
            <div className="space-y-3 max-h-[60dvh] overflow-y-auto select-none">
              {activeViewOncePayload.img && sanitizeImageSrc(activeViewOncePayload.img) && (
                <img
                  src={sanitizeImageSrc(activeViewOncePayload.img)!}
                  alt=""
                  className="w-full max-h-[45dvh] object-contain rounded-2xl bg-black/40"
                  referrerPolicy="no-referrer"
                />
              )}
              {activeViewOncePayload.text && (
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed bg-white/5 rounded-2xl p-4">
                  {activeViewOncePayload.text}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveViewOncePayload(null)}
              className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black border-0 cursor-pointer transition"
            >
              {t('chat.viewOnceClose')}
            </button>
          </div>
        </div>
      )}
      {activeSubThreadRootId && onCloseSubThread && onSendSubThreadReply && (() => {
        const rootMsg = visibleRoomMsgs.find((item) => item?.id === activeSubThreadRootId);
        if (!rootMsg) return null;
        const replies = subThreadRepliesByRootId?.get(rootMsg.id) || [];
        return (
          <Suspense fallback={null}>
            <SubThreadDrawer
              rootMessage={rootMsg}
              replies={replies}
              room={room}
              theme={theme}
              styles={styles}
              loginUser={loginUser}
              isAdmin={isAdmin}
              dbUsers={dbUsers}
              getDisplayMessageText={getDisplayMessageText}
              getDisplayMessageImage={(m) => getDisplayMessageImage(m) || ''}
              renderAvatarBox={(userId, sizeClass, isAnon) => renderAvatarBox(userId, Boolean(isAnon), sizeClass)}
              renderTextWithLinksAndTags={renderTextWithLinksAndTags}
              onSendReply={onSendSubThreadReply}
              onDeleteReply={onDeleteSubThreadReply}
              onToggleReaction={handleToggleReaction}
              onOpenBlogCard={onOpenBlogFromCard}
              onZoomImage={(src) => setZoomedImage(src)}
              onClose={onCloseSubThread}
            />
          </Suspense>
        );
      })()}
    </div>
  );
};

export default React.memo(ChatRoomView);
