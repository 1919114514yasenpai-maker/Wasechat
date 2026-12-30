import React, { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../common/Icon';
import OfficialBadge, { isOfficialUserVerified } from '../common/OfficialBadge';
import {
  TimelineLockBadge,
  canViewTweet,
  getEffectiveTweetVisibility,
} from '../../lib/social/timelinePrivacyHelpers';
import { sanitizeImageSrc } from '../../lib/security/quantumCrypto';
import {
  getCardFrameInlineStyle,
  getReactionEntries,
  resolveCardFrame,
  resolveStickerReactionDisplay,
  type ShopFrameItem,
} from '../../lib/social/creatorEconomy';
import CardFrameDecor from './CardFrameDecor';

import { isUserBlocked, type BlockedUsersMap } from '../../lib/social/blockHelpers';
import { formatSpoilerPreview, parseSpoilerImageText } from '../../lib/chat/spoiler';
import { useI18n } from '../../lib/i18n/useI18n';

export interface ReelsViewProps {
  tweets: any[];
  deletedDocIds: string[];
  loginUser: any;
  dbUsers: Record<string, any>;
  lowDataMode: boolean;
  revealedImageIds: Record<string, boolean>;
  setRevealedImageIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setSelectedReelTweet: (t: any) => void;
  onOpenImagePost: () => void;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string, clickable?: boolean) => React.ReactNode;
  estimateDataUrlKb: (src?: string | null) => number | null;
  getCustomInlineStyle: (type: 'bg' | 'card' | 'primary' | 'primaryBorder') => React.CSSProperties;
  shopFrames?: ShopFrameItem[];
  shopStickerPacks?: any[];
  theme?: string;
  blockedUsers?: BlockedUsersMap;
}

const ReelsView: React.FC<ReelsViewProps> = ({
  tweets,
  deletedDocIds,
  loginUser,
  dbUsers,
  lowDataMode,
  revealedImageIds,
  setRevealedImageIds,
  setSelectedReelTweet,
  onOpenImagePost,
  renderAvatarBox,
  estimateDataUrlKb,
  getCustomInlineStyle,
  shopFrames = [],
  shopStickerPacks = [],
  theme = 'dark',
  blockedUsers,
}) => {
  const { t: tr } = useI18n();
  const [filterMode, setFilterMode] = useState<'all' | 'following'>('all');
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const followingSet = useMemo(() => {
    const raw = dbUsers?.[loginUser?.id || '']?.following;
    return new Set<string>(Array.isArray(raw) ? raw : []);
  }, [dbUsers, loginUser?.id]);

  const visibleReels = useMemo(() => {
    const deletedSet = new Set(deletedDocIds);
    return tweets.filter((t) => {
      if (!t?.img || deletedSet.has(t.id)) return false;
      if (!t.isAnonymous && isUserBlocked(blockedUsers, t.u, loginUser?.id)) return false;
      if (!canViewTweet(t, loginUser?.id, dbUsers)) return false;
      if (filterMode === 'following') {
        return !t.isAnonymous && (t.u === loginUser?.id || followingSet.has(t.u));
      }
      return true;
    });
  }, [tweets, deletedDocIds, loginUser?.id, dbUsers, filterMode, followingSet, blockedUsers]);

  useEffect(() => {
    setActiveSlideIdx(0);
    const root = containerRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const rawIdx = (entry.target as HTMLElement).dataset.reelIdx;
            if (rawIdx !== undefined) {
              const parsed = parseInt(rawIdx, 10);
              if (!Number.isNaN(parsed)) setActiveSlideIdx(parsed);
            }
          }
        }
      },
      { root, threshold: 0.55 }
    );
    const slides = root.querySelectorAll('[data-reel-idx]');
    slides.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [visibleReels.length, filterMode]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn p-4 md:p-6 pb-0 md:pb-0 w-full relative min-h-0">
      <div className="max-w-6xl mx-auto w-full flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className="flex items-center justify-between mb-4 shrink-0 flex-wrap gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="text-base font-black flex items-center gap-2 text-purple-650 dark:text-purple-400">
              <Icon name="Image" size={20} /> 画像リール
            </h3>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/5 text-[11px] font-black">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`min-h-[34px] px-3 rounded-lg border-0 cursor-pointer transition ${
                  filterMode === 'all' ? 'bg-purple-600 text-white' : 'bg-transparent text-slate-500 dark:text-slate-300'
                }`}
                style={filterMode === 'all' ? getCustomInlineStyle('primary') : undefined}
              >
                すべて
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('following')}
                className={`min-h-[34px] px-3 rounded-lg border-0 cursor-pointer transition ${
                  filterMode === 'following' ? 'bg-purple-600 text-white' : 'bg-transparent text-slate-500 dark:text-slate-300'
                }`}
                style={filterMode === 'following' ? getCustomInlineStyle('primary') : undefined}
              >
                フォロー中
              </button>
            </div>
          </div>
          <button
            onClick={onOpenImagePost}
            className="min-h-[40px] py-2 px-4 bg-[#7c3aed] text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow select-none hover:bg-purple-700 cursor-pointer border-0"
            style={getCustomInlineStyle('primary')}
          >
            <Icon name="Camera" size={14} /> 画像を投稿する
          </button>
        </div>

        <div className="flex-1 relative min-h-0 w-full">
          {visibleReels.length === 0 ? (
            <div className="text-center py-24 text-slate-400 text-xs italic space-y-2">
              <div className="text-4xl text-slate-500 font-normal">📸</div>
              <p>{filterMode === 'following' ? 'フォロー中の画像投稿はまだありません。' : 'まだ画像リールへの投稿がありません。'}</p>
              <button
                onClick={onOpenImagePost}
                className="mt-3 text-purple-500 hover:underline text-xs font-black bg-transparent border-0 cursor-pointer"
              >
                最初の写真をアップロード
              </button>
            </div>
          ) : (
            <div ref={containerRef} className="snap-container pb-4 space-y-6">
              {visibleReels.map((t, idx) => {
                const reelKey = `reel_${t.id}`;
                const spoilerKey = `reel_spoiler_${t.id}`;
                const { isSpoilerImage, bodyText: reelBodyText } = parseSpoilerImageText(t.t);
                const maskedReelCaption = formatSpoilerPreview(reelBodyText, tr('spoiler.previewLabel'));
                const isInWindow = Math.abs(idx - activeSlideIdx) <= 2;
                const isReelRevealed = !lowDataMode || !!revealedImageIds[reelKey];
                const isSpoilerRevealed = !isSpoilerImage || !!revealedImageIds[spoilerKey];
                const safeReelImg = isInWindow ? sanitizeImageSrc(t.img) : null;
                const reelKb = isInWindow ? estimateDataUrlKb(safeReelImg) : null;
                const reelFrame = resolveCardFrame(t.frameId, shopFrames);
                const frameStyle = reelFrame ? getCardFrameInlineStyle(reelFrame.id, shopFrames, theme) : undefined;
                const reactions = getReactionEntries(t.stickerReactions).slice(0, 3);
                const likeCount = t.likes ? Object.keys(t.likes).length : 0;
                const cheerTotal = Number(t.cheerTotal || 0);

                return (
                  <div
                    key={t.id}
                    data-reel-idx={idx}
                    onClick={() => {
                      if (!isReelRevealed) {
                        setRevealedImageIds((prev) => ({ ...prev, [reelKey]: true }));
                      } else if (!isSpoilerRevealed) {
                        setRevealedImageIds((prev) => ({ ...prev, [spoilerKey]: true }));
                      } else {
                        setSelectedReelTweet(t);
                      }
                    }}
                    className="snap-item relative w-full h-[70dvh] max-h-[800px] min-h-[400px] max-w-lg mx-auto bg-black rounded-3xl overflow-hidden cursor-pointer shadow-lg group hover:ring-2 hover:ring-purple-500 transition-all flex flex-col justify-end border border-white/10"
                    style={
                      frameStyle
                        ? {
                            ...(frameStyle.borderColor ? { borderColor: frameStyle.borderColor, borderWidth: '2px' } : {}),
                            ...(frameStyle.boxShadow ? { boxShadow: frameStyle.boxShadow } : {}),
                          }
                        : undefined
                    }
                  >
                    {reelFrame && (
                      <div className="pointer-events-none absolute inset-0 z-20 rounded-[inherit]">
                        <CardFrameDecor frame={reelFrame} theme="dark" showWatermark={false} />
                      </div>
                    )}
                    {isInWindow && safeReelImg ? (
                      isReelRevealed ? (
                        <>
                          <img
                            src={safeReelImg}
                            loading="lazy"
                            decoding="async"
                            className={`absolute inset-0 w-full h-full object-contain md:object-cover transition duration-500 ${
                              !isSpoilerRevealed ? 'blur-2xl scale-105 brightness-75' : 'group-hover:scale-[1.02]'
                            }`}
                            referrerPolicy="no-referrer"
                            alt={maskedReelCaption || '画像リール'}
                          />
                          {!isSpoilerRevealed && (
                            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-slate-950/35 text-white p-4 text-center select-none pointer-events-none">
                              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/75 border border-white/25 text-xs font-black shadow-lg">
                                <Icon name="EyeOff" size={14} />
                                <span>{tr('spoiler.imageBadge')}</span>
                              </span>
                              <span className="text-[11px] font-bold text-white/90 drop-shadow">
                                {tr('spoiler.tapToRevealImage')}
                              </span>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/95 text-slate-200 px-6 text-center">
                          <div className="p-3 rounded-2xl bg-purple-500/20 text-purple-300">
                            <Icon name="Image" size={28} />
                          </div>
                          <span className="text-xs font-black">
                            {`タップして画像を表示（通信節約中${reelKb ? `・約${reelKb}KB` : ''}）`}
                          </span>
                        </div>
                      )
                    ) : (
                      <div className="absolute inset-0 bg-slate-950/90 flex items-center justify-center text-slate-600">
                        <Icon name="Image" size={28} />
                      </div>
                    )}

                    <div className="absolute inset-x-0 bottom-0 top-1/2 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />

                    <div className="relative z-10 p-5 w-full flex flex-col gap-2 pointer-events-none">
                      <div className="flex items-center gap-2">
                        {renderAvatarBox(t.u, !!t.isAnonymous, 'w-10 h-10 text-xs ring-2 ring-white/20')}
                        <div className="leading-tight text-white shadow-black drop-shadow-md">
                          <div className="font-extrabold text-sm truncate flex items-center gap-1">
                            <span>@{t.isAnonymous ? '匿名' : t.u}</span>
                            {!t.isAnonymous && dbUsers?.[t.u]?.isOfficial && (
                              <OfficialBadge verified={isOfficialUserVerified(dbUsers[t.u])} size={14} />
                            )}
                            {!t.isAnonymous && getEffectiveTweetVisibility(t, dbUsers) !== 'public' && (
                              <TimelineLockBadge visibility={getEffectiveTweetVisibility(t, dbUsers)} size={11} />
                            )}
                          </div>
                          <div className="text-[10px] font-mono opacity-80">
                            {new Date(t.time).toLocaleString('ja-JP')}
                          </div>
                        </div>
                      </div>
                      <p className="text-white text-sm font-bold truncate drop-shadow-md">{maskedReelCaption || '画像のみ'}</p>
                      {(likeCount > 0 || cheerTotal > 0 || reactions.length > 0) && (
                        <div className="flex items-center gap-3 text-[11px] font-bold text-white/85 tabular-nums">
                          {likeCount > 0 && (
                            <span className="flex items-center gap-1">
                              <Icon name="Heart" size={12} className="text-pink-400 fill-current" />
                              {likeCount}
                            </span>
                          )}
                          {cheerTotal > 0 && (
                            <span className="flex items-center gap-1 text-amber-300">
                              <Icon name="Coins" size={12} />
                              {cheerTotal.toLocaleString()}
                            </span>
                          )}
                          {reactions.map((r) => {
                            const disp = resolveStickerReactionDisplay(r.key, shopStickerPacks);
                            return (
                              <span key={r.key} className="flex items-center gap-0.5">
                                {disp.imageUrl ? (
                                  <img src={disp.imageUrl} alt="" className="w-4 h-4 object-contain" />
                                ) : (
                                  <span>{disp.textLabel}</span>
                                )}
                                <span>{r.count}</span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ReelsView;
