import React from 'react';
import Icon from '../common/Icon';
import OfficialBadge, { isOfficialUserVerified } from '../common/OfficialBadge';
import {
  TimelineLockBadge,
  canViewTweet,
  getEffectiveTweetVisibility,
} from '../../lib/social/timelinePrivacyHelpers';
import { sanitizeImageSrc } from '../../lib/security/quantumCrypto';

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
}) => {
  const visibleReels = tweets.filter(
    (t) => t.img && !deletedDocIds.includes(t.id) && canViewTweet(t, loginUser?.id, dbUsers)
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn p-4 md:p-6 pb-0 md:pb-0 w-full relative min-h-0">
      <div className="max-w-6xl mx-auto w-full flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className="flex items-center justify-between mb-5 shrink-0 flex-wrap gap-3">
          <div>
            <h3 className="text-base font-black flex items-center gap-2 text-purple-650 dark:text-purple-400">
              <Icon name="Tv" size={20} /> 画像リール
            </h3>
          </div>
          <button
            onClick={onOpenImagePost}
            className="py-2 px-4 bg-[#7c3aed] text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow select-none hover:bg-purple-700 cursor-pointer border-0"
            style={getCustomInlineStyle('primary')}
          >
            <Icon name="Camera" size={14} /> 画像を投稿する
          </button>
        </div>

        <div className="flex-1 relative min-h-0 w-full">
          {visibleReels.length === 0 ? (
            <div className="text-center py-24 text-slate-400 text-xs italic space-y-2">
              <div className="text-4xl text-slate-500 font-normal">📸</div>
              <p>まだ画像リールへの投稿がありません。</p>
              <button
                onClick={onOpenImagePost}
                className="mt-3 text-purple-500 hover:underline text-xs font-black bg-transparent border-0 cursor-pointer"
              >
                最初の写真をアップロード
              </button>
            </div>
          ) : (
            <div className="snap-container pb-4 space-y-6">
              {visibleReels.map((t) => {
                const reelKey = `reel_${t.id}`;
                const isReelRevealed = !lowDataMode || !!revealedImageIds[reelKey];
                const safeReelImg = sanitizeImageSrc(t.img);
                const reelKb = estimateDataUrlKb(safeReelImg);
                return (
                  <div
                    key={t.id}
                    onClick={() => {
                      if (!isReelRevealed) {
                        setRevealedImageIds((prev) => ({ ...prev, [reelKey]: true }));
                      } else {
                        setSelectedReelTweet(t);
                      }
                    }}
                    className="snap-item relative w-full h-[70dvh] max-h-[800px] min-h-[400px] max-w-lg mx-auto bg-black rounded-3xl overflow-hidden cursor-pointer shadow-lg group hover:ring-2 hover:ring-purple-500 transition-all flex flex-col justify-end"
                  >
                    {safeReelImg &&
                      (isReelRevealed ? (
                        <img
                          src={safeReelImg}
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 w-full h-full object-contain md:object-cover group-hover:scale-[1.02] transition duration-500"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/95 text-slate-200 px-6 text-center">
                          <div className="p-3 rounded-2xl bg-purple-500/20 text-purple-300">
                            <Icon name="Image" size={28} />
                          </div>
                          <span className="text-xs font-black">
                            タップして画像を表示（通信節約中{reelKb ? `・約${reelKb}KB` : ''}）
                          </span>
                        </div>
                      ))}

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
                      <p className="text-white text-sm font-bold truncate drop-shadow-md">{t.t || '画像のみ'}</p>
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
