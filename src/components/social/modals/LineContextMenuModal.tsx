import React, { useState } from 'react';
import Icon from '../../common/Icon';
import {
  DISAPPEARING_TIMER_OPTIONS,
  isDisappearingEligibleRoom,
} from '../../../lib/chat/disappearingMessages';
import { isViewOnceMessage } from '../../../lib/chat/viewOnceMessage';
import { sanitizeImageSrc } from '../../../lib/security/quantumCrypto';
import { isBetaFeatureEnabled } from '../../../lib/constants/appVersion';
import { useI18n } from '../../../lib/i18n/useI18n';
import { SpoilerImage } from '../../common/SpoilerContent';
import { formatSpoilerPreview, parseSpoilerImageText } from '../../../lib/chat/spoiler';
const ALL_REACTION_EMOJIS = [
  '👍', '❤️', '😂', '🥹', '😍', '🤣', '😊', '😭', '🙏', '🎉', '🔥', '✨',
  '💯', '👀', '🫡', '🤔', '🫠', '🥳', '🫶', '👏', '🙌', '🤝', '💪', '😮',
  '😱', '😡', '😴', '🤯', '😇', '😎', '🥺', '💀', '👻', '🤡', '🐱', '🐶',
  '🐻', '🐰', '🦊', '🐼', '🐸', '🐣', '🍕', '🍜', '🍣', '🍰', '🍦', '🧁',
  '☕', '🧋', '🍺', '🍓', '🌸', '🍀', '🌈', '⭐', '🌙', '⚡', '🎵', '🎤',
  '🎮', '⚽', '📚', '💡', '📌', '✅', '❌', '❓', '❗', '👑', '💎', '🎁',
];

interface LineContextMenuModalProps {
  message: any;
  loginUserId?: string;
  isAdmin: boolean;
  canPinMessage?: boolean;
  canDeleteMessage?: boolean;
  room: string;
  getDisplayMessageText: (m: any) => string;
  getDisplayMessageImage: (m: any) => string;
  renderTextWithLinksAndTags: (text: string, isMe?: boolean) => React.ReactNode;
  getCustomInlineStyle: (target: string) => React.CSSProperties;
  isBookmarked: boolean;
  extractSingleReactionEmoji: (raw: string) => string;
  parseQuotedReplyMessage: (rawText: string | undefined | null) => { bodyText: string } | null;
  onClose: () => void;
  onToggleReaction: (m: any, emoji: string) => void;
  onCopyText: (txt: string) => void;
  onTogglePinMessage: (m: any, nextPinned: boolean) => Promise<void>;
  onEditMessage: (m: any) => void;
  onRequestDelete: (m: any) => void;
  onRequestReport: (m: any, preview: any) => void;
  onReplyToMessage: (replyInfo: { u: string; preview: string; roomId: string }) => void;
  onSaveOrOpenBookmark: (m: any) => void;
  readCount?: number;
  onShowReadReceipts?: (m: any) => void;
  onUpdateMessageDisappearingTtl?: (m: any, ttlMs: number) => Promise<void> | void;
  onOpenSubThread?: (m: any) => void;
}

export const LineContextMenuModal: React.FC<LineContextMenuModalProps> = ({
  message: m,
  loginUserId,
  isAdmin,
  canPinMessage = true,
  canDeleteMessage,
  room,
  getDisplayMessageText,
  getDisplayMessageImage,
  renderTextWithLinksAndTags,
  getCustomInlineStyle,
  isBookmarked,
  extractSingleReactionEmoji,
  parseQuotedReplyMessage,
  onClose,
  onToggleReaction,
  onCopyText,
  onTogglePinMessage,
  onEditMessage,
  onRequestDelete,
  onRequestReport,
  onReplyToMessage,
  onSaveOrOpenBookmark,
  readCount = 0,
  onShowReadReceipts,
  onUpdateMessageDisappearingTtl,
  onOpenSubThread,
}) => {
  const { t } = useI18n();
  const [showAllReactionEmojis, setShowAllReactionEmojis] = useState(false);
  const [customReactionEmoji, setCustomReactionEmoji] = useState('');
  const [showTimerPicker, setShowTimerPicker] = useState(false);

  const isMe = m.u === loginUserId;
  const isViewOnce = isViewOnceMessage(m);
  const isCurrentlyPinned = !!m.isPinned;
  const rawPreviewText = isViewOnce ? '[一度きりメッセージ]' : getDisplayMessageText(m);
  const { isSpoilerImage, bodyText: previewText } = isViewOnce
    ? { isSpoilerImage: false, bodyText: rawPreviewText }
    : parseSpoilerImageText(rawPreviewText);
  const previewImg = isViewOnce ? '' : getDisplayMessageImage(m);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center p-4 select-none animate-fadeIn overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm flex flex-col items-center gap-3.5 animate-scaleUp my-auto"
      >
        <div className="bg-[#1c1c1e] border border-white/10 rounded-full px-3.5 py-2 flex items-center gap-3.5 shadow-2xl">
          {['🐱', '🍦', '🧁', '👎', '🎤', '🔥'].map((emoji) => {
            const hasReacted = (m.reactions?.[emoji] || []).includes(loginUserId);
            return (
              <button
                key={emoji}
                onClick={() => {
                  onToggleReaction(m, emoji);
                  onClose();
                }}
                className="text-2xl hover:scale-125 transition-transform duration-150 cursor-pointer bg-transparent border-0 p-0 flex items-center justify-center relative"
                title={`${emoji} でリアクション`}
              >
                {emoji}
                {hasReacted && (
                  <span className="absolute -bottom-1 -right-1 w-2 h-2 bg-purple-500 rounded-full ring-1 ring-white" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowAllReactionEmojis((v) => !v)}
            className={`w-8 h-8 rounded-full flex items-center justify-center border-0 cursor-pointer transition ${
              showAllReactionEmojis ? 'bg-purple-600 text-white' : 'bg-white/10 hover:bg-white/20 text-zinc-200'
            }`}
            title="すべての絵文字から選ぶ"
          >
            <Icon name={showAllReactionEmojis ? 'X' : 'Plus'} size={16} />
          </button>
        </div>

        {showAllReactionEmojis && (
          <div className="w-full bg-[#1c1c1e] border border-white/10 rounded-3xl p-3 shadow-2xl space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const picked = extractSingleReactionEmoji(customReactionEmoji);
                if (!picked) return;
                onToggleReaction(m, picked);
                onClose();
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={customReactionEmoji}
                onChange={(e) => setCustomReactionEmoji(e.target.value)}
                placeholder="キーボードから好きな絵文字を入力..."
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-white text-sm outline-none focus:border-purple-500"
              />
              <button
                type="submit"
                disabled={!customReactionEmoji.trim()}
                className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-xs font-black border-0 cursor-pointer shrink-0 transition"
              >
                追加
              </button>
            </form>
            <div className="grid grid-cols-8 gap-1 max-h-40 overflow-y-auto pr-0.5">
              {ALL_REACTION_EMOJIS.map((emoji) => {
                const hasReacted = (m.reactions?.[emoji] || []).includes(loginUserId);
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onToggleReaction(m, emoji);
                      onClose();
                    }}
                    className={`text-xl py-1.5 rounded-xl border-0 cursor-pointer transition hover:scale-115 flex items-center justify-center ${
                      hasReacted ? 'bg-purple-600/40 ring-1 ring-purple-400' : 'bg-transparent hover:bg-white/10'
                    }`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          className={`p-4 rounded-[22px] max-w-[85%] text-sm break-words [overflow-wrap:anywhere] shadow-xl select-all ${
            isMe
              ? 'bg-purple-600 text-white rounded-tr-[4px] self-end ml-12'
              : 'bg-zinc-800 text-zinc-100 rounded-tl-[4px] self-start mr-12'
          }`}
          style={isMe ? getCustomInlineStyle('primary') : {}}
        >
          {previewImg && (
            <SpoilerImage
              src={previewImg}
              isSpoiler={isSpoilerImage}
              imgClassName="max-w-full max-h-40 object-contain"
              containerClassName="relative inline-block overflow-hidden rounded-xl mb-2 max-w-full"
              onZoomImage={() => {}}
            />
          )}
          {m.isSticker ? (
            previewText.startsWith('data:') && sanitizeImageSrc(previewText) ? (
              <img src={sanitizeImageSrc(previewText)!} className="max-w-[120px] rounded-xl" referrerPolicy="no-referrer" />
            ) : (
              <span className="text-3xl inline-block">{previewText}</span>
            )
          ) : (
            previewText && <p className="whitespace-pre-wrap leading-relaxed">{renderTextWithLinksAndTags(previewText, isMe)}</p>
          )}
        </div>

        <div className="bg-[#1c1c1e] border border-white/10 rounded-3xl p-3 w-72 shadow-2xl flex flex-col divide-y divide-white/5 overflow-hidden">
          {!isViewOnce && (
            <button
              onClick={() => {
                onCopyText(previewText || previewImg || 'スタンプ');
                onClose();
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-zinc-200 hover:text-white flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Copy" size={14} className="text-zinc-400" />
              <span>コピー</span>
            </button>
          )}

          {canPinMessage && !isViewOnce && (
            <button
              onClick={async () => {
                await onTogglePinMessage(m, !isCurrentlyPinned);
                onClose();
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-zinc-200 hover:text-white flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Pin" size={14} className={isCurrentlyPinned ? 'text-purple-400 fill-current' : 'text-zinc-400'} />
              <span>{isCurrentlyPinned ? 'ピン留め解除' : 'ピン留め'}</span>
            </button>
          )}

          {isMe && !isViewOnce && !m.isSticker && !m.pollId && !m.giftId && (
            <button
              onClick={() => {
                onClose();
                onEditMessage(m);
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-purple-300 hover:text-purple-200 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Edit3" size={14} className="text-purple-400" />
              <span>メッセージを編集</span>
            </button>
          )}

          {isMe &&
            isBetaFeatureEnabled('disappearing_messages') &&
            isDisappearingEligibleRoom(m.roomId || room) &&
            onUpdateMessageDisappearingTtl && (
              <div className="px-4 py-3 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowTimerPicker((v) => !v)}
                  className="w-full text-left text-sky-300 hover:text-sky-200 flex items-center justify-between gap-2 bg-transparent border-0 p-0 cursor-pointer font-bold text-xs transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <Icon name="Timer" size={14} className="text-sky-400" />
                    <span>消滅タイマーを変更</span>
                  </span>
                  <span className="text-[10px] opacity-75">
                    {typeof m.expiresAt === 'number' && m.expiresAt > 0 ? '設定中' : 'オフ'}
                  </span>
                </button>
                {showTimerPicker && (
                  <div className="grid grid-cols-4 gap-1 pt-1">
                    {DISAPPEARING_TIMER_OPTIONS.map((opt) => (
                      <button
                        key={opt.ms}
                        type="button"
                        onClick={async () => {
                          await onUpdateMessageDisappearingTtl(m, opt.ms);
                          onClose();
                        }}
                        className="py-1.5 px-1 rounded-lg bg-white/10 hover:bg-sky-600 text-white text-[10px] font-black border-0 cursor-pointer transition"
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

          {(canDeleteMessage !== undefined ? canDeleteMessage : (isMe || isAdmin)) && (
            <button
              onClick={() => {
                onRequestDelete(m);
                onClose();
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-rose-900/20 text-rose-400 hover:text-rose-300 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Trash2" size={14} className="text-rose-400" />
              <span>メッセージを完全削除</span>
            </button>
          )}

          {!isMe && (
            <button
              onClick={() => {
                onRequestReport(m, previewText || previewImg || m.isSticker);
                onClose();
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-rose-900/10 text-rose-400 hover:text-rose-300 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Flag" size={14} className="text-rose-400" />
              <span>このメッセージを通報する</span>
            </button>
          )}

          <button
            onClick={() => {
              const sourceText = previewText;
              const parsedExisting = parseQuotedReplyMessage(sourceText);
              const cleanSourceText = formatSpoilerPreview(
                parsedExisting ? parsedExisting.bodyText : sourceText || '',
                t('spoiler.previewLabel')
              );
              const preview = m.isSticker
                ? '[スタンプ]'
                : cleanSourceText
                ? cleanSourceText.length > 32
                  ? cleanSourceText.substring(0, 32) + '...'
                  : cleanSourceText
                : previewImg
                ? '[メディアファイル]'
                : 'メッセージ';
              onClose();
              onReplyToMessage({
                u: m.isAnonymous ? '匿名' : m.u,
                preview,
                roomId: m.roomId || room,
              });
            }}
            className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-zinc-200 hover:text-white flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
          >
            <Icon name="CornerUpLeft" size={14} className="text-zinc-400" />
            <span>リプライ</span>
          </button>

          {onOpenSubThread && !isViewOnce && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSubThread(m);
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-indigo-300 hover:text-indigo-200 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="MessageSquare" size={14} className="text-indigo-400" />
              <span>スレッドで返信</span>
            </button>
          )}

          {onShowReadReceipts && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onShowReadReceipts(m);
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-[#a0e75a] hover:text-[#bef264] flex items-center justify-between gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <span className="flex items-center gap-3">
                <Icon name="CheckCheck" size={14} className="text-[#85E249]" />
                <span>既読したユーザーを見る</span>
              </span>
              <span className="text-[11px] font-black tabular-nums opacity-85">
                {readCount}人
              </span>
            </button>
          )}

          {!isViewOnce && (
            <button
              onClick={() => {
                onClose();
                onSaveOrOpenBookmark(m);
              }}
              className="w-full py-3.5 px-4 text-left hover:bg-white/5 text-amber-300 hover:text-amber-200 flex items-center gap-3 bg-transparent border-0 cursor-pointer font-bold text-xs transition-colors"
            >
              <Icon name="Bookmark" size={14} className={isBookmarked ? 'text-amber-400 fill-current' : 'text-amber-400'} />
              <span>{isBookmarked ? 'ブックマーク整理・リスト追加' : 'ブックマーク / リストに保存'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
