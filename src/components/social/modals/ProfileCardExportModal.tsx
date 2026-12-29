import React, { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../common/Icon';
import {
  buildProfileCardFilename,
  buildProfileCardShareUrl,
  collectUserProfileCardData,
  renderProfileCardToCanvas,
} from '../../../lib/social/profileCardExport';
import type { OgpCardTheme } from '../../../lib/social/blogExportAndOgp';
import { sanitizeImageSrc } from '../../../lib/security/quantumCrypto';

export interface ProfileCardExportModalProps {
  isOpen: boolean;
  user: any;
  blogs: any[];
  tweets: any[];
  dbUsers: Record<string, any>;
  adminUsers: string[];
  styles: any;
  onClose: () => void;
  showToast: (msg: string) => void;
  onShareToTweet?: (shareUrl: string, cardData: any) => void;
}

const THEME_OPTIONS: Array<{ id: OgpCardTheme; label: string; swatch: string }> = [
  { id: 'indigo', label: 'ナイトインディゴ', swatch: 'bg-[#17112e] border-violet-400' },
  { id: 'paper', label: 'エディトリアル', swatch: 'bg-[#f4f2ec] border-stone-400' },
  { id: 'dusk', label: 'スレートダスク', swatch: 'bg-[#0f172a] border-sky-400' },
];

export const ProfileCardExportModal: React.FC<ProfileCardExportModalProps> = ({
  isOpen,
  user,
  blogs,
  tweets,
  dbUsers,
  adminUsers,
  styles,
  onClose,
  showToast,
  onShareToTweet,
}) => {
  const [theme, setTheme] = useState<OgpCardTheme>('indigo');
  const [avatarImg, setAvatarImg] = useState<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const origin = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return '';
  }, []);

  const followersCount = useMemo(() => {
    if (!user?.id) return 0;
    return Object.values(dbUsers || {}).filter(
      (u: any) => u && u.id !== user.id && Boolean(u.following?.[user.id])
    ).length;
  }, [dbUsers, user?.id]);

  const followingCount = useMemo(() => {
    if (!user?.following || typeof user.following !== 'object') return 0;
    return Object.values(user.following).filter(Boolean).length;
  }, [user?.following]);

  const cardInput = useMemo(() => {
    if (!user?.id) return null;
    return collectUserProfileCardData({
      user,
      blogs,
      tweets,
      followersCount,
      followingCount,
      adminUsers,
      theme,
    });
  }, [user, blogs, tweets, followersCount, followingCount, adminUsers, theme]);

  const shareUrl = useMemo(
    () => (cardInput ? buildProfileCardShareUrl(cardInput, origin) : ''),
    [cardInput, origin]
  );

  // Safely load avatar image for canvas drawing (data URLs / same-origin / CORS-enabled)
  useEffect(() => {
    if (!isOpen || !cardInput?.avatarUrl) {
      setAvatarImg(null);
      return;
    }
    const safeSrc = sanitizeImageSrc(cardInput.avatarUrl);
    if (!safeSrc) {
      setAvatarImg(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    if (/^https?:\/\//i.test(safeSrc)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (!cancelled) setAvatarImg(img);
    };
    img.onerror = () => {
      if (!cancelled) setAvatarImg(null);
    };
    img.src = safeSrc;
    return () => {
      cancelled = true;
    };
  }, [isOpen, cardInput?.avatarUrl]);

  useEffect(() => {
    if (!isOpen || !cardInput || !canvasRef.current) return;
    renderProfileCardToCanvas(canvasRef.current, cardInput, avatarImg);
  }, [isOpen, cardInput, avatarImg]);

  if (!isOpen || !user || !cardInput) return null;

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = buildProfileCardFilename(cardInput, 'png');
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('プロフィールカードをPNGで保存しました');
    } catch {
      // Fallback without tainted external avatar
      try {
        renderProfileCardToCanvas(canvas, cardInput, null);
        const dataUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = buildProfileCardFilename(cardInput, 'png');
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast('プロフィールカードを保存しました（外部アイコンはモノグラム代替）');
      } catch {
        showToast('画像の保存に失敗しました');
      }
    }
  };

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('SNSシェア用プロフィールURLをコピーしました');
    } catch {
      showToast('URLのコピーに失敗しました');
    }
  };

  const handleWebShare = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) {
      await handleCopyShareUrl();
      return;
    }
    try {
      await navigator.share({
        title: `${cardInput.displayName} (@${cardInput.id}) | Wasechat`,
        text: `Wasechatのプロフィールカード（公開ブログ ${cardInput.blogCount}記事 / コイン ${cardInput.coins.toLocaleString('ja-JP')}WC / 応援獲得 ${cardInput.cheerTotal.toLocaleString('ja-JP')}WC）`,
        url: shareUrl,
      });
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        await handleCopyShareUrl();
      }
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[10550] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-2xl ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] my-auto`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />

        <div className={`px-5 py-4 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div className="min-w-0">
            <h3 className="text-sm font-black flex items-center gap-2">
              <Icon name="Share2" size={16} className="text-purple-500" />
              <span>プロフィールカード出力（SNS共有用）</span>
            </h3>
            <p className={`text-[11px] ${styles.textMuted} truncate mt-0.5`}>
              {cardInput.displayName} (@{cardInput.id})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white bg-transparent border-0 cursor-pointer"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold">カードプレビュー (1200×630)</span>
            <div className="flex items-center gap-1.5" role="group" aria-label="プロフィールカードテーマ">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    theme === opt.id
                      ? 'border-purple-500 bg-purple-500/15 text-purple-600 dark:text-purple-300'
                      : `${styles.borderMain} ${styles.bgInput} ${styles.textMuted}`
                  }`}
                >
                  <span className={`w-3 h-3 rounded-full border ${opt.swatch}`} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className={`rounded-2xl overflow-hidden border ${styles.borderMain} bg-slate-950/10`}>
            <canvas
              ref={canvasRef}
              className="w-full h-auto block aspect-[1200/630]"
              aria-label="生成されたプロフィールカード画像プレビュー"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className={`p-2.5 rounded-xl border ${styles.borderMain} ${styles.bgInput}`}>
              <div className={`text-[10px] font-bold ${styles.textMuted}`}>公開ブログ</div>
              <div className="text-sm font-black mt-0.5">{cardInput.blogCount}記事</div>
            </div>
            <div className={`p-2.5 rounded-xl border ${styles.borderMain} ${styles.bgInput}`}>
              <div className={`text-[10px] font-bold ${styles.textMuted}`}>保有コイン</div>
              <div className="text-sm font-black mt-0.5">{cardInput.coins.toLocaleString('ja-JP')}WC</div>
            </div>
            <div className={`p-2.5 rounded-xl border ${styles.borderMain} ${styles.bgInput}`}>
              <div className={`text-[10px] font-bold ${styles.textMuted}`}>応援獲得</div>
              <div className="text-sm font-black mt-0.5">{cardInput.cheerTotal.toLocaleString('ja-JP')}WC</div>
            </div>
            <div className={`p-2.5 rounded-xl border ${styles.borderMain} ${styles.bgInput}`}>
              <div className={`text-[10px] font-bold ${styles.textMuted}`}>バッジ数</div>
              <div className="text-sm font-black mt-0.5">{cardInput.badges.length}個</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Icon name="Download" size={15} />
              <span>カード画像をPNG保存</span>
            </button>
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className={`min-h-[44px] px-4 py-2 rounded-xl border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 text-xs font-black cursor-pointer flex items-center justify-center gap-2 transition-colors whitespace-nowrap`}
            >
              <Icon name="Link" size={15} />
              <span>OGPシェアURLをコピー</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleWebShare}
              className={`min-h-[42px] px-4 py-2 rounded-xl border ${styles.borderMain} hover:border-sky-500 bg-transparent text-xs font-bold cursor-pointer flex items-center justify-center gap-2 transition-colors`}
            >
              <Icon name="Send" size={14} className="text-sky-500" />
              <span>外部SNSへシェア</span>
            </button>
            {onShareToTweet && (
              <button
                type="button"
                onClick={() => {
                  onShareToTweet(shareUrl, cardInput);
                  onClose();
                }}
                className={`min-h-[42px] px-4 py-2 rounded-xl border ${styles.borderMain} hover:border-emerald-500 bg-transparent text-xs font-bold cursor-pointer flex items-center justify-center gap-2 transition-colors`}
              >
                <Icon name="Repeat" size={14} className="text-emerald-500" />
                <span>タイムラインにもシェア</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfileCardExportModal;
