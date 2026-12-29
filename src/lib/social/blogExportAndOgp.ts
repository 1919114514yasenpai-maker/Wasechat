import { getBlogCollaborators } from './collaborativeBlog';

export type OgpCardTheme = 'indigo' | 'paper' | 'dusk';

export interface BlogOgpInput {
  id?: string;
  title?: string;
  content?: string;
  u?: string;
  authorName?: string;
  listName?: string | null;
  challengeTag?: string | null;
  time?: number;
  editedAt?: number;
  isCollaborative?: boolean;
  collaborators?: unknown;
  coauthorNames?: string[];
  theme?: OgpCardTheme;
  siteUrl?: string;
}

export interface NormalizedBlogOgpData {
  id: string;
  title: string;
  author: string;
  coauthors: string[];
  category: string;
  challengeTag: string;
  excerpt: string;
  dateLabel: string;
  theme: OgpCardTheme;
  siteName: string;
}

const VALID_THEMES = new Set<OgpCardTheme>(['indigo', 'paper', 'dusk']);

export function normalizeOgpTheme(value: unknown): OgpCardTheme {
  return typeof value === 'string' && VALID_THEMES.has(value as OgpCardTheme)
    ? (value as OgpCardTheme)
    : 'indigo';
}

export function sanitizePlainText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      out += value[i];
    }
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeHtml(value: string): string {
  return escapeXml(value);
}

export function buildBlogExcerpt(content: string, maxLen = 140): string {
  const plain = String(content ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, Math.max(0, maxLen - 1))}…`;
}

export function normalizeBlogOgpData(input: BlogOgpInput): NormalizedBlogOgpData {
  const id = sanitizePlainText(input.id || '', 80).replace(/[^a-zA-Z0-9_-]/g, '');
  const title = sanitizePlainText(input.title || '無題の記事', 120) || '無題の記事';
  const rawAuthor = sanitizePlainText(input.authorName || input.u || 'anonymous', 48) || 'anonymous';
  const author = rawAuthor.replace(/^@+/, '');

  const rawCoauthors = Array.isArray(input.coauthorNames)
    ? input.coauthorNames
    : getBlogCollaborators({
        u: input.u,
        isCollaborative: input.isCollaborative,
        collaborators: input.collaborators,
      });

  const coauthors = rawCoauthors
    .map((c) => sanitizePlainText(c, 40).replace(/^@+/, ''))
    .filter((c) => Boolean(c) && c !== author)
    .slice(0, 6);

  const category = sanitizePlainText(input.listName || '', 48);
  const challengeTag = sanitizePlainText(input.challengeTag || '', 40).replace(/^#+/, '');
  const excerpt = buildBlogExcerpt(input.content || '', 140);
  const ts = typeof input.time === 'number' && Number.isFinite(input.time) && input.time > 0
    ? input.time
    : Date.now();
  const dateObj = new Date(ts);
  const dateLabel = Number.isNaN(dateObj.getTime())
    ? ''
    : `${dateObj.getFullYear()}.${String(dateObj.getMonth() + 1).padStart(2, '0')}.${String(dateObj.getDate()).padStart(2, '0')}`;

  return {
    id,
    title,
    author,
    coauthors,
    category,
    challengeTag,
    excerpt,
    dateLabel,
    theme: normalizeOgpTheme(input.theme),
    siteName: 'Wasechat Blog',
  };
}

function escapeYamlString(value: string): string {
  return JSON.stringify(String(value ?? '').replace(/\r?\n/g, ' ').trim());
}

export function buildBlogMarkdown(
  blog: BlogOgpInput,
  options?: { shareUrl?: string }
): string {
  const data = normalizeBlogOgpData(blog);
  const authors = [data.author, ...data.coauthors];
  const lines: string[] = ['---'];
  lines.push(`title: ${escapeYamlString(data.title)}`);
  lines.push(`author: ${escapeYamlString(`@${data.author}`)}`);
  if (data.coauthors.length > 0) {
    lines.push('coauthors:');
    data.coauthors.forEach((c) => {
      lines.push(`  - ${escapeYamlString(`@${c}`)}`);
    });
  }
  lines.push(`authors: [${authors.map((a) => escapeYamlString(`@${a}`)).join(', ')}]`);
  if (data.category) {
    lines.push(`category: ${escapeYamlString(data.category)}`);
  }
  if (data.challengeTag) {
    lines.push('tags:');
    lines.push(`  - ${escapeYamlString(data.challengeTag)}`);
  }
  if (typeof blog.time === 'number' && Number.isFinite(blog.time) && blog.time > 0) {
    lines.push(`published_at: ${escapeYamlString(new Date(blog.time).toISOString())}`);
  }
  if (typeof blog.editedAt === 'number' && Number.isFinite(blog.editedAt) && blog.editedAt > 0) {
    lines.push(`updated_at: ${escapeYamlString(new Date(blog.editedAt).toISOString())}`);
  }
  if (options?.shareUrl) {
    lines.push(`url: ${escapeYamlString(options.shareUrl)}`);
  }
  lines.push('source: "Wasechat"');
  lines.push('---');
  lines.push('');
  lines.push(`# ${data.title}`);
  lines.push('');
  const metaBits = [
    `著者: @${data.author}`,
    ...(data.coauthors.length > 0 ? [`共著: ${data.coauthors.map((c) => `@${c}`).join(', ')}`] : []),
    ...(data.category ? [`カテゴリ: ${data.category}`] : []),
    ...(data.dateLabel ? [`公開日: ${data.dateLabel}`] : []),
  ];
  lines.push(`> ${metaBits.join(' / ')}`);
  lines.push('');
  const body = String(blog.content ?? '').replace(/\r\n/g, '\n').trim();
  lines.push(body);
  lines.push('');
  return lines.join('\n');
}

export function buildBlogMarkdownFilename(blog: BlogOgpInput, ext: 'md' | 'png' = 'md'): string {
  const title = sanitizePlainText(blog.title || 'wasechat-blog', 48)
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'wasechat-blog';
  const idPart = sanitizePlainText(blog.id || '', 16).replace(/[^a-zA-Z0-9_-]/g, '');
  const prefix = idPart ? `${idPart}-` : '';
  return `${prefix}${title}.${ext}`;
}

export function buildBlogOgpQueryParams(blog: BlogOgpInput): URLSearchParams {
  const data = normalizeBlogOgpData(blog);
  const params = new URLSearchParams();
  if (data.id) params.set('id', data.id);
  params.set('title', data.title.slice(0, 90));
  params.set('author', data.author.slice(0, 40));
  if (data.coauthors.length > 0) {
    params.set('coauthors', data.coauthors.join(',').slice(0, 140));
  }
  if (data.category) params.set('category', data.category.slice(0, 36));
  if (data.challengeTag) params.set('tag', data.challengeTag.slice(0, 32));
  if (data.dateLabel) params.set('date', data.dateLabel);
  if (data.excerpt) params.set('excerpt', data.excerpt.slice(0, 110));
  params.set('theme', data.theme);
  return params;
}

export function buildBlogOgpImageUrl(blog: BlogOgpInput, origin: string): string {
  const safeOrigin = String(origin || '').replace(/\/+$/, '');
  const qs = buildBlogOgpQueryParams(blog).toString();
  return `${safeOrigin}/api/ogp/blog?${qs}`;
}

export function buildBlogOgpShareUrl(blog: BlogOgpInput, origin: string): string {
  const safeOrigin = String(origin || '').replace(/\/+$/, '');
  const qs = buildBlogOgpQueryParams(blog).toString();
  return `${safeOrigin}/share/blog?${qs}`;
}

function visualCharWidth(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  // CJK / full-width ranges occupy ~1.85x width of narrow ASCII chars.
  if (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    code >= 0x1f300
  ) {
    return 1.85;
  }
  if (/[A-Z]/.test(ch)) return 1.15;
  if (/[ilI.,:;!|']/.test(ch)) return 0.52;
  return 0.96;
}

export function wrapOgpLines(text: string, maxUnits: number, maxLines: number): string[] {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const chars = Array.from(clean);
  const lines: string[] = [];
  let current = '';
  let currentWidth = 0;

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const w = visualCharWidth(ch);
    if (current && currentWidth + w > maxUnits) {
      // Try breaking cleanly at a nearby ASCII space when wrapping English text.
      const lastSpace = current.lastIndexOf(' ');
      if (lastSpace > current.length * 0.55) {
        lines.push(current.slice(0, lastSpace).trim());
        current = current.slice(lastSpace + 1).trimStart() + ch;
        currentWidth = Array.from(current).reduce((acc, c) => acc + visualCharWidth(c), 0);
      } else {
        lines.push(current.trim());
        current = ch === ' ' ? '' : ch;
        currentWidth = current ? w : 0;
      }
      if (lines.length === maxLines - 1) {
        const rest = (current + chars.slice(i + 1).join('')).trim();
        if (rest) {
          let finalLine = '';
          let fw = 0;
          const restChars = Array.from(rest);
          for (let j = 0; j < restChars.length; j += 1) {
            const rw = visualCharWidth(restChars[j]);
            if (fw + rw > maxUnits - 1.5 && j < restChars.length - 1) {
              finalLine += '…';
              break;
            }
            finalLine += restChars[j];
            fw += rw;
          }
          lines.push(finalLine);
        }
        return lines;
      }
    } else {
      current += ch;
      currentWidth += w;
    }
  }
  if (current.trim()) {
    lines.push(current.trim());
  }
  return lines.slice(0, maxLines);
}

interface OgpPalette {
  bgStart: string;
  bgEnd: string;
  cardFill: string;
  cardStroke: string;
  titleColor: string;
  subColor: string;
  mutedColor: string;
  accent: string;
  accentSoft: string;
  barStart: string;
  barEnd: string;
  gridColor: string;
}

export function getOgpPalette(theme: OgpCardTheme): OgpPalette {
  if (theme === 'paper') {
    return {
      bgStart: '#f4f2ec',
      bgEnd: '#e8e4da',
      cardFill: '#ffffff',
      cardStroke: '#d6d0c4',
      titleColor: '#18181b',
      subColor: '#52525b',
      mutedColor: '#71717a',
      accent: '#6d28d9',
      accentSoft: 'rgba(109, 40, 217, 0.08)',
      barStart: '#6d28d9',
      barEnd: '#2563eb',
      gridColor: 'rgba(24, 24, 27, 0.04)',
    };
  }
  if (theme === 'dusk') {
    return {
      bgStart: '#0f172a',
      bgEnd: '#1e293b',
      cardFill: '#111827',
      cardStroke: 'rgba(148, 163, 184, 0.25)',
      titleColor: '#f8fafc',
      subColor: '#cbd5e1',
      mutedColor: '#94a3b8',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.14)',
      barStart: '#38bdf8',
      barEnd: '#818cf8',
      gridColor: 'rgba(148, 163, 184, 0.06)',
    };
  }
  return {
    bgStart: '#17112e',
    bgEnd: '#0b1120',
    cardFill: '#13162b',
    cardStroke: 'rgba(167, 139, 250, 0.28)',
    titleColor: '#f8fafc',
    subColor: '#cbd5e1',
    mutedColor: '#94a3b8',
    accent: '#a78bfa',
    accentSoft: 'rgba(167, 139, 250, 0.16)',
    barStart: '#a78bfa',
    barEnd: '#38bdf8',
    gridColor: 'rgba(167, 139, 250, 0.06)',
  };
}

export function buildBlogOgpSvg(input: BlogOgpInput): string {
  const data = normalizeBlogOgpData(input);
  const p = getOgpPalette(data.theme);
  const titleLines = wrapOgpLines(data.title, 28, 3);
  const titleFontSize = titleLines.length >= 3 ? 48 : titleLines.length === 2 ? 54 : 60;
  const titleLineHeight = titleFontSize * 1.32;
  const titleStartY = data.category || data.challengeTag ? 255 : 235;
  const excerptLines = data.excerpt ? wrapOgpLines(data.excerpt, 48, 2) : [];
  const excerptStartY = titleStartY + titleLines.length * titleLineHeight + 24;

  const coauthorText =
    data.coauthors.length > 0
      ? `共著: ${data.coauthors.slice(0, 3).map((c) => `@${c}`).join(' · ')}${data.coauthors.length > 3 ? ` +${data.coauthors.length - 3}` : ''}`
      : '';

  const kickerParts: string[] = [];
  if (data.category) kickerParts.push(data.category);
  if (data.challengeTag) kickerParts.push(`#${data.challengeTag}`);
  const kicker = kickerParts.join('  ·  ');

  const metaLine = [
    data.dateLabel,
    data.coauthors.length > 0 ? `共同執筆 ${data.coauthors.length + 1}名` : 'Article',
  ]
    .filter(Boolean)
    .join('  ·  ');

  const titleTspans = titleLines
    .map(
      (line, idx) =>
        `<tspan x="108" dy="${idx === 0 ? 0 : titleLineHeight}">${escapeXml(line)}</tspan>`
    )
    .join('');

  const excerptTspans = excerptLines
    .map(
      (line, idx) =>
        `<tspan x="108" dy="${idx === 0 ? 0 : 34}">${escapeXml(line)}</tspan>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${escapeXml(data.title)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.bgStart}"/>
      <stop offset="100%" stop-color="${p.bgEnd}"/>
    </linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${p.barStart}"/>
      <stop offset="100%" stop-color="${p.barEnd}"/>
    </linearGradient>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${p.gridColor}" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#grid)"/>
  <circle cx="1080" cy="95" r="240" fill="${p.accent}" fill-opacity="0.10"/>
  <circle cx="130" cy="590" r="200" fill="${p.barEnd}" fill-opacity="0.08"/>

  <rect x="52" y="48" width="1096" height="534" rx="28" fill="${p.cardFill}" stroke="${p.cardStroke}" stroke-width="2"/>
  <rect x="52" y="48" width="1096" height="10" rx="5" fill="url(#bar)"/>

  <text x="108" y="128" fill="${p.accent}" font-family="'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', system-ui, -apple-system, sans-serif" font-size="22" font-weight="700" letter-spacing="1.2">WASECHAT BLOG</text>
  <text x="1092" y="128" text-anchor="end" fill="${p.mutedColor}" font-family="'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', system-ui, -apple-system, sans-serif" font-size="20" font-weight="600">${escapeXml(metaLine)}</text>

  <line x1="108" y1="156" x2="1092" y2="156" stroke="${p.cardStroke}" stroke-width="1"/>

  ${kicker ? `<text x="108" y="198" fill="${p.accent}" font-family="'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', system-ui, -apple-system, sans-serif" font-size="22" font-weight="700">${escapeXml(kicker)}</text>` : ''}

  <text x="108" y="${titleStartY}" fill="${p.titleColor}" font-family="'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', system-ui, -apple-system, sans-serif" font-size="${titleFontSize}" font-weight="800">${titleTspans}</text>

  ${excerptLines.length > 0 && excerptStartY < 455 ? `<text x="108" y="${excerptStartY}" fill="${p.subColor}" font-family="'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', system-ui, -apple-system, sans-serif" font-size="22" font-weight="500">${excerptTspans}</text>` : ''}

  <line x1="108" y1="478" x2="1092" y2="478" stroke="${p.cardStroke}" stroke-width="1"/>

  <circle cx="136" cy="528" r="28" fill="${p.accentSoft}" stroke="${p.accent}" stroke-width="2"/>
  <text x="136" y="537" text-anchor="middle" fill="${p.accent}" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="800">${escapeXml((data.author[0] || 'W').toUpperCase())}</text>
  <text x="182" y="${coauthorText ? '522' : '536'}" fill="${p.titleColor}" font-family="'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', system-ui, -apple-system, sans-serif" font-size="26" font-weight="800">@${escapeXml(data.author)}</text>
  ${coauthorText ? `<text x="182" y="551" fill="${p.mutedColor}" font-family="'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', system-ui, -apple-system, sans-serif" font-size="19" font-weight="600">${escapeXml(coauthorText)}</text>` : ''}

  <text x="1092" y="535" text-anchor="end" fill="${p.mutedColor}" font-family="'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', system-ui, -apple-system, sans-serif" font-size="20" font-weight="700">wasechat</text>
</svg>`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderBlogOgpToCanvas(
  canvas: HTMLCanvasElement,
  input: BlogOgpInput
): void {
  const width = 1200;
  const height = 630;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const data = normalizeBlogOgpData(input);
  const p = getOgpPalette(data.theme);
  const fontStack = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", system-ui, -apple-system, sans-serif';

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, p.bgStart);
  bgGrad.addColorStop(1, p.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural grid
  ctx.strokeStyle = p.gridColor;
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Soft corner ambience
  ctx.save();
  ctx.globalAlpha = 0.11;
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.arc(1080, 95, 240, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = p.barEnd;
  ctx.beginPath();
  ctx.arc(130, 590, 200, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Main card
  drawRoundedRectPath(ctx, 52, 48, 1096, 534, 28);
  ctx.fillStyle = p.cardFill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = p.cardStroke;
  ctx.stroke();

  // Top accent bar
  ctx.save();
  drawRoundedRectPath(ctx, 52, 48, 1096, 534, 28);
  ctx.clip();
  const barGrad = ctx.createLinearGradient(52, 0, 1148, 0);
  barGrad.addColorStop(0, p.barStart);
  barGrad.addColorStop(1, p.barEnd);
  ctx.fillStyle = barGrad;
  ctx.fillRect(52, 48, 1096, 10);
  ctx.restore();

  // Header metadata
  ctx.font = `700 22px ${fontStack}`;
  ctx.fillStyle = p.accent;
  ctx.textAlign = 'left';
  ctx.fillText('WASECHAT BLOG', 108, 128);

  const metaLine = [
    data.dateLabel,
    data.coauthors.length > 0 ? `共同執筆 ${data.coauthors.length + 1}名` : 'Article',
  ]
    .filter(Boolean)
    .join('  ·  ');
  ctx.font = `600 20px ${fontStack}`;
  ctx.fillStyle = p.mutedColor;
  ctx.textAlign = 'right';
  ctx.fillText(metaLine, 1092, 128);

  // Header rule
  ctx.strokeStyle = p.cardStroke;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(108, 156);
  ctx.lineTo(1092, 156);
  ctx.stroke();

  // Category & tag kicker
  ctx.textAlign = 'left';
  const kickerParts: string[] = [];
  if (data.category) kickerParts.push(data.category);
  if (data.challengeTag) kickerParts.push(`#${data.challengeTag}`);
  if (kickerParts.length > 0) {
    ctx.font = `700 22px ${fontStack}`;
    ctx.fillStyle = p.accent;
    ctx.fillText(kickerParts.join('  ·  '), 108, 198);
  }

  // Title wrapping measured directly against canvas width
  const maxContentWidth = 984;
  const wrapWithMeasure = (text: string, font: string, maxLines: number): string[] => {
    ctx.font = font;
    const chars = Array.from(String(text || '').replace(/\s+/g, ' ').trim());
    const lines: string[] = [];
    let cur = '';
    for (let i = 0; i < chars.length; i += 1) {
      const next = cur + chars[i];
      if (cur && ctx.measureText(next).width > maxContentWidth) {
        if (lines.length === maxLines - 1) {
          let truncated = cur;
          while (truncated.length > 1 && ctx.measureText(`${truncated}…`).width > maxContentWidth) {
            truncated = truncated.slice(0, -1);
          }
          lines.push(`${truncated}…`);
          return lines;
        }
        const lastSpace = cur.lastIndexOf(' ');
        if (lastSpace > cur.length * 0.55) {
          lines.push(cur.slice(0, lastSpace).trim());
          cur = (cur.slice(lastSpace + 1) + chars[i]).trimStart();
        } else {
          lines.push(cur.trim());
          cur = chars[i] === ' ' ? '' : chars[i];
        }
      } else {
        cur = next;
      }
    }
    if (cur.trim()) lines.push(cur.trim());
    return lines.slice(0, maxLines);
  };

  let titleFontSize = 58;
  let titleLines = wrapWithMeasure(data.title, `800 ${titleFontSize}px ${fontStack}`, 3);
  if (titleLines.length >= 3) {
    titleFontSize = 48;
    titleLines = wrapWithMeasure(data.title, `800 ${titleFontSize}px ${fontStack}`, 3);
  } else if (titleLines.length === 2) {
    titleFontSize = 54;
    titleLines = wrapWithMeasure(data.title, `800 ${titleFontSize}px ${fontStack}`, 3);
  }

  const titleLineHeight = titleFontSize * 1.3;
  const titleStartY = kickerParts.length > 0 ? 255 : 235;
  ctx.font = `800 ${titleFontSize}px ${fontStack}`;
  ctx.fillStyle = p.titleColor;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, 108, titleStartY + idx * titleLineHeight);
  });

  // Excerpt
  const excerptStartY = titleStartY + titleLines.length * titleLineHeight + 24;
  if (data.excerpt && excerptStartY < 448) {
    const excerptLines = wrapWithMeasure(data.excerpt, `500 22px ${fontStack}`, 2);
    ctx.font = `500 22px ${fontStack}`;
    ctx.fillStyle = p.subColor;
    excerptLines.forEach((line, idx) => {
      if (excerptStartY + idx * 34 < 462) {
        ctx.fillText(line, 108, excerptStartY + idx * 34);
      }
    });
  }

  // Footer rule
  ctx.strokeStyle = p.cardStroke;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(108, 478);
  ctx.lineTo(1092, 478);
  ctx.stroke();

  // Author badge
  ctx.beginPath();
  ctx.arc(136, 528, 28, 0, Math.PI * 2);
  ctx.fillStyle = p.accentSoft;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = p.accent;
  ctx.stroke();

  ctx.font = `800 24px ${fontStack}`;
  ctx.fillStyle = p.accent;
  ctx.textAlign = 'center';
  ctx.fillText((data.author[0] || 'W').toUpperCase(), 136, 536);

  const coauthorText =
    data.coauthors.length > 0
      ? `共著: ${data.coauthors.slice(0, 3).map((c) => `@${c}`).join(' · ')}${data.coauthors.length > 3 ? ` +${data.coauthors.length - 3}` : ''}`
      : '';

  ctx.textAlign = 'left';
  ctx.font = `800 26px ${fontStack}`;
  ctx.fillStyle = p.titleColor;
  ctx.fillText(`@${data.author}`, 182, coauthorText ? 522 : 536);

  if (coauthorText) {
    ctx.font = `600 19px ${fontStack}`;
    ctx.fillStyle = p.mutedColor;
    ctx.fillText(coauthorText, 182, 551);
  }

  ctx.textAlign = 'right';
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillStyle = p.mutedColor;
  ctx.fillText('wasechat', 1092, 535);
}
