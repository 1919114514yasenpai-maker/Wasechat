import React from 'react';
import Icon from '../common/Icon';
import type { BlogWebhookCardPayload } from '../../lib/social/blogWebhookCard';

export interface BlogWebhookCardProps {
  card: BlogWebhookCardPayload;
  isMe?: boolean;
  styles: any;
  onOpenBlog?: (blogId: string, card: BlogWebhookCardPayload) => void;
}

export const BlogWebhookCard: React.FC<BlogWebhookCardProps> = ({
  card,
  isMe = false,
  styles,
  onOpenBlog,
}) => {
  const isUpdate = card.action === 'update';
  const metaParts: string[] = [
    isUpdate ? '記事を更新しました' : '新しい記事を公開しました',
  ];
  if (card.category) metaParts.push(card.category);

  const authorText =
    card.coauthors && card.coauthors.length > 0
      ? `@${card.author} · 共著 ${card.coauthors.map((c) => `@${c}`).join(', ')}`
      : `@${card.author}`;

  return (
    <div
      className={`w-full max-w-[300px] sm:max-w-[340px] rounded-2xl overflow-hidden border transition-colors ${
        isMe
          ? 'bg-slate-900/90 border-white/20 text-white'
          : `${styles.bgCard} ${styles.borderMain} text-slate-900 dark:text-slate-100`
      }`}
    >
      <div className={`h-1.5 w-full ${isUpdate ? 'bg-gradient-to-r from-sky-500 to-indigo-500' : 'bg-gradient-to-r from-purple-500 to-sky-500'}`} />
      <div className="p-3.5 space-y-2">
        <div
          className={`flex items-center gap-1.5 text-[11px] font-bold ${
            isMe ? 'text-purple-200' : 'text-purple-600 dark:text-purple-300'
          }`}
        >
          <Icon name="BookOpen" size={13} />
          <span className="truncate">{metaParts.join(' · ')}</span>
        </div>

        <h4 className="text-sm font-black leading-snug line-clamp-2">
          {card.title}
        </h4>

        {card.excerpt && (
          <p
            className={`text-xs leading-relaxed line-clamp-2 ${
              isMe ? 'text-slate-200/85' : styles.textMuted
            }`}
          >
            {card.excerpt}
          </p>
        )}

        <div
          className={`pt-2 border-t flex items-center justify-between gap-2 ${
            isMe ? 'border-white/15' : styles.borderMain
          }`}
        >
          <span
            className={`text-[11px] font-semibold truncate ${
              isMe ? 'text-slate-300' : styles.textMuted
            }`}
          >
            {authorText}
          </span>
          {onOpenBlog && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenBlog(card.id, card);
              }}
              className="min-h-[32px] px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black border-0 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
            >
              記事を読む
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default BlogWebhookCard;
