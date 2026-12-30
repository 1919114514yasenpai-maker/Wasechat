import React, { useEffect, useRef, useState } from 'react';
import Icon from '../common/Icon';
import { sanitizeImageSrc } from '../../lib/security/quantumCrypto';
import { stripSubThreadPrefix } from '../../lib/chat/subThread';
import { parseBlogWebhookCardMessage } from '../../lib/social/blogWebhookCard';
import BlogWebhookCard from './BlogWebhookCard';
import { SpoilerImage } from '../common/SpoilerContent';
import { parseSpoilerImageText } from '../../lib/chat/spoiler';

export interface SubThreadDrawerProps {
  rootMessage: any;
  replies: any[];
  room: string;
  theme: string;
  styles: any;
  loginUser: any;
  isAdmin: boolean;
  dbUsers: Record<string, any>;
  getDisplayMessageText: (m: any) => string;
  getDisplayMessageImage: (m: any) => string;
  renderAvatarBox: (userId: string, sizeClass: string, isAnonymous?: boolean) => React.ReactNode;
  renderTextWithLinksAndTags: (text: string, isMe?: boolean) => React.ReactNode;
  onSendReply: (rootMsg: any, text: string) => Promise<void>;
  onDeleteReply?: (msg: any) => void;
  onToggleReaction?: (msg: any, emoji: string) => void;
  onOpenBlogCard?: (blogId: string, card: any) => void;
  onZoomImage?: (src: string) => void;
  onClose: () => void;
}

export const SubThreadDrawer: React.FC<SubThreadDrawerProps> = ({
  rootMessage,
  replies,
  theme,
  styles,
  loginUser,
  isAdmin,
  dbUsers,
  getDisplayMessageText,
  getDisplayMessageImage,
  renderAvatarBox,
  renderTextWithLinksAndTags,
  onSendReply,
  onDeleteReply,
  onToggleReaction,
  onOpenBlogCard,
  onZoomImage,
  onClose,
}) => {
  const [replyText, setReplyText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setReplyText('');
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [rootMessage?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [replies.length]);

  if (!rootMessage) return null;

  const rawRootText = stripSubThreadPrefix(getDisplayMessageText(rootMessage));
  const { isSpoilerImage: isRootSpoilerImg, bodyText: rootText } = parseSpoilerImageText(rawRootText);
  const rootImg = sanitizeImageSrc(getDisplayMessageImage(rootMessage));
  const rootCard = parseBlogWebhookCardMessage(rootText);
  const rootAuthorLabel = rootMessage.isAnonymous
    ? '匿名'
    : dbUsers?.[rootMessage.u]?.name || rootMessage.u;

  const submit = async () => {
    const trimmed = replyText.trim();
    if (!trimmed || isSending) return;
    setIsSending(true);
    try {
      await onSendReply(rootMessage, trimmed);
      setReplyText('');
      requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10400] bg-black/45 lg:bg-black/25 backdrop-blur-[1px] flex justify-end items-end lg:items-stretch animate-fadeIn"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="サブスレッド"
        className={`w-full lg:w-[400px] xl:w-[420px] h-[88dvh] lg:h-full ${styles.bgCard} border-t lg:border-t-0 lg:border-l ${styles.borderMain} rounded-t-3xl lg:rounded-none shadow-2xl flex flex-col overflow-hidden`}
      >
        <div className="lg:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 shrink-0" />

        <header className={`px-4 py-3 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div className="min-w-0">
            <h3 className="text-sm font-black flex items-center gap-1.5">
              <Icon name="MessageSquare" size={16} className="text-purple-500" />
              <span>スレッド</span>
            </h3>
            <p className={`text-[11px] ${styles.textMuted} tabular-nums`}>
              {replies.length}件の返信
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white bg-transparent border-0 cursor-pointer"
            aria-label="スレッドを閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* Root message */}
          <div className={`pb-4 border-b ${styles.borderMain} flex items-start gap-2.5`}>
            <div className="shrink-0">
              {renderAvatarBox(rootMessage.u, 'w-8 h-8 text-[10px]', rootMessage.isAnonymous)}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-xs font-black truncate">{rootAuthorLabel}</span>
                <span className={`text-[10px] ${styles.textMuted} shrink-0 tabular-nums`}>
                  {rootMessage.time ? new Date(rootMessage.time).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                </span>
              </div>
              {rootCard ? (
                <BlogWebhookCard
                  card={rootCard}
                  isMe={false}
                  styles={styles}
                  onOpenBlog={onOpenBlogCard}
                />
              ) : (
                <>
                  {rootImg && (
                    <SpoilerImage
                      src={rootImg}
                      isSpoiler={isRootSpoilerImg}
                      imgClassName="max-w-full max-h-48 object-contain"
                      containerClassName="relative inline-block overflow-hidden rounded-xl max-w-full"
                      onZoomImage={(src) => onZoomImage?.(src)}
                    />
                  )}
                  {rootText && (
                    <div className="text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                      {renderTextWithLinksAndTags(rootText, false)}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Replies divider */}
          {replies.length === 0 ? (
            <div className={`py-8 text-center text-xs ${styles.textMuted}`}>
              まだ返信がありません。下の入力欄からスレッドを始められます。
            </div>
          ) : (
            <div className="space-y-3.5">
              {replies.map((rep) => {
                const rawText = getDisplayMessageText(rep);
                const { isSpoilerImage: isRepSpoilerImg, bodyText } = parseSpoilerImageText(stripSubThreadPrefix(rawText));
                const repImg = sanitizeImageSrc(getDisplayMessageImage(rep));
                const isMe = Boolean(loginUser?.id && rep.u === loginUser.id);
                const authorName = rep.isAnonymous ? '匿名' : dbUsers?.[rep.u]?.name || rep.u;
                const reactionEntries = Object.entries(rep.reactions || {}).filter(
                  ([, users]) => Array.isArray(users) && users.length > 0
                );

                return (
                  <div key={rep.id} className="group flex items-start gap-2.5">
                    <div className="shrink-0">
                      {renderAvatarBox(rep.u, 'w-7 h-7 text-[9px]', rep.isAnonymous)}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="text-xs font-black truncate">{authorName}</span>
                          <span className={`text-[10px] ${styles.textMuted} shrink-0 tabular-nums`}>
                            {rep.time ? new Date(rep.time).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          {onToggleReaction && (
                            <button
                              type="button"
                              onClick={() => onToggleReaction(rep, '👍')}
                              className={`p-1 rounded-lg text-[11px] bg-transparent border-0 cursor-pointer hover:bg-purple-500/10 ${styles.textMuted}`}
                              title="いいね"
                              aria-label="リアクション"
                            >
                              👍
                            </button>
                          )}
                          {(isMe || isAdmin) && onDeleteReply && (
                            <button
                              type="button"
                              onClick={() => onDeleteReply(rep)}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
                              title="返信を削除"
                              aria-label="返信を削除"
                            >
                              <Icon name="Trash2" size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                      {repImg && (
                        <SpoilerImage
                          src={repImg}
                          isSpoiler={isRepSpoilerImg}
                          imgClassName="max-w-full max-h-40 object-contain"
                          containerClassName="relative inline-block overflow-hidden rounded-xl max-w-full"
                          onZoomImage={(src) => onZoomImage?.(src)}
                        />
                      )}
                      {bodyText && (
                        <div className="text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                          {renderTextWithLinksAndTags(bodyText, false)}
                        </div>
                      )}
                      {reactionEntries.length > 0 && onToggleReaction && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {reactionEntries.map(([emoji, users]) => {
                            const list = users as string[];
                            const mine = Boolean(loginUser?.id && list.includes(loginUser.id));
                            return (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => onToggleReaction(rep, emoji)}
                                className={`min-h-[24px] px-2 rounded-lg text-[11px] font-bold border cursor-pointer tabular-nums flex items-center gap-1 ${
                                  mine
                                    ? 'border-purple-500 bg-purple-500/15 text-purple-600 dark:text-purple-300'
                                    : `${styles.borderMain} ${styles.bgInput}`
                                }`}
                              >
                                <span>{emoji}</span>
                                <span>{list.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className={`p-3 border-t ${styles.borderMain} ${theme === 'dark' ? 'bg-slate-900/60' : 'bg-slate-50'} shrink-0`}>
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as any)?.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              }}
              rows={2}
              maxLength={900}
              placeholder="スレッドに返信..."
              className={`flex-1 px-3 py-2 rounded-xl border text-sm outline-none resize-none focus:border-purple-500 ${styles.bgInput}`}
            />
            <button
              type="button"
              disabled={!replyText.trim() || isSending}
              onClick={() => void submit()}
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white border-0 cursor-pointer flex items-center justify-center shrink-0 transition-colors"
              aria-label="スレッド返信を送信"
            >
              <Icon name={isSending ? 'Loader2' : 'Send'} size={16} className={isSending ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};

export default SubThreadDrawer;
