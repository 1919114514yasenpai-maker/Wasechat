import React, { Suspense } from 'react';
import Icon from '../../common/Icon';
import PolicyWarningBanner from '../../common/PolicyWarningBanner';
import {
  TimelineLockBadge,
  TIMELINE_VISIBILITY_OPTIONS,
  type TimelineVisibility,
} from '../../../lib/social/timelinePrivacyHelpers';
import {
  DEFAULT_CARD_FRAMES,
  getCurrentWeeklyChallenge,
  isFrameUnlocked,
  type ShopFrameItem,
} from '../../../lib/social/creatorEconomy';
import {
  formatDateTimeLocalInput,
  getScheduleQuickPresets,
  parseDateTimeLocalInput,
} from '../../../lib/social/draftsAndSchedule';
import {
  getActiveMentionQuery,
  insertMentionToken,
  type MentionCandidate,
} from '../../../lib/chat/mentionHelpers';
import { lazyWithRetry } from '../../../lib/network/lazyWithRetry';
import { useI18n } from '../../../lib/i18n/useI18n';
import { wrapSelectionWithSpoiler } from '../../../lib/chat/spoiler';

const MentionSuggestOverlay = lazyWithRetry(() =>
  import('../../chat/modals/MentionsInboxModals').then((m) => ({ default: m.MentionSuggestOverlay }))
);

export interface TweetComposerModalProps {
  theme: string;
  styles: any;
  getCustomInlineStyle: (type: string) => React.CSSProperties;
  loginUser: any;
  isPending: boolean;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  onClose: () => void;
  tweetTextAreaRef: React.RefObject<HTMLTextAreaElement | null>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  tweetInput: string;
  setTweetInput: (v: string) => void;
  mentionContext: { target: string; query: string; caret: number } | null;
  setMentionContext: React.Dispatch<React.SetStateAction<{ target: string; query: string; caret: number } | null>>;
  mentionCandidates: MentionCandidate[];
  tweetHashtags: string[];
  tweetHashtagInput: string;
  handleHashtagInputChange: (val: string) => void;
  handleHashtagKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  handleAddHashtag: (tagStr: string) => void;
  handleRemoveHashtag: (indexToRemove: number) => void;
  mediaUploadStatus: string;
  selectedImage: string | null;
  setSelectedImage: (v: string | null) => void;
  tweetImageSpoiler?: boolean;
  setTweetImageSpoiler?: (v: boolean) => void;
  handleMediaFileSelect: (file: File | undefined | null, target: 'chat' | 'timeline') => void;
  isAnonymousPost: boolean;
  setIsAnonymousPost: (v: boolean) => void;
  tweetPostVisibility: TimelineVisibility;
  setTweetPostVisibility: (v: TimelineVisibility) => void;
  onOpenTweetPrivacy: () => void;
  tweetChallengeTag: string | null;
  setTweetChallengeTag: (v: string | null) => void;
  setTweetHashtags: React.Dispatch<React.SetStateAction<string[]>>;
  shopFrames: ShopFrameItem[];
  activeTweetFrameId: string | null;
  handleApplyFrame: (scope: 'tweet' | 'blog', frameId: string | null) => void;
  isTweetScheduleOpen: boolean;
  setIsTweetScheduleOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tweetScheduleInput: string;
  setTweetScheduleInput: (v: string) => void;
  handleScheduleTweet: (scheduledAt: number) => void;
  handlePostTweet: () => void;
  isTweetStickerMenuOpen: boolean;
  setIsTweetStickerMenuOpen: (v: boolean) => void;
  shopStickerPacks: any[];
  activeStickerTab: string;
  setActiveStickerTab: (id: string) => void;
  handlePostTweetSticker: (item: string) => void;
}

export const TweetComposerModal: React.FC<TweetComposerModalProps> = ({
  theme,
  styles,
  getCustomInlineStyle,
  loginUser,
  isPending,
  renderAvatarBox,
  onClose,
  tweetTextAreaRef,
  fileInputRef,
  tweetInput,
  setTweetInput,
  mentionContext,
  setMentionContext,
  mentionCandidates,
  tweetHashtags,
  tweetHashtagInput,
  handleHashtagInputChange,
  handleHashtagKeyDown,
  handleAddHashtag,
  handleRemoveHashtag,
  mediaUploadStatus,
  selectedImage,
  setSelectedImage,
  tweetImageSpoiler = false,
  setTweetImageSpoiler,
  handleMediaFileSelect,
  isAnonymousPost,
  setIsAnonymousPost,
  tweetPostVisibility,
  setTweetPostVisibility,
  onOpenTweetPrivacy,
  tweetChallengeTag,
  setTweetChallengeTag,
  setTweetHashtags,
  shopFrames,
  activeTweetFrameId,
  handleApplyFrame,
  isTweetScheduleOpen,
  setIsTweetScheduleOpen,
  tweetScheduleInput,
  setTweetScheduleInput,
  handleScheduleTweet,
  handlePostTweet,
  isTweetStickerMenuOpen,
  setIsTweetStickerMenuOpen,
  shopStickerPacks,
  activeStickerTab,
  setActiveStickerTab,
  handlePostTweetSticker,
}) => {
  const { t } = useI18n();
  const weeklyChallenge = getCurrentWeeklyChallenge();
  const unlockedFramesMap = new Map<string, ShopFrameItem>();
  [...DEFAULT_CARD_FRAMES, ...shopFrames].forEach((f) => {
    if (f?.id && isFrameUnlocked(loginUser, f.id, f.price)) unlockedFramesMap.set(f.id, f);
  });
  const unlockedFrames = Array.from(unlockedFramesMap.values());

  const parsedTweetSched = isTweetScheduleOpen ? parseDateTimeLocalInput(tweetScheduleInput) : null;
  const isTweetSchedValid = Boolean(parsedTweetSched && parsedTweetSched > Date.now() + 15000);
  const presets = isTweetScheduleOpen ? getScheduleQuickPresets() : [];

  return (
    <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-[220] p-4 pb-12 animate-fadeIn text-slate-800 dark:text-white">
      <div className={`relative w-full max-w-2xl ${styles.bgCard} border ${styles.borderMain} rounded-3xl shadow-2xl p-6 transition-all`} style={getCustomInlineStyle('card')}>
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-red-500"><Icon name="X" size={18} /></button>
        <div className="flex gap-4 items-start mt-2">
          <div className="shrink-0">{renderAvatarBox(loginUser.id, false, "w-12 h-12 text-sm")}</div>
          <div className="flex-1 relative">
            <textarea
              ref={tweetTextAreaRef}
              value={tweetInput}
              onChange={(e) => {
                const val = e.target.value;
                const caret = e.target.selectionStart;
                setTweetInput(val);
                const active = getActiveMentionQuery(val, caret);
                setMentionContext(active ? { target: 'tweet', query: active.query, caret } : null);
              }}
              onClick={(e) => {
                const el = e.currentTarget;
                const active = getActiveMentionQuery(el.value, el.selectionStart);
                setMentionContext(active ? { target: 'tweet', query: active.query, caret: el.selectionStart } : null);
              }}
              onBlur={() => {
                setTimeout(() => {
                  setMentionContext((cur) => (cur?.target === 'tweet' ? null : cur));
                }, 150);
              }}
              placeholder="今なにしてる？ (140文字以内・@ID でメンション)"
              className="w-full text-sm md:text-base text-slate-800 dark:text-slate-100 bg-transparent placeholder-slate-500 outline-none resize-none min-h-[90px] border-0 pt-1"
              maxLength={140}
            />
            {mentionContext?.target === 'tweet' && (
              <Suspense fallback={null}>
                <MentionSuggestOverlay
                  query={mentionContext.query}
                  candidates={mentionCandidates}
                  placement="bottom"
                  renderAvatar={(uid, sizeClass) => renderAvatarBox(uid, false, sizeClass)}
                  styles={styles}
                  onSelect={(selectedUid) => {
                    const { nextText, nextCaret } = insertMentionToken(tweetInput, selectedUid, mentionContext.caret);
                    setTweetInput(nextText.slice(0, 140));
                    setMentionContext(null);
                    requestAnimationFrame(() => {
                      const el = tweetTextAreaRef.current;
                      if (el) {
                        el.focus();
                        const clamped = Math.min(nextCaret, 140);
                        el.setSelectionRange(clamped, clamped);
                      }
                    });
                  }}
                />
              </Suspense>
            )}
            <div className="flex flex-col gap-2 mt-2 border-t border-purple-500/20 pt-2">
              {tweetHashtags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-1">
                  {tweetHashtags.map((tag, idx) => (
                    <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-300 rounded-full text-[10px] md:text-xs font-semibold transition border border-purple-500/20">
                      #{tag}
                      <button type="button" onClick={() => handleRemoveHashtag(idx)} className="text-purple-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-0 shrink-0 select-none flex items-center justify-center">
                        <Icon name="X" size={10} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2">
                <Icon name="Hash" size={14} className="text-purple-500 shrink-0" />
                <input
                  value={tweetHashtagInput}
                  onChange={(e) => handleHashtagInputChange(e.target.value)}
                  onKeyDown={handleHashtagKeyDown}
                  onBlur={() => {
                    if (tweetHashtagInput.trim()) {
                      handleAddHashtag(tweetHashtagInput);
                    }
                  }}
                  placeholder="カンマ、スペース、エンターで区切ってタグを追加 (例: wase, updates)"
                  className="flex-1 bg-transparent border-0 outline-none text-xs text-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        </div>
        <PolicyWarningBanner
          text={tweetInput}
          options={{ context: 'tweet' }}
          compact
          className="mt-2 ml-0 sm:ml-16"
        />
        {mediaUploadStatus && (
          <div className="ml-16 mb-3 mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-300 text-xs font-black">
            <Icon name="Loader2" size={14} className="animate-spin" />
            <span>{mediaUploadStatus}</span>
          </div>
        )}
        {selectedImage && !mediaUploadStatus && (
          <div className="ml-16 mb-4 mt-2 inline-flex items-center gap-2.5 p-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-black/5 dark:bg-white/5">
            <div className="relative overflow-hidden rounded-xl">
              <img
                src={selectedImage}
                className={`max-h-28 rounded-xl transition duration-200 ${
                  tweetImageSpoiler ? 'blur-md brightness-75 scale-105' : ''
                }`}
              />
            </div>
            <div className="flex flex-col gap-1.5 pr-1">
              {setTweetImageSpoiler && (
                <button
                  type="button"
                  onClick={() => setTweetImageSpoiler(!tweetImageSpoiler)}
                  aria-pressed={tweetImageSpoiler}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer flex items-center gap-1 transition ${
                    tweetImageSpoiler
                      ? 'bg-purple-600 border-purple-500 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-200 hover:border-purple-400'
                  }`}
                >
                  <Icon name={tweetImageSpoiler ? 'EyeOff' : 'Eye'} size={12} />
                  <span>{t('spoiler.imageToggle')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedImage(null);
                  setTweetImageSpoiler?.(false);
                }}
                className="self-start px-2.5 py-1 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-500 hover:text-white text-[11px] font-black border-0 cursor-pointer flex items-center gap-1 transition"
              >
                <Icon name="X" size={11} />
                <span>削除</span>
              </button>
            </div>
          </div>
        )}
        {!isAnonymousPost ? (
          <div className={`mt-3 px-3 py-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} space-y-1.5`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Icon name={tweetPostVisibility === 'public' ? 'Globe' : 'Lock'} size={13} className={tweetPostVisibility === 'public' ? 'text-purple-500' : 'text-amber-500'} />
                この投稿の公開範囲
              </span>
              <button
                type="button"
                onClick={onOpenTweetPrivacy}
                className="text-[10px] font-bold text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                人数・詳細を見る
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {TIMELINE_VISIBILITY_OPTIONS.map((opt) => {
                const isSelected = tweetPostVisibility === opt.id;
                const shortButtonLabel = opt.id === 'public' ? '全体公開' : `鍵(${opt.shortLabel.replace('のみ', '')})`;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTweetPostVisibility(opt.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border transition cursor-pointer flex items-center justify-center gap-1 ${
                      isSelected
                        ? opt.isLocked
                          ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                          : 'bg-purple-600 text-white border-purple-600 shadow-sm'
                        : theme === 'dark'
                        ? 'bg-slate-900/60 border-slate-700 text-slate-300 hover:border-purple-400'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-purple-400'
                    }`}
                    style={isSelected && !opt.isLocked ? getCustomInlineStyle('primary') : undefined}
                  >
                    <Icon name={opt.isLocked ? 'Lock' : 'Globe'} size={11} />
                    <span className="truncate">{shortButtonLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mt-3 text-[11px] font-bold text-slate-400 flex items-center gap-1.5 px-1">
            <Icon name="Globe" size={12} /> 匿名投稿は常に全体公開になります
          </div>
        )}
        <div className={`mt-3 px-3 py-2.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} space-y-2.5`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Icon name="Trophy" size={13} className="text-amber-500" />
              今週のお題参加
            </span>
            <button
              type="button"
              onClick={() => {
                if (tweetChallengeTag === weeklyChallenge.tag) {
                  setTweetChallengeTag(null);
                } else {
                  setTweetChallengeTag(weeklyChallenge.tag);
                  setTweetHashtags((prev) =>
                    prev.includes(weeklyChallenge.tag) ? prev : [...prev, weeklyChallenge.tag]
                  );
                }
              }}
              className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                tweetChallengeTag === weeklyChallenge.tag
                  ? 'bg-purple-600 border-purple-600 text-white'
                  : `${styles.bgCard} ${styles.borderMain} hover:border-purple-500`
              }`}
            >
              {weeklyChallenge.icon} #{weeklyChallenge.tag} · {weeklyChallenge.title}
            </button>
          </div>
          <div className="space-y-1">
            <div className={`text-[11px] font-bold ${styles.textMuted}`}>カードフレーム装飾（0KB CSS）</div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => handleApplyFrame('tweet', null)}
                className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer ${
                  !activeTweetFrameId
                    ? 'bg-purple-600 border-purple-600 text-white'
                    : `${styles.bgCard} ${styles.borderMain}`
                }`}
              >
                標準
              </button>
              {unlockedFrames.map((f) => {
                const isSelected = activeTweetFrameId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleApplyFrame('tweet', isSelected ? null : f.id)}
                    className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer flex items-center gap-1 ${
                      isSelected
                        ? 'bg-purple-600 border-purple-600 text-white'
                        : `${styles.bgCard} ${styles.borderMain}`
                    }`}
                  >
                    <span>{f.icon}</span>
                    <span>{f.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className={`border-t ${styles.borderMain} my-4`} />
        {isTweetScheduleOpen && (
          <div className={`mb-3 p-3 rounded-2xl border border-sky-500/35 ${theme === 'dark' ? 'bg-slate-900/70' : 'bg-sky-50/70'} space-y-2 animate-fadeIn`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-sky-600 dark:text-sky-300 flex items-center gap-1.5">
                <Icon name="Clock" size={13} /> 予約投稿の日時を指定
              </span>
              <button
                type="button"
                onClick={() => setIsTweetScheduleOpen(false)}
                className="text-[10px] font-bold text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
              >
                通常投稿に戻す
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setTweetScheduleInput(formatDateTimeLocalInput(p.timestamp))}
                  className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-[10px] font-black border-0 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <input
              type="datetime-local"
              value={tweetScheduleInput}
              min={formatDateTimeLocalInput(Date.now() + 60000)}
              onChange={(e) => setTweetScheduleInput(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} focus:border-sky-500`}
            />
            {!isTweetSchedValid && (
              <p className="text-[10px] font-bold text-rose-500">現在時刻より未来の日時を指定してください</p>
            )}
          </div>
        )}
        <div className="flex justify-between items-center relative gap-2">
          {isTweetStickerMenuOpen && (
            <div className={`absolute bottom-full mb-3 left-0 w-72 h-80 ${styles.bgCardInner} border ${styles.borderMain} rounded-2xl shadow-xl flex flex-col overflow-hidden z-50`}>
              <div className="flex border-b overflow-x-auto no-scrollbar">
                {[{ id: 'basic_emoji', icon: '😀', price: 0, items: ['😀', '😂', '😎', '😍', '😭', '😡', '👍', '🙏', '🎉', '💡', '🔥', '👀'] }, ...shopStickerPacks.map((p) => ({ id: p.id, ...p, price: 0 }))].map((pack) => {
                  if (pack.price > 0 && !loginUser?.unlockedStickers?.[pack.id]) return null;
                  return <button key={pack.id} onClick={() => setActiveStickerTab(pack.id)} className={`p-3 shrink-0 ${activeStickerTab === pack.id ? 'bg-purple-600/20 border-b-2 border-purple-500' : 'opacity-50 hover:opacity-100'}`}><span className="text-2xl">{pack.icon}</span></button>;
                })}
              </div>
              <div className="flex-1 overflow-y-auto p-3 grid grid-cols-4 gap-2">
                {([{ id: 'basic_emoji', icon: '😀', price: 0, items: ['😀', '😂', '😎', '😍', '😭', '😡', '👍', '🙏', '🎉', '💡', '🔥', '👀'] }, ...shopStickerPacks].find((p) => p.id === activeStickerTab)?.items || []).map((item: string, i: number) => (
                  <button key={i} onClick={() => handlePostTweetSticker(item)} className="aspect-square flex items-center justify-center hover:bg-black/10 rounded-xl text-2xl">
                    {item.startsWith('data:') ? <img src={item} className="max-h-[60px] object-contain rounded-lg" /> : item}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center gap-1.5 sm:gap-2.5 pl-1 flex-wrap">
            <button onClick={() => setIsTweetStickerMenuOpen(!isTweetStickerMenuOpen)} className={`p-2.5 ${theme === 'dark' ? 'text-slate-300 hover:bg-white/5' : 'text-slate-605 hover:bg-slate-100'} rounded-xl text-amber-500`}><Icon name="Smile" size={18} /></button>
            <button onClick={() => fileInputRef.current?.click()} className={`p-2.5 ${theme === 'dark' ? 'text-slate-300 hover:bg-white/5' : 'text-slate-605 hover:bg-slate-100'} rounded-xl`} title="画像を追加">
              <Icon name="Image" size={18} />
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e: any) => { const file = e.target.files?.[0]; if (file) { handleMediaFileSelect(file, 'timeline'); } e.target.value = ''; }} />
            </button>
            <button
              type="button"
              onClick={() => {
                const el = tweetTextAreaRef.current;
                const start = el?.selectionStart ?? tweetInput.length;
                const end = el?.selectionEnd ?? tweetInput.length;
                const { nextText, nextStart, nextEnd } = wrapSelectionWithSpoiler(tweetInput, start, end);
                setTweetInput(nextText.slice(0, 140));
                requestAnimationFrame(() => {
                  const target = tweetTextAreaRef.current;
                  if (target) {
                    target.focus();
                    target.setSelectionRange(Math.min(nextStart, 140), Math.min(nextEnd, 140));
                  }
                });
              }}
              title={t('spoiler.wrapBtn')}
              aria-label={t('spoiler.wrapBtn')}
              className={`px-2.5 py-2 rounded-xl text-xs font-mono font-black border-0 cursor-pointer transition ${
                theme === 'dark' ? 'text-slate-300 hover:bg-white/5' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              ||
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isTweetScheduleOpen) setTweetScheduleInput(formatDateTimeLocalInput(Date.now() + 60 * 60 * 1000));
                setIsTweetScheduleOpen((v) => !v);
              }}
              className={`p-2.5 rounded-xl border-0 cursor-pointer transition ${
                isTweetScheduleOpen
                  ? 'bg-sky-500/20 text-sky-500'
                  : theme === 'dark' ? 'text-slate-300 hover:bg-white/5' : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="予約投稿を設定"
            >
              <Icon name="Clock" size={18} />
            </button>
            <button onClick={() => setIsAnonymousPost(!isAnonymousPost)} title="表示名を非表示にします（通報・管理用の内部IDはサーバーに記録されます）" className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold whitespace-nowrap ${isAnonymousPost ? 'bg-purple-600 text-white shadow-sm' : (theme === 'dark' ? 'bg-[#1a2333] text-slate-400 hover:bg-[#232f44]' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}`} style={isAnonymousPost ? getCustomInlineStyle('primary') : {}}><Icon name="EyeOff" size={13} /> 表示名を非表示</button>
            {!isAnonymousPost && (
              <TimelineLockBadge
                visibility={tweetPostVisibility}
                size={12}
                showLabel
                onClick={onOpenTweetPrivacy}
              />
            )}
          </div>
          {isTweetScheduleOpen ? (
            <button
              type="button"
              disabled={isPending || !isTweetSchedValid || (!tweetInput.trim() && !selectedImage)}
              onClick={() => {
                if (parsedTweetSched) handleScheduleTweet(parsedTweetSched);
              }}
              className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-full text-xs font-black shadow-lg whitespace-nowrap border-0 cursor-pointer flex items-center gap-1.5 shrink-0"
            >
              <Icon name="Clock" size={14} /> 予約投稿する
            </button>
          ) : (
            <button onClick={() => handlePostTweet()} disabled={isPending || (!tweetInput.trim() && !selectedImage)} className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-full text-xs font-black shadow-lg whitespace-nowrap shrink-0" style={getCustomInlineStyle('primary')}>{isPending ? '投稿中...' : 'つぶやく'}</button>
          )}
        </div>
      </div>
    </div>
  );
};

export default TweetComposerModal;
