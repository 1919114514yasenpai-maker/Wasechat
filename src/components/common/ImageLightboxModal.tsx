import React, { useEffect, useState } from 'react';
import Icon from './Icon';
import {
  findLocalHdImage,
  restoreImageOnDevice,
  type RestoreLevel,
  type RestoredImageResult,
} from '../../lib/media/imageRestore';

interface ImageLightboxModalProps {
  src: string | null;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({ src, onClose }) => {
  const [restored, setRestored] = useState<RestoredImageResult | null>(null);
  const [level, setLevel] = useState<RestoreLevel>('standard');
  const [showOriginal, setShowOriginal] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isZoomedIn, setIsZoomedIn] = useState<boolean>(false);
  const [hasLocalOriginal, setHasLocalOriginal] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    setRestored(null);
    setLevel('standard');
    setShowOriginal(false);
    setIsProcessing(false);
    setIsZoomedIn(false);
    setErrorMsg('');
    setHasLocalOriginal(false);

    if (!src) return;
    let active = true;
    findLocalHdImage(src).then((found) => {
      if (active && found) setHasLocalOriginal(true);
    });
    return () => {
      active = false;
    };
  }, [src]);

  useEffect(() => {
    if (!src) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [src, onClose]);

  if (!src) return null;

  const activeSrc = restored && !showOriginal ? restored.url : src;

  const handleRestore = async (targetLevel: RestoreLevel = level) => {
    if (!src || isProcessing) return;
    setIsProcessing(true);
    setErrorMsg('');
    setLevel(targetLevel);
    try {
      const res = await restoreImageOnDevice(src, targetLevel);
      setRestored(res);
      setShowOriginal(false);
    } catch (err: any) {
      console.warn('On-device image restore failed:', err);
      setErrorMsg('端末側での画質復元に失敗しました');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    try {
      const a = document.createElement('a');
      a.href = activeSrc;
      const suffix = restored && !showOriginal ? `hd_${restored.level}` : 'original';
      a.download = `wasechat_${suffix}_${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // ignore
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[99999] bg-black/92 backdrop-blur-md flex flex-col items-center justify-between p-3 sm:p-5 animate-fadeIn select-none"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl flex items-center justify-between gap-2 pt-[env(safe-area-inset-top,0px)] z-10"
      >
        <div className="flex items-center gap-2 min-w-0">
          {restored ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-black truncate">
              <Icon name="Sparkles" size={12} />
              {showOriginal
                ? `圧縮元 (${restored.originalWidth}×${restored.originalHeight})`
                : restored.source === 'local-original'
                ? `原本HD復元 (${restored.restoredWidth}×${restored.restoredHeight})`
                : `端末高画質復元 (${restored.originalWidth}×${restored.originalHeight} → ${restored.restoredWidth}×${restored.restoredHeight})`}
            </span>
          ) : hasLocalOriginal ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-500/25 border border-purple-400/40 text-purple-200 text-[11px] font-black">
              <Icon name="Sparkles" size={12} /> 端末に原本HDあり
            </span>
          ) : (
            <span className="text-[11px] font-bold text-white/60 px-2">画像をタップで拡大</span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownload}
            className="px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 border-0 cursor-pointer transition"
            title="画像を保存"
          >
            <Icon name="Download" size={15} />
            <span className="hidden sm:inline">{restored && !showOriginal ? '高画質で保存' : '保存'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white border-0 cursor-pointer transition flex items-center justify-center"
            aria-label="閉じる"
          >
            <Icon name="X" size={20} />
          </button>
        </div>
      </div>

      {/* Main Image Area */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          setIsZoomedIn((prev) => !prev);
        }}
        className={`flex-1 w-full flex items-center justify-center overflow-auto my-2 ${
          isZoomedIn ? 'cursor-zoom-out' : 'cursor-zoom-in'
        }`}
      >
        <img
          src={activeSrc}
          alt="プレビュー画像"
          className={`rounded-2xl shadow-2xl transition-transform duration-200 ${
            isZoomedIn
              ? 'max-w-none w-auto max-h-none scale-100'
              : 'max-w-full max-h-[76dvh] object-contain'
          }`}
          style={isZoomedIn ? { maxHeight: '160dvh' } : undefined}
          referrerPolicy="no-referrer"
        />
      </div>

      {/* Bottom Restoration Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl flex flex-col items-center gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] z-10"
      >
        {errorMsg && (
          <div className="text-[11px] font-bold text-rose-300 bg-rose-500/20 border border-rose-400/30 px-3 py-1 rounded-full">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 bg-zinc-900/90 border border-white/15 px-3 py-2 rounded-2xl shadow-2xl">
          {!restored ? (
            <>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => handleRestore('standard')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-60 text-white text-xs font-black flex items-center gap-1.5 border-0 cursor-pointer shadow-lg transition active:scale-95"
              >
                <Icon name="Sparkles" size={14} />
                <span>{isProcessing ? '端末で復元中...' : hasLocalOriginal ? '原本HDに復元' : '端末で高画質復元'}</span>
              </button>
              {!hasLocalOriginal && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => handleRestore('ultra')}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-60 text-amber-300 text-xs font-black flex items-center gap-1 border-0 cursor-pointer transition active:scale-95"
                  title="文字や輪郭をさらにくっきり復元"
                >
                  <Icon name="Zap" size={13} />
                  <span>くっきり復元</span>
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowOriginal((prev) => !prev)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border-0 cursor-pointer transition ${
                  showOriginal
                    ? 'bg-white/15 text-white'
                    : 'bg-emerald-500 text-slate-950 shadow'
                }`}
              >
                <Icon name="Eye" size={14} />
                <span>{showOriginal ? '復元後を表示' : '復元前と比較'}</span>
              </button>

              {restored.source === 'on-device-sr' && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => handleRestore(level === 'standard' ? 'ultra' : 'standard')}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-300 text-xs font-black flex items-center gap-1 border-0 cursor-pointer transition"
                >
                  <Icon name="Zap" size={13} />
                  <span>{isProcessing ? '処理中...' : level === 'standard' ? 'くっきり (Ultra)' : '標準に戻す'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsZoomedIn((prev) => !prev)}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border-0 cursor-pointer transition"
              >
                {isZoomedIn ? '画面に合わせる' : '拡大表示'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
