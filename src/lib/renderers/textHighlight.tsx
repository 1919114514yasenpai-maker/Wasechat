import React from 'react';
import OfficialBadge, { isOfficialUserVerified } from '../../components/common/OfficialBadge';
import { SpoilerText } from '../../components/common/SpoilerContent';
import { splitSpoilerSegments } from '../chat/spoiler';
import { sanitizeMessageText, sanitizeSafeUrl } from '../security/quantumCrypto';

export function highlightSearchText(text: string, searchQuery: string, inverse: boolean): React.ReactNode {
  const query = searchQuery.trim();
  if (!query || !text) return text;
  try {
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escapedQuery})`, 'gi');
    const subParts = text.split(regex);
    if (subParts.length <= 1) return text;
    return subParts.map((sub, sIdx) => {
      if (sub.toLowerCase() === query.toLowerCase()) {
        return (
          <mark
            key={`hl-${sIdx}`}
            className={
              inverse
                ? 'bg-amber-300 text-slate-900 px-0.5 rounded font-black'
                : 'bg-amber-300 dark:bg-amber-500 text-slate-900 px-0.5 rounded font-black'
            }
          >
            {sub}
          </mark>
        );
      }
      return sub;
    });
  } catch {
    return text;
  }
}

export interface RichTextRenderOptions {
  text: string;
  inverse?: boolean;
  searchQuery: string;
  dbUsers: Record<string, any>;
  loginUserId?: string;
  primaryTextStyle?: React.CSSProperties;
  onSelectHashtag: (tag: string) => void;
  onOpenProfile: (uid: string) => void;
}

function renderInlineSegment(
  segmentText: string,
  keyPrefix: string,
  opts: Omit<RichTextRenderOptions, 'text'>
): React.ReactNode {
  const { inverse = false, searchQuery, dbUsers, loginUserId, primaryTextStyle, onSelectHashtag, onOpenProfile } = opts;
  const parts = segmentText.split(
    /(\[[^\]]+\]\(https?:\/\/[^\s]+\)|https?:\/\/[^\s]+|#[\w\u3040-\u309f\u30a0-\u30ff\uff00-\uff9f\u4e00-\u9faf]+|@[a-zA-Z0-9_\-]{1,48})/g
  );

  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s]+)\)/)) {
      const match = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s]+)\)/);
      const safeUrl = match ? sanitizeSafeUrl(match[2]) : null;
      if (match && safeUrl) {
        return (
          <a
            key={key}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={inverse ? 'text-white underline break-all font-semibold' : 'text-blue-500 hover:underline break-all font-semibold'}
            style={inverse ? undefined : primaryTextStyle}
          >
            {highlightSearchText(match[1], searchQuery, inverse)}
          </a>
        );
      }
    }
    if (part.match(/^https?:\/\/[^\s]+/)) {
      const safeUrl = sanitizeSafeUrl(part);
      if (safeUrl) {
        return (
          <a
            key={key}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={inverse ? 'text-white underline break-all font-semibold' : 'text-blue-500 hover:underline break-all font-semibold'}
            style={inverse ? undefined : primaryTextStyle}
          >
            {highlightSearchText(part, searchQuery, inverse)}
          </a>
        );
      }
    }
    if (part.match(/^#/)) {
      return (
        <button
          key={key}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectHashtag(part);
          }}
          className={`hover:underline cursor-pointer bg-transparent border-0 p-0 inline-block font-bold ${
            inverse ? 'text-white/95 underline' : 'text-cyan-600'
          }`}
          style={inverse ? undefined : primaryTextStyle || {}}
        >
          {highlightSearchText(part, searchQuery, inverse)}
        </button>
      );
    }
    if (part.match(/^@[a-zA-Z0-9_\-]{1,48}$/)) {
      const prevPart = i > 0 ? parts[i - 1] : '';
      const atBoundary = i === 0 || /[\s\n(（、“。!！?？]$/.test(prevPart);
      const uid = part.slice(1);
      if (atBoundary && (dbUsers?.[uid] || uid === loginUserId)) {
        const isSelfMention = uid === loginUserId;
        return (
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenProfile(uid);
            }}
            className={`cursor-pointer border-0 px-1 py-0.5 mx-0.5 rounded font-black inline-flex items-center gap-0.5 align-baseline transition-opacity hover:opacity-80 ${
              inverse
                ? isSelfMention
                  ? 'bg-white/25 text-white'
                  : 'bg-white/15 text-white'
                : isSelfMention
                ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                : 'bg-transparent text-purple-600 dark:text-purple-400 hover:underline px-0'
            }`}
          >
            <span>{highlightSearchText(part, searchQuery, inverse)}</span>
            {dbUsers?.[uid]?.isOfficial && (
              <OfficialBadge verified={isOfficialUserVerified(dbUsers[uid])} size={12} />
            )}
          </button>
        );
      }
    }
    return <span key={key}>{highlightSearchText(part, searchQuery, inverse)}</span>;
  });
}

export function renderRichTextWithLinksAndTags({
  text,
  inverse = false,
  searchQuery,
  dbUsers,
  loginUserId,
  primaryTextStyle,
  onSelectHashtag,
  onOpenProfile,
}: RichTextRenderOptions): React.ReactNode {
  if (!text) return '';
  const sanitizedText = sanitizeMessageText(text);
  const inlineOpts = { inverse, searchQuery, dbUsers, loginUserId, primaryTextStyle, onSelectHashtag, onOpenProfile };
  const segments = splitSpoilerSegments(sanitizedText);
  if (segments.length === 1 && !segments[0].spoiler) {
    return renderInlineSegment(sanitizedText, 'seg0', inlineOpts);
  }
  return segments.map((seg, sIdx) => {
    const inner = renderInlineSegment(seg.text, `seg${sIdx}`, inlineOpts);
    if (seg.spoiler) {
      return (
        <SpoilerText key={`sp-${sIdx}`} inverse={inverse}>
          {inner}
        </SpoilerText>
      );
    }
    return <React.Fragment key={`pl-${sIdx}`}>{inner}</React.Fragment>;
  });
}
