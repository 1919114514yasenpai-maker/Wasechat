import React from 'react';
import { Icon } from '../../components/common/Icon';
import { translate } from '../i18n';
import { useI18n } from '../i18n/useI18n';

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
  const base =
    TIMELINE_VISIBILITY_OPTIONS.find((opt) => opt.id === visibility) ||
    TIMELINE_VISIBILITY_OPTIONS[0];
  switch (base.id) {
    case 'mutual':
      return {
        ...base,
        label: translate('visibility.mutualLabel'),
        shortLabel: translate('visibility.mutualShort'),
        description: translate('visibility.mutualDesc'),
      };
    case 'followers':
      return {
        ...base,
        label: translate('visibility.followersLabel'),
        shortLabel: translate('visibility.followersShort'),
        description: translate('visibility.followersDesc'),
      };
    case 'following':
      return {
        ...base,
        label: translate('visibility.followingLabel'),
        shortLabel: translate('visibility.followingShort'),
        description: translate('visibility.followingDesc'),
      };
    default:
      return {
        ...base,
        label: translate('visibility.publicLabel'),
        shortLabel: translate('visibility.publicShort'),
        description: translate('visibility.publicDesc'),
      };
  }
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
  const { t } = useI18n();
  if (visibility === 'public' && !showLabel) return null;
  const meta = getTimelineVisibilityMeta(visibility);
  const labelText = meta.isLocked
    ? labelPrefix
      ? `${labelPrefix}${meta.shortLabel}`
      : t('visibility.lockedPrefix', { short: meta.shortLabel })
    : t('visibility.publicShort');

  if (!showLabel) {
    return (
      <span
        className="inline-flex items-center justify-center text-amber-500 shrink-0 align-middle"
        title={t('visibility.limitedTitle', { short: meta.shortLabel })}
      >
        <Icon name="Lock" size={size} />
      </span>
    );
  }

  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      title={onClick ? t('visibility.tapToChange', { desc: meta.description }) : meta.description}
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
