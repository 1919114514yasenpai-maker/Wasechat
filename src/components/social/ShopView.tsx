import React, { useMemo, useState } from 'react';
import Icon from '../common/Icon';
import { confirmDialog } from '../../lib/ui/appDialog';
import { fb } from '../../firebase/firebase';
import { STICKER_PACKS, DEFAULT_THEMES, DEFAULT_STICKERS } from '../../lib/constants/appDefaults';
import {
  DEFAULT_CARD_FRAMES,
  getCardFrameInlineStyle,
  getShopItemCreators,
  isFrameUnlocked,
  normalizeShopCoCreators,
  sanitizeFrameColor,
  type ShopFrameItem,
} from '../../lib/social/creatorEconomy';
import CardFrameDecor from './CardFrameDecor';
import { useI18n } from '../../lib/i18n/useI18n';

export interface ShopViewProps {
  appId: string;
  styles: any;
  theme?: string;
  loginUser: any;
  isAdmin: boolean;
  isPending: boolean;
  setIsPending: (v: boolean) => void;
  shopTab: string;
  setShopTab: (tab: string) => void;
  shopStickerPacks: any[];
  shopThemes: any[];
  shopFrames?: ShopFrameItem[];
  activeCustomTheme: any;
  activeTweetFrameId?: string | null;
  activeBlogFrameId?: string | null;
  lowDataMode?: boolean;
  onToggleLowDataMode?: () => void;
  onApplyCustomTheme: (themeItem: any) => void;
  onOpenStickerMaker: () => void;
  onOpenFrameCreator?: () => void;
  handleBuySticker: (packId: string, price: number) => void;
  handleBuyTheme: (themeId: string, price: number, themeItem: any) => void;
  onBuyFrame?: (frame: ShopFrameItem) => void;
  onApplyFrame?: (scope: 'tweet' | 'blog', frameId: string | null) => void;
  onInspectItem?: (kind: 'sticker' | 'theme' | 'frame', item: any) => void;
  onOpenCreator?: (creatorId: string) => void;
  onOpenMissions?: () => void;
  renderUserLabel: (userId: string) => React.ReactNode;
  showToast: (msg: string) => void;
}

type SortMode = 'popular' | 'newest' | 'price_asc' | 'price_desc';

export const ShopView: React.FC<ShopViewProps> = ({
  appId,
  styles,
  theme = 'light',
  loginUser,
  isAdmin,
  shopTab,
  setShopTab,
  shopStickerPacks,
  shopThemes,
  shopFrames = [],
  activeCustomTheme,
  activeTweetFrameId = null,
  activeBlogFrameId = null,
  lowDataMode = false,
  onToggleLowDataMode,
  onApplyCustomTheme,
  onOpenStickerMaker,
  onOpenFrameCreator,
  handleBuySticker,
  handleBuyTheme,
  onBuyFrame,
  onApplyFrame,
  onInspectItem,
  onOpenCreator,
  onOpenMissions,
  renderUserLabel,
  setIsPending,
  showToast,
}) => {
  const { t, locale } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('popular');

  const getDocRef = (colName: string, docId: string) =>
    fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);

  const mergedStickers = useMemo(() => {
    const base = shopStickerPacks.length > 0 ? shopStickerPacks : DEFAULT_STICKERS;
    const map = new Map<string, any>();
    [...DEFAULT_STICKERS, ...base].forEach((p) => {
      if (p?.id) map.set(p.id, p);
    });
    return Array.from(map.values());
  }, [shopStickerPacks]);

  const mergedThemes = useMemo(() => {
    const base = shopThemes.length > 0 ? shopThemes : DEFAULT_THEMES;
    const map = new Map<string, any>();
    [...DEFAULT_THEMES, ...base].forEach((t) => {
      if (t?.id) map.set(t.id, t);
    });
    return Array.from(map.values());
  }, [shopThemes]);

  const mergedFrames = useMemo(() => {
    const map = new Map<string, ShopFrameItem>();
    [...DEFAULT_CARD_FRAMES, ...shopFrames].forEach((f) => {
      if (f?.id) map.set(f.id, f);
    });
    return Array.from(map.values());
  }, [shopFrames]);

  const filterAndSort = <T extends { name?: string; creator?: string; coCreators?: unknown; price?: number; salesCount?: number; time?: number }>(
    list: T[]
  ): T[] => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? list.filter((item) => {
          if (String(item.name || '').toLowerCase().includes(q)) return true;
          if (String(item.creator || '').toLowerCase().includes(q)) return true;
          const co = normalizeShopCoCreators(item.coCreators, item.creator);
          return co.some((id) => id.toLowerCase().includes(q));
        })
      : [...list];

    filtered.sort((a, b) => {
      if (sortMode === 'price_asc') return Number(a.price || 0) - Number(b.price || 0);
      if (sortMode === 'price_desc') return Number(b.price || 0) - Number(a.price || 0);
      if (sortMode === 'newest') return Number(b.time || 0) - Number(a.time || 0);
      return Number(b.salesCount || 0) - Number(a.salesCount || 0);
    });
    return filtered;
  };

  const sortedStickers = useMemo(() => filterAndSort(mergedStickers), [mergedStickers, searchQuery, sortMode]);
  const sortedThemes = useMemo(() => filterAndSort(mergedThemes), [mergedThemes, searchQuery, sortMode]);
  const sortedFrames = useMemo(() => filterAndSort(mergedFrames), [mergedFrames, searchQuery, sortMode]);

  const featuredEntries = useMemo(() => {
    const all = [
      ...sortedFrames.slice(0, 4).map((item) => ({ kind: 'frame' as const, item })),
      ...sortedStickers.slice(0, 4).map((item) => ({ kind: 'sticker' as const, item })),
      ...sortedThemes.slice(0, 4).map((item) => ({ kind: 'theme' as const, item })),
    ];
    return all.sort((a, b) => Number(b.item?.salesCount || 0) - Number(a.item?.salesCount || 0));
  }, [sortedFrames, sortedStickers, sortedThemes]);

  const renderCreatorCredit = (creator?: string, coCreators?: unknown) => {
    const allCreators = getShopItemCreators({ creator, coCreators });
    if (allCreators.length === 0) return null;
    const lead = allCreators[0];
    const coList = allCreators.slice(1);
    if (onOpenCreator) {
      return (
        <div className="flex items-center flex-wrap gap-1 mb-2">
          <button
            type="button"
            onClick={() => onOpenCreator(lead)}
            className={`text-[11px] font-bold ${styles.textMuted} hover:text-purple-500 transition bg-transparent border-0 p-0 cursor-pointer flex items-center gap-0.5 truncate text-left`}
          >
            <span>{t('shop.creatorPrefix', { creator: lead })}</span>
          </button>
          {coList.length > 0 && (
            <>
              <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 shrink-0">
                {t('shop.collabBadge')}
              </span>
              {coList.slice(0, 2).map((coId) => (
                <button
                  key={coId}
                  type="button"
                  onClick={() => onOpenCreator(coId)}
                  className={`text-[10px] font-bold ${styles.textMuted} hover:text-purple-500 transition bg-transparent border-0 p-0 cursor-pointer truncate`}
                >
                  @{coId}
                </button>
              ))}
              {coList.length > 2 && (
                <span className={`text-[10px] font-bold ${styles.textMuted}`}>+{coList.length - 2}</span>
              )}
            </>
          )}
          <Icon name="ChevronRight" size={11} className="opacity-60 shrink-0 text-slate-400" />
        </div>
      );
    }
    return (
      <div className="text-[11px] font-bold text-slate-400 mb-2 truncate flex items-center gap-1">
        <span>{t('shop.creatorShortPrefix')} {renderUserLabel(lead)}</span>
        {coList.length > 0 && (
          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-500 shrink-0">
            +{coList.length}
          </span>
        )}
      </div>
    );
  };

  const renderFrameCard = (frame: ShopFrameItem) => {
    const isUnlocked = isFrameUnlocked(loginUser, frame.id, frame.price);
    const isCreator = loginUser?.id === frame.creator;
    const isTweetActive = activeTweetFrameId === frame.id;
    const isBlogActive = activeBlogFrameId === frame.id;
    const previewStyle = getCardFrameInlineStyle(frame.id, mergedFrames, theme);

    return (
      <div
        key={`frame_${frame.id}`}
        className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-col justify-between transition hover:border-purple-500/40`}
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-2xl select-none shrink-0">{frame.icon || '🖼️'}</span>
              <div className="min-w-0">
                <h4 className="font-black text-sm truncate">{frame.name}</h4>
                <div className="text-[11px] text-amber-500 font-extrabold flex items-center gap-1.5 tabular-nums">
                  <span>{frame.price === 0 ? t('shop.free') : t('shop.coins', { price: frame.price })}</span>
                  {typeof frame.salesCount === 'number' && frame.salesCount > 0 && (
                    <span className={styles.textMuted}>{t('shop.usageCount', { count: frame.salesCount })}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onInspectItem && (
                <button
                  type="button"
                  onClick={() => onInspectItem('frame', frame)}
                  className={`min-h-[34px] px-2.5 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-500 text-[11px] font-bold cursor-pointer`}
                >
                  {t('shop.details')}
                </button>
              )}
              {(isCreator || isAdmin) && frame.creator && (
                <button
                  type="button"
                  onClick={async () => {
                    if (await confirmDialog({ title: t('shop.unpublish'), message: t('shop.unpublishConfirm'), confirmLabel: t('shop.stopAction'), danger: true })) {
                      try {
                        setIsPending(true);
                        await fb.del(getDocRef('shop_frames', frame.id));
                        showToast(t('shop.unpublishedToast'));
                      } catch (e: any) {
                        showToast(t('shop.unpublishError', { reason: e?.message || '' }));
                      } finally {
                        setIsPending(false);
                      }
                    }
                  }}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded-lg bg-transparent border-0 cursor-pointer transition"
                  title={t('shop.unpublish')}
                >
                  <Icon name="Trash2" size={14} />
                </button>
              )}
            </div>
          </div>

          {renderCreatorCredit(frame.creator, frame.coCreators)}

          <div
            className="relative overflow-hidden p-3.5 rounded-xl border mb-3 space-y-1 transition-all"
            style={previewStyle}
          >
            <CardFrameDecor frame={frame} theme={theme} compact />
            <div className="relative z-10 flex items-center justify-between text-[11px] font-black" style={{ color: sanitizeFrameColor(frame.frameConfig?.accent) }}>
              <span>{frame.icon} {frame.frameConfig.badgeLabel || 'Frame'}</span>
              <span className="opacity-75">0KB CSS</span>
            </div>
            <p className="relative z-10 text-[11px] opacity-85 leading-snug line-clamp-1">
              {t('shop.frameSampleText')}
            </p>
          </div>
        </div>

        {isUnlocked ? (
          <div className="grid grid-cols-2 gap-1.5 mt-1">
            <button
              type="button"
              onClick={() => onApplyFrame?.('tweet', isTweetActive ? null : frame.id)}
              className={`min-h-[40px] px-2 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                isTweetActive
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                  : `${styles.bgCardInner} ${styles.borderMain} hover:border-purple-500`
              }`}
            >
              {isTweetActive ? t('shop.clearTweetFrame') : t('shop.setTweetFrame')}
            </button>
            <button
              type="button"
              onClick={() => onApplyFrame?.('blog', isBlogActive ? null : frame.id)}
              className={`min-h-[40px] px-2 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                isBlogActive
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                  : `${styles.bgCardInner} ${styles.borderMain} hover:border-purple-500`
              }`}
            >
              {isBlogActive ? t('shop.clearBlogFrame') : t('shop.setBlogFrame')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onBuyFrame?.(frame)}
            className="w-full min-h-[42px] mt-1 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 select-none border-0 cursor-pointer tabular-nums"
          >
            <Icon name="Coins" size={14} /> {t('shop.unlockForCoins', { price: frame.price })}
          </button>
        )}
      </div>
    );
  };

  const renderStickerCard = (pack: any) => {
    const isUnlocked = Boolean(loginUser?.unlockedStickers?.[pack.id]) || pack.price === 0;
    const isCreator = loginUser?.id === pack.creator;
    return (
      <div
        key={`sticker_${pack.id}`}
        className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-col justify-between transition hover:border-purple-500/40`}
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {pack.imageUrl ? (
                <img
                  src={pack.imageUrl}
                  alt={pack.name}
                  className="w-8 h-8 object-contain rounded-lg border border-slate-200 dark:border-slate-800 shrink-0"
                  loading="lazy"
                />
              ) : (
                <span className="text-3xl select-none shrink-0">{pack.icon || '😀'}</span>
              )}
              <div className="min-w-0">
                <h4 className="font-bold text-sm truncate">{pack.name}</h4>
                <div className="text-[11px] text-amber-500 font-extrabold flex items-center gap-1.5 tabular-nums">
                  <span>{pack.price === 0 ? t('shop.freeLabel') : t('shop.coinsEmoji', { price: pack.price })}</span>
                  {typeof pack.salesCount === 'number' && pack.salesCount > 0 && (
                    <span className={styles.textMuted}>{t('shop.acquiredCount', { count: pack.salesCount })}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onInspectItem && (
                <button
                  type="button"
                  onClick={() => onInspectItem('sticker', pack)}
                  className={`min-h-[34px] px-2.5 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-500 text-[11px] font-bold cursor-pointer`}
                >
                  {t('shop.details')}
                </button>
              )}
              {(isCreator || isAdmin) && pack.creator && (
                <button
                  type="button"
                  onClick={async () => {
                    if (await confirmDialog({ title: t('shop.unpublish'), message: t('shop.unpublishSimpleConfirm'), confirmLabel: t('shop.stopAction'), danger: true })) {
                      try {
                        setIsPending(true);
                        await fb.del(getDocRef('shop_stickers', pack.id));
                        const rawId = pack.id.replace('pack_', '');
                        try {
                          await fb.upd(getDocRef('stamp_applications', rawId), { status: 'cancelled' });
                        } catch {}
                        showToast(t('shop.unpublishedSimpleToast'));
                      } catch (e: any) {
                        let msg = e?.message || String(e);
                        try {
                          const p = JSON.parse(msg);
                          if (p?.error) msg = p.error;
                        } catch {}
                        showToast(t('shop.unpublishError', { reason: msg }));
                      } finally {
                        setIsPending(false);
                      }
                    }
                  }}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded-lg bg-transparent border-0 cursor-pointer transition"
                  title={t('shop.unpublish')}
                >
                  <Icon name="Trash2" size={14} />
                </button>
              )}
            </div>
          </div>

          {renderCreatorCredit(pack.creator, pack.coCreators)}

          <div className="grid grid-cols-6 gap-2 bg-black/5 dark:bg-white/5 p-2 rounded-xl select-none items-center justify-center">
            {(pack.items || []).slice(0, 6).map((x: string, i: number) => {
              const isDataImg = typeof x === 'string' && (x.startsWith('data:') || x.startsWith('http'));
              return (
                <span key={i} className="text-center text-lg flex items-center justify-center h-8 w-8 mx-auto">
                  {isDataImg ? (
                    lowDataMode ? (
                      <span className="text-base">{pack.icon || '🎨'}</span>
                    ) : (
                      <img src={x} alt="" className="max-h-full max-w-full object-contain rounded" loading="lazy" referrerPolicy="no-referrer" />
                    )
                  ) : (
                    x
                  )}
                </span>
              );
            })}
          </div>
        </div>
        {isUnlocked ? (
          <button
            type="button"
            onClick={() => onInspectItem?.('sticker', pack)}
            className="w-full min-h-[42px] mt-4 bg-purple-500/10 text-purple-600 dark:text-purple-300 border border-purple-500/20 rounded-xl text-xs font-black select-none cursor-pointer"
          >
            {t('shop.unlockedPreview')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleBuySticker(pack.id, pack.price)}
            className="w-full min-h-[42px] mt-4 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 select-none border-0 cursor-pointer tabular-nums"
          >
            <Icon name="Coins" size={14} /> {t('shop.unlockForCoins', { price: pack.price })}
          </button>
        )}
      </div>
    );
  };

  const renderThemeCard = (themeItem: any) => {
    const isUnlocked = Boolean(loginUser?.unlockedThemes?.[themeItem.id]);
    const isApplied = activeCustomTheme?.id === themeItem.id;
    const isCreator = loginUser?.id === themeItem.creator;
    return (
      <div
        key={`theme_${themeItem.id}`}
        className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-col justify-between transition hover:border-purple-500/40 relative overflow-hidden`}
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {themeItem.imageUrl ? (
                <img
                  src={themeItem.imageUrl}
                  alt={themeItem.name}
                  className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-800 object-cover shrink-0"
                  loading="lazy"
                />
              ) : (
                <span className="text-3xl select-none shrink-0" style={{ color: themeItem.themeConfig?.primary }}>
                  {themeItem.icon || '🎨'}
                </span>
              )}
              <div className="min-w-0">
                <h4 className="font-bold text-sm truncate">{themeItem.name}</h4>
                <div className="text-[11px] text-amber-500 font-extrabold flex items-center gap-1.5 tabular-nums">
                  <span>{t('shop.coinsEmoji', { price: themeItem.price })}</span>
                  {typeof themeItem.salesCount === 'number' && themeItem.salesCount > 0 && (
                    <span className={styles.textMuted}>{t('shop.acquiredCount', { count: themeItem.salesCount })}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onInspectItem && (
                <button
                  type="button"
                  onClick={() => onInspectItem('theme', themeItem)}
                  className={`min-h-[34px] px-2.5 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-500 text-[11px] font-bold cursor-pointer`}
                >
                  {t('shop.details')}
                </button>
              )}
              {(isCreator || isAdmin) && themeItem.creator && (
                <button
                  type="button"
                  onClick={async () => {
                    if (await confirmDialog({ title: t('shop.unpublish'), message: t('shop.unpublishSimpleConfirm'), confirmLabel: t('shop.stopAction'), danger: true })) {
                      try {
                        setIsPending(true);
                        await fb.del(getDocRef('shop_themes', themeItem.id));
                        const rawId = themeItem.id.replace('theme_', '');
                        try {
                          await fb.upd(getDocRef('stamp_applications', rawId), { status: 'cancelled' });
                        } catch {}
                        showToast(t('shop.unpublishedSimpleToast'));
                      } catch (e: any) {
                        let msg = e?.message || String(e);
                        try {
                          const p = JSON.parse(msg);
                          if (p?.error) msg = p.error;
                        } catch {}
                        showToast(t('shop.unpublishError', { reason: msg }));
                      } finally {
                        setIsPending(false);
                      }
                    }
                  }}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded-lg bg-transparent border-0 cursor-pointer transition"
                  title={t('shop.unpublish')}
                >
                  <Icon name="Trash2" size={14} />
                </button>
              )}
            </div>
          </div>

          {renderCreatorCredit(themeItem.creator, themeItem.coCreators)}

          <div className="flex items-center gap-1.5 mb-2 select-none">
            <div className="w-5 h-5 rounded-full border border-slate-300/60" style={{ backgroundColor: themeItem.themeConfig?.primary || '#7c3aed' }} />
            <div className="w-5 h-5 rounded-full border border-slate-300/60" style={{ backgroundColor: themeItem.themeConfig?.bgDark || '#000000' }} />
            <div className="w-5 h-5 rounded-full border border-slate-300/60" style={{ backgroundColor: themeItem.themeConfig?.headerDark || '#1a1a1a' }} />
          </div>
        </div>

        {isApplied ? (
          <button
            type="button"
            className="w-full min-h-[42px] mt-3 bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 rounded-xl text-xs font-black cursor-not-allowed flex items-center justify-center gap-1 select-none"
            disabled
          >
            <Icon name="Check" size={14} /> {t('shop.applied')}
          </button>
        ) : isUnlocked ? (
          <button
            type="button"
            onClick={() => onApplyCustomTheme(themeItem)}
            className="w-full min-h-[42px] mt-3 bg-[#7c3aed] hover:bg-[#6d28d9] text-white rounded-xl text-xs font-black flex items-center justify-center gap-1 select-none border-0 cursor-pointer"
          >
            <Icon name="Paintbrush" size={13} /> {t('shop.applyTheme')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleBuyTheme(themeItem.id, themeItem.price, themeItem)}
            className="w-full min-h-[42px] mt-3 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1 select-none border-0 cursor-pointer tabular-nums"
          >
            <Icon name="Coins" size={13} /> {t('shop.buyAndApplyTheme', { price: themeItem.price })}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn p-4 md:p-6 pb-0 md:pb-0 w-full relative min-h-0">
      <div className="max-w-4xl mx-auto w-full flex-1 flex flex-col overflow-hidden">
        <div className="flex items-start sm:items-center justify-between mb-3 shrink-0 flex-wrap gap-3">
          <div>
            <h3 className="text-base font-black flex items-center gap-2 text-purple-600 dark:text-purple-400">
              <Icon name="Store" size={20} /> {t('shop.title')}
            </h3>
            <p className={`text-xs ${styles.textMuted} mt-0.5 font-bold tabular-nums`}>
              {t('shop.ownedCoins', { coins: (loginUser?.coins || 0).toLocaleString(locale) })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenMissions && (
              <button
                type="button"
                onClick={onOpenMissions}
                className="min-h-[40px] px-3 rounded-xl text-xs font-black bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 border-0 cursor-pointer flex items-center gap-1.5 transition"
              >
                <Icon name="Trophy" size={14} /> {t('shop.missions')}
              </button>
            )}
            {onOpenFrameCreator && (
              <button
                type="button"
                onClick={onOpenFrameCreator}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${styles.bgCard} border ${styles.borderMain} hover:border-purple-500 cursor-pointer`}
              >
                <Icon name="Layout" size={14} /> {t('shop.listFrame')}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenStickerMaker}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${styles.bgCard} border ${styles.borderMain} hover:border-purple-500 cursor-pointer`}
            >
              <Icon name="PlusCircle" size={14} /> {t('shop.makeSticker')}
            </button>
          </div>
        </div>

        <div className="space-y-2.5 mb-4 shrink-0">
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: 'featured', label: t('shop.tabFeatured'), icon: 'Sparkles' },
              { id: 'stickers', label: t('shop.tabStickers'), icon: 'Smile' },
              { id: 'frames', label: t('shop.tabFrames'), icon: 'Layout' },
              { id: 'themes', label: t('shop.tabThemes'), icon: 'Palette' },
            ].map((tabItem) => {
              const active = shopTab === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setShopTab(tabItem.id)}
                  className={`min-h-[42px] px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                    active
                      ? 'bg-purple-600 border-purple-600 text-white shadow-sm'
                      : `${styles.bgCard} ${styles.borderMain} hover:border-purple-400`
                  }`}
                >
                  <Icon name={tabItem.icon} size={13} />
                  <span className="truncate">{tabItem.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Icon name="Search" size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('shop.searchPlaceholder')}
                className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-purple-500`}
              />
            </div>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border outline-none cursor-pointer ${styles.bgInput}`}
              aria-label={t('shop.sortAria')}
            >
              <option value="popular">{t('shop.sortPopular')}</option>
              <option value="newest">{t('shop.sortNewest')}</option>
              <option value="price_asc">{t('shop.sortPriceAsc')}</option>
              <option value="price_desc">{t('shop.sortPriceDesc')}</option>
            </select>
            {onToggleLowDataMode && (
              <button
                type="button"
                onClick={onToggleLowDataMode}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border cursor-pointer flex items-center gap-1 ${
                  lowDataMode
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-300'
                    : `${styles.bgCard} ${styles.borderMain}`
                }`}
              >
                <Icon name="Zap" size={13} />
                <span>{lowDataMode ? t('shop.lowDataActive') : t('shop.lowData')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1 pb-6">
          {shopTab === 'featured' && (
            <div className="space-y-4">
              {featuredEntries.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-400 font-bold">{t('shop.noMatchingItems')}</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {featuredEntries.map((entry) =>
                    entry.kind === 'frame'
                      ? renderFrameCard(entry.item)
                      : entry.kind === 'sticker'
                      ? renderStickerCard(entry.item)
                      : renderThemeCard(entry.item)
                  )}
                </div>
              )}
            </div>
          )}

          {shopTab === 'stickers' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {!searchQuery.trim() &&
                STICKER_PACKS.map((pack) => (
                  <div key={pack.id} className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-col justify-between`}>
                    <div>
                      <div className="flex items-center gap-3 mb-3">
                        <span className="text-3xl select-none">{pack.icon}</span>
                        <div>
                          <h4 className="font-bold text-sm">{pack.name}</h4>
                          <span className="text-[11px] text-emerald-500 font-extrabold flex items-center gap-0.5">
                            <Icon name="Check" size={11} /> {t('shop.freeUnlockedBadge')}
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-6 gap-2 bg-black/5 dark:bg-white/5 p-2 rounded-xl select-none items-center justify-center">
                        {pack.items.slice(0, 6).map((x: string, i: number) => (
                          <span key={i} className="text-center text-lg flex items-center justify-center h-8 w-8 mx-auto">
                            {x.startsWith('data:') ? (
                              <img src={x} alt="" className="max-h-full max-w-full object-contain rounded" loading="lazy" referrerPolicy="no-referrer" />
                            ) : (
                              x
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="w-full min-h-[40px] mt-4 bg-slate-500/10 text-slate-400 border border-transparent rounded-xl text-xs font-black cursor-not-allowed select-none"
                      disabled
                    >
                      {t('shop.allUnlocked')}
                    </button>
                  </div>
                ))}

              {sortedStickers.map((pack: any) => renderStickerCard(pack))}
            </div>
          )}

          {shopTab === 'frames' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {sortedFrames.length === 0 ? (
                <div className="sm:col-span-2 py-16 text-center text-xs text-slate-400 font-bold">
                  {t('shop.noFramesFound')}
                </div>
              ) : (
                sortedFrames.map((frame) => renderFrameCard(frame))
              )}
            </div>
          )}

          {shopTab === 'themes' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {sortedThemes.length === 0 ? (
                <div className="sm:col-span-2 py-16 text-center text-xs text-slate-400 font-bold">
                  {t('shop.noThemesFound')}
                </div>
              ) : (
                sortedThemes.map((themeItem: any) => renderThemeCard(themeItem))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ShopView;

