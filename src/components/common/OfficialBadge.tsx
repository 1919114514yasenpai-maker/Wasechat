import React from 'react';

export function isOfficialUserVerified(uData: any): boolean {
  if (!uData || typeof uData !== 'object') return false;
  return uData.isOfficialVerified === true;
}

interface OfficialBadgeProps {
  verified: boolean;
  size?: number;
  className?: string;
  showText?: boolean;
}

export const OfficialBadge: React.FC<OfficialBadgeProps> = ({
  verified,
  size = 14,
  className = '',
  showText = false,
}) => {
  const titleText = verified
    ? '認証済み公式アカウント（管理者認証済み）'
    : '未認証の公式アカウント（管理者による認証待ち）';

  const badgeSvg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-label={titleText}
      className={`inline-block shrink-0 ${
        verified ? 'text-[#1d9bf0]' : 'text-slate-400 dark:text-slate-500'
      } ${className}`}
    >
      <title>{titleText}</title>
      <path
        fill="currentColor"
        d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z"
      />
      <path
        fill="#ffffff"
        d="M10.54 16.2L6.8 12.46l1.41-1.42 2.33 2.33 5.25-5.25 1.42 1.41-6.67 6.67z"
      />
    </svg>
  );

  if (!showText) {
    return (
      <span
        className="inline-flex items-center justify-center shrink-0 align-middle"
        title={titleText}
      >
        {badgeSvg}
      </span>
    );
  }

  return (
    <span
      title={titleText}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${
        verified
          ? 'bg-sky-500/10 border-sky-500/30 text-sky-600 dark:text-sky-400'
          : 'bg-slate-500/10 border-slate-400/30 text-slate-500 dark:text-slate-400'
      }`}
    >
      {badgeSvg}
      <span>{verified ? '認証済み公式' : '未認証公式'}</span>
    </span>
  );
};

export default OfficialBadge;
