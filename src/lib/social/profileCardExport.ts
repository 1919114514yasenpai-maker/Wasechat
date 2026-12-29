import {
  escapeXml,
  getOgpPalette,
  normalizeOgpTheme,
  sanitizePlainText,
  wrapOgpLines,
  type OgpCardTheme,
} from './blogExportAndOgp';
import { getBlogAuthorsList } from './collaborativeBlog';

function checkOfficialVerified(uData: any): boolean {
  return Boolean(uData && typeof uData === 'object' && uData.isOfficialVerified === true);
}

export interface ProfileCardInput {
  id: string;
  displayName?: string;
  statusMsg?: string;
  badges?: string[];
  isOfficial?: boolean;
  officialVerified?: boolean;
  isAdmin?: boolean;
  coins?: number;
  ownedItemsCount?: number;
  cheerTotal?: number;
  blogCount?: number;
  tweetCount?: number;
  followersCount?: number;
  followingCount?: number;
  avatarUrl?: string;
  theme?: OgpCardTheme;
  siteUrl?: string;
}

export interface NormalizedProfileCardData {
  id: string;
  displayName: string;
  statusMsg: string;
  badges: string[];
  isOfficial: boolean;
  officialVerified: boolean;
  isAdmin: boolean;
  coins: number;
  ownedItemsCount: number;
  cheerTotal: number;
  blogCount: number;
  tweetCount: number;
  followersCount: number;
  followingCount: number;
  avatarUrl: string;
  theme: OgpCardTheme;
  siteName: string;
}

function safeNonNegativeInt(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(99_999_999, Math.floor(n));
}

function countUnlockedKeys(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  if (Array.isArray(raw)) return raw.filter(Boolean).length;
  return Object.values(raw as Record<string, unknown>).filter(Boolean).length;
}

export function normalizeProfileCardData(input: ProfileCardInput): NormalizedProfileCardData {
  const id = sanitizePlainText(input.id || 'user', 40).replace(/[^a-zA-Z0-9_.-]/g, '') || 'user';
  const displayName = sanitizePlainText(input.displayName || '', 48) || id;
  const statusMsg = sanitizePlainText(input.statusMsg || '', 120);
  const badges = Array.isArray(input.badges)
    ? Array.from(
        new Set(
          input.badges
            .map((b) => sanitizePlainText(String(b || ''), 24))
            .filter(Boolean)
        )
      ).slice(0, 4)
    : [];

  return {
    id,
    displayName,
    statusMsg,
    badges,
    isOfficial: Boolean(input.isOfficial),
    officialVerified: Boolean(input.officialVerified),
    isAdmin: Boolean(input.isAdmin),
    coins: safeNonNegativeInt(input.coins),
    ownedItemsCount: safeNonNegativeInt(input.ownedItemsCount),
    cheerTotal: safeNonNegativeInt(input.cheerTotal),
    blogCount: safeNonNegativeInt(input.blogCount),
    tweetCount: safeNonNegativeInt(input.tweetCount),
    followersCount: safeNonNegativeInt(input.followersCount),
    followingCount: safeNonNegativeInt(input.followingCount),
    avatarUrl: typeof input.avatarUrl === 'string' ? input.avatarUrl : '',
    theme: normalizeOgpTheme(input.theme),
    siteName: 'Wasechat',
  };
}

export function collectUserProfileCardData(params: {
  user: any;
  blogs?: any[];
  tweets?: any[];
  followersCount?: number;
  followingCount?: number;
  adminUsers?: string[];
  theme?: OgpCardTheme;
}): ProfileCardInput {
  const u = params.user || {};
  const id = String(u.id || 'user');
  const isAdmin = Array.isArray(params.adminUsers) && params.adminUsers.includes(id);
  const isOfficial = Boolean(u.isOfficial);
  const officialVerified = isOfficial ? checkOfficialVerified(u) : false;

  const userBlogs = (params.blogs || []).filter((b) => {
    if (!b) return false;
    return getBlogAuthorsList(b).includes(id);
  });
  const userTweets = (params.tweets || []).filter(
    (t) => t && !t.isAnonymous && t.u === id
  );

  const blogCheers = userBlogs.reduce((sum, b) => sum + safeNonNegativeInt(b?.cheerTotal), 0);
  const tweetCheers = userTweets.reduce((sum, t) => sum + safeNonNegativeInt(t?.cheerTotal), 0);

  const ownedItemsCount =
    countUnlockedKeys(u.unlockedFrames) +
    countUnlockedKeys(u.unlockedStickers) +
    countUnlockedKeys(u.unlockedThemes);

  const badges: string[] = [];
  if (isOfficial) badges.push(officialVerified ? '公式認証' : '公式');
  if (isAdmin) badges.push('管理者');
  if (userBlogs.length >= 1) badges.push('ブロガー');
  if (ownedItemsCount >= 3 || blogCheers + tweetCheers >= 100) badges.push('サポーター');

  if (Array.isArray(u.roles)) {
    for (const r of u.roles) {
      const label =
        typeof r === 'string'
          ? r
          : r && typeof r === 'object' && typeof r.name === 'string'
          ? r.name
          : '';
      if (label && badges.length < 4 && !badges.includes(label)) {
        badges.push(label);
      }
    }
  }

  return {
    id,
    displayName: typeof u.name === 'string' && u.name.trim() ? u.name.trim() : id,
    statusMsg: typeof u.statusMsg === 'string' ? u.statusMsg : '',
    badges: badges.slice(0, 4),
    isOfficial,
    officialVerified,
    isAdmin,
    coins: safeNonNegativeInt(u.coins),
    ownedItemsCount,
    cheerTotal: blogCheers + tweetCheers,
    blogCount: userBlogs.length,
    tweetCount: userTweets.length,
    followersCount: safeNonNegativeInt(params.followersCount),
    followingCount: safeNonNegativeInt(params.followingCount),
    avatarUrl: typeof u.avatarUrl === 'string' ? u.avatarUrl : '',
    theme: params.theme || 'indigo',
  };
}

export function buildProfileCardFilename(
  input: Pick<ProfileCardInput, 'id'>,
  ext: 'png' | 'svg' = 'png'
): string {
  const safeId = sanitizePlainText(input.id || 'user', 40)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
  return `wasechat-profile-${safeId || 'user'}.${ext}`;
}

export function buildProfileCardQueryParams(input: ProfileCardInput): URLSearchParams {
  const d = normalizeProfileCardData(input);
  const p = new URLSearchParams();
  p.set('id', d.id);
  if (d.displayName !== d.id) p.set('name', d.displayName);
  if (d.statusMsg) p.set('bio', d.statusMsg.slice(0, 100));
  if (d.badges.length > 0) p.set('badges', d.badges.join(','));
  if (d.coins > 0) p.set('coins', String(d.coins));
  if (d.ownedItemsCount > 0) p.set('items', String(d.ownedItemsCount));
  if (d.cheerTotal > 0) p.set('cheers', String(d.cheerTotal));
  if (d.blogCount > 0) p.set('blogs', String(d.blogCount));
  if (d.tweetCount > 0) p.set('tweets', String(d.tweetCount));
  if (d.followersCount > 0) p.set('followers', String(d.followersCount));
  p.set('theme', d.theme);
  return p;
}

export function buildProfileCardShareUrl(input: ProfileCardInput, origin = ''): string {
  const params = buildProfileCardQueryParams(input);
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/share/profile?${params.toString()}`;
}

function getProfileStatCells(d: NormalizedProfileCardData): Array<{ label: string; value: string; unit: string }> {
  return [
    { label: '公開ブログ', value: d.blogCount.toLocaleString('ja-JP'), unit: '記事' },
    { label: '保有コイン', value: d.coins.toLocaleString('ja-JP'), unit: 'WC' },
    { label: '応援獲得', value: d.cheerTotal.toLocaleString('ja-JP'), unit: 'WC' },
    { label: 'フォロワー', value: d.followersCount.toLocaleString('ja-JP'), unit: '人' },
  ];
}

export function buildProfileCardSvg(input: ProfileCardInput): string {
  const d = normalizeProfileCardData(input);
  const pal = getOgpPalette(d.theme);
  const initial = (d.displayName || d.id).slice(0, 1).toUpperCase();
  const bioLines = d.statusMsg
    ? wrapOgpLines(d.statusMsg, 38, 2)
    : ['Wasechat で活動中のクリエイタープロフィール'];
  const stats = getProfileStatCells(d);

  const badgeSvg = d.badges
    .slice(0, 4)
    .map((b, idx) => {
      const x = 236 + idx * 144;
      return `
        <rect x="${x}" y="198" width="132" height="34" rx="17" fill="${pal.accentSoft}" stroke="${pal.cardStroke}" stroke-width="1" />
        <text x="${x + 66}" y="220" text-anchor="middle" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="16" font-weight="800" fill="${pal.accent}">${escapeXml(b.slice(0, 9))}</text>
      `;
    })
    .join('');

  const statsSvg = stats
    .map((st, idx) => {
      const x = 80 + idx * 265;
      return `
        <rect x="${x}" y="356" width="245" height="148" rx="22" fill="${pal.accentSoft}" stroke="${pal.cardStroke}" stroke-width="1.5" />
        <text x="${x + 28}" y="400" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="18" font-weight="700" fill="${pal.mutedColor}">${escapeXml(st.label)}</text>
        <text x="${x + 28}" y="468" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="44" font-weight="900" fill="${pal.titleColor}">${escapeXml(st.value)}</text>
        <text x="${x + 217}" y="466" text-anchor="end" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="16" font-weight="700" fill="${pal.accent}">${escapeXml(st.unit)}</text>
      `;
    })
    .join('');

  const bioSvg = bioLines
    .map(
      (line, idx) =>
        `<text x="236" y="${274 + idx * 34}" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="22" font-weight="600" fill="${pal.subColor}">${escapeXml(line)}</text>`
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${pal.bgStart}" />
      <stop offset="100%" stop-color="${pal.bgEnd}" />
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${pal.barStart}" />
      <stop offset="100%" stop-color="${pal.barEnd}" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <circle cx="1090" cy="80" r="240" fill="${pal.accentSoft}" />
  <rect x="44" y="40" width="1112" height="550" rx="34" fill="${pal.cardFill}" stroke="${pal.cardStroke}" stroke-width="2" />
  <rect x="44" y="40" width="1112" height="10" rx="5" fill="url(#accent)" />

  <circle cx="146" cy="186" r="66" fill="url(#accent)" />
  <text x="146" y="208" text-anchor="middle" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="56" font-weight="900" fill="#ffffff">${escapeXml(initial)}</text>

  <text x="236" y="136" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="42" font-weight="900" fill="${pal.titleColor}">${escapeXml(d.displayName)}</text>
  <text x="236" y="176" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="22" font-weight="700" fill="${pal.accent}">@${escapeXml(d.id)}</text>

  ${badgeSvg}
  ${bioSvg}
  ${statsSvg}

  <line x1="80" y1="532" x2="1120" y2="532" stroke="${pal.cardStroke}" stroke-width="1" />
  <text x="80" y="566" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="18" font-weight="700" fill="${pal.mutedColor}">コレクション ${d.ownedItemsCount} 点 · 投稿 ${d.tweetCount} 件</text>
  <text x="1120" y="566" text-anchor="end" font-family="system-ui, -apple-system, 'Noto Sans JP', sans-serif" font-size="20" font-weight="900" fill="${pal.titleColor}">Wasechat</text>
</svg>`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderProfileCardToCanvas(
  canvas: HTMLCanvasElement,
  input: ProfileCardInput,
  avatarImg?: HTMLImageElement | null
): void {
  const d = normalizeProfileCardData(input);
  const pal = getOgpPalette(d.theme);
  const W = 1200;
  const H = 630;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, pal.bgStart);
  bgGrad.addColorStop(1, pal.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative glow
  ctx.save();
  ctx.fillStyle = pal.accentSoft;
  ctx.beginPath();
  ctx.arc(1080, 90, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Outer card frame
  drawRoundedRect(ctx, 44, 40, 1112, 550, 34);
  ctx.fillStyle = pal.cardFill;
  ctx.fill();
  ctx.strokeStyle = pal.cardStroke;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top accent bar
  const accGrad = ctx.createLinearGradient(44, 40, 1156, 40);
  accGrad.addColorStop(0, pal.barStart);
  accGrad.addColorStop(1, pal.barEnd);
  ctx.save();
  drawRoundedRect(ctx, 44, 40, 1112, 550, 34);
  ctx.clip();
  ctx.fillStyle = accGrad;
  ctx.fillRect(44, 40, 1112, 11);
  ctx.restore();

  // Avatar circle (photo or monogram fallback)
  const cx = 146;
  const cy = 186;
  const radius = 66;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = accGrad;
  ctx.fill();
  ctx.clip();
  if (avatarImg && avatarImg.naturalWidth > 0 && avatarImg.naturalHeight > 0) {
    const scale = Math.max((radius * 2) / avatarImg.naturalWidth, (radius * 2) / avatarImg.naturalHeight);
    const dw = avatarImg.naturalWidth * scale;
    const dh = avatarImg.naturalHeight * scale;
    ctx.drawImage(avatarImg, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px system-ui, -apple-system, "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((d.displayName || d.id).slice(0, 1).toUpperCase(), cx, cy + 2);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = pal.cardStroke;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Identity text
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = pal.titleColor;
  ctx.font = '900 44px system-ui, -apple-system, "Noto Sans JP", sans-serif';
  ctx.fillText(d.displayName.slice(0, 18), 236, 138);

  ctx.fillStyle = pal.accent;
  ctx.font = '700 22px system-ui, -apple-system, "Noto Sans JP", sans-serif';
  ctx.fillText(`@${d.id}`, 236, 174);

  // Badges
  let bx = 236;
  ctx.font = '800 16px system-ui, -apple-system, "Noto Sans JP", sans-serif';
  for (const badge of d.badges.slice(0, 4)) {
    const textW = ctx.measureText(badge).width;
    const pillW = Math.min(200, Math.max(88, Math.ceil(textW + 30)));
    if (bx + pillW > 1118) break;
    drawRoundedRect(ctx, bx, 196, pillW, 34, 17);
    ctx.fillStyle = pal.accentSoft;
    ctx.fill();
    ctx.strokeStyle = pal.cardStroke;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = pal.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, bx + pillW / 2, 213);
    bx += pillW + 10;
  }

  // Bio
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = pal.subColor;
  ctx.font = '600 22px system-ui, -apple-system, "Noto Sans JP", sans-serif';
  const bioLines = d.statusMsg
    ? wrapOgpLines(d.statusMsg, 36, 2)
    : ['Wasechat で活動中のクリエイタープロフィール'];
  bioLines.forEach((line, idx) => {
    ctx.fillText(line, 236, 274 + idx * 34);
  });

  // 4-column stat cards
  const stats = getProfileStatCells(d);
  stats.forEach((st, idx) => {
    const sx = 80 + idx * 265;
    drawRoundedRect(ctx, sx, 356, 245, 148, 22);
    ctx.fillStyle = pal.accentSoft;
    ctx.fill();
    ctx.strokeStyle = pal.cardStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = pal.mutedColor;
    ctx.font = '700 18px system-ui, -apple-system, "Noto Sans JP", sans-serif';
    ctx.fillText(st.label, sx + 28, 400);

    ctx.fillStyle = pal.titleColor;
    ctx.font = '900 42px system-ui, -apple-system, "Noto Sans JP", sans-serif';
    ctx.fillText(st.value, sx + 28, 468);

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.accent;
    ctx.font = '700 16px system-ui, -apple-system, "Noto Sans JP", sans-serif';
    ctx.fillText(st.unit, sx + 218, 466);
  });

  // Footer
  ctx.beginPath();
  ctx.moveTo(80, 532);
  ctx.lineTo(1120, 532);
  ctx.strokeStyle = pal.cardStroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = pal.mutedColor;
  ctx.font = '700 18px system-ui, -apple-system, "Noto Sans JP", sans-serif';
  ctx.fillText(
    `コレクション ${d.ownedItemsCount} 点 · 投稿 ${d.tweetCount} 件`,
    80,
    566
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = pal.titleColor;
  ctx.font = '900 22px system-ui, -apple-system, "Noto Sans JP", sans-serif';
  ctx.fillText('Wasechat', 1120, 566);
}
