import type React from 'react';
import { STICKER_PACKS, DEFAULT_STICKERS } from '../constants/appDefaults';

export interface FrameConfig {
  accent: string;
  bgLight: string;
  bgDark: string;
  borderLight: string;
  borderDark: string;
  badgeLabel?: string;
  pattern?: string;
}

export interface ShopFrameItem {
  id: string;
  name: string;
  price: number;
  icon: string;
  creator?: string;
  coCreators?: string[];
  frameConfig: FrameConfig;
  time?: number;
  salesCount?: number;
}

export const MAX_SHOP_COCREATORS = 5;
const SAFE_CREATOR_ID_RE = /^[a-zA-Z0-9_\-]{1,48}$/;

export function normalizeShopCoCreators(
  coCreators: unknown,
  creatorId?: string | null
): string[] {
  if (!Array.isArray(coCreators)) return [];
  const owner = typeof creatorId === 'string' ? creatorId.trim() : '';
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of coCreators) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || id === owner || seen.has(id) || !SAFE_CREATOR_ID_RE.test(id)) continue;
    seen.add(id);
    result.push(id);
    if (result.length >= MAX_SHOP_COCREATORS) break;
  }
  return result;
}

export function getShopItemCreators(
  item: { creator?: string; coCreators?: unknown } | null | undefined
): string[] {
  if (!item) return [];
  const primary = typeof item.creator === 'string' ? item.creator.trim() : '';
  const co = normalizeShopCoCreators(item.coCreators, primary);
  if (primary && SAFE_CREATOR_ID_RE.test(primary)) {
    return [primary, ...co];
  }
  return co;
}

export function isShopItemCreator(
  item: { creator?: string; coCreators?: unknown } | null | undefined,
  userId?: string | null
): boolean {
  if (!item || !userId) return false;
  return getShopItemCreators(item).includes(userId);
}

export const DEFAULT_CARD_FRAMES: ShopFrameItem[] = [
  {
    id: 'frame_editorial_iris',
    name: 'エディトリアル・アイリス',
    price: 0,
    icon: '🖋️',
    frameConfig: {
      accent: '#7c3aed',
      bgLight: 'linear-gradient(135deg, rgba(124,58,237,0.06) 0%, rgba(255,255,255,0.96) 55%)',
      bgDark: 'linear-gradient(135deg, rgba(124,58,237,0.16) 0%, rgba(15,23,42,0.92) 60%)',
      borderLight: 'rgba(124,58,237,0.32)',
      borderDark: 'rgba(167,139,250,0.42)',
      badgeLabel: 'Starter',
      pattern: 'clean',
    },
  },
  {
    id: 'frame_amber_journal',
    name: 'アンバー・ジャーナル',
    price: 45,
    icon: '📜',
    frameConfig: {
      accent: '#d97706',
      bgLight: 'linear-gradient(135deg, rgba(245,158,11,0.09) 0%, rgba(255,251,235,0.95) 60%)',
      bgDark: 'linear-gradient(135deg, rgba(217,119,6,0.18) 0%, rgba(28,25,23,0.94) 60%)',
      borderLight: 'rgba(217,119,6,0.38)',
      borderDark: 'rgba(251,191,36,0.42)',
      badgeLabel: 'Journal',
      pattern: 'warm',
    },
  },
  {
    id: 'frame_sakura_foil',
    name: 'さくらフォイル',
    price: 60,
    icon: '🌸',
    frameConfig: {
      accent: '#db2777',
      bgLight: 'linear-gradient(135deg, rgba(244,114,182,0.10) 0%, rgba(255,241,242,0.94) 60%)',
      bgDark: 'linear-gradient(135deg, rgba(219,39,119,0.18) 0%, rgba(29,18,28,0.94) 60%)',
      borderLight: 'rgba(236,72,153,0.36)',
      borderDark: 'rgba(244,114,182,0.45)',
      badgeLabel: 'Sakura',
      pattern: 'soft',
    },
  },
  {
    id: 'frame_cyber_mint',
    name: 'サイバー・ミント',
    price: 80,
    icon: '💠',
    frameConfig: {
      accent: '#059669',
      bgLight: 'linear-gradient(135deg, rgba(16,185,129,0.09) 0%, rgba(240,253,250,0.95) 65%)',
      bgDark: 'linear-gradient(135deg, rgba(16,185,129,0.17) 0%, rgba(7,17,30,0.95) 65%)',
      borderLight: 'rgba(16,185,129,0.42)',
      borderDark: 'rgba(52,211,153,0.48)',
      badgeLabel: 'Neon',
      pattern: 'tech',
    },
  },
  {
    id: 'frame_ocean_slate',
    name: 'ディープ・オーシャン',
    price: 70,
    icon: '🌊',
    frameConfig: {
      accent: '#0284c7',
      bgLight: 'linear-gradient(135deg, rgba(14,165,233,0.09) 0%, rgba(240,249,255,0.96) 65%)',
      bgDark: 'linear-gradient(135deg, rgba(14,165,233,0.18) 0%, rgba(11,30,51,0.95) 65%)',
      borderLight: 'rgba(14,165,233,0.38)',
      borderDark: 'rgba(56,189,248,0.45)',
      badgeLabel: 'Ocean',
      pattern: 'clean',
    },
  },
  {
    id: 'frame_royal_velvet',
    name: 'ロイヤル・ベルベット',
    price: 120,
    icon: '👑',
    frameConfig: {
      accent: '#4f46e5',
      bgLight: 'linear-gradient(135deg, rgba(99,102,241,0.11) 0%, rgba(238,242,255,0.96) 65%)',
      bgDark: 'linear-gradient(135deg, rgba(99,102,241,0.22) 0%, rgba(15,23,42,0.96) 65%)',
      borderLight: 'rgba(99,102,241,0.44)',
      borderDark: 'rgba(129,140,248,0.52)',
      badgeLabel: 'Royal',
      pattern: 'double',
    },
  },
];

export function resolveCardFrame(
  frameId: string | null | undefined,
  shopFrames: ShopFrameItem[] = []
): ShopFrameItem | null {
  if (!frameId) return null;
  return (
    shopFrames.find((f) => f.id === frameId) ||
    DEFAULT_CARD_FRAMES.find((f) => f.id === frameId) ||
    null
  );
}

const UNSAFE_CSS_VALUE_RE = /(?:url\s*\(|expression\s*\(|var\s*\(|image-set\s*\(|javascript:|;|[{}<>\\])/i;
const SAFE_COLOR_RE = /^(?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\(\s*[0-9.%\s,/+-]+(?:deg|rad|turn|grad)?[0-9.%\s,/+-]*\)|transparent|currentColor|inherit|white|black)$/i;
const SAFE_GRADIENT_RE = /^(?:repeating-)?(?:linear|radial|conic)-gradient\([#a-zA-Z0-9.,%\s()/+-]+\)$/i;

export function sanitizeFrameColor(value: string | null | undefined, fallback?: string): string | undefined {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 48 || UNSAFE_CSS_VALUE_RE.test(trimmed)) return fallback;
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

export function sanitizeFrameBackground(value: string | null | undefined, fallback?: string): string | undefined {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 200 || UNSAFE_CSS_VALUE_RE.test(trimmed)) return fallback;
  return SAFE_GRADIENT_RE.test(trimmed) ? trimmed : fallback;
}

export function getCardFrameInlineStyle(
  frameId: string | null | undefined,
  shopFrames: ShopFrameItem[] = [],
  theme: string = 'light'
): React.CSSProperties | undefined {
  const frame = resolveCardFrame(frameId, shopFrames);
  if (!frame) return undefined;
  const isDark = theme === 'dark';
  const backgroundImage = sanitizeFrameBackground(
    isDark ? frame.frameConfig?.bgDark : frame.frameConfig?.bgLight
  );
  const borderColor = sanitizeFrameColor(
    isDark ? frame.frameConfig?.borderDark : frame.frameConfig?.borderLight
  );
  if (!backgroundImage && !borderColor) return undefined;
  return {
    ...(backgroundImage ? { backgroundImage } : {}),
    ...(borderColor ? { borderColor } : {}),
  };
}

export function isFrameUnlocked(user: any, frameId: string, price?: number): boolean {
  if (price === 0) return true;
  const def = DEFAULT_CARD_FRAMES.find((f) => f.id === frameId);
  if (def && def.price === 0) return true;
  return Boolean(user?.unlockedFrames?.[frameId]);
}


export function encodeEmojiReactionKey(emoji: string): string {
  const clean = emoji.trim().slice(0, 12);
  if (!clean) return 'e_2764';
  const parts: string[] = [];
  for (let i = 0; i < clean.length; i++) {
    parts.push(clean.charCodeAt(i).toString(16));
  }
  return `e_${parts.join('_')}`.slice(0, 64);
}

export function encodePackStickerReactionKey(packId: string, itemIndex: number): string {
  const safePack = String(packId || 'pack').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 48);
  const safeIdx = Math.max(0, Math.min(99, Math.floor(itemIndex)));
  return `s_${safePack}_${safeIdx}`;
}

export interface ResolvedReactionDisplay {
  key: string;
  kind: 'emoji' | 'sticker';
  textLabel: string;
  imageUrl?: string;
  packId?: string;
  packName?: string;
  packPrice?: number;
  creatorId?: string;
}

export function resolveStickerReactionDisplay(
  key: string,
  shopStickerPacks: any[] = []
): ResolvedReactionDisplay {
  if (key.startsWith('e_')) {
    const hexParts = key.slice(2).split('_').filter(Boolean);
    let decoded = '';
    for (const h of hexParts) {
      const code = parseInt(h, 16);
      if (!Number.isNaN(code)) decoded += String.fromCharCode(code);
    }
    return {
      key,
      kind: 'emoji',
      textLabel: decoded || '✨',
    };
  }

  if (key.startsWith('s_')) {
    const lastUnderscore = key.lastIndexOf('_');
    if (lastUnderscore > 2) {
      const packId = key.slice(2, lastUnderscore);
      const idx = parseInt(key.slice(lastUnderscore + 1), 10);
      const allPacks = [...STICKER_PACKS, ...shopStickerPacks, ...DEFAULT_STICKERS];
      const matchedPack = allPacks.find((p) => p.id === packId);
      const itemVal = matchedPack && Array.isArray(matchedPack.items) ? matchedPack.items[idx] : undefined;
      if (typeof itemVal === 'string') {
        const isImg = itemVal.startsWith('data:') || itemVal.startsWith('http');
        return {
          key,
          kind: isImg ? 'sticker' : 'emoji',
          textLabel: isImg ? matchedPack?.icon || '🎨' : itemVal,
          imageUrl: isImg ? itemVal : undefined,
          packId: matchedPack?.id,
          packName: matchedPack?.name,
          packPrice: typeof matchedPack?.price === 'number' ? matchedPack.price : 0,
          creatorId: matchedPack?.creator,
        };
      }
      return {
        key,
        kind: 'sticker',
        textLabel: matchedPack?.icon || '🎨',
        packId,
        packName: matchedPack?.name,
        packPrice: typeof matchedPack?.price === 'number' ? matchedPack.price : 0,
        creatorId: matchedPack?.creator,
      };
    }
  }

  return {
    key,
    kind: 'emoji',
    textLabel: '✨',
  };
}

export function getReactionEntries(
  stickerReactions: Record<string, Record<string, any>> | undefined | null
): Array<{ key: string; users: string[]; count: number }> {
  if (!stickerReactions || typeof stickerReactions !== 'object') return [];
  const list: Array<{ key: string; users: string[]; count: number }> = [];
  for (const [key, map] of Object.entries(stickerReactions)) {
    if (!map || typeof map !== 'object') continue;
    const users = Object.keys(map).filter((u) => Boolean(map[u]));
    if (users.length > 0) {
      list.push({ key, users, count: users.length });
    }
  }
  return list.sort((a, b) => b.count - a.count);
}


export interface WeeklyChallengePrompt {
  id: string;
  tag: string;
  title: string;
  hint: string;
  icon: string;
}

export const WEEKLY_CHALLENGES: WeeklyChallengePrompt[] = [
  {
    id: 'ch_best_moment',
    tag: '今週のベスト',
    title: '今週いちばん心が動いた瞬間',
    hint: '日常の小さな発見・写真・お気に入りアイテムをタグ付きで共有しよう',
    icon: '✨',
  },
  {
    id: 'ch_work_log',
    tag: '作業ログ',
    title: '最近のこだわり・制作メモ',
    hint: '勉強・開発・スタンプ制作など頑張っていることを1行でシェア',
    icon: '🛠️',
  },
  {
    id: 'ch_recommend',
    tag: '推しシェア',
    title: 'みんなにおすすめしたいモノ・コト',
    hint: '最近ハマっている音楽・カフェ・本・アプリを紹介しよう',
    icon: '🎧',
  },
  {
    id: 'ch_weekend',
    tag: '週末コラム',
    title: 'ゆっくり綴る最近の近況',
    hint: 'ブログや長文つぶやきで最近の振り返りを書いてみよう',
    icon: '☕',
  },
];

export function getCurrentWeeklyChallenge(nowMs: number = Date.now()): WeeklyChallengePrompt {
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const weekIdx = Math.floor(nowMs / weekMs) % WEEKLY_CHALLENGES.length;
  return WEEKLY_CHALLENGES[Math.abs(weekIdx)];
}


export type MissionTimestampField =
  | 'lastTweetMissionAt'
  | 'lastBlogMissionAt'
  | 'lastReactMissionAt';

export interface MissionDefinition {
  key: 'tweet_daily' | 'blog_daily' | 'react_daily';
  title: string;
  description: string;
  reward: number;
  timestampField: MissionTimestampField;
  icon: string;
}

export const MISSION_DEFINITIONS: MissionDefinition[] = [
  {
    key: 'tweet_daily',
    title: 'タイムラインに公開投稿する',
    description: '通常投稿または今週のお題チャレンジに1件投稿',
    reward: 15,
    timestampField: 'lastTweetMissionAt',
    icon: 'Sparkles',
  },
  {
    key: 'blog_daily',
    title: 'ブログ記事を公開する',
    description: 'ブログを1記事投稿してタイムラインや仲間とシェア',
    reward: 30,
    timestampField: 'lastBlogMissionAt',
    icon: 'BookOpen',
  },
  {
    key: 'react_daily',
    title: 'スタンプで応援・反応を送る',
    description: 'タイムライン投稿やブログにスタンプリアクションを付与',
    reward: 10,
    timestampField: 'lastReactMissionAt',
    icon: 'Smile',
  },
];

export const MISSION_COOLDOWN_MS = 20 * 60 * 60 * 1000;

export function extractTimestampMs(val: any): number | null {
  if (!val) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  return null;
}

export function getMissionCooldownRemainingMs(
  userDoc: any,
  timestampField: MissionTimestampField,
  nowMs: number = Date.now()
): number {
  const ts = extractTimestampMs(userDoc?.[timestampField]);
  if (!ts) return 0;
  const elapsed = nowMs - ts;
  if (elapsed >= MISSION_COOLDOWN_MS) return 0;
  return Math.max(0, MISSION_COOLDOWN_MS - elapsed);
}

export function formatRemainingDuration(ms: number): string {
  if (ms <= 0) return '受取可能';
  const totalMin = Math.ceil(ms / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) return `あと${hours}時間${mins > 0 ? `${mins}分` : ''}`;
  return `あと${mins}分`;
}


export const SPOTLIGHT_TIERS = [
  { id: 'short', label: '6時間ピックアップ', hours: 6, cost: 20 },
  { id: 'standard', label: '24時間ピックアップ', hours: 24, cost: 60 },
  { id: 'featured', label: '48時間トップ枠', hours: 48, cost: 110 },
] as const;

export function isSpotlightActive(boost: any, nowMs: number = Date.now()): boolean {
  if (!boost) return false;
  return typeof boost.expiresAt === 'number' && boost.expiresAt > nowMs;
}

export interface CreatorCatalogSummary {
  creatorId: string;
  stickers: any[];
  themes: any[];
  frames: ShopFrameItem[];
  totalSales: number;
  itemCount: number;
}

export function buildCreatorCatalog(
  creatorId: string,
  shopStickerPacks: any[],
  shopThemes: any[],
  shopFrames: ShopFrameItem[]
): CreatorCatalogSummary {
  const stickers = shopStickerPacks.filter((s) => isShopItemCreator(s, creatorId));
  const themes = shopThemes.filter((t) => isShopItemCreator(t, creatorId));
  const frames = shopFrames.filter((f) => isShopItemCreator(f, creatorId));
  const totalSales = [...stickers, ...themes, ...frames].reduce(
    (sum, item) => sum + (Number(item?.salesCount) || 0),
    0
  );
  return {
    creatorId,
    stickers,
    themes,
    frames,
    totalSales,
    itemCount: stickers.length + themes.length + frames.length,
  };
}
