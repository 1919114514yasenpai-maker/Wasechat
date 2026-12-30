import React, { useState } from 'react';
import Icon from './Icon';
import { useI18n } from '../../lib/i18n/useI18n';

export interface SpoilerTextProps {
  children: React.ReactNode;
  inverse?: boolean;
}

export const SpoilerText: React.FC<SpoilerTextProps> = ({ children, inverse = false }) => {
  const { t } = useI18n();
  const [revealed, setRevealed] = useState(false);

  const handleToggle = (e: React.MouseEvent | React.KeyboardEvent) => {
    if (revealed) return;
    e.stopPropagation();
    e.preventDefault();
    setRevealed(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (revealed) return;
    if (e.key === 'Enter' || e.key === ' ') {
      handleToggle(e);
    }
  };

  if (revealed) {
    return (
      <span
        className={`rounded px-1 py-0.5 transition-colors duration-200 ${
          inverse ? 'bg-white/20 text-white' : 'bg-slate-500/15 dark:bg-slate-400/20'
        }`}
      >
        {children}
      </span>
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={t('spoiler.tapToRevealText')}
      title={t('spoiler.tapToRevealText')}
      onClick={handleToggle}
      onKeyDown={handleKeyDown}
      className={`inline-block rounded px-1.5 py-0.5 cursor-pointer select-none transition-all duration-200 ${
        inverse
          ? 'bg-black/45 hover:bg-black/55 text-transparent'
          : 'bg-slate-800/85 dark:bg-slate-700 hover:bg-slate-800 text-transparent'
      }`}
    >
      <span className="blur-[6px] pointer-events-none select-none opacity-40" aria-hidden="true">
        {children}
      </span>
    </span>
  );
};

export interface SpoilerImageProps {
  src: string;
  isSpoiler: boolean;
  imgClassName: string;
  containerClassName: string;
  onZoomImage: (src: string) => void;
}

export const SpoilerImage: React.FC<SpoilerImageProps> = ({
  src,
  isSpoiler,
  imgClassName,
  containerClassName,
  onZoomImage,
}) => {
  const { t } = useI18n();
  const [revealed, setRevealed] = useState(false);

  const showBlur = isSpoiler && !revealed;

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        if (showBlur) {
          setRevealed(true);
        } else {
          onZoomImage(src);
        }
      }}
      className={`${containerClassName} ${showBlur ? 'cursor-pointer' : 'cursor-zoom-in'}`}
    >
      <img
        src={src}
        loading="lazy"
        decoding="async"
        className={`${imgClassName} ${showBlur ? 'blur-2xl scale-105 brightness-75 pointer-events-none select-none' : ''}`}
        referrerPolicy="no-referrer"
      />
      {showBlur && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-950/35 text-white p-2 text-center select-none">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 border border-white/25 text-[11px] font-black shadow-lg">
            <Icon name="EyeOff" size={13} />
            <span>{t('spoiler.imageBadge')}</span>
          </span>
          <span className="text-[10px] font-bold text-white/90 drop-shadow">
            {t('spoiler.tapToRevealImage')}
          </span>
        </div>
      )}
      {isSpoiler && revealed && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setRevealed(false);
          }}
          title={t('spoiler.rehideImage')}
          aria-label={t('spoiler.rehideImage')}
          className="absolute top-2 right-2 p-1.5 rounded-full bg-black/65 hover:bg-black/80 text-white border border-white/20 cursor-pointer flex items-center justify-center transition"
        >
          <Icon name="EyeOff" size={12} />
        </button>
      )}
    </div>
  );
};
