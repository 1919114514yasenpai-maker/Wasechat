import React from 'react';
import { Icon } from './Icon';

export type TimelineVisibility = 'public' | 'mutual' | 'followers' | 'following';

export interface TimelineVisibilityOption {
  id: TimelineVisibility;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
  isLocked: boolean;
}

export const TIMELINE_VISIBILITY_OPTIONS: TimelineVisibilityOption[] = [
  {
    id: 'public',
    label: '全体公開（鍵なし）',
    shortLabel: '全体公開',
    description: 'すべてのユーザーがタイムライン投稿を閲覧できます。',
    icon: 'Globe',
    isLocked: false,
  },
  {
    id: 'mutual',
    label: '相互フォローだけ（鍵垢）',
    shortLabel: '相互フォローのみ',
    description: 'あなたと相手がお互いにフォローしている場合のみタイムライン投稿を閲覧できます。',
    icon: 'Users',
    isLocked: true,
  },
  {
    id: 'followers',
    label: 'フォロワーだけ（鍵垢）',
    shortLabel: 'フォロワーのみ',
    description: 'あなたをフォローしているユーザーのみタイムライン投稿を閲覧できます。',
    icon: 'UserCheck',
    isLocked: true,
  },
  {
    id: 'following',
    label: 'フォロー中だけ（鍵垢）',
    shortLabel: 'フォロー中のみ',
    description: 'あなたがフォローしているユーザーのみタイムライン投稿を閲覧できます。',
    icon: 'Heart',
    isLocked: true,
  },
];

export function normalizeTimelineVisibility(val: unknown): TimelineVisibility {
  if (val === 'mutual' || val === 'followers' || val === 'following' || val === 'public') {
    return val;
  }
  return 'public';
}

export function getUserTimelineVisibility(userRecord: any): TimelineVisibility {
  if (!userRecord || typeof userRecord !== 'object') return 'public';
  return normalizeTimelineVisibility(userRecord.timelineVisibility);
}

export function isLockedAccount(userRecord: any): boolean {
  return getUserTimelineVisibility(userRecord) !== 'public';
}

export function getTimelineVisibilityMeta(visibility: TimelineVisibility): TimelineVisibilityOption {
  return (
    TIMELINE_VISIBILITY_OPTIONS.find((opt) => opt.id === visibility) ||
    TIMELINE_VISIBILITY_OPTIONS[0]
  );
}

export function getFollowerIds(userId: string, dbUsers: Record<string, any> | null | undefined): string[] {
  if (!userId || !dbUsers || typeof dbUsers !== 'object') return [];
  return Object.keys(dbUsers).filter((otherId) => {
    if (!otherId || otherId === userId) return false;
    return Boolean(dbUsers[otherId]?.following?.[userId]);
  });
}

export function getFollowingIds(userId: string, dbUsers: Record<string, any> | null | undefined): string[] {
  if (!userId || !dbUsers || typeof dbUsers !== 'object') return [];
  const followingMap = dbUsers[userId]?.following;
  if (!followingMap || typeof followingMap !== 'object') return [];
  return Object.keys(followingMap).filter((targetId) => Boolean(followingMap[targetId]) && targetId !== userId);
}

export function getMutualFollowIds(userId: string, dbUsers: Record<string, any> | null | undefined): string[] {
  if (!userId || !dbUsers || typeof dbUsers !== 'object') return [];
  const followingIds = getFollowingIds(userId, dbUsers);
  return followingIds.filter((targetId) => Boolean(dbUsers[targetId]?.following?.[userId]));
}

export function canViewByVisibility(
  visibility: TimelineVisibility,
  authorId: string | null | undefined,
  viewerId: string | null | undefined,
  dbUsers: Record<string, any> | null | undefined
): boolean {
  if (!authorId) return false;
  if (viewerId && authorId === viewerId) return true;
  if (visibility === 'public') return true;
  if (!viewerId) return false;

  const author = dbUsers?.[authorId];
  const viewerFollowsAuthor = Boolean(dbUsers?.[viewerId]?.following?.[authorId]);
  const authorFollowsViewer = Boolean(author?.following?.[viewerId]);

  if (visibility === 'mutual') return viewerFollowsAuthor && authorFollowsViewer;
  if (visibility === 'followers') return viewerFollowsAuthor;
  if (visibility === 'following') return authorFollowsViewer;
  return false;
}

export function canViewUserTimeline(
  authorId: string | null | undefined,
  viewerId: string | null | undefined,
  dbUsers: Record<string, any> | null | undefined
): boolean {
  if (!authorId) return false;
  const visibility = getUserTimelineVisibility(dbUsers?.[authorId]);
  return canViewByVisibility(visibility, authorId, viewerId, dbUsers);
}

export function getEffectiveTweetVisibility(
  tweet: any,
  dbUsers: Record<string, any> | null | undefined
): TimelineVisibility {
  if (!tweet) return 'public';
  if (
    tweet.visibility === 'public' ||
    tweet.visibility === 'mutual' ||
    tweet.visibility === 'followers' ||
    tweet.visibility === 'following'
  ) {
    return tweet.visibility;
  }
  return getUserTimelineVisibility(dbUsers?.[tweet.u]);
}

export function canViewTweet(
  tweet: any,
  viewerId: string | null | undefined,
  dbUsers: Record<string, any> | null | undefined
): boolean {
  if (!tweet) return false;
  if (tweet.isAnonymous) return true;
  const effectiveVisibility = getEffectiveTweetVisibility(tweet, dbUsers);
  return canViewByVisibility(effectiveVisibility, tweet.u, viewerId, dbUsers);
}

interface TimelineLockBadgeProps {
  visibility: TimelineVisibility;
  size?: number;
  showLabel?: boolean;
  labelPrefix?: string;
  onClick?: (e: React.MouseEvent) => void;
}

export const TimelineLockBadge: React.FC<TimelineLockBadgeProps> = ({
  visibility,
  size = 12,
  showLabel = false,
  labelPrefix,
  onClick,
}) => {
  if (visibility === 'public' && !showLabel) return null;
  const meta = getTimelineVisibilityMeta(visibility);
  const labelText = meta.isLocked
    ? labelPrefix
      ? `${labelPrefix}${meta.shortLabel}`
      : `鍵: ${meta.shortLabel}`
    : '全体公開';

  if (!showLabel) {
    return (
      <span
        className="inline-flex items-center justify-center text-amber-500 shrink-0 align-middle"
        title={`限定公開（${meta.shortLabel}）`}
      >
        <Icon name="Lock" size={size} />
      </span>
    );
  }

  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      title={onClick ? `${meta.description}（タップで変更）` : meta.description}
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black border transition shrink-0 ${
        meta.isLocked
          ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
          : 'bg-slate-500/10 border-slate-400/30 text-slate-600 dark:text-slate-300'
      } ${onClick ? 'cursor-pointer hover:opacity-85' : ''}`}
    >
      <Icon name={meta.isLocked ? 'Lock' : 'Globe'} size={size} />
      <span>{labelText}</span>
    </Tag>
  );
};

interface TimelinePrivacyModalProps {
  isOpen: boolean;
  mode?: 'account' | 'tweet';
  title?: string;
  subtitle?: string;
  currentVisibility: TimelineVisibility;
  followingCount: number;
  followersCount: number;
  mutualCount: number;
  isBusy: boolean;
  onSelectVisibility: (next: TimelineVisibility) => void | Promise<void>;
  onClose: () => void;
  styles: any;
  primaryStyle?: React.CSSProperties;
}

export const TimelinePrivacyModal: React.FC<TimelinePrivacyModalProps> = ({
  isOpen,
  mode = 'account',
  title,
  subtitle,
  currentVisibility,
  followingCount,
  followersCount,
  mutualCount,
  isBusy,
  onSelectVisibility,
  onClose,
  styles,
  primaryStyle,
}) => {
  if (!isOpen) return null;

  const isTweetMode = mode === 'tweet';
  const heading = title || (isTweetMode ? 'この投稿の公開範囲を変更' : '鍵垢・デフォルト公開範囲');
  const sub =
    subtitle ||
    (isTweetMode
      ? 'この投稿を見られる相手をいつでも切り替えられます'
      : 'アカウント全体のデフォルト公開範囲を設定できます');

  const countForOption = (id: TimelineVisibility): string | null => {
    if (id === 'mutual') return `現在 ${mutualCount}人が閲覧可能`;
    if (id === 'followers') return `現在 ${followersCount}人が閲覧可能`;
    if (id === 'following') return `現在 ${followingCount}人が閲覧可能`;
    return null;
  };

  return (
    <div
      className="fixed inset-0 z-[260] bg-black/75 flex items-center justify-center p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]`}
        style={styles.cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`px-5 py-4 border-b ${styles.borderMain} flex items-center justify-between`}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <Icon name="Lock" size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm truncate">{heading}</h3>
              <p className={`text-[10px] font-bold ${styles.textMuted} truncate`}>{sub}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer rounded-full"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="p-4 space-y-2.5 overflow-y-auto flex-1 min-h-0">
          {TIMELINE_VISIBILITY_OPTIONS.map((opt) => {
            const isSelected = currentVisibility === opt.id;
            const audienceHint = countForOption(opt.id);
            const optionLabel = isTweetMode
              ? opt.id === 'public'
                ? '全体公開（誰でも閲覧可能）'
                : `${opt.shortLabel}（限定公開）`
              : opt.label;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  await onSelectVisibility(opt.id);
                }}
                className={`w-full text-left p-3.5 rounded-2xl border transition cursor-pointer flex items-start gap-3 ${
                  isSelected
                    ? opt.isLocked
                      ? 'bg-amber-500/10 border-amber-500 ring-1 ring-amber-500/40'
                      : 'bg-purple-500/10 border-purple-500 ring-1 ring-purple-500/40'
                    : `${styles.bgCardInner} ${styles.borderMain} hover:border-purple-400`
                } disabled:opacity-50`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    isSelected
                      ? opt.isLocked
                        ? 'bg-amber-500 text-white'
                        : 'bg-purple-600 text-white'
                      : 'bg-slate-500/10 text-slate-500 dark:text-slate-300'
                  }`}
                  style={isSelected && !opt.isLocked ? primaryStyle : undefined}
                >
                  <Icon name={opt.isLocked ? 'Lock' : 'Globe'} size={17} />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-xs">{optionLabel}</span>
                    {isSelected && (
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${
                          opt.isLocked
                            ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                            : 'bg-purple-500/20 text-purple-600 dark:text-purple-300'
                        }`}
                      >
                        適用中
                      </span>
                    )}
                  </div>
                  <p className={`text-[11px] font-medium leading-relaxed ${styles.textMuted}`}>
                    {opt.description}
                  </p>
                  {audienceHint && (
                    <div className="inline-flex items-center gap-1 text-[10px] font-black text-purple-600 dark:text-purple-300 bg-purple-500/10 px-2 py-0.5 rounded-full">
                      <Icon name={opt.icon} size={10} />
                      <span>{audienceHint}</span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}

          <div className={`p-3 rounded-2xl border ${styles.borderMain} bg-slate-500/5 text-[10px] font-bold ${styles.textMuted} leading-relaxed`}>
            {isTweetMode
              ? '※ 変更は即座にタイムラインとプロフィールへ反映されます。投稿者本人は常に閲覧できます。'
              : '※ 投稿作成時にも投稿ごとに公開範囲を選べ、投稿後から1件ずつ変更することもできます。'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TimelinePrivacyModal;
