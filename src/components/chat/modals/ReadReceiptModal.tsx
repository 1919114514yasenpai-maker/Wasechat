import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../../common/Icon';
import { formatReadTime, type ReadReceiptEntry } from '../../../lib/chat/readReceiptHelpers';

export interface ReadReceiptModalProps {
  isOpen: boolean;
  entries: ReadReceiptEntry[];
  messagePreview?: string;
  dbUsers: Record<string, any>;
  styles: any;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  onSelectUser: (userId: string) => void;
  onClose: () => void;
}

const ReadReceiptModal: React.FC<ReadReceiptModalProps> = ({
  isOpen,
  entries,
  messagePreview,
  dbUsers,
  styles,
  renderAvatarBox,
  onSelectUser,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const trimmedPreview = (messagePreview || '').trim();

  const modalContent = (
    <div
      className="fixed inset-0 z-[10500] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="既読したユーザー"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-sm ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[75dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />
        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2`}>
          <h3 className="font-black text-sm flex items-center gap-1.5">
            <Icon name="CheckCheck" size={16} className="text-[#85E249]" />
            既読したユーザー
            <span className={`text-xs font-bold ${styles.textMuted} tabular-nums`}>
              ({entries.length})
            </span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 bg-transparent border-0 cursor-pointer"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        {trimmedPreview && (
          <div className={`px-5 py-2 border-b ${styles.borderMain} bg-black/[0.02] dark:bg-white/[0.02]`}>
            <p className={`text-[11px] font-medium ${styles.textMuted} truncate`}>
              {trimmedPreview}
            </p>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-3 space-y-1 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {entries.length === 0 ? (
            <div className={`py-8 text-center space-y-2 text-xs font-bold ${styles.textMuted}`}>
              <div className="inline-flex p-2.5 rounded-2xl bg-slate-500/10 text-slate-400">
                <Icon name="CheckCheck" size={18} />
              </div>
              <p>まだ既読したユーザーはいません</p>
            </div>
          ) : (
            entries.map((entry) => {
              const user = dbUsers?.[entry.userId];
              const displayName = user?.name || entry.userId;
              const readTimeStr = formatReadTime(entry.readAt);
              return (
                <button
                  key={entry.userId}
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectUser(entry.userId);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl text-left border-0 bg-transparent hover:bg-black/5 dark:hover:bg-white/5 active:scale-[0.99] transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="shrink-0">
                      {renderAvatarBox(entry.userId, false, 'w-9 h-9 text-sm')}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{displayName}</div>
                      <div className={`text-[11px] font-medium ${styles.textMuted} truncate`}>
                        @{entry.userId}
                      </div>
                    </div>
                  </div>
                  {readTimeStr && (
                    <span className={`text-[11px] font-semibold ${styles.textMuted} tabular-nums shrink-0`}>
                      {readTimeStr}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};

export default React.memo(ReadReceiptModal);
