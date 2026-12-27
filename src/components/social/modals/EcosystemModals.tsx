import React, { useMemo, useState } from 'react';
import Icon from '../../common/Icon';
import { STICKER_PACKS, DEFAULT_STICKERS } from '../../../lib/constants/appDefaults';
import {
  buildCreatorCatalog,
  encodeEmojiReactionKey,
  encodePackStickerReactionKey,
  formatRemainingDuration,
  FRAME_ACCENT_PRESETS,
  FRAME_PATTERN_OPTIONS,
  getCardFrameInlineStyle,
  getCurrentWeeklyChallenge,
  getMissionCooldownRemainingMs,
  getShopItemCreators,
  isFrameUnlocked,
  MAX_SHOP_COCREATORS,
  MISSION_DEFINITIONS,
  normalizeShopCoCreators,
  resolveCardFrame,
  sanitizeFrameColor,
  SPOTLIGHT_TIERS,
  type MissionDefinition,
  type ShopFrameItem,
} from '../../../lib/social/creatorEconomy';
import CardFrameDecor from '../CardFrameDecor';
import { useI18n } from '../../../lib/i18n/useI18n';
import { isBetaFeatureEnabled } from '../../../lib/constants/appVersion';

export interface StickerReactionSheetProps {
  isOpen: boolean;
  targetTitle: string;
  currentReactions?: Record<string, Record<string, any>>;
  loginUser: any;
  shopStickerPacks: any[];
  lowDataMode: boolean;
  styles: any;
  primaryStyle?: React.CSSProperties;
  onToggleReaction: (reactionKey: string) => void;
  onInspectPack?: (pack: any) => void;
  onOpenShopStickers: () => void;
  onClose: () => void;
}

export const StickerReactionSheet: React.FC<StickerReactionSheetProps> = ({
  isOpen,
  targetTitle,
  currentReactions,
  loginUser,
  shopStickerPacks,
  lowDataMode,
  styles,
  primaryStyle,
  onToggleReaction,
  onInspectPack,
  onOpenShopStickers,
  onClose,
}) => {
  const [activePackId, setActivePackId] = useState<string>('quick_emoji');
  const [revealImages, setRevealImages] = useState<boolean>(!lowDataMode);

  const availablePacks = useMemo(() => {
    const quick = {
      id: 'quick_emoji',
      name: 'クイック絵文字',
      icon: '✨',
      price: 0,
      items: ['👍', '🎉', '🔥', '👏', '💡', '😂', '😍', '🙏', '💯', '🚀', '☕', '🌟'],
      unlocked: true,
    };
    const freePacks = STICKER_PACKS.map((p) => ({ ...p, unlocked: true }));
    const mergedShop = (shopStickerPacks.length > 0 ? shopStickerPacks : DEFAULT_STICKERS).map((p) => ({
      ...p,
      unlocked: Boolean(loginUser?.unlockedStickers?.[p.id]) || p.price === 0,
    }));
    return [quick, ...freePacks, ...mergedShop];
  }, [shopStickerPacks, loginUser?.unlockedStickers]);

  const activePack = availablePacks.find((p) => p.id === activePackId) || availablePacks[0];

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[10500] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[82dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />

        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div className="min-w-0">
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Icon name="Smile" size={16} className="text-purple-500" />
              スタンプでリアクション
            </h3>
            <p className={`text-[11px] ${styles.textMuted} truncate mt-0.5`}>{targetTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className={`px-3 py-2 border-b ${styles.borderMain} flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0`}>
          {availablePacks.map((pack) => {
            const isSelected = pack.id === activePack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => setActivePackId(pack.id)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold shrink-0 border cursor-pointer flex items-center gap-1.5 transition-colors ${
                  isSelected
                    ? 'bg-purple-600 border-purple-600 text-white'
                    : `${styles.bgCardInner} ${styles.borderMain} ${pack.unlocked ? '' : 'opacity-65'}`
                }`}
                style={isSelected ? primaryStyle : undefined}
              >
                <span className="text-base">{pack.icon || '🎨'}</span>
                <span className="max-w-[92px] truncate">{pack.name}</span>
                {!pack.unlocked && <Icon name="Lock" size={11} />}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="font-black">{activePack.name}</span>
              <span className={`ml-2 text-[11px] ${styles.textMuted}`}>
                {activePack.creator ? `@${activePack.creator}` : '標準'}
                {activePack.price > 0 ? ` · ${activePack.price}コイン` : ' · 無料'}
              </span>
            </div>
            {lowDataMode && activePack.items?.some((it: string) => it.startsWith('data:')) && !revealImages && (
              <button
                type="button"
                onClick={() => setRevealImages(true)}
                className="min-h-[34px] px-2.5 rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[11px] font-black border-0 cursor-pointer shrink-0"
              >
                画像を表示
              </button>
            )}
          </div>

          {!activePack.unlocked ? (
            <div className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-4 text-center space-y-3`}>
              <p className={`text-xs ${styles.textMuted}`}>
                このスタンプパックを獲得すると、タイムラインやブログのリアクションに使えるようになります。
              </p>
              <div className="flex items-center justify-center gap-2">
                {onInspectPack && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onInspectPack(activePack);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer"
                    style={primaryStyle}
                  >
                    詳細を見る · {activePack.price}コイン
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenShopStickers();
                  }}
                  className={`min-h-[44px] px-4 rounded-xl border ${styles.borderMain} ${styles.bgCard} text-xs font-bold cursor-pointer`}
                >
                  ショップへ
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2.5">
              {(activePack.items || []).map((item: string, idx: number) => {
                const isImage = item.startsWith('data:') || item.startsWith('http');
                const key =
                  activePack.id === 'quick_emoji' && !isImage
                    ? encodeEmojiReactionKey(item)
                    : encodePackStickerReactionKey(activePack.id, idx);
                const myActive = Boolean(loginUser?.id && currentReactions?.[key]?.[loginUser.id]);
                const count = currentReactions?.[key] ? Object.keys(currentReactions[key]).length : 0;
                return (
                  <button
                    key={`${key}_${idx}`}
                    type="button"
                    onClick={() => {
                      onToggleReaction(key);
                      onClose();
                    }}
                    className={`min-h-[56px] p-2 rounded-2xl border flex flex-col items-center justify-center gap-1 cursor-pointer transition active:scale-95 ${
                      myActive
                        ? 'border-purple-500 bg-purple-500/15'
                        : `${styles.bgCardInner} ${styles.borderMain} hover:border-purple-400`
                    }`}
                  >
                    {isImage ? (
                      revealImages ? (
                        <img
                          src={item}
                          alt={`${activePack.name} ${idx + 1}`}
                          className="w-9 h-9 object-contain rounded"
                          loading="lazy"
                        />
                      ) : (
                        <span className="text-lg">{activePack.icon || '🎨'}</span>
                      )
                    ) : (
                      <span className={item.length <= 2 ? 'text-2xl' : 'text-[11px] font-black leading-tight'}>
                        {item}
                      </span>
                    )}
                    {count > 0 && (
                      <span className="text-[10px] font-bold text-purple-600 dark:text-purple-300 tabular-nums">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export interface PublicCheerTarget {
  targetType: 'tweet' | 'blog';
  targetId: string;
  authorId: string;
  title: string;
  currentCheerTotal?: number;
}

export interface PublicCheerSheetProps {
  isOpen: boolean;
  target: PublicCheerTarget | null;
  loginUser: any;
  dbUsers: Record<string, any>;
  existingCheers: any[];
  activeBoosts: any[];
  isBusy: boolean;
  styles: any;
  primaryStyle?: React.CSSProperties;
  onSendCheer: (target: PublicCheerTarget, amount: number, message: string) => Promise<void> | void;
  onClaimCheer: (cheer: any) => Promise<void> | void;
  onCancelCheer: (cheer: any) => Promise<void> | void;
  onBoostSpotlight: (target: PublicCheerTarget, tierId: 'short' | 'standard' | 'featured') => Promise<void> | void;
  onClose: () => void;
}

export const PublicCheerSheet: React.FC<PublicCheerSheetProps> = ({
  isOpen,
  target,
  loginUser,
  dbUsers,
  existingCheers,
  activeBoosts,
  isBusy,
  styles,
  primaryStyle,
  onSendCheer,
  onClaimCheer,
  onCancelCheer,
  onBoostSpotlight,
  onClose,
}) => {
  const [mode, setMode] = useState<'cheer' | 'spotlight'>('cheer');
  const [amount, setAmount] = useState<number>(50);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [selectedTier, setSelectedTier] = useState<'short' | 'standard' | 'featured'>('short');

  const targetCheers = useMemo(() => {
    if (!target) return [];
    return existingCheers
      .filter((c) => c.targetType === target.targetType && c.targetId === target.targetId && c.status !== 'cancelled')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [existingCheers, target]);

  const currentSpot = useMemo(() => {
    if (!target) return null;
    const now = Date.now();
    return activeBoosts.find(
      (b) => b.targetType === target.targetType && b.targetId === target.targetId && b.expiresAt > now
    );
  }, [activeBoosts, target]);

  if (!isOpen || !target) return null;

  const isSelfAuthor = loginUser?.id === target.authorId;
  const userCoins = Number(loginUser?.coins || 0);
  const resolvedAmount = customAmount.trim() ? parseInt(customAmount, 10) || 0 : amount;
  const isAmountValid = resolvedAmount >= 1 && resolvedAmount <= 5000 && resolvedAmount <= userCoins;
  const selectedTierObj = SPOTLIGHT_TIERS.find((t) => t.id === selectedTier) || SPOTLIGHT_TIERS[0];

  return (
    <div
      className="fixed inset-0 z-[10500] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />

        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div className="min-w-0">
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Icon name="Coins" size={16} className="text-amber-500" />
              コイン応援・スポットライト
            </h3>
            <p className={`text-[11px] ${styles.textMuted} truncate mt-0.5 tabular-nums`}>
              @{target.authorId} · 所持 {userCoins.toLocaleString()}コイン
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className={`px-4 py-2.5 border-b ${styles.borderMain} flex gap-2 shrink-0`}>
          <button
            type="button"
            onClick={() => setMode('cheer')}
            className={`flex-1 min-h-[42px] rounded-xl text-xs font-black border cursor-pointer flex items-center justify-center gap-1.5 transition ${
              mode === 'cheer'
                ? 'bg-amber-500 border-amber-500 text-white'
                : `${styles.bgCardInner} ${styles.borderMain} ${styles.textMuted}`
            }`}
          >
            <Icon name="HeartHandshake" size={14} /> コインエールを送る
          </button>
          <button
            type="button"
            onClick={() => setMode('spotlight')}
            className={`flex-1 min-h-[42px] rounded-xl text-xs font-black border cursor-pointer flex items-center justify-center gap-1.5 transition ${
              mode === 'spotlight'
                ? 'bg-purple-600 border-purple-600 text-white'
                : `${styles.bgCardInner} ${styles.borderMain} ${styles.textMuted}`
            }`}
            style={mode === 'spotlight' ? primaryStyle : undefined}
          >
            <Icon name="Sparkles" size={14} /> 注目枠に推薦
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <div className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-3.5 text-xs`}>
            <div className={`text-[11px] font-bold ${styles.textMuted} mb-1`}>
              {target.targetType === 'blog' ? '対象ブログ' : '対象投稿'} · @{target.authorId}
            </div>
            <p className="font-semibold line-clamp-2 break-all">{target.title}</p>
          </div>

          {mode === 'cheer' ? (
            <>
              {isSelfAuthor ? (
                <div className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-4 text-xs ${styles.textMuted}`}>
                  自分の投稿へはエールを送れません。「注目枠に推薦」タブからピックアップ掲載ができます。
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className={`block text-[11px] font-bold ${styles.textMuted} mb-2`}>
                      応援コイン枚数 (1〜5,000)
                    </label>
                    <div className="grid grid-cols-4 gap-2 mb-2">
                      {[10, 50, 100, 300].map((val) => {
                        const active = !customAmount && amount === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => {
                              setAmount(val);
                              setCustomAmount('');
                            }}
                            className={`min-h-[44px] rounded-xl text-xs font-black border cursor-pointer tabular-nums transition ${
                              active
                                ? 'bg-amber-500 border-amber-500 text-white'
                                : `${styles.bgCardInner} ${styles.borderMain}`
                            }`}
                          >
                            {val}枚
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      placeholder="または任意の枚数を入力..."
                      className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold border outline-none tabular-nums ${styles.bgInput} focus:border-amber-500`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[11px] font-bold ${styles.textMuted} mb-1.5`}>
                      応援メッセージ（任意・140文字まで）
                    </label>
                    <input
                      value={message}
                      onChange={(e) => setMessage(e.target.value.slice(0, 140))}
                      maxLength={140}
                      placeholder="ナイス投稿！応援しています"
                      className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-amber-500`}
                    />
                  </div>

                  {resolvedAmount > userCoins && (
                    <p className="text-xs font-bold text-rose-500">
                      所持コインが不足しています（残高 {userCoins.toLocaleString()}枚）
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={isBusy || !isAmountValid}
                    onClick={async () => {
                      await onSendCheer(target, resolvedAmount, message.trim());
                      setMessage('');
                    }}
                    className="w-full min-h-[46px] rounded-2xl bg-amber-500 hover:bg-amber-600 disabled:opacity-45 text-white font-black text-xs border-0 cursor-pointer flex items-center justify-center gap-2 transition tabular-nums"
                  >
                    <Icon name="Coins" size={15} />
                    {isBusy ? '送信中...' : `${resolvedAmount.toLocaleString()}コインで応援する`}
                  </button>
                </div>
              )}

              {targetCheers.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200/50 dark:border-slate-800/70">
                  <div className="flex items-center justify-between text-xs font-black">
                    <span>サポーター履歴</span>
                    <span className="text-amber-500 tabular-nums">
                      累計 {(target.currentCheerTotal || 0).toLocaleString()}コイン
                    </span>
                  </div>
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {targetCheers.map((c) => {
                      const canClaim = c.status === 'pending' && c.toUser === loginUser?.id;
                      const canCancel = c.status === 'pending' && c.fromUser === loginUser?.id;
                      const displayName = dbUsers?.[c.fromUser]?.name || `@${c.fromUser}`;
                      return (
                        <div
                          key={c.id}
                          className={`${styles.bgCardInner} border ${styles.borderMain} rounded-xl p-3 flex items-center justify-between gap-2 text-xs`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold truncate">{displayName}</span>
                              <span className="text-amber-500 font-black tabular-nums">{c.amount}コイン</span>
                              <span className={`text-[10px] ${styles.textMuted}`}>
                                {c.status === 'claimed' ? '受取済み' : '受取待ち'}
                              </span>
                            </div>
                            {c.message && <p className={`text-[11px] ${styles.textMuted} mt-0.5 break-all`}>{c.message}</p>}
                          </div>
                          {canClaim && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onClaimCheer(c)}
                              className="min-h-[36px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-black border-0 cursor-pointer shrink-0"
                            >
                              受け取る
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onCancelCheer(c)}
                              className="min-h-[36px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-[11px] font-black border-0 cursor-pointer shrink-0"
                            >
                              取消返金
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {currentSpot ? (
                <div className={`${styles.bgCardInner} border border-purple-500/40 rounded-2xl p-4 space-y-1.5 text-xs`}>
                  <div className="font-black text-purple-600 dark:text-purple-300 flex items-center gap-1.5">
                    <Icon name="Sparkles" size={14} /> 現在スポットライト掲載中です
                  </div>
                  <p className={styles.textMuted}>
                    推薦者: @{currentSpot.sponsorId} · 終了予定: {new Date(currentSpot.expiresAt).toLocaleString('ja-JP')}
                  </p>
                </div>
              ) : null}
              <p className={`text-xs ${styles.textMuted} leading-relaxed`}>
                コインを使ってこの{target.targetType === 'blog' ? 'ブログ' : '投稿'}を上部スポットライト枠に掲載できます（自分の投稿・他の人の推し投稿どちらも推薦可能）。
              </p>
              <div className="space-y-2">
                {SPOTLIGHT_TIERS.map((tier) => {
                  const active = selectedTier === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setSelectedTier(tier.id)}
                      className={`w-full min-h-[52px] px-4 py-3 rounded-2xl border flex items-center justify-between text-xs cursor-pointer transition ${
                        active
                          ? 'border-purple-500 bg-purple-500/10 font-black'
                          : `${styles.bgCardInner} ${styles.borderMain} font-bold`
                      }`}
                    >
                      <span>{tier.label}</span>
                      <span className="text-amber-500 font-black tabular-nums">{tier.cost}コイン</span>
                    </button>
                  );
                })}
              </div>
              {selectedTierObj.cost > userCoins && (
                <p className="text-xs font-bold text-rose-500">
                  所持コインが不足しています（必要 {selectedTierObj.cost}枚 / 残高 {userCoins}枚）
                </p>
              )}
              <button
                type="button"
                disabled={isBusy || selectedTierObj.cost > userCoins}
                onClick={() => onBoostSpotlight(target, selectedTier)}
                className="w-full min-h-[46px] rounded-2xl bg-purple-600 hover:bg-purple-700 disabled:opacity-45 text-white font-black text-xs border-0 cursor-pointer flex items-center justify-center gap-2 transition tabular-nums"
                style={primaryStyle}
              >
                <Icon name="Sparkles" size={15} />
                {isBusy ? '処理中...' : `${selectedTierObj.cost}コインでスポットライトに掲載する`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export interface ShopItemPreviewSheetProps {
  isOpen: boolean;
  preview: {
    kind: 'sticker' | 'theme' | 'frame';
    item: any;
  } | null;
  loginUser: any;
  activeCustomTheme: any;
  theme: string;
  styles: any;
  primaryStyle?: React.CSSProperties;
  onBuySticker: (packId: string, price: number) => void;
  onBuyTheme: (themeId: string, price: number, item: any) => void;
  onBuyFrame: (frame: ShopFrameItem) => void;
  onApplyFrame: (scope: 'tweet' | 'blog', frameId: string | null) => void;
  onOpenCreator: (creatorId: string) => void;
  onClose: () => void;
}

export const ShopItemPreviewSheet: React.FC<ShopItemPreviewSheetProps> = ({
  isOpen,
  preview,
  loginUser,
  activeCustomTheme,
  theme,
  styles,
  primaryStyle,
  onBuySticker,
  onBuyTheme,
  onBuyFrame,
  onApplyFrame,
  onOpenCreator,
  onClose,
}) => {
  if (!isOpen || !preview) return null;
  const { kind, item } = preview;
  const isUnlocked =
    kind === 'sticker'
      ? Boolean(loginUser?.unlockedStickers?.[item.id]) || item.price === 0
      : kind === 'theme'
      ? Boolean(loginUser?.unlockedThemes?.[item.id])
      : isFrameUnlocked(loginUser, item.id, item.price);

  const isAppliedTheme = kind === 'theme' && activeCustomTheme?.id === item.id;

  return (
    <div
      className="fixed inset-0 z-[10550] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[84dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />
        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-2xl">{item.icon || '✨'}</span>
            <div className="min-w-0">
              <h3 className="font-black text-sm truncate">{item.name}</h3>
              <div className={`text-[11px] ${styles.textMuted} flex items-center gap-1.5 tabular-nums`}>
                <span>{kind === 'sticker' ? 'スタンプ' : kind === 'theme' ? 'きせかえ' : 'カードフレーム'}</span>
                <span>·</span>
                <span className="text-amber-500 font-bold">{item.price === 0 ? '無料' : `${item.price}コイン`}</span>
                {typeof item.salesCount === 'number' && (
                  <>
                    <span>·</span>
                    <span>獲得 {item.salesCount}回</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          {(() => {
            const creators = getShopItemCreators(item);
            if (creators.length === 0) return null;
            return (
              <div className="space-y-1.5">
                {creators.map((cid, idx) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCreator(cid);
                    }}
                    className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} flex items-center justify-between text-xs font-bold cursor-pointer hover:border-purple-500`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <span>@{cid}</span>
                      {idx === 0 && creators.length > 1 && (
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-300">
                          代表
                        </span>
                      )}
                      {idx > 0 && (
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                          共同出品
                        </span>
                      )}
                    </span>
                    <span className="text-purple-500 flex items-center gap-1 shrink-0">
                      作品一覧 <Icon name="ChevronRight" size={14} />
                    </span>
                  </button>
                ))}
              </div>
            );
          })()}

          {kind === 'sticker' && (
            <div className="grid grid-cols-4 gap-2 p-3 rounded-2xl bg-black/5 dark:bg-white/5">
              {(item.items || []).slice(0, 12).map((s: string, i: number) => (
                <div key={i} className="h-12 flex items-center justify-center text-xl">
                  {s.startsWith('data:') ? (
                    <img src={s} alt="" className="max-h-10 max-w-10 object-contain rounded" />
                  ) : (
                    s
                  )}
                </div>
              ))}
            </div>
          )}

          {kind === 'frame' && (
            <div
              className="relative overflow-hidden p-4 rounded-2xl border space-y-1.5"
              style={getCardFrameInlineStyle(item.id, [item], theme)}
            >
              <CardFrameDecor frame={item} theme={theme} />
              <div className="relative z-10 text-xs font-black" style={{ color: sanitizeFrameColor(item.frameConfig?.accent) }}>
                {item.icon} {item.name} · プレビュー
              </div>
              <p className="relative z-10 text-xs leading-relaxed">
                タイムライン投稿やブログ記事にこの軽量デザイン枠を適用できます（画像通信0KB）。
              </p>
            </div>
          )}

          {kind === 'theme' && (
            <div className="flex items-center gap-2 p-4 rounded-2xl border border-slate-200/50 dark:border-slate-800">
              <div className="w-7 h-7 rounded-full border border-slate-300" style={{ backgroundColor: sanitizeFrameColor(item.themeConfig?.primary) }} />
              <div className="w-7 h-7 rounded-full border border-slate-300" style={{ backgroundColor: sanitizeFrameColor(item.themeConfig?.bgDark) }} />
              <div className="w-7 h-7 rounded-full border border-slate-300" style={{ backgroundColor: sanitizeFrameColor(item.themeConfig?.bgLight) }} />
              <span className={`text-xs ${styles.textMuted} ml-2`}>アプリ全体の配色きせかえ</span>
            </div>
          )}

          {kind === 'frame' && isUnlocked ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onApplyFrame('tweet', item.id);
                  onClose();
                }}
                className="min-h-[44px] rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer"
                style={primaryStyle}
              >
                投稿既定に設定
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyFrame('blog', item.id);
                  onClose();
                }}
                className={`min-h-[44px] rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-500 text-xs font-black cursor-pointer`}
              >
                ブログ既定に設定
              </button>
            </div>
          ) : isUnlocked ? (
            kind === 'theme' && !isAppliedTheme ? (
              <button
                type="button"
                onClick={() => {
                  onBuyTheme(item.id, item.price, item);
                  onClose();
                }}
                className="w-full min-h-[46px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer"
                style={primaryStyle}
              >
                このテーマを適用する
              </button>
            ) : (
              <div className="w-full min-h-[44px] rounded-2xl bg-emerald-500/15 text-emerald-500 text-xs font-black flex items-center justify-center gap-1.5">
                <Icon name="Check" size={15} /> 獲得済みです
              </div>
            )
          ) : (
            <button
              type="button"
              onClick={() => {
                if (kind === 'sticker') onBuySticker(item.id, item.price);
                else if (kind === 'theme') onBuyTheme(item.id, item.price, item);
                else onBuyFrame(item);
                onClose();
              }}
              className="w-full min-h-[46px] rounded-2xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-1.5 tabular-nums"
              style={primaryStyle}
            >
              <Icon name="Coins" size={15} /> {item.price}コインで獲得する
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export interface CreatorShowcaseModalProps {
  isOpen: boolean;
  creatorId: string | null;
  dbUsers: Record<string, any>;
  shopStickerPacks: any[];
  shopThemes: any[];
  shopFrames: ShopFrameItem[];
  styles: any;
  onInspectItem: (kind: 'sticker' | 'theme' | 'frame', item: any) => void;
  onOpenProfile: (userId: string) => void;
  onClose: () => void;
}

export const CreatorShowcaseModal: React.FC<CreatorShowcaseModalProps> = ({
  isOpen,
  creatorId,
  dbUsers,
  shopStickerPacks,
  shopThemes,
  shopFrames,
  styles,
  onInspectItem,
  onOpenProfile,
  onClose,
}) => {
  const summary = useMemo(() => {
    if (!creatorId) return null;
    return buildCreatorCatalog(creatorId, shopStickerPacks, shopThemes, shopFrames);
  }, [creatorId, shopStickerPacks, shopThemes, shopFrames]);

  if (!isOpen || !creatorId || !summary) return null;
  const userObj = dbUsers?.[creatorId];

  return (
    <div
      className="fixed inset-0 z-[10500] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[86dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />
        <div className={`px-5 py-4 border-b ${styles.borderMain} flex items-center justify-between gap-3 shrink-0`}>
          <div className="min-w-0">
            <h3 className="font-black text-sm truncate">
              {userObj?.name || `@${creatorId}`} のクリエイター作品
            </h3>
            <p className={`text-[11px] ${styles.textMuted} mt-0.5 tabular-nums`}>
              @{creatorId} · 公開作品 {summary.itemCount}件 · 累計獲得 {summary.totalSales.toLocaleString()}回
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile(creatorId);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-300 text-xs font-black border-0 cursor-pointer"
            >
              プロフィール
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
            >
              <Icon name="X" size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {summary.itemCount === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 font-bold">
              公開中のショップアイテムはまだありません
            </div>
          ) : (
            <div className="space-y-2.5">
              {[
                ...summary.stickers.map((item) => ({ kind: 'sticker' as const, label: 'スタンプ', item })),
                ...summary.themes.map((item) => ({ kind: 'theme' as const, label: 'きせかえ', item })),
                ...summary.frames.map((item) => ({ kind: 'frame' as const, label: 'フレーム', item })),
              ].map(({ kind, label, item }) => (
                <button
                  key={`${kind}_${item.id}`}
                  type="button"
                  onClick={() => onInspectItem(kind, item)}
                  className={`w-full min-h-[58px] p-3.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-500 flex items-center justify-between gap-3 text-left cursor-pointer transition`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-2xl shrink-0">{item.icon || '✨'}</span>
                    <div className="min-w-0">
                      <div className="font-black text-xs truncate">{item.name}</div>
                      <div className={`text-[11px] ${styles.textMuted} tabular-nums`}>
                        {label} · {item.price}コイン · 獲得 {item.salesCount || 0}回
                      </div>
                    </div>
                  </div>
                  <Icon name="ChevronRight" size={16} className="text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export interface MissionsModalProps {
  isOpen: boolean;
  loginUser: any;
  sessionProgress: { tweeted: boolean; blogged: boolean; reacted: boolean };
  pendingReceivedCheers: any[];
  pendingSentCheers: any[];
  isBusy: boolean;
  styles: any;
  primaryStyle?: React.CSSProperties;
  onClaimMission: (mission: MissionDefinition) => Promise<void> | void;
  onClaimCheer: (cheer: any) => Promise<void> | void;
  onCancelCheer: (cheer: any) => Promise<void> | void;
  onStartChallengeTweet: (tag: string) => void;
  onStartChallengeBlog: (tag: string) => void;
  onFilterChallengeTag: (tag: string) => void;
  onClose: () => void;
}

export const MissionsModal: React.FC<MissionsModalProps> = ({
  isOpen,
  loginUser,
  sessionProgress,
  pendingReceivedCheers,
  pendingSentCheers,
  isBusy,
  styles,
  primaryStyle,
  onClaimMission,
  onClaimCheer,
  onCancelCheer,
  onStartChallengeTweet,
  onStartChallengeBlog,
  onFilterChallengeTag,
  onClose,
}) => {
  if (!isOpen || !loginUser) return null;
  const challenge = getCurrentWeeklyChallenge();

  const isCompletedToday = (key: MissionDefinition['key']) => {
    if (key === 'tweet_daily') return sessionProgress.tweeted;
    if (key === 'blog_daily') return sessionProgress.blogged;
    return sessionProgress.reacted;
  };

  return (
    <div
      className="fixed inset-0 z-[10500] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />
        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div>
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Icon name="Trophy" size={16} className="text-amber-500" />
              お題チャレンジ & コインミッション
            </h3>
            <p className={`text-[11px] ${styles.textMuted} mt-0.5 tabular-nums`}>
              所持コイン: {(loginUser?.coins || 0).toLocaleString()}コイン
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {(pendingReceivedCheers.length > 0 || pendingSentCheers.length > 0) && (
            <div className="space-y-2.5">
              <div className="text-xs font-black flex items-center gap-1.5 text-amber-500">
                <Icon name="Coins" size={14} /> 公開エールの受取・管理 ({pendingReceivedCheers.length + pendingSentCheers.length}件)
              </div>
              {pendingReceivedCheers.map((c) => (
                <div
                  key={c.id}
                  className={`${styles.bgCardInner} border border-amber-500/40 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs`}
                >
                  <div className="min-w-0">
                    <div className="font-black tabular-nums">
                      @{c.fromUser} から {c.amount}コイン
                    </div>
                    {c.message && <p className={`text-[11px] ${styles.textMuted} truncate mt-0.5`}>{c.message}</p>}
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onClaimCheer(c)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black border-0 cursor-pointer shrink-0"
                  >
                    受け取る
                  </button>
                </div>
              ))}
              {pendingSentCheers.map((c) => (
                <div
                  key={c.id}
                  className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-3 flex items-center justify-between gap-3 text-xs`}
                >
                  <div className="min-w-0">
                    <div className="font-bold tabular-nums">
                      @{c.toUser} 宛 {c.amount}コイン（相手受取待ち）
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onCancelCheer(c)}
                    className="min-h-[36px] px-3 rounded-xl bg-rose-500/15 text-rose-500 text-[11px] font-black border-0 cursor-pointer shrink-0"
                  >
                    取消返金
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-4 space-y-3`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-black text-purple-600 dark:text-purple-400">
                  {challenge.icon} 今週の公開お題 · #{challenge.tag}
                </div>
                <h4 className="font-black text-sm mt-1">{challenge.title}</h4>
                <p className={`text-xs ${styles.textMuted} mt-1 leading-relaxed`}>{challenge.hint}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartChallengeTweet(challenge.tag);
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer"
                style={primaryStyle}
              >
                お題でつぶやく
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartChallengeBlog(challenge.tag);
                }}
                className={`min-h-[40px] px-3.5 rounded-xl border ${styles.borderMain} ${styles.bgCard} text-xs font-black cursor-pointer hover:border-purple-500`}
              >
                お題でブログを書く
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onFilterChallengeTag(challenge.tag);
                }}
                className={`min-h-[40px] px-3 rounded-xl border ${styles.borderMain} bg-transparent text-xs font-bold cursor-pointer`}
              >
                みんなの投稿を見る
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-black flex items-center justify-between">
              <span>デイリー交流ミッション（20時間ごとに達成可能）</span>
            </div>
            {MISSION_DEFINITIONS.map((m) => {
              const remainingMs = getMissionCooldownRemainingMs(loginUser, m.timestampField);
              const onCooldown = remainingMs > 0;
              const done = isCompletedToday(m.key);
              return (
                <div
                  key={m.key}
                  className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-3.5 flex items-center justify-between gap-3`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center shrink-0">
                      <Icon name={m.icon} size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-black text-xs">{m.title}</div>
                      <p className={`text-[11px] ${styles.textMuted} mt-0.5`}>{m.description}</p>
                      <div className="text-[11px] font-black text-amber-500 mt-1 tabular-nums">
                        報酬: +{m.reward}コイン
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {onCooldown ? (
                      <span className={`text-[11px] font-bold ${styles.textMuted} tabular-nums`}>
                        {formatRemainingDuration(remainingMs)}
                      </span>
                    ) : done ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onClaimMission(m)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black border-0 cursor-pointer tabular-nums"
                      >
                        +{m.reward} 受取
                      </button>
                    ) : (
                      <span className={`text-[11px] font-bold ${styles.textMuted}`}>未達成</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export interface FrameCreatorModalProps {
  isOpen: boolean;
  loginUser: any;
  theme: string;
  isBusy: boolean;
  styles: any;
  primaryStyle?: React.CSSProperties;
  dbUsers?: Record<string, any>;
  allFriends?: any[];
  onCreateFrame: (frame: Omit<ShopFrameItem, 'id' | 'time' | 'salesCount'>) => Promise<void> | void;
  onClose: () => void;
}

export const FrameCreatorModal: React.FC<FrameCreatorModalProps> = ({
  isOpen,
  loginUser,
  theme,
  isBusy,
  styles,
  primaryStyle,
  dbUsers = {},
  allFriends = [],
  onCreateFrame,
  onClose,
}) => {
  const { t } = useI18n();
  const collaborativeShopBetaEnabled = isBetaFeatureEnabled('collaborative_shop');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🎨');
  const [price, setPrice] = useState(50);
  const [badgeLabel, setBadgeLabel] = useState('Custom');
  const [presetIdx, setPresetIdx] = useState(0);
  const [patternId, setPatternId] = useState<string>('double');
  const [coCreators, setCoCreators] = useState<string[]>([]);
  const [coSearch, setCoSearch] = useState('');

  const friendIds = useMemo(() => {
    const myId = loginUser?.id;
    if (!myId) return [];
    const set = new Set<string>(Array.isArray(dbUsers?.[myId]?.friends) ? dbUsers[myId].friends : []);
    (allFriends || []).forEach((f: any) => {
      if (f?.user === myId && f?.friend) set.add(f.friend);
      if (f?.friend === myId && f?.user) set.add(f.user);
    });
    return Array.from(set).filter((id) => id && id !== myId && Boolean(dbUsers?.[id]));
  }, [dbUsers, allFriends, loginUser?.id]);

  const coCandidates = useMemo(() => {
    const q = coSearch.trim().toLowerCase();
    const pool = Object.values(dbUsers || {})
      .filter((u: any) => u?.id && u.id !== loginUser?.id && !coCreators.includes(u.id))
      .map((u: any) => ({ id: String(u.id), name: String(u.name || '') }));
    if (q) {
      return pool.filter((u) => u.id.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)).slice(0, 6);
    }
    return friendIds
      .filter((id) => !coCreators.includes(id))
      .slice(0, 6)
      .map((id) => ({ id, name: String(dbUsers?.[id]?.name || '') }));
  }, [dbUsers, loginUser?.id, coSearch, coCreators, friendIds]);

  if (!isOpen) return null;
  const preset = FRAME_ACCENT_PRESETS[presetIdx] || FRAME_ACCENT_PRESETS[0];

  return (
    <div
      className="fixed inset-0 z-[10500] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />
        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2`}>
          <h3 className="font-black text-sm flex items-center gap-1.5">
            <Icon name="Layout" size={16} className="text-purple-500" />
            カードフレームを出品する（超軽量CSS）
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <div className="grid grid-cols-4 gap-2">
            <div className="col-span-1">
              <label className={`block text-[11px] font-bold ${styles.textMuted} mb-1`}>アイコン</label>
              <input
                value={icon}
                onChange={(e) => setIcon(e.target.value.slice(0, 8))}
                className={`w-full px-3 py-2.5 rounded-xl text-center text-base border outline-none ${styles.bgInput}`}
              />
            </div>
            <div className="col-span-3">
              <label className={`block text-[11px] font-bold ${styles.textMuted} mb-1`}>フレーム名</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 48))}
                placeholder="例: ネオンノート枠"
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-purple-500`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={`block text-[11px] font-bold ${styles.textMuted} mb-1`}>価格（コイン）</label>
              <input
                type="number"
                min={0}
                max={1000}
                value={price}
                onChange={(e) => setPrice(Math.max(0, Math.min(1000, parseInt(e.target.value, 10) || 0)))}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold border outline-none tabular-nums ${styles.bgInput}`}
              />
            </div>
            <div>
              <label className={`block text-[11px] font-bold ${styles.textMuted} mb-1`}>ラベル表記</label>
              <input
                value={badgeLabel}
                onChange={(e) => setBadgeLabel(e.target.value.slice(0, 16))}
                placeholder="Custom"
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput}`}
              />
            </div>
          </div>

          <div>
            <label className={`block text-[11px] font-bold ${styles.textMuted} mb-1.5`}>カラーテーマ</label>
            <div className="flex flex-wrap gap-2">
              {FRAME_ACCENT_PRESETS.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPresetIdx(idx)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                    presetIdx === idx ? 'border-purple-500 bg-purple-500/10' : `${styles.bgCardInner} ${styles.borderMain}`
                  }`}
                >
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.accent }} />
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className={`block text-[11px] font-bold ${styles.textMuted} mb-1.5`}>装飾パターン</label>
            <div className="flex flex-wrap gap-1.5">
              {FRAME_PATTERN_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPatternId(opt.id)}
                  className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                    patternId === opt.id ? 'border-purple-500 bg-purple-500/15 text-purple-600 dark:text-purple-300' : `${styles.bgCardInner} ${styles.borderMain}`
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {collaborativeShopBetaEnabled && Object.keys(dbUsers).length > 0 && (
            <div className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-3 space-y-2`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-indigo-600 dark:text-indigo-300 flex items-center gap-1.5">
                  <Icon name="Users" size={13} />
                  {t('shop.collabCoCreatorsLabel')}
                </span>
                <span className={`text-[10px] font-bold ${styles.textMuted}`}>
                  {coCreators.length}/{MAX_SHOP_COCREATORS}
                </span>
              </div>
              <p className={`text-[10px] ${styles.textMuted}`}>{t('shop.collabHint', { max: MAX_SHOP_COCREATORS })}</p>
              {coCreators.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {coCreators.map((cid) => (
                    <span
                      key={cid}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[11px] font-bold"
                    >
                      @{cid}
                      <button
                        type="button"
                        onClick={() => setCoCreators((prev) => prev.filter((id) => id !== cid))}
                        className="bg-transparent border-0 p-0 cursor-pointer text-current hover:text-rose-500"
                        aria-label={t('shop.collabRemove')}
                      >
                        <Icon name="X" size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {coCreators.length < MAX_SHOP_COCREATORS && (
                <>
                  <input
                    value={coSearch}
                    onChange={(e) => setCoSearch(e.target.value)}
                    placeholder={t('shop.collabSearchPlaceholder')}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-indigo-500`}
                  />
                  {coCandidates.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {coCandidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => {
                            setCoCreators((prev) => normalizeShopCoCreators([...prev, cand.id], loginUser?.id));
                            setCoSearch('');
                          }}
                          className={`px-2 py-1 rounded-lg border ${styles.borderMain} ${styles.bgCard} hover:border-indigo-500 text-[11px] font-bold cursor-pointer`}
                        >
                          + @{cand.id}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className={`text-[10px] ${styles.textMuted}`}>{t('shop.collabNoCandidates')}</p>
                  )}
                </>
              )}
            </div>
          )}

          {(() => {
            const previewFrame: ShopFrameItem = {
              id: 'preview_custom_frame',
              name: name.trim() || 'プレビュータイトル',
              icon: icon || '🎨',
              price,
              frameConfig: {
                accent: preset.accent,
                bgLight: preset.bgLight,
                bgDark: preset.bgDark,
                borderLight: preset.borderLight,
                borderDark: preset.borderDark,
                badgeLabel: badgeLabel.trim() || 'Custom',
                pattern: patternId,
              },
            };
            return (
              <div
                className="relative overflow-hidden p-4 rounded-2xl border space-y-1"
                style={getCardFrameInlineStyle(previewFrame.id, [previewFrame], theme)}
              >
                <CardFrameDecor frame={previewFrame} theme={theme} />
                <div className="relative z-10 text-xs font-black" style={{ color: preset.accent }}>
                  {previewFrame.icon} {previewFrame.name} · {previewFrame.frameConfig.badgeLabel}
                </div>
                <p className="relative z-10 text-xs leading-relaxed">
                  画像を使わないため省通信モードでも一瞬で表示されます。
                </p>
              </div>
            );
          })()}

          <button
            type="button"
            disabled={isBusy || !name.trim() || !loginUser?.id}
            onClick={async () => {
              const normalizedCo = collaborativeShopBetaEnabled ? normalizeShopCoCreators(coCreators, loginUser.id) : [];
              await onCreateFrame({
                name: name.trim(),
                icon: icon.trim() || '🎨',
                price,
                creator: loginUser.id,
                ...(normalizedCo.length > 0 ? { coCreators: normalizedCo } : {}),
                frameConfig: {
                  accent: preset.accent,
                  bgLight: preset.bgLight,
                  bgDark: preset.bgDark,
                  borderLight: preset.borderLight,
                  borderDark: preset.borderDark,
                  badgeLabel: badgeLabel.trim() || 'Creator',
                  pattern: patternId,
                },
              });
              setName('');
              setCoCreators([]);
              setCoSearch('');
              onClose();
            }}
            className="w-full min-h-[46px] rounded-2xl bg-purple-600 hover:bg-purple-700 disabled:opacity-45 text-white text-xs font-black border-0 cursor-pointer"
            style={primaryStyle}
          >
            {isBusy ? '出品中...' : 'ショップに出品する（画像0KB）'}
          </button>
        </div>
      </div>
    </div>
  );
};
