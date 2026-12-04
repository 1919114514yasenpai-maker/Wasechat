import React from 'react';
import Icon from './Icon';
import OfficialBadge, { isOfficialUserVerified } from './OfficialBadge';
import { ADMIN_USERS } from '../../lib/constants/appDefaults';
import { sanitizeCssColor, sanitizeImageSrc } from '../../lib/security/quantumCrypto';
import { TimelineLockBadge, getUserTimelineVisibility } from '../../lib/social/timelinePrivacyHelpers';

export const getAnonId = (userId: string): string => {
  if (!userId) return 'anon';
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (hash << 5) - hash + userId.charCodeAt(i);
  return Math.abs(hash).toString(16).substring(0, 4);
};

export const getAvatarColor = (id: string): string => {
  const colors = [
    'bg-[#ea580c]',
    'bg-[#7c3aed]',
    'bg-[#d97706]',
    'bg-[#059669]',
    'bg-[#2563eb]',
    'bg-[#db2777]',
    'bg-[#0891b2]',
    'bg-[#4f46e5]',
    'bg-[#dc2626]',
  ];
  if (!id || typeof id !== 'string') return 'bg-slate-600';
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return colors[sum % colors.length];
};

export const isSingleEmoji = (text: string): boolean => {
  if (!text) return false;
  return Array.from(text).length === 1;
};

export const GoogleIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.58H1.25C.45 8.17 0 9.99 0 12s.45 3.83 1.25 5.42l4.03-3.15Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z"
    />
  </svg>
);

export const UserLabel = ({
  userId,
  textClassName = 'font-bold text-sm',
}: {
  userId: string;
  textClassName?: string;
}) => {
  const isSuper = ADMIN_USERS.includes(userId);
  const isDynamicAdmin =
    typeof window !== 'undefined' &&
    (window as any).wase_db_users &&
    ((window as any).wase_db_users[userId]?.role === 'admin' ||
      (window as any).wase_db_users[userId]?.isAdmin === true);
  const showBadge = isSuper || isDynamicAdmin;

  const isAnon = userId === '匿名' || userId === 'anon';
  const uData =
    !isAnon && typeof window !== 'undefined' && (window as any).wase_db_users
      ? (window as any).wase_db_users[userId]
      : null;
  const roleName = uData?.roleName;
  const roleColor = uData?.roleColor || '';

  let customRoles = uData?.roles;
  if (!customRoles && roleName) {
    customRoles = roleName
      .split(',')
      .map((n: string) => ({ name: n.trim(), color: roleColor || '#7c3aed' }))
      .filter((n: any) => n.name);
  } else if (!customRoles) {
    customRoles = [];
  }

  const isOfficial = Boolean(!isAnon && uData?.isOfficial);
  const isOfficialVerified = isOfficial ? isOfficialUserVerified(uData) : false;
  const userTimelineVis = !isAnon ? getUserTimelineVisibility(uData) : 'public';

  return (
    <span className="inline-flex items-center gap-1 min-w-0 flex-wrap">
      <span className={`${textClassName} truncate`}>@{userId}</span>
      {isOfficial && <OfficialBadge verified={isOfficialVerified} size={14} />}
      {!isAnon && userTimelineVis !== 'public' && <TimelineLockBadge visibility={userTimelineVis} size={11} />}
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
        <span
          className="inline-flex items-center justify-center bg-transparent text-amber-500 border border-amber-500/50 rounded-md px-1.5 py-0.5 ml-1 select-none shrink-0 font-black"
          style={{ fontSize: '9px', transform: 'scale(0.95)' }}
        >
          👑 ADMIN
        </span>
      )}
    </span>
  );
};

export const UserAvatarComponent = ({
  userId,
  sizeClass = 'w-11 h-11 text-sm font-extrabold',
  avatarUrl,
}: {
  userId: string;
  sizeClass?: string;
  avatarUrl?: string;
}) => {
  const safeAvatar = sanitizeImageSrc(avatarUrl);
  if (safeAvatar) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800`}
      >
        <img
          src={safeAvatar}
          alt={userId}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }
  const color = getAvatarColor(userId);
  const initial = userId && userId !== 'anon' ? userId.substring(0, 2).toUpperCase() : '??';
  return (
    <div
      className={`${sizeClass} rounded-full flex items-center justify-center text-white ${color} shadow-md shrink-0 tracking-wider font-extrabold`}
    >
      {initial}
    </div>
  );
};

export const AnonymousAvatar = ({ sizeClass = 'w-11 h-11 text-sm font-extrabold' }: { sizeClass?: string }) => (
  <div
    className={`${sizeClass} rounded-full flex items-center justify-center font-black text-white bg-slate-500 shadow-inner shrink-0`}
  >
    <Icon name="User" size={14} />
  </div>
);
