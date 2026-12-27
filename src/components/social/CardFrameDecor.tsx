import React from 'react';
import {
  deriveFrameColorWithAlpha,
  sanitizeFrameColor,
  type ShopFrameItem,
} from '../../lib/social/creatorEconomy';

interface CardFrameDecorProps {
  frame: ShopFrameItem | null | undefined;
  theme?: string;
  compact?: boolean;
  showWatermark?: boolean;
}

export const CardFrameDecor: React.FC<CardFrameDecorProps> = ({
  frame,
  theme = 'light',
  compact = false,
  showWatermark = true,
}) => {
  if (!frame) return null;

  const isDark = theme === 'dark';
  const accent =
    sanitizeFrameColor(frame.frameConfig?.accent) ||
    sanitizeFrameColor(isDark ? frame.frameConfig?.borderDark : frame.frameConfig?.borderLight) ||
    '#7c3aed';
  const borderTint =
    sanitizeFrameColor(isDark ? frame.frameConfig?.borderDark : frame.frameConfig?.borderLight) || accent;

  const pattern = String(frame.frameConfig?.pattern || 'clean').toLowerCase();
  const topBarGrad = `linear-gradient(90deg, transparent 0%, ${deriveFrameColorWithAlpha(accent, 0.9) || accent} 25%, ${deriveFrameColorWithAlpha(borderTint, 0.95) || borderTint} 50%, ${deriveFrameColorWithAlpha(accent, 0.9) || accent} 75%, transparent 100%)`;
  const innerBorderColor = deriveFrameColorWithAlpha(accent, isDark ? 0.34 : 0.28) || borderTint;
  const cornerStrokeColor = deriveFrameColorWithAlpha(accent, isDark ? 0.78 : 0.68) || accent;
  const patternAlpha = isDark ? 0.14 : 0.11;
  const patternTint = deriveFrameColorWithAlpha(accent, patternAlpha) || 'rgba(124, 58, 237, 0.12)';
  const patternTintStrong = deriveFrameColorWithAlpha(accent, isDark ? 0.22 : 0.16) || patternTint;

  let patternBgStyle: React.CSSProperties | undefined;
  let innerBorderStyle: React.CSSProperties = {
    borderColor: innerBorderColor,
  };
  let hasSheen = false;

  if (pattern === 'tech') {
    patternBgStyle = {
      backgroundImage: `radial-gradient(${patternTintStrong} 1px, transparent 1px), linear-gradient(125deg, transparent 62%, ${patternTint} 100%)`,
      backgroundSize: '14px 14px, 100% 100%',
    };
    innerBorderStyle = {
      borderColor: innerBorderColor,
      borderStyle: 'dashed',
    };
  } else if (pattern === 'double' || pattern === 'warm') {
    patternBgStyle = {
      backgroundImage: `repeating-linear-gradient(-45deg, transparent, transparent 10px, ${patternTint} 10px, ${patternTint} 11px)`,
    };
    innerBorderStyle = {
      borderColor: deriveFrameColorWithAlpha(accent, isDark ? 0.48 : 0.4) || innerBorderColor,
      borderWidth: '1.5px',
    };
  } else if (pattern === 'soft') {
    patternBgStyle = {
      backgroundImage: `radial-gradient(circle at 12% 18%, ${patternTintStrong} 0%, transparent 42%), radial-gradient(circle at 88% 82%, ${patternTintStrong} 0%, transparent 46%)`,
    };
    hasSheen = true;
  } else if (pattern === 'royal') {
    patternBgStyle = {
      backgroundImage: `radial-gradient(circle at 50% 0%, ${patternTintStrong} 0%, transparent 58%), repeating-linear-gradient(45deg, transparent, transparent 14px, ${patternTint} 14px, ${patternTint} 15px)`,
    };
    innerBorderStyle = {
      borderColor: deriveFrameColorWithAlpha(accent, isDark ? 0.56 : 0.46) || innerBorderColor,
      borderWidth: '1.5px',
    };
    hasSheen = true;
  } else if (pattern === 'wave') {
    patternBgStyle = {
      backgroundImage: `radial-gradient(ellipse at 92% 96%, ${patternTintStrong} 0%, transparent 56%), radial-gradient(ellipse at 12% 12%, ${patternTint} 0%, transparent 44%)`,
    };
  } else {
    patternBgStyle = {
      backgroundImage: `linear-gradient(135deg, ${patternTint} 0%, transparent 38%, transparent 72%, ${patternTint} 100%)`,
    };
  }

  const cornerSize = compact ? 14 : 18;
  const cornerInset = compact ? 'inset-[5px]' : 'inset-[7px]';

  return (
    <div className="pointer-events-none select-none absolute inset-0 overflow-hidden rounded-[inherit] z-0" aria-hidden="true">
      {/* Top gradient edge bar */}
      <div
        className="absolute top-0 left-0 right-0 h-[3px]"
        style={{ backgroundImage: topBarGrad }}
      />

      {/* Pattern overlay */}
      {patternBgStyle && (
        <div className="absolute inset-0 opacity-95" style={patternBgStyle} />
      )}

      {/* Subtle luminous sweep for foil/royal frames */}
      {hasSheen && (
        <div
          className="wase-frame-sheen absolute -top-1/2 -bottom-1/2 w-1/3"
          style={{
            backgroundImage: `linear-gradient(90deg, transparent, ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.42)'}, transparent)`,
          }}
        />
      )}

      {/* Inner recessed frame border */}
      <div
        className={`absolute ${compact ? 'inset-[4px] rounded-lg' : 'inset-[6px] rounded-[13px]'} border`}
        style={innerBorderStyle}
      />

      {/* Wave decorative arcs for ocean/wave style */}
      {pattern === 'wave' && (
        <svg
          className="absolute bottom-0 right-0 opacity-25"
          width={compact ? 88 : 136}
          height={compact ? 42 : 64}
          viewBox="0 0 136 64"
          fill="none"
        >
          <path
            d="M16 64C44 42 74 44 102 26C116 17 127 9 136 2V64H16Z"
            fill={accent}
            fillOpacity="0.35"
          />
          <path
            d="M46 64C72 48 96 46 136 22V64H46Z"
            fill={accent}
            fillOpacity="0.45"
          />
        </svg>
      )}

      {/* 4-corner L-brackets / ornaments */}
      <div className={`absolute ${cornerInset}`}>
        <svg
          width={cornerSize}
          height={cornerSize}
          viewBox="0 0 18 18"
          fill="none"
          className="absolute top-0 left-0"
        >
          <path
            d={pattern === 'royal' ? 'M1 14V1H14M4 7V4H7' : 'M1 13V1H13'}
            stroke={cornerStrokeColor}
            strokeWidth={pattern === 'double' || pattern === 'royal' ? '2.2' : '1.8'}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <svg
          width={cornerSize}
          height={cornerSize}
          viewBox="0 0 18 18"
          fill="none"
          className="absolute top-0 right-0"
        >
          <path
            d={pattern === 'royal' ? 'M4 1H17V14M11 4H14V7' : 'M5 1H17V13'}
            stroke={cornerStrokeColor}
            strokeWidth={pattern === 'double' || pattern === 'royal' ? '2.2' : '1.8'}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <svg
          width={cornerSize}
          height={cornerSize}
          viewBox="0 0 18 18"
          fill="none"
          className="absolute bottom-0 left-0"
        >
          <path
            d={pattern === 'royal' ? 'M1 4V17H14M4 11V14H7' : 'M1 5V17H13'}
            stroke={cornerStrokeColor}
            strokeWidth={pattern === 'double' || pattern === 'royal' ? '2.2' : '1.8'}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <svg
          width={cornerSize}
          height={cornerSize}
          viewBox="0 0 18 18"
          fill="none"
          className="absolute bottom-0 right-0"
        >
          <path
            d={pattern === 'royal' ? 'M17 4V17H4M14 11V14H11' : 'M17 5V17H5'}
            stroke={cornerStrokeColor}
            strokeWidth={pattern === 'double' || pattern === 'royal' ? '2.2' : '1.8'}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Subtle corner crest watermark */}
      {showWatermark && frame.icon && !compact && (
        <div
          className="absolute bottom-2 right-3 text-3xl leading-none opacity-[0.14] rotate-[-8deg]"
          style={{ filter: 'saturate(1.25)' }}
        >
          {frame.icon}
        </div>
      )}
    </div>
  );
};

export default CardFrameDecor;
