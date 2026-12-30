export const SPOILER_IMAGE_MARKER = '[[spoiler:img]]';

export interface SpoilerTextSegment {
  text: string;
  spoiler: boolean;
}

export interface ParsedSpoilerImageText {
  isSpoilerImage: boolean;
  bodyText: string;
}

// Match non-empty ||...|| spans (including newlines) without greedily crossing pairs.
const SPOILER_SPAN_RE = /\|\|([\s\S]+?)\|\|/g;

export function splitSpoilerSegments(text: string): SpoilerTextSegment[] {
  if (!text) return [];
  const segments: SpoilerTextSegment[] = [];
  let lastIndex = 0;
  SPOILER_SPAN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = SPOILER_SPAN_RE.exec(text)) !== null) {
    const start = match.index;
    const inner = match[1];
    // Ignore whitespace-only or empty |||| markers as literal text.
    if (!inner || inner.trim().length === 0) {
      continue;
    }
    if (start > lastIndex) {
      segments.push({ text: text.slice(lastIndex, start), spoiler: false });
    }
    segments.push({ text: inner, spoiler: true });
    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), spoiler: false });
  }
  return segments;
}

export function hasSpoilerText(text: string | undefined | null): boolean {
  if (typeof text !== 'string' || !text.includes('||')) return false;
  return splitSpoilerSegments(text).some((seg) => seg.spoiler);
}

export function wrapSelectionWithSpoiler(
  text: string,
  start: number,
  end: number
): { nextText: string; nextStart: number; nextEnd: number } {
  const safeStart = Math.max(0, Math.min(text.length, Math.floor(start)));
  const safeEnd = Math.max(safeStart, Math.min(text.length, Math.floor(end)));
  const selected = text.slice(safeStart, safeEnd);
  const nextText = `${text.slice(0, safeStart)}||${selected}||${text.slice(safeEnd)}`;
  return {
    nextText,
    nextStart: safeStart + 2,
    nextEnd: safeStart + 2 + selected.length,
  };
}

export function encodeSpoilerImageText(text: string, isSpoilerImage: boolean): string {
  const raw = String(text ?? '');
  if (!isSpoilerImage) return raw;
  const cleaned = parseSpoilerImageText(raw).bodyText;
  return cleaned ? `${SPOILER_IMAGE_MARKER}\n${cleaned}` : SPOILER_IMAGE_MARKER;
}

export function parseSpoilerImageText(rawText: string | undefined | null): ParsedSpoilerImageText {
  if (typeof rawText !== 'string' || rawText.length === 0) {
    return { isSpoilerImage: false, bodyText: '' };
  }
  if (rawText === SPOILER_IMAGE_MARKER) {
    return { isSpoilerImage: true, bodyText: '' };
  }
  if (rawText.startsWith(`${SPOILER_IMAGE_MARKER}\n`)) {
    return {
      isSpoilerImage: true,
      bodyText: rawText.slice(SPOILER_IMAGE_MARKER.length + 1),
    };
  }
  if (rawText.startsWith(`${SPOILER_IMAGE_MARKER}\r\n`)) {
    return {
      isSpoilerImage: true,
      bodyText: rawText.slice(SPOILER_IMAGE_MARKER.length + 2),
    };
  }
  if (rawText.startsWith(SPOILER_IMAGE_MARKER)) {
    return {
      isSpoilerImage: true,
      bodyText: rawText.slice(SPOILER_IMAGE_MARKER.length).replace(/^\s+/, ''),
    };
  }
  return { isSpoilerImage: false, bodyText: rawText };
}

export function formatSpoilerPreview(rawText: string | undefined | null, replacement = '[ネタバレ]'): string {
  const { bodyText } = parseSpoilerImageText(rawText);
  if (!bodyText) return '';
  return splitSpoilerSegments(bodyText)
    .map((seg) => (seg.spoiler ? replacement : seg.text))
    .join('');
}
