import React, { Suspense } from 'react';
import Icon from '../common/Icon';
import { confirmDialog } from '../../lib/ui/appDialog';
import { SecureVideo } from '../common/SecureVideo';
import { UserLabel, isSingleEmoji } from '../common/UserIdentity';
import { AppThemeStyles } from '../../lib/constants/themeStyles';
import { estimateDataUrlKb } from '../../lib/media/imageCompress';
import { sanitizeImageSrc, sanitizeMessageText } from '../../lib/security/quantumCrypto';
import { sanitizeVideoSrc } from '../../lib/media/videoCompress';
import { detectPolicyViolation } from '../../lib/security/policyViolationDetector';
import {
  resolveCardFrame,
  getCardFrameInlineStyle,
  resolveStickerReactionDisplay,
  getReactionEntries,
  sanitizeFrameColor,
} from '../../lib/social/creatorEconomy';
import {
  TimelineLockBadge,
  getEffectiveTweetVisibility,
} from '../../lib/social/timelinePrivacyHelpers';
import {
  textMentionsUser,
  getActiveMentionQuery,
  insertMentionToken,
  type MentionCandidate,
} from '../../lib/chat/mentionHelpers';
import type { BookmarkItem } from '../../lib/social/bookmarkHelpers';
import type { PublicCheerTarget } from './modals/EcosystemModals';
import { lazyWithRetry } from '../../lib/network/lazyWithRetry';

const MentionSuggestOverlay = lazyWithRetry(() =>
  import('../chat/modals/MentionsInboxModals').then((m) => ({ default: m.MentionSuggestOverlay }))
);

export interface TweetCardProps {
  tweet: any;
  isPinned: boolean;
  replyList: any[];
  isReplyExpanded: boolean;
  isFocused: boolean;
  loginUser: any;
  isAdmin: boolean;
  dbUsers: Record<string, any>;
  shopFrames: any[];
  shopStickerPacks: any[];
  theme: string;
  styles: AppThemeStyles;
  getCustomInlineStyle: (type: string) => React.CSSProperties;
  pinnedTweetId: string | null;
  lowDataMode: boolean;
  revealedImageIds: Record<string, boolean>;
  setRevealedImageIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  renderTextWithLinksAndTags: (text: string, inverse?: boolean) => React.ReactNode;
  replyInput: string;
  onReplyInputChange: (tweetId: string, val: string) => void;
  replyInputRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  mentionContext: { target: string; query: string; caret: number } | null;
  setMentionContext: React.Dispatch<React.SetStateAction<{ target: string; query: string; caret: number } | null>>;
  mentionCandidates: MentionCandidate[];
  showToast: (msg: string) => void;
  onTogglePin: (nextPin: string | null) => void;
  onOpenEdit: (target: { kind: 'tweet' | 'reply'; item: any }) => void;
  onRequestDeleteTweet: (t: any) => void;
  onRequestDeleteReply: (reply: any) => void;
  onRequestReport: (target: { id: string; type: 'tweet' | 'reply'; u: string; t: string }) => void;
  onOpenProfile: (uid: string) => void;
  onOpenTweetPrivacy: (t: any) => void;
  onSelectChallengeTag: (tag: string) => void;
  onOpenCheerSheet: (target: PublicCheerTarget) => void;
  onZoomImage: (src: string) => void;
  onToggleStickerReaction: (t: any, key: string) => void;
  onOpenStickerSheet: (t: any) => void;
  onToggleLike: (t: any) => void;
  onToggleReplyExpanded: (tweetId: string) => void;
  onRetweet: (t: any, isAnon: boolean) => void;
  existingBookmark?: BookmarkItem;
  onSaveOrOpenBookmark: (t: any) => void;
  onSubmitReply: (t: any, text: string) => Promise<void>;
  onBlockUser?: (userId: string) => void;
}

export const TweetCard: React.FC<TweetCardProps> = ({
  tweet: t,
  isPinned,
  replyList,
  isReplyExpanded,
  isFocused,
  loginUser,
  isAdmin,
  dbUsers,
  shopFrames,
  shopStickerPacks,
  theme,
  styles,
  getCustomInlineStyle,
  pinnedTweetId,
  lowDataMode,
  revealedImageIds,
  setRevealedImageIds,
  renderAvatarBox,
  renderTextWithLinksAndTags,
  replyInput,
  onReplyInputChange,
  replyInputRefs,
  mentionContext,
  setMentionContext,
  mentionCandidates,
  showToast,
  onTogglePin,
  onOpenEdit,
  onRequestDeleteTweet,
  onRequestDeleteReply,
  onRequestReport,
  onOpenProfile,
  onOpenTweetPrivacy,
  onSelectChallengeTag,
  onOpenCheerSheet,
  onZoomImage,
  onToggleStickerReaction,
  onOpenStickerSheet,
  onToggleLike,
  onToggleReplyExpanded,
  onRetweet,
  existingBookmark,
  onSaveOrOpenBookmark,
  onSubmitReply,
  onBlockUser,
}) => {
  const [revealPolicyFlagged, setRevealPolicyFlagged] = React.useState(false);
  if (!t) return null;
  const likes = t.likes ? Object.keys(t.likes) : [];
  const isLiked = likes.includes(loginUser?.id);
  const isAnon = !!t.isAnonymous;
  const isMe = t.u === loginUser?.id;
  const isMentioningMe = textMentionsUser(t.t, loginUser?.id);
  const policyFlag = React.useMemo(() => {
    if (isMe || t.isSticker || !t.t) return null;
    const res = detectPolicyViolation(t.t, { context: 'tweet' });
    return res.shouldBlock ? res : null;
  }, [isMe, t.isSticker, t.t]);
  const cardFrame = t.frameId ? resolveCardFrame(t.frameId, shopFrames) : null;
  const cardFrameStyle = cardFrame ? getCardFrameInlineStyle(cardFrame.id, shopFrames, theme) : undefined;
  const stickerEntries = getReactionEntries(t.stickerReactions);
  const cheerTotal = Number(t.cheerTotal || 0);
  const listCount = existingBookmark?.listIds?.length || 0;

  return (
    <div
      id={`tweet_card_${t.id}`}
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
      {isPinned && (
        <div
          className="absolute top-4 right-14 flex items-center gap-1 bg-purple-500/20 text-purple-600 px-2.5 py-1 rounded-full text-[10px] font-black select-none tracking-wide"
          style={getCustomInlineStyle('primaryText')}
        >
          <Icon name="Pin" size={10} className="fill-current" /> 固定
        </div>
      )}
      <div className="absolute top-4 right-4 flex gap-2 z-40">
        {!isAnon && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (!loginUser) return showToast('ログインしていません');
              onTogglePin(pinnedTweetId === t.id ? null : t.id);
            }}
            className={`p-1.5 transition-colors bg-transparent border-0 cursor-pointer ${
              isPinned ? 'text-purple-500' : 'text-slate-400 hover:text-purple-500'
            }`}
            style={isPinned ? getCustomInlineStyle('primaryText') : {}}
            title={isPinned ? '固定解除' : 'タイムライン固定'}
          >
            <Icon name="Pin" size={14} className={isPinned ? 'fill-current' : ''} />
          </button>
        )}
        {t.t && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              navigator.clipboard.writeText(t.t);
              showToast('テキストをコピーしました');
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
              onOpenEdit({ kind: 'tweet', item: t });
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
              onRequestDeleteTweet(t);
            }}
            className={`${styles.textMuted} hover:text-red-500 bg-transparent border-0 cursor-pointer p-1.5`}
            title="この投稿をFirestoreから完全削除"
          >
            <Icon name="Trash2" size={14} />
          </button>
        )}
        {!isMe && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (!loginUser) return showToast('ログインしていません');
                onRequestReport({ id: t.id, type: 'tweet', u: t.u, t: t.t });
              }}
              className="p-1.5 text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer transition-colors"
              title="通報する"
            >
              <Icon name="Flag" size={14} />
            </button>
            {onBlockUser && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (!loginUser) return showToast('ログインしていません');
                  if (await confirmDialog({
                    title: 'ユーザーをブロック',
                    message: `@${t.u} をブロックしますか？\nブロックすると、あなたの画面で相手の投稿・メッセージ・通知が非表示になります（相手には通知されません）。`,
                    confirmLabel: 'ブロックする',
                    danger: true,
                  })) {
                    onBlockUser(t.u);
                  }
                }}
                className="p-1.5 text-slate-400 hover:text-rose-600 bg-transparent border-0 cursor-pointer transition-colors"
                title="このユーザーをブロック"
              >
                <Icon name="UserX" size={14} />
              </button>
            )}
          </>
        )}
      </div>

      <div>
        <div className="flex items-start justify-between mb-3.5">
          <div
            onClick={() => !isAnon && onOpenProfile(t.u)}
            className={`flex items-start gap-3.5 min-w-0 ${!isAnon ? 'cursor-pointer' : ''}`}
          >
            {renderAvatarBox(t.u, isAnon, 'w-11 h-11 text-sm')}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <UserLabel userId={isAnon ? '匿名' : t.u} textClassName="font-bold text-sm text-slate-800 dark:text-white" />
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
                              onOpenTweetPrivacy(t);
                            }
                          : undefined
                      }
                    />
                  );
                })()}
              </div>
              <div className={`text-[11px] ${styles.textMuted} mt-1 font-medium`}>
                {new Date(t.time).toLocaleString('ja-JP')}
              </div>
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
                  onSelectChallengeTag('#' + t.challengeTag);
                }}
                className="text-purple-600 dark:text-purple-300 hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                #{t.challengeTag}
              </button>
            )}
            {cardFrame && (
              <span style={{ color: sanitizeFrameColor(cardFrame.frameConfig?.accent) }} className="font-black">
                {cardFrame.icon} {cardFrame.name}
              </span>
            )}
            {cheerTotal > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenCheerSheet({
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
              sanitizeImageSrc(t.t) ? (
                <img
                  src={sanitizeImageSrc(t.t)!}
                  loading="lazy"
                  decoding="async"
                  className="max-w-[120px] rounded-lg"
                  referrerPolicy="no-referrer"
                />
              ) : null
            ) : (
              <span
                className={`${
                  isSingleEmoji(t.t)
                    ? 'text-5xl'
                    : 'text-sm font-black bg-purple-100/40 dark:bg-purple-950/20 text-purple-600 dark:text-purple-400 px-3 py-2 rounded-xl border border-purple-200/30 dark:border-purple-800/20'
                } select-none inline-block`}
              >
                {t.t}
              </span>
            )}
          </div>
        ) : policyFlag && !revealPolicyFlagged ? (
          <div className="mb-4 p-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 space-y-2">
            <div className="flex items-center gap-2 text-xs font-black text-rose-600 dark:text-rose-300">
              <Icon name="ShieldAlert" size={15} className="shrink-0" />
              <span>利用規約違反の可能性がある投稿のため保護表示中</span>
            </div>
            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
              検知理由: {policyFlag.primaryReason}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRevealPolicyFlagged(true);
                }}
                className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                内容を表示する
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!loginUser) return showToast('ログインしていません');
                  onRequestReport({ id: t.id, type: 'tweet', u: t.u, t: t.t });
                }}
                className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-rose-600 hover:bg-rose-700 text-white border-0 cursor-pointer"
              >
                通報する
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[13px] md:text-sm whitespace-pre-wrap leading-relaxed break-all mb-4 tracking-wide pl-1 text-slate-800 dark:text-slate-200">
            {renderTextWithLinksAndTags(t.t)}
          </p>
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
                <SecureVideo
                  src={safeVid}
                  tweetId={t.id}
                  controls
                  playsInline
                  preload={lowDataMode ? 'none' : 'metadata'}
                  className="w-full max-h-[420px] rounded-xl bg-black"
                />
              </div>
            ) : (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  onZoomImage(safeImg);
                }}
                className={`w-full overflow-hidden rounded-xl border ${styles.borderMain} bg-black/5 mb-4 max-h-[380px] flex items-center justify-center cursor-zoom-in group/zoom relative`}
              >
                <img
                  src={safeImg}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-auto max-h-[380px] object-contain rounded-xl transition duration-300 group-hover/zoom:scale-[1.01]"
                  referrerPolicy="no-referrer"
                />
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
                onToggleStickerReaction(t, entry.key);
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
            onOpenStickerSheet(t);
          }}
          className={`min-h-[30px] px-2.5 py-0.5 rounded-lg border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-400 text-[11px] font-bold ${styles.textMuted} cursor-pointer inline-flex items-center gap-1 transition`}
        >
          <Icon name="Smile" size={12} /> + スタンプ
        </button>
      </div>

      <div className={`flex items-center justify-between gap-2 ${styles.textMuted} pt-3.5 border-t ${styles.borderMain} mt-1 text-xs font-semibold`}>
        <div className="flex items-center gap-3 sm:gap-5 flex-wrap">
          <button
            onClick={() => onToggleLike(t)}
            className={`flex items-center gap-1.5 transition-colors hover:text-pink-400 bg-transparent py-1 tabular-nums ${
              isLiked ? 'text-pink-500' : ''
            }`}
          >
            <Icon name="Heart" size={15} className={isLiked ? 'fill-current' : ''} /> いいね{' '}
            <span
              className={`${
                theme === 'dark' ? 'bg-[#1e293b] text-[#38bdf8]' : 'bg-slate-100 text-purple-700'
              } text-[10px] px-2 py-0.5 rounded-full min-w-[18px]`}
            >
              {likes.length}
            </span>
          </button>
          <button
            onClick={() => onToggleReplyExpanded(t.id)}
            className={`flex items-center gap-1.5 transition-colors hover:text-purple-400 bg-transparent py-1 tabular-nums ${
              isReplyExpanded ? 'text-purple-500' : ''
            }`}
          >
            <Icon name="MessageSquare" size={15} /> 返信{' '}
            <span
              className={`${
                theme === 'dark' ? 'bg-[#1e293b] text-[#38bdf8]' : 'bg-slate-100 text-purple-700'
              } text-[10px] px-2 py-0.5 rounded-full min-w-[18px]`}
            >
              {replyList.length}
            </span>
          </button>
          <button
            onClick={() => onRetweet(t, isAnon)}
            className="flex items-center gap-1.5 transition-colors hover:text-emerald-500 bg-transparent py-1"
          >
            <Icon name="Repeat" size={15} /> リツイート
          </button>
          {!isAnon && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenCheerSheet({
                  targetType: 'tweet',
                  targetId: t.id,
                  authorId: t.u,
                  title: t.t || '投稿',
                  currentCheerTotal: cheerTotal,
                });
              }}
              className={`flex items-center gap-1 transition-colors hover:text-amber-500 bg-transparent border-0 cursor-pointer py-1 tabular-nums ${
                cheerTotal > 0 ? 'text-amber-500 font-bold' : ''
              }`}
            >
              <Icon name="Coins" size={15} /> エール{cheerTotal > 0 ? ` (${cheerTotal})` : ''}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSaveOrOpenBookmark(t);
          }}
          className={`min-h-[36px] px-2 flex items-center gap-1 transition-colors bg-transparent border-0 cursor-pointer shrink-0 ${
            existingBookmark ? 'text-amber-500 font-bold' : 'hover:text-amber-500'
          }`}
          title={existingBookmark ? 'まとめリストを整理 / 保存済み' : 'ブックマークに保存'}
        >
          <Icon name="Bookmark" size={15} className={existingBookmark ? 'fill-current' : ''} />
          <span>{existingBookmark ? (listCount > 0 ? `保存済み(${listCount})` : '保存済み') : '保存'}</span>
        </button>
      </div>

      {isReplyExpanded && (
        <div className={`mt-4 pt-4 border-t ${styles.borderMain} space-y-3 ${styles.bgCardInner} p-4 rounded-2xl animate-fadeIn`}>
          {replyList.map((reply: any) => (
            <div key={reply.id} className={`${styles.bgCard} p-3 rounded-xl border ${styles.borderMain} flex gap-3 text-xs items-start justify-between`}>
              <div className="flex gap-3 min-w-0">
                {renderAvatarBox(reply.u, !!reply.isAnonymous, 'w-8 h-8 text-[9px]')}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                    <UserLabel userId={reply.isAnonymous ? '匿名' : reply.u} textClassName="font-bold text-[12px]" />
                    <span className={`text-[10px] ${styles.textMuted}`}>
                      {new Date(reply.time).toLocaleString('ja-JP')}
                      {reply.editedAt ? ' (編集済み)' : ''}
                    </span>
                  </div>
                  <p className="break-all leading-normal pl-0.5 text-slate-800 dark:text-slate-300">
                    {renderTextWithLinksAndTags(reply.t)}
                  </p>
                </div>
              </div>
              <div className="flex gap-1.5">
                {reply.u === loginUser?.id && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenEdit({ kind: 'reply', item: reply });
                    }}
                    className="text-slate-400 hover:text-purple-500 bg-transparent border-0 cursor-pointer p-1 transition-transform hover:scale-110 shrink-0"
                    title="この返信を編集"
                  >
                    <Icon name="Edit3" size={12} />
                  </button>
                )}
                {(reply.u === loginUser?.id || isAdmin) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestDeleteReply(reply);
                    }}
                    className="text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer p-1 transition-transform hover:scale-110 shrink-0"
                    title="この返信をFirestoreから完全削除"
                  >
                    <Icon name="Trash2" size={12} />
                  </button>
                )}
                {reply.u !== loginUser?.id && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!loginUser) return showToast('ログインしていません');
                      onRequestReport({ id: reply.id, type: 'reply', u: reply.u, t: reply.t });
                    }}
                    className="text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer p-1 transition-transform hover:scale-110 shrink-0"
                    title="通報する"
                  >
                    <Icon name="Flag" size={12} />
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
                    const currentVal = replyInput || '';
                    const { nextText, nextCaret } = insertMentionToken(currentVal, selectedUid, mentionContext.caret);
                    onReplyInputChange(t.id, nextText);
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
              ref={(el) => {
                replyInputRefs.current[t.id] = el;
              }}
              className={`flex-1 ${styles.bgInput} rounded-xl p-2.5 text-xs outline-none border focus:border-purple-500`}
              value={replyInput || ''}
              onChange={(e) => {
                const val = e.target.value;
                const caret = e.target.selectionStart;
                onReplyInputChange(t.id, val);
                const active = getActiveMentionQuery(val, caret);
                setMentionContext(active ? { target: t.id, query: active.query, caret } : null);
              }}
              onClick={(e) => {
                const el = e.currentTarget;
                const active = getActiveMentionQuery(el.value, el.selectionStart);
                setMentionContext(active ? { target: t.id, query: active.query, caret: el.selectionStart } : null);
              }}
              onBlur={() => {
                setTimeout(() => {
                  setMentionContext((cur) => (cur?.target === t.id ? null : cur));
                }, 150);
              }}
              onKeyDown={async (e) => {
                if (e.key === 'Escape' && mentionContext?.target === t.id) {
                  setMentionContext(null);
                  return;
                }
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const tr = sanitizeMessageText((replyInput || '').trim());
                  if (tr) {
                    await onSubmitReply(t, tr);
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

export default React.memo(TweetCard);
