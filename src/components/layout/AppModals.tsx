import React, { Suspense } from 'react';
import { fb } from '../../firebase/firebase';
import { getDocRef, stripSensitiveUserFields } from '../../lib/firebase/refs';
import { safeStorage } from '../../lib/storage/storage';
import { persistListLight, persistMessagesLight, persistUsersLight } from '../../lib/storage/persistLight';
import { compressImage } from '../../lib/media/imageCompress';
import { hashNewInput } from '../../lib/security/passwordHash';
import { generateSecureId, sanitizeImageSrc, sanitizeMessageText } from '../../lib/security/quantumCrypto';
import { generateRecoveryPassphrase } from '../../lib/security/e2ee';
import { extractSingleReactionEmoji, parseQuotedReplyMessage } from '../../lib/chat/roomHelpers';
import { formatSpoilerPreview } from '../../lib/chat/spoiler';
import { getMessageReadEntries } from '../../lib/chat/readReceiptHelpers';
import {
  canViewTweet,
  getEffectiveTweetVisibility,
  getFollowerIds,
  getFollowingIds,
  getMutualFollowIds,
  getUserTimelineVisibility,
} from '../../lib/social/timelinePrivacyHelpers';
import OfficialBadge, { isOfficialUserVerified } from '../common/OfficialBadge';
import { UserLabel } from '../common/UserIdentity';
import ConfirmDeleteModal from '../common/ConfirmDeleteModal';
import PolicyViolationModal from '../common/PolicyViolationModal';
import type { AppThemeStyles } from '../../lib/constants/themeStyles';
import { submitGithubBugIssue } from '../../lib/network/githubIssue';
import { lazyWithRetry } from '../../lib/network/lazyWithRetry';
import { confirmDialog } from '../../lib/ui/appDialog';

const ImageLightboxModal = lazyWithRetry(() =>
  import('../common/ImageLightboxModal').then((m) => ({ default: m.ImageLightboxModal }))
);
const AppSettingsModal = lazyWithRetry(() => import('../settings/AppSettingsModal'));
const ScheduledPostsModal = lazyWithRetry(() => import('../social/modals/ScheduledPostsModal'));
const RoomPickerModal = lazyWithRetry(() =>
  import('../chat/modals/RoomModals').then((m) => ({ default: m.RoomPickerModal }))
);
const BroadcastModal = lazyWithRetry(() =>
  import('../chat/modals/RoomModals').then((m) => ({ default: m.BroadcastModal }))
);
const InviteFriendModal = lazyWithRetry(() =>
  import('../chat/modals/RoomModals').then((m) => ({ default: m.InviteFriendModal }))
);
const BugReportModal = lazyWithRetry(() =>
  import('../chat/modals/RoomModals').then((m) => ({ default: m.BugReportModal }))
);
const ReportModal = lazyWithRetry(() =>
  import('../chat/modals/RoomModals').then((m) => ({ default: m.ReportModal }))
);
const MandatoryE2eeModal = lazyWithRetry(() =>
  import('../chat/modals/RoomModals').then((m) => ({ default: m.MandatoryE2eeModal }))
);
const StoryViewModal = lazyWithRetry(() =>
  import('../social/modals/SecondaryModals').then((m) => ({ default: m.StoryViewModal }))
);
const StoryFormModal = lazyWithRetry(() =>
  import('../social/modals/SecondaryModals').then((m) => ({ default: m.StoryFormModal }))
);
const ProfileModal = lazyWithRetry(() =>
  import('../social/modals/SecondaryModals').then((m) => ({ default: m.ProfileModal }))
);
const SelectedReelTweetModal = lazyWithRetry(() =>
  import('../social/modals/SecondaryModals').then((m) => ({ default: m.SelectedReelTweetModal }))
);
const LineContextMenuModal = lazyWithRetry(() =>
  import('../social/modals/SecondaryModals').then((m) => ({ default: m.LineContextMenuModal }))
);
const EditPostModal = lazyWithRetry(() =>
  import('../social/modals/SecondaryModals').then((m) => ({ default: m.EditPostModal }))
);
const TweetComposerModal = lazyWithRetry(() => import('../social/modals/TweetComposerModal'));
const ChatActionSheetModal = lazyWithRetry(() =>
  import('../chat/modals/ChatExtraModals').then((m) => ({ default: m.ChatActionSheetModal }))
);
const ChatDeleteConfirmModal = lazyWithRetry(() =>
  import('../chat/modals/ChatExtraModals').then((m) => ({ default: m.ChatDeleteConfirmModal }))
);
const PrivateRoomDeleteConfirmModal = lazyWithRetry(() =>
  import('../chat/modals/ChatExtraModals').then((m) => ({ default: m.PrivateRoomDeleteConfirmModal }))
);
const ManageRolesModal = lazyWithRetry(() =>
  import('../chat/modals/ChatExtraModals').then((m) => ({ default: m.ManageRolesModal }))
);
const AvatarResetModal = lazyWithRetry(() =>
  import('../chat/modals/ChatExtraModals').then((m) => ({ default: m.AvatarResetModal }))
);
const PrivateRoomsLegacyModal = lazyWithRetry(() =>
  import('../chat/modals/ChatExtraModals').then((m) => ({ default: m.PrivateRoomsLegacyModal }))
);
const FriendQrModal = lazyWithRetry(() => import('../social/modals/FriendQrModal'));
const RoomSettingsModal = lazyWithRetry(() => import('../chat/modals/RoomSettingsModal'));
const RoomMembersModal = lazyWithRetry(() => import('../chat/modals/RoomMembersModal'));
const PollComposerModal = lazyWithRetry(() =>
  import('../chat/modals/PollsGiftsModals').then((m) => ({ default: m.PollComposerModal }))
);
const CoinGiftModal = lazyWithRetry(() =>
  import('../chat/modals/PollsGiftsModals').then((m) => ({ default: m.CoinGiftModal }))
);
const BookmarkPickerModal = lazyWithRetry(() =>
  import('../social/modals/BookmarkModals').then((m) => ({ default: m.BookmarkPickerModal }))
);
const BookmarkListEditModal = lazyWithRetry(() =>
  import('../social/modals/BookmarkModals').then((m) => ({ default: m.BookmarkListEditModal }))
);
const RoomBookmarksDrawer = lazyWithRetry(() =>
  import('../social/modals/BookmarkModals').then((m) => ({ default: m.RoomBookmarksDrawer }))
);
const ShareBookmarkListModal = lazyWithRetry(() =>
  import('../social/modals/BookmarkModals').then((m) => ({ default: m.ShareBookmarkListModal }))
);
const NotificationInboxModal = lazyWithRetry(() =>
  import('../chat/modals/MentionsInboxModals').then((m) => ({ default: m.NotificationInboxModal }))
);
const TimelinePrivacyModal = lazyWithRetry(() => import('../social/modals/TimelinePrivacyModal'));
const StickerReactionSheet = lazyWithRetry(() =>
  import('../social/modals/EcosystemModals').then((m) => ({ default: m.StickerReactionSheet }))
);
const PublicCheerSheet = lazyWithRetry(() =>
  import('../social/modals/EcosystemModals').then((m) => ({ default: m.PublicCheerSheet }))
);
const ShopItemPreviewSheet = lazyWithRetry(() =>
  import('../social/modals/EcosystemModals').then((m) => ({ default: m.ShopItemPreviewSheet }))
);
const CreatorShowcaseModal = lazyWithRetry(() =>
  import('../social/modals/EcosystemModals').then((m) => ({ default: m.CreatorShowcaseModal }))
);
const MissionsModal = lazyWithRetry(() =>
  import('../social/modals/EcosystemModals').then((m) => ({ default: m.MissionsModal }))
);
const FrameCreatorModal = lazyWithRetry(() =>
  import('../social/modals/EcosystemModals').then((m) => ({ default: m.FrameCreatorModal }))
);
const ReadReceiptModal = lazyWithRetry(() => import('../chat/modals/ReadReceiptModal'));

export const AppModals: React.FC<any> = (p) => {
  const [readReceiptModalMsg, setReadReceiptModalMsg] = React.useState<any | null>(null);
  const {
    theme,
    styles,
    getCustomInlineStyle,
    activeCustomTheme,
    loginUser,
    setLoginUser,
    activeUserAuthRecord,
    isAdmin,
    adminUsers,
    isPending,
    setIsPending,
    lowDataMode,
    room,
    setRoom,
    isChatRoom,
    isPollGiftRoom,
    dbUsers,
    setDbUsers,
    tweets,
    blogs,
    allMessages,
    setAllMessages,
    allFriends,
    allRoomsList,
    publicRooms,
    threadRooms,
    joinedPrivateRooms,
    stories,
    setStories,
    banList,
    deletedDocIds,
    setDeletedDocIds,
    showToast,
    renderAvatarBox,
    renderTextWithLinksAndTags,
    renderTweetCard,
    getUnreadCount,
    renderUnreadBadge,
    appSettingsSharedProps,
    setTimelineTab,
    setSelectedHashTag,
    setFocusedTweetId,
    setShopTab,
    isTweetFormOpen,
    setIsTweetFormOpen,
    tweetTextAreaRef,
    fileInputRef,
    tweetInput,
    setTweetInput,
    mentionContext,
    setMentionContext,
    mentionCandidates,
    tweetHashtags,
    setTweetHashtags,
    tweetHashtagInput,
    handleHashtagInputChange,
    handleHashtagKeyDown,
    handleAddHashtag,
    handleRemoveHashtag,
    mediaUploadStatus,
    selectedImage,
    setSelectedImage,
    tweetImageSpoiler,
    setTweetImageSpoiler,
    handleMediaFileSelect,
    isAnonymousPost,
    setIsAnonymousPost,
    tweetPostVisibility,
    setTweetPostVisibility,
    setTweetPrivacyTarget,
    tweetPrivacyTarget,
    tweetChallengeTag,
    setTweetChallengeTag,
    setBlogChallengeTag,
    shopFrames,
    activeTweetFrameId,
    handleApplyFrame,
    isTweetScheduleOpen,
    setIsTweetScheduleOpen,
    tweetScheduleInput,
    setTweetScheduleInput,
    handleScheduleTweet,
    handlePostTweet,
    isTweetStickerMenuOpen,
    setIsTweetStickerMenuOpen,
    shopStickerPacks,
    shopThemes,
    activeStickerTab,
    setActiveStickerTab,
    handlePostTweetSticker,
    isQuickPollModalOpen,
    setIsQuickPollModalOpen,
    isQuickGiftModalOpen,
    setIsQuickGiftModalOpen,
    isPollGiftBusy,
    coinGifts,
    resolveDmParticipants,
    resolveDmParticipantsAsync,
    handleCreatePoll,
    handleSendCoinGift,
    handleClaimCoinGift,
    handleCancelCoinGift,
    isBroadcastModalOpen,
    setIsBroadcastModalOpen,
    isInviteModalOpen,
    setIsInviteModalOpen,
    resolveUserUids,
    deriveAesKeyForRoom,
    encryptTextWithinLimit,
    triggerPushForMessage,
    isPublicRoomModalOpen,
    setIsPublicRoomModalOpen,
    isThreadRoomModalOpen,
    setIsThreadRoomModalOpen,
    roomSearchQuery,
    setRoomSearchQuery,
    newRoomNameInput,
    setNewRoomNameInput,
    handleCreatePublicOrThreadRoom,
    isPrivateMode,
    setIsPrivateMode,
    setTalksHubTab,
    joinPrivateId,
    setJoinPrivateId,
    joinPrivatePass,
    setJoinPrivatePass,
    newPrivateName,
    setNewPrivateName,
    newPrivatePass,
    setNewPrivatePass,
    handleLeavePrivateRoom,
    handleJoinPrivateRoom,
    handleCreatePrivateRoom,
    activeStoryUser,
    setActiveStoryUser,
    currentStoryIndex,
    setCurrentStoryIndex,
    isStoryFormOpen,
    setIsStoryFormOpen,
    storyInput,
    setStoryInput,
    storyImage,
    setStoryImage,
    handlePostStory,
    profileTarget,
    setProfileTarget,
    isEditingProfile,
    setIsEditingProfile,
    profileAvatarUrlInput,
    setProfileAvatarUrlInput,
    profileStatusMsgInput,
    setProfileStatusMsgInput,
    profilePasswordInput,
    setProfilePasswordInput,
    profileFollowTab,
    setProfileFollowTab,
    setIsPrivacyModalOpen,
    isPrivacyModalOpen,
    handleAdminSetOfficialVerified,
    openFriendQrModal,
    handleToggleFollow,
    handleAddFriendById,
    setAvatarResetTarget,
    avatarResetTarget,
    avatarResetReasonInput,
    setAvatarResetReasonInput,
    handleAdminResetAvatar,
    handleAddBan,
    onOpenProfileCard,
    activeTimeouts,
    onSetUserTimeout,
    handleToggleTweetPin,
    setSelectedBlog,
    selectedReelTweet,
    setSelectedReelTweet,
    setZoomedImage,
    zoomedImage,
    notificationsOpen,
    setNotificationsOpen,
    inboxNotifications,
    notifications,
    handleMarkInboxNotificationRead,
    handleMarkAllInboxNotificationsRead,
    handleClearAllInboxNotifications,
    handleNavigateInboxItem,
    handleUpdateTimelineVisibility,
    handleUpdateTweetVisibility,
    isSettingsOpen,
    setIsSettingsOpen,
    policyViolationModal,
    setPolicyViolationModal,
    confirmTweetDeleteTarget,
    setConfirmTweetDeleteTarget,
    handleDeleteTweet,
    confirmDeleteTarget,
    setConfirmDeleteTarget,
    handleDeleteMessage,
    confirmReplyDeleteTarget,
    setConfirmReplyDeleteTarget,
    handleDeleteReply,
    confirmNewsDeleteTarget,
    setConfirmNewsDeleteTarget,
    handleDeleteNews,
    managingRolesForUser,
    setManagingRolesForUser,
    tempRoles,
    setTempRoles,
    isBugReportModalOpen,
    setIsBugReportModalOpen,
    bugReportText,
    setBugReportText,
    bugReportImage,
    setBugReportImage,
    isReportModalOpen,
    setIsReportModalOpen,
    reportTarget,
    setReportTarget,
    reportReason,
    setReportReason,
    lineContextMenuMsg,
    setLineContextMenuMsg,
    getDisplayMessageText,
    getDisplayMessageImage,
    findExistingBookmark,
    handleToggleReaction,
    openEditPostModal,
    setReplyingToMsg,
    chatMessageInputRef,
    handleSaveOrOpenBookmark,
    editingPostTarget,
    setEditingPostTarget,
    editPostText,
    setEditPostText,
    editPostVisibility,
    setEditPostVisibility,
    editBlogTitle,
    setEditBlogTitle,
    editBlogList,
    setEditBlogList,
    editBlogContent,
    setEditBlogContent,
    editBlogIsCollaborative,
    setEditBlogIsCollaborative,
    editBlogCollaborators,
    setEditBlogCollaborators,
    remoteBlogConflict,
    onReloadRemoteBlog,
    handleSaveEditedPost,
    editBlogNotifyRoomId,
    setEditBlogNotifyRoomId,
    blogNotifyRoomOptions,
    onOpenSubThread,
    isFriendQrModalOpen,
    setIsFriendQrModalOpen,
    friendQrTab,
    pendingQrToken,
    setPendingQrToken,
    issueOneTimeQrToken,
    revokeQrToken,
    subscribeToQrToken,
    lookupOneTimeQrToken,
    redeemOneTimeQrToken,
    bookmarkPickerTarget,
    setBookmarkPickerTarget,
    bookmarkLists,
    bookmarks,
    handleToggleBookmarkListMembership,
    handleCreateOrUpdateBookmarkList,
    handleUpdateBookmarkNote,
    handleRemoveBookmark,
    isBookmarkBusy,
    isBookmarkListEditOpen,
    setIsBookmarkListEditOpen,
    editingBookmarkList,
    setEditingBookmarkList,
    handleDeleteBookmarkList,
    isRoomBookmarksOpen,
    setIsRoomBookmarksOpen,
    resolveRoomDisplayName,
    setInput,
    handleShareBookmarkListToRoom,
    sharingBookmarkList,
    setSharingBookmarkList,
    getShareRoomOptions,
    isRoomSettingsOpen,
    setIsRoomSettingsOpen,
    effectiveMutedRooms,
    muteClockTick,
    isMuteSaving,
    handleSetRoomMute,
    handleUnmuteRoom,
    currentRoomE2eeState,
    currentRoomSafetyNumber,
    currentPeerTrust,
    markPeerSafetyVerified,
    clearPeerSafetyVerified,
    activeDisappearingTtlMs,
    isSavingDisappearing,
    handleSetDisappearingTtl,
    handleUpdateMessageDisappearingTtl,
    privateRoomE2eeKeys,
    handleSavePrivateRoomE2eeKey,
    generateRandomRoomPassphrase,
    handleCopyE2eeText,
    isRoomHiddenInList,
    handleUnhideRoom,
    handleHideRoom,
    handleDeleteChatLocal,
    isUserPrivateRoomAdmin,
    isPrivateRoomCreatorOrAdmin,
    getRoomPermissionsForUser,
    getRoomCustomRoles,
    getRoomBansMap,
    isDeletingPrivateRoom,
    handleDeletePrivateRoomPermanently,
    currentRoomMembersInfo,
    getRoomGroupRoles,
    handleSaveGroupRole,
    handleRemoveGroupRole,
    handleSaveCustomRoomRole,
    handleDeleteCustomRoomRole,
    handleKickPrivateRoomMember,
    handleTogglePrivateRoomBan,
    blockedUsers,
    handleToggleBlockUser,
    resolveDmPeerId,
    isMandatoryE2eeModalOpen,
    setIsMandatoryE2eeModalOpen,
    e2eeVaultBusy,
    e2eeVaultPassphrase,
    setE2eeVaultPassphrase,
    showE2eeVaultPass,
    setShowE2eeVaultPass,
    handleBackupKeyVaultToCloud,
    chatActionSheetTarget,
    setChatActionSheetTarget,
    setChatDeleteConfirmTarget,
    chatDeleteConfirmTarget,
    setPrivateRoomDeleteConfirmTarget,
    privateRoomDeleteConfirmTarget,
    isRoomMembersOpen,
    setIsRoomMembersOpen,
    isScheduledModalOpen,
    setIsScheduledModalOpen,
    scheduledPosts,
    handleSendScheduledNow,
    handleRescheduleItem,
    handleCancelScheduledItem,
    stickerReactTarget,
    setStickerReactTarget,
    handleToggleStickerReaction,
    setShopItemPreview,
    cheerSheetTarget,
    setCheerSheetTarget,
    publicCheers,
    spotlightBoosts,
    isEconomyBusy,
    handleSendPublicCheer,
    handleClaimPublicCheer,
    handleCancelPublicCheer,
    handleBoostSpotlight,
    shopItemPreview,
    handleBuySticker,
    handleBuyTheme,
    handleBuyFrame,
    setCreatorShowcaseId,
    creatorShowcaseId,
    isMissionsModalOpen,
    setIsMissionsModalOpen,
    sessionMissionProgress,
    pendingReceivedCheers,
    pendingSentCheers,
    handleClaimMissionReward,
    isFrameCreatorOpen,
    setIsFrameCreatorOpen,
    handleCreateFrame,
  } = p;

  return (
    <>
      {isTweetFormOpen && (
        <Suspense fallback={null}>
          <TweetComposerModal
            theme={theme}
            styles={styles}
            getCustomInlineStyle={getCustomInlineStyle}
            loginUser={loginUser}
            isPending={isPending}
            renderAvatarBox={renderAvatarBox}
            onClose={() => setIsTweetFormOpen(false)}
            tweetTextAreaRef={tweetTextAreaRef}
            fileInputRef={fileInputRef}
            tweetInput={tweetInput}
            setTweetInput={setTweetInput}
            mentionContext={mentionContext}
            setMentionContext={setMentionContext}
            mentionCandidates={mentionCandidates}
            tweetHashtags={tweetHashtags}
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
            onOpenTweetPrivacy={() => setTweetPrivacyTarget('composer')}
            tweetChallengeTag={tweetChallengeTag}
            setTweetChallengeTag={setTweetChallengeTag}
            setTweetHashtags={setTweetHashtags}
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
            activeStickerTab={activeStickerTab}
            setActiveStickerTab={setActiveStickerTab}
            handlePostTweetSticker={handlePostTweetSticker}
          />
        </Suspense>
      )}

      {isQuickPollModalOpen && loginUser && isPollGiftRoom && (
        <Suspense fallback={null}>
          <PollComposerModal
            isOpen={true}
            roomId={room}
            roomLabel={
              room.startsWith('dm_')
                ? `DM (@${(resolveDmParticipants(room) as any)?.participants?.find((x: string) => x !== loginUser.id) || room})`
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

      {isQuickGiftModalOpen && loginUser && isPollGiftRoom && (
        <Suspense fallback={null}>
          <CoinGiftModal
            isOpen={true}
            roomId={room}
            roomLabel={
              room.startsWith('dm_')
                ? `DM (@${(resolveDmParticipants(room) as any)?.participants?.find((x: string) => x !== loginUser.id) || room})`
                : `プライベート: ${allRoomsList.find((r: any) => r.id === room)?.name || room}`
            }
            currentUserId={loginUser.id}
            currentCoins={Number(loginUser.coins || 0)}
            defaultRecipientId={
              room.startsWith('dm_')
                ? (resolveDmParticipants(room) as any)?.participants?.find((x: string) => x !== loginUser.id) || ''
                : ''
            }
            roomMemberIds={
              room.startsWith('pri_') ? ((allRoomsList.find((r: any) => r.id === room)?.members as string[]) || []) : []
            }
            friendIds={Array.from(
              new Set([
                ...((dbUsers?.[loginUser.id]?.friends as string[]) || []),
                ...allFriends.map((f: any) => (f.user === loginUser.id ? f.friend : f.user)).filter(Boolean),
              ])
            ).filter((id) => id && id !== loginUser.id)}
            allUsersDict={dbUsers}
            roomGifts={coinGifts
              .filter((g: any) => g.roomId === room)
              .sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0))}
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
              if (!(await confirmDialog({ title: '一斉送信の確認', message: `フォロワー ${followers.length}人に一斉送信しますか？\n内容: ${text.substring(0, 20)}...`, confirmLabel: '送信する' })))
                return;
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
                showToast('送信に失敗しました');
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
                  const roomBans = getRoomBansMap?.(room) || {};
                  if (roomBans[fId]) {
                    showToast(`@${fId} はこのルームからBANされているため招待できません（メンバー一覧からBAN解除できます）`);
                    setIsPending(false);
                    return;
                  }
                  const perms = getRoomPermissionsForUser?.(room);
                  if (perms && !perms.inviteMembers) {
                    showToast('メンバーの招待権限がありません');
                    setIsPending(false);
                    return;
                  }
                  let friendUids = resolveUserUids(fId);
                  if (friendUids.length === 0) {
                    const fSnap = await fb.getDoc(getDocRef('users', fId)).catch(() => null);
                    if (fSnap && fSnap.exists()) {
                      const fd = fSnap.data() || {};
                      friendUids = Array.from(
                        new Set([...(fd.authUid ? [fd.authUid] : []), ...(Array.isArray(fd.authUids) ? fd.authUids : [])].filter(Boolean))
                      ).slice(0, 20);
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
                const roomName = allRoomsList.find((r: any) => r.id === room)?.name || room;
                const inviteUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/?inviteRoom=${encodeURIComponent(room)}`;
                const plainInviteText = `プライベートルーム「${roomName}」に招待されました！下のリンクからパスワードなしで入室できます。\n${inviteUrl}`;
                const msgId = generateSecureId('msg');
                const dmMeta = await resolveDmParticipantsAsync(dmRoomId);
                let storedInviteText: string | null = null;
                try {
                  const dmAesKey = await deriveAesKeyForRoom(dmRoomId);
                  if (dmAesKey) {
                    const enc = await encryptTextWithinLimit(dmAesKey, plainInviteText, dmRoomId, 1000, { failClosed: true });
                    if (enc.encrypted && enc.value) storedInviteText = enc.value;
                  }
                } catch {}
                if (!storedInviteText) {
                  showToast(`✅ ${fId}さんをルームに追加しました（※E2EE鍵未準備のため招待DMは送信しませんでした）`);
                  setIsInviteModalOpen(false);
                  return;
                }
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
                triggerPushForMessage(msgDoc);
                showToast(`${fId}さんをルームに追加し、暗号化招待DMを送信しました！`);
                setIsInviteModalOpen(false);
              } catch (err: any) {
                const msg = String(err?.message || err || '');
                if (msg.includes('permission') || msg.includes('Missing or insufficient permissions')) {
                  showToast('メンバーの招待・追加はプライベートルームの作成者または管理者のみ実行できます。');
                } else {
                  showToast('招待に失敗しました');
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
            onClose={() => {
              setIsPublicRoomModalOpen(false);
              setRoomSearchQuery('');
            }}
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
            onClose={() => {
              setIsThreadRoomModalOpen(false);
              setRoomSearchQuery('');
            }}
          />
        </Suspense>
      )}

      {isPrivateMode && (
        <Suspense fallback={null}>
          <PrivateRoomsLegacyModal
            joinedPrivateRooms={joinedPrivateRooms}
            allRoomsList={allRoomsList}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            isPending={isPending}
            joinPrivateId={joinPrivateId}
            setJoinPrivateId={setJoinPrivateId}
            joinPrivatePass={joinPrivatePass}
            setJoinPrivatePass={setJoinPrivatePass}
            newPrivateName={newPrivateName}
            setNewPrivateName={setNewPrivateName}
            newPrivatePass={newPrivatePass}
            setNewPrivatePass={setNewPrivatePass}
            getUnreadCount={getUnreadCount}
            renderUnreadBadge={renderUnreadBadge}
            onOpenTalksPrivateTab={() => {
              setTalksHubTab('private');
              setRoom('messages');
              setIsPrivateMode(false);
            }}
            onEnterRoom={(roomId, name) => {
              setRoom(roomId);
              setIsPrivateMode(false);
              showToast(`「${name}」に入室しました`);
            }}
            onLeaveRoom={handleLeavePrivateRoom}
            onJoinPrivateRoom={handleJoinPrivateRoom}
            onCreatePrivateRoom={handleCreatePrivateRoom}
            onClose={() => setIsPrivateMode(false)}
          />
        </Suspense>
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
            adminUsers={adminUsers}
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
                const safeAvatar = profileAvatarUrlInput ? sanitizeImageSrc(profileAvatarUrlInput) || '' : '';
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
                  const updatedUser = stripSensitiveUserFields({
                    ...loginUser,
                    statusMsg: safeStatus,
                    avatarUrl: safeAvatar,
                    ...(updateData.avatarResetAckAt ? { avatarResetAckAt: now } : {}),
                  });
                  setLoginUser(updatedUser);
                  const sUsers = { ...dbUsers, [pUser.id]: updatedUser };
                  setDbUsers(sUsers);
                  persistUsersLight(sUsers, safeStorage);
                }
                setIsEditingProfile(false);
                showToast('プロフィールを更新しました');
              } catch (e: any) {
                showToast('エラー: ' + e.message);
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
            blockedUsers={blockedUsers}
            onToggleBlockUser={handleToggleBlockUser}
            onToggleTweetPin={handleToggleTweetPin}
            onOpenBlog={(blog) => {
              setSelectedBlog(blog);
              setRoom('blog_view');
              setProfileTarget(null);
            }}
            onOpenProfileCard={onOpenProfileCard}
            activeTimeouts={activeTimeouts}
            onSetUserTimeout={onSetUserTimeout}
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
              showToast('タイムラインへ誘導');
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
                  const targetTweet = tweets.find((t: any) => t.id === rawTweetId);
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
              dbUsers?.[uid]?.isOfficial ? <OfficialBadge verified={isOfficialUserVerified(dbUsers[uid])} size={13} /> : null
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

      {confirmTweetDeleteTarget && (
        <ConfirmDeleteModal
          title="投稿を完全削除しますか？"
          isPending={isPending}
          styles={styles}
          customCardStyle={getCustomInlineStyle('card')}
          onCancel={() => setConfirmTweetDeleteTarget(null)}
          onConfirm={() => handleDeleteTweet(confirmTweetDeleteTarget)}
        />
      )}

      {confirmDeleteTarget && (
        <ConfirmDeleteModal
          title="メッセージを完全削除しますか？"
          isPending={isPending}
          styles={styles}
          customCardStyle={getCustomInlineStyle('card')}
          onCancel={() => setConfirmDeleteTarget(null)}
          onConfirm={() => handleDeleteMessage(confirmDeleteTarget)}
        />
      )}

      {confirmReplyDeleteTarget && (
        <ConfirmDeleteModal
          title="返信を完全削除しますか？"
          isPending={isPending}
          styles={styles}
          customCardStyle={getCustomInlineStyle('card')}
          onCancel={() => setConfirmReplyDeleteTarget(null)}
          onConfirm={() => handleDeleteReply(confirmReplyDeleteTarget)}
        />
      )}

      {confirmNewsDeleteTarget && (
        <ConfirmDeleteModal
          title="ニュースを完全削除しますか？"
          isPending={isPending}
          styles={styles}
          customCardStyle={getCustomInlineStyle('card')}
          onCancel={() => setConfirmNewsDeleteTarget(null)}
          onConfirm={() => handleDeleteNews(confirmNewsDeleteTarget)}
        />
      )}

      {managingRolesForUser && (
        <Suspense fallback={null}>
          <ManageRolesModal
            targetUserId={managingRolesForUser}
            tempRoles={tempRoles}
            setTempRoles={setTempRoles}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            onClose={() => {
              setManagingRolesForUser(null);
              setTempRoles([]);
            }}
            onSave={async () => {
              try {
                setIsPending(true);
                const validRoles = tempRoles.filter((r: any) => r.name.trim());
                await fb.upd(getDocRef('users', managingRolesForUser), { roles: validRoles });
                showToast('ロールを更新しました！');
                setManagingRolesForUser(null);
              } catch {
                showToast('更新に失敗しました');
              } finally {
                setIsPending(false);
              }
            }}
          />
        </Suspense>
      )}

      {isBugReportModalOpen && (
        <Suspense fallback={null}>
          <BugReportModal
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            isPending={isPending}
            bugReportText={bugReportText}
            setBugReportText={setBugReportText}
            bugReportImage={bugReportImage}
            setBugReportImage={setBugReportImage}
            onClose={() => {
              setIsBugReportModalOpen(false);
              setBugReportText('');
              setBugReportImage(null);
            }}
            onSubmit={async () => {
              if (!bugReportText.trim()) return;
              setIsPending(true);
              try {
                const nowTs = Date.now();
                const rId = 'bug_' + nowTs;
                const reporterId = loginUser?.id || 'anon';
                const cleanText = bugReportText.trim().slice(0, 2000);
                const validBugImage =
                  typeof bugReportImage === 'string' &&
                  bugReportImage.length <= 300000 &&
                  /^data:image\/(webp|jpeg|png|gif);base64,/.test(bugReportImage)
                    ? bugReportImage
                    : null;

                let createdIssueUrl = '';
                let createdIssueNumber: number | undefined;
                try {
                  const idToken = await fb.auth.currentUser?.getIdToken().catch(() => '');
                  if (idToken) {
                    const issueRes = await submitGithubBugIssue(
                      idToken,
                      {
                        bugId: rId,
                        reporter: reporterId,
                        description: cleanText,
                        hasImage: Boolean(validBugImage),
                        createdAt: nowTs,
                      },
                      10000
                    );
                    if (issueRes.ok && issueRes.created && issueRes.issueUrl) {
                      createdIssueUrl = issueRes.issueUrl;
                      createdIssueNumber = issueRes.issueNumber;
                    } else {
                      console.warn('[BugReport] Auto-issue skipped/failed:', issueRes.status, issueRes.error || issueRes.configured);
                    }
                  }
                } catch (err: any) {
                  console.warn('[BugReport] Auto-issue request error:', err?.message || err);
                }

                await fb.setDoc(getDocRef('bugs', rId), {
                  u: reporterId,
                  t: cleanText,
                  ...(validBugImage ? { img: validBugImage } : {}),
                  status: 'Open',
                  ...(createdIssueUrl ? { issueUrl: createdIssueUrl } : {}),
                  ...(typeof createdIssueNumber === 'number' ? { issueNumber: createdIssueNumber } : {}),
                  time: nowTs,
                });
                showToast(
                  createdIssueUrl
                    ? `バグ報告を送信し、GitHub Issue (#${createdIssueNumber || ''}) を自動作成しました！`
                    : 'バグ報告を送信しました！ご協力ありがとうございます'
                );
                setBugReportText('');
                setBugReportImage(null);
                setIsBugReportModalOpen(false);
              } catch (e) {
                showToast('送信に失敗しました' + e);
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
            onClose={() => {
              setIsReportModalOpen(false);
              setReportReason('');
              setReportTarget(null);
            }}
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
                showToast('送信に失敗しました' + e);
              } finally {
                setIsPending(false);
              }
            }}
          />
        </Suspense>
      )}

      {lineContextMenuMsg && (
        <Suspense fallback={null}>
          {(() => {
            const msgRoomId = lineContextMenuMsg.roomId || room;
            const perms = getRoomPermissionsForUser?.(msgRoomId);
            const isPriRoom = typeof msgRoomId === 'string' && msgRoomId.startsWith('pri_') && msgRoomId !== 'private_rooms';
            const canPin = isPriRoom ? Boolean(perms?.pinMessages) : true;
            const canDelete = Boolean(
              lineContextMenuMsg.u === loginUser?.id ||
                isAdmin ||
                (isPriRoom && perms?.deleteOthersMessages)
            );
            return (
              <LineContextMenuModal
                message={lineContextMenuMsg}
                loginUserId={loginUser?.id}
                isAdmin={isAdmin}
                canPinMessage={canPin}
                canDeleteMessage={canDelete}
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
                  showToast('コピーしました 📋');
                }}
                onTogglePinMessage={async (m, nextPinned) => {
                  const isPublicRoom = !isPriRoom && !room.startsWith('dm_');
                  if (isPriRoom && !canPin) {
                    showToast('メッセージの固定権限がありません');
                    return;
                  }
                  if (isPublicRoom && !isAdmin && m.u !== loginUser?.id) {
                    showToast('公開ルームでは自分の投稿または管理者のみ固定できます');
                    return;
                  }
                  try {
                    await fb.upd(getDocRef('messages', m.id), { isPinned: nextPinned });
                    showToast(nextPinned ? 'メッセージを固定しました 📌' : 'メッセージの固定を解除しました');
                  } catch (err: any) {
                    console.warn('Firestore error on message pin', err);
                    const updatedMessages = allMessages.map((msg: any) =>
                      msg.id === m.id ? { ...msg, isPinned: nextPinned } : msg
                    );
                    setAllMessages(updatedMessages);
                    persistMessagesLight(updatedMessages, safeStorage);
                    showToast(nextPinned ? '⚠️DB一時制限: ローカルで固定しました' : '⚠️DB一時制限: ローカルで解除しました');
                  }
                }}
                onEditMessage={(m) => openEditPostModal({ kind: 'message', item: m })}
                onRequestDelete={(m) => setConfirmDeleteTarget(m)}
                onRequestReport={(m, preview) => {
                  if (!loginUser) return showToast('ログインしていません');
                  setReportTarget({ id: m.id, type: 'message', u: m.u, t: preview });
                  setIsReportModalOpen(true);
                }}
                onReplyToMessage={(replyInfo) => {
                  setReplyingToMsg(replyInfo);
                  requestAnimationFrame(() => chatMessageInputRef.current?.focus());
                }}
                onSaveOrOpenBookmark={(m) => handleSaveOrOpenBookmark('message', m, m.roomId || room)}
                readCount={getMessageReadEntries(lineContextMenuMsg, { excludeUserId: lineContextMenuMsg.u, dbUsers }).length}
                onShowReadReceipts={(m) => setReadReceiptModalMsg(m)}
                onUpdateMessageDisappearingTtl={handleUpdateMessageDisappearingTtl}
                onOpenSubThread={onOpenSubThread}
              />
            );
          })()}
        </Suspense>
      )}

      {readReceiptModalMsg && (() => {
        const liveMsg = (allMessages || []).find((item: any) => item?.id === readReceiptModalMsg.id) || readReceiptModalMsg;
        const preview = liveMsg.isSticker
          ? '[スタンプ]'
          : formatSpoilerPreview(getDisplayMessageText(liveMsg), '[ネタバレ]') ||
            (getDisplayMessageImage(liveMsg) ? '[画像・メディア]' : '');
        return (
          <Suspense fallback={null}>
            <ReadReceiptModal
              isOpen={Boolean(liveMsg)}
              entries={getMessageReadEntries(liveMsg, { excludeUserId: liveMsg.u, dbUsers })}
              messagePreview={preview}
              dbUsers={dbUsers}
              styles={styles}
              renderAvatarBox={renderAvatarBox}
              onSelectUser={(uidTarget) => setProfileTarget(uidTarget)}
              onClose={() => setReadReceiptModalMsg(null)}
            />
          </Suspense>
        );
      })()}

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
            dbUsers={dbUsers}
            allFriends={allFriends}
            loginUser={loginUser}
            isAdmin={isAdmin}
            editBlogIsCollaborative={editBlogIsCollaborative}
            setEditBlogIsCollaborative={setEditBlogIsCollaborative}
            editBlogCollaborators={editBlogCollaborators}
            setEditBlogCollaborators={setEditBlogCollaborators}
            remoteBlogConflict={remoteBlogConflict}
            onReloadRemoteBlog={onReloadRemoteBlog}
            editBlogNotifyRoomId={editBlogNotifyRoomId}
            setEditBlogNotifyRoomId={setEditBlogNotifyRoomId}
            notifyRoomOptions={blogNotifyRoomOptions}
            onClose={() => setEditingPostTarget(null)}
            onSave={handleSaveEditedPost}
          />
        </Suspense>
      )}

      {zoomedImage && (
        <Suspense fallback={null}>
          <ImageLightboxModal src={sanitizeImageSrc(zoomedImage)} onClose={() => setZoomedImage(null)} />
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
              allFriends.forEach((f: any) => {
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
        <Suspense fallback={null}>
          <AvatarResetModal
            targetUserId={avatarResetTarget}
            reasonInput={avatarResetReasonInput}
            setReasonInput={setAvatarResetReasonInput}
            isPending={isPending}
            styles={styles}
            customCardStyle={getCustomInlineStyle('card')}
            renderAvatarBox={renderAvatarBox}
            onClose={() => {
              setAvatarResetTarget(null);
              setAvatarResetReasonInput('');
            }}
            onConfirm={handleAdminResetAvatar}
          />
        </Suspense>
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
              showToast('コピーしました 📋');
            }}
            onInsertQuote={(quote) => {
              setInput((prev: string) => `${quote}${prev}`);
              showToast('引用文を入力欄に追加しました');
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
          {(() => {
            const isPri = room.startsWith('pri_') && room !== 'private_rooms';
            const perms = getRoomPermissionsForUser?.(room);
            const isCreatorOrAdmin = isPrivateRoomCreatorOrAdmin ? isPrivateRoomCreatorOrAdmin(room) : isUserPrivateRoomAdmin(room);
            const dmPartnerId = room.startsWith('dm_') && loginUser?.id
              ? resolveDmPeerId?.(room, loginUser.id) || ''
              : '';
            const isDmBlocked = Boolean(dmPartnerId && blockedUsers?.[dmPartnerId]);
            return (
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
                isPrivateRoom={isPri}
                onInviteFriend={
                  isPri && (perms ? perms.inviteMembers : true) ? () => setIsInviteModalOpen(true) : undefined
                }
                onLeavePrivateRoom={isPri ? () => handleLeavePrivateRoom(room) : undefined}
                e2eeActive={currentRoomE2eeState.active}
                e2eeStatusText={currentRoomE2eeState.statusText}
                e2eeSafetyNumber={currentRoomSafetyNumber}
                peerTrustStatus={currentPeerTrust?.status || 'none'}
                peerKeyChangedFromVerified={Boolean(currentPeerTrust?.keyChangedFromVerified)}
                peerVerificationRecord={currentPeerTrust?.verification || null}
                onMarkPeerSafetyVerified={markPeerSafetyVerified}
                onClearPeerSafetyVerified={clearPeerSafetyVerified}
                disappearingTtlMs={activeDisappearingTtlMs || 0}
                isSavingDisappearing={Boolean(isSavingDisappearing)}
                onSetDisappearingTtl={handleSetDisappearingTtl}
                privateRoomE2eeKey={privateRoomE2eeKeys[room] || ''}
                onSavePrivateRoomE2eeKey={
                  isPri ? (secret) => handleSavePrivateRoomE2eeKey(room, secret) : undefined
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
                isPrivateRoomAdmin={isCreatorOrAdmin}
                isCreatorOrGlobalAdmin={isCreatorOrAdmin}
                canManageRoles={Boolean(perms ? perms.manageRoles : isCreatorOrAdmin)}
                canEditRoomSettings={Boolean(perms ? perms.editRoomSettings : isCreatorOrAdmin)}
                canInviteMembers={Boolean(perms ? perms.inviteMembers : true)}
                roomCreatorId={currentRoomMembersInfo.creatorId}
                myRoomPermissions={isPri ? perms : undefined}
                isDeletingPrivateRoom={isDeletingPrivateRoom}
                onDeletePrivateRoomPermanently={
                  isCreatorOrAdmin ? () => handleDeletePrivateRoomPermanently(room) : undefined
                }
                groupMembers={currentRoomMembersInfo.allMemberIds}
                groupRoles={getRoomGroupRoles(room)}
                customRoles={getRoomCustomRoles?.(room) || {}}
                dbUsers={dbUsers}
                onSaveGroupRole={
                  (perms ? perms.manageRoles : isCreatorOrAdmin)
                    ? (memberId, role) => handleSaveGroupRole(room, memberId, role)
                    : undefined
                }
                onRemoveGroupRole={
                  (perms ? perms.manageRoles : isCreatorOrAdmin)
                    ? (memberId) => handleRemoveGroupRole(room, memberId)
                    : undefined
                }
                onSaveCustomRoomRole={
                  (perms ? perms.manageRoles : isCreatorOrAdmin)
                    ? (role) => handleSaveCustomRoomRole(room, role)
                    : undefined
                }
                onDeleteCustomRoomRole={
                  (perms ? perms.manageRoles : isCreatorOrAdmin)
                    ? (roleId) => handleDeleteCustomRoomRole(room, roleId)
                    : undefined
                }
                dmPartnerId={dmPartnerId || null}
                isDmPartnerBlocked={isDmBlocked}
                onToggleBlockDmPartner={
                  dmPartnerId
                    ? () => handleToggleBlockUser?.(dmPartnerId, !isDmBlocked)
                    : undefined
                }
              />
            );
          })()}
        </Suspense>
      )}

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
            onBackupVault={() => {
              void handleBackupKeyVaultToCloud();
            }}
            onSkip={() => {
              safeStorage.setItem('wase_mandatory_e2ee_seen_' + loginUser.id, '1');
              setIsMandatoryE2eeModalOpen(false);
              showToast('⚠️ 端末内のみの保管で開始しました（設定画面からいつでもバックアップできます）');
            }}
          />
        </Suspense>
      )}

      {chatActionSheetTarget && (
        <Suspense fallback={null}>
          <ChatActionSheetModal
            target={{
              ...chatActionSheetTarget,
              isPrivate: Boolean(chatActionSheetTarget.isPrivate),
              isPrivateAdmin: Boolean(chatActionSheetTarget.isPrivateAdmin),
            }}
            theme={theme}
            onClose={() => setChatActionSheetTarget(null)}
            onHideRoom={handleHideRoom}
            onUnhideRoom={handleUnhideRoom}
            onRequestDeleteLocal={(t) => setChatDeleteConfirmTarget(t)}
            onLeavePrivateRoom={handleLeavePrivateRoom}
            onRequestDeletePrivatePermanent={(t) => setPrivateRoomDeleteConfirmTarget(t)}
          />
        </Suspense>
      )}

      {chatDeleteConfirmTarget && (
        <Suspense fallback={null}>
          <ChatDeleteConfirmModal
            target={chatDeleteConfirmTarget}
            theme={theme}
            onClose={() => setChatDeleteConfirmTarget(null)}
            onConfirm={() => {
              const t = chatDeleteConfirmTarget;
              setChatDeleteConfirmTarget(null);
              handleDeleteChatLocal(t.roomId, t.name);
            }}
          />
        </Suspense>
      )}

      {privateRoomDeleteConfirmTarget && (
        <Suspense fallback={null}>
          <PrivateRoomDeleteConfirmModal
            target={privateRoomDeleteConfirmTarget}
            theme={theme}
            isDeleting={isDeletingPrivateRoom}
            onClose={() => setPrivateRoomDeleteConfirmTarget(null)}
            onConfirm={async () => {
              const t = privateRoomDeleteConfirmTarget;
              await handleDeletePrivateRoomPermanently(t.roomId);
              setPrivateRoomDeleteConfirmTarget(null);
            }}
          />
        </Suspense>
      )}

      {isRoomMembersOpen && isChatRoom && !room.startsWith('dm_') && (
        <Suspense fallback={null}>
          {(() => {
            const perms = getRoomPermissionsForUser?.(room);
            return (
              <RoomMembersModal
                isOpen={isRoomMembersOpen && isChatRoom && !room.startsWith('dm_')}
                onClose={() => setIsRoomMembersOpen(false)}
                roomId={room}
                roomName={resolveRoomDisplayName(room)}
                isPrivateRoom={currentRoomMembersInfo.isPrivate}
                creatorId={currentRoomMembersInfo.creatorId}
                groupRoles={getRoomGroupRoles(room)}
                roomBans={getRoomBansMap?.(room) || {}}
                connectedUserIds={currentRoomMembersInfo.connectedUserIds}
                allMemberIds={currentRoomMembersInfo.allMemberIds}
                currentUserId={loginUser?.id || ''}
                dbUsers={dbUsers}
                isDark={theme === 'dark'}
                canInviteMembers={currentRoomMembersInfo.isPrivate ? Boolean(perms?.inviteMembers) : false}
                canKickOrBanMembers={currentRoomMembersInfo.isPrivate ? Boolean(perms?.kickOrBanMembers) : false}
                renderAvatar={(uid, sizeClass) => renderAvatarBox(uid, false, sizeClass)}
                renderOfficialBadge={(uid) =>
                  dbUsers?.[uid]?.isOfficial ? <OfficialBadge verified={isOfficialUserVerified(dbUsers[uid])} size={13} /> : null
                }
                onOpenProfile={(uid) => setProfileTarget(uid)}
                onInviteFriend={
                  currentRoomMembersInfo.isPrivate && (perms ? perms.inviteMembers : true)
                    ? () => setIsInviteModalOpen(true)
                    : undefined
                }
                onKickMember={
                  currentRoomMembersInfo.isPrivate && perms?.kickOrBanMembers
                    ? (memberId) => handleKickPrivateRoomMember(room, memberId)
                    : undefined
                }
                onToggleRoomBan={
                  currentRoomMembersInfo.isPrivate && perms?.kickOrBanMembers
                    ? (memberId, shouldBan) => handleTogglePrivateRoomBan(room, memberId, shouldBan)
                    : undefined
                }
              />
            );
          })()}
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
                    .filter((b: any) => (b.listIds || []).includes(sharingBookmarkList.id))
                    .sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0))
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
                ? stickerReactTarget.doc?.title || 'ブログ記事'
                : stickerReactTarget.doc?.t || 'タイムライン投稿'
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
              setTweetHashtags((prev: string[]) => (prev.includes(tag) ? prev : [...prev, tag]));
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
            dbUsers={dbUsers}
            allFriends={allFriends}
            onCreateFrame={handleCreateFrame}
            onClose={() => setIsFrameCreatorOpen(false)}
          />
        </Suspense>
      )}

      {policyViolationModal && (
        <PolicyViolationModal
          state={policyViolationModal}
          styles={styles}
          customCardStyle={getCustomInlineStyle('card')}
          onClose={() => setPolicyViolationModal(null)}
          onOpenTerms={() => appSettingsSharedProps?.onOpenPolicyDoc?.('terms')}
        />
      )}
    </>
  );
};

export default AppModals;
