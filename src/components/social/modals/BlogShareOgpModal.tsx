import React, { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../common/Icon';
import {
  buildBlogMarkdown,
  buildBlogMarkdownFilename,
  buildBlogOgpShareUrl,
  renderBlogOgpToCanvas,
  type OgpCardTheme,
} from '../../../lib/social/blogExportAndOgp';
import { getBlogCollaborators } from '../../../lib/social/collaborativeBlog';

export interface BlogShareOgpModalProps {
  isOpen: boolean;
  blog: any;
  styles: any;
  onClose: () => void;
  showToast: (msg: string) => void;
  onShareToTweet?: (blog: any) => void;
}

const THEME_OPTIONS: Array<{ id: OgpCardTheme; label: string; swatch: string }> = [
  { id: 'indigo', label: 'ナイトインディゴ', swatch: 'bg-[#17112e] border-violet-400' },
  { id: 'paper', label: 'エディトリアル', swatch: 'bg-[#f4f2ec] border-stone-400' },
  { id: 'dusk', label: 'スレートダスク', swatch: 'bg-[#0f172a] border-sky-400' },
];

export const BlogShareOgpModal: React.FC<BlogShareOgpModalProps> = ({
  isOpen,
  blog,
  styles,
  onClose,
  showToast,
  onShareToTweet,
}) => {
  const [ogpTheme, setOgpTheme] = useState<OgpCardTheme>('indigo');
  const [showMdPreview, setShowMdPreview] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const origin = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return '';
  }, []);

  const ogpInput = useMemo(() => {
    if (!blog) return null;
    return {
      id: blog.id,
      title: blog.title,
      content: blog.content,
      u: blog.u,
      listName: blog.listName || null,
      challengeTag: blog.challengeTag || null,
      time: blog.time,
      editedAt: blog.editedAt,
      isCollaborative: Boolean(blog.isCollaborative),
      collaborators: getBlogCollaborators(blog),
      theme: ogpTheme,
    };
  }, [blog, ogpTheme]);

  const shareUrl = useMemo(
    () => (ogpInput ? buildBlogOgpShareUrl(ogpInput, origin) : ''),
    [ogpInput, origin]
  );

  const markdownText = useMemo(
    () => (ogpInput ? buildBlogMarkdown(ogpInput, { shareUrl }) : ''),
    [ogpInput, shareUrl]
  );

  useEffect(() => {
    if (!isOpen || !ogpInput || !canvasRef.current) return;
    renderBlogOgpToCanvas(canvasRef.current, ogpInput);
  }, [isOpen, ogpInput]);

  if (!isOpen || !blog || !ogpInput) return null;

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = buildBlogMarkdownFilename(ogpInput, 'png');
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('OGP画像をPNGで保存しました');
    } catch {
      showToast('OGP画像の保存に失敗しました');
    }
  };

  const handleDownloadMarkdown = () => {
    try {
      const blob = new Blob([markdownText], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildBlogMarkdownFilename(ogpInput, 'md');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Markdownファイルをダウンロードしました');
    } catch {
      showToast('Markdown出力に失敗しました');
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdownText);
      showToast('Markdownをコピーしました');
    } catch {
      showToast('コピーに失敗しました');
    }
  };

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('SNSシェア用OGPリンクをコピーしました');
    } catch {
      showToast('リンクのコピーに失敗しました');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[10500] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn overflow-y-auto"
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
              <span>Markdown出力 ＆ SNSシェア用OGP</span>
            </h3>
            <p className={`text-[11px] ${styles.textMuted} truncate mt-0.5`}>{blog.title}</p>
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
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold">OGPカードプレビュー (1200×630)</span>
              <div className="flex items-center gap-1.5" role="group" aria-label="OGPカードテーマ">
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOgpTheme(opt.id)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                      ogpTheme === opt.id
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
                aria-label="生成されたOGP画像プレビュー"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Icon name="Download" size={15} />
                <span>OGP画像をPNG保存</span>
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
          </div>

          <div className={`h-[1px] ${styles.borderMain} border-t`} />

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Markdown出力（フロントマター付き）</span>
              <button
                type="button"
                onClick={() => setShowMdPreview((v) => !v)}
                className="text-[11px] font-bold text-purple-600 dark:text-purple-400 bg-transparent border-0 cursor-pointer hover:underline"
              >
                {showMdPreview ? 'プレビューを閉じる' : '内容を確認'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className={`min-h-[44px] px-4 py-2 rounded-xl border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 text-xs font-black cursor-pointer flex items-center justify-center gap-2 transition-colors whitespace-nowrap`}
              >
                <Icon name="FileText" size={15} />
                <span>.mdファイルを保存</span>
              </button>
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className={`min-h-[44px] px-4 py-2 rounded-xl border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 text-xs font-black cursor-pointer flex items-center justify-center gap-2 transition-colors whitespace-nowrap`}
              >
                <Icon name="Copy" size={15} />
                <span>Markdownをコピー</span>
              </button>
            </div>

            {showMdPreview && (
              <pre
                className={`p-3.5 rounded-2xl border ${styles.borderMain} ${styles.bgInput} text-[11px] leading-relaxed font-mono overflow-x-auto max-h-56 whitespace-pre-wrap break-words`}
              >
                {markdownText}
              </pre>
            )}
          </div>

          {onShareToTweet && (
            <>
              <div className={`h-[1px] ${styles.borderMain} border-t`} />
              <button
                type="button"
                onClick={() => {
                  onShareToTweet(blog);
                  onClose();
                }}
                className={`w-full min-h-[42px] px-4 py-2 rounded-xl border ${styles.borderMain} hover:border-emerald-500 bg-transparent text-xs font-bold cursor-pointer flex items-center justify-center gap-2 transition-colors`}
              >
                <Icon name="Repeat" size={14} className="text-emerald-500" />
                <span>タイムラインにもシェアする</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default BlogShareOgpModal;
