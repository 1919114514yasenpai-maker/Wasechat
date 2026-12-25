import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import {
  resolveAppDialog,
  subscribeAppDialogs,
  type AppDialogRequest,
} from '../../lib/ui/appDialog';
import { useI18n } from '../../lib/i18n/useI18n';

export interface AppDialogHostProps {
  styles: any;
  theme?: string;
}

const AppDialogHost: React.FC<AppDialogHostProps> = ({ styles, theme }) => {
  const { t } = useI18n();
  const [queue, setQueue] = useState<AppDialogRequest[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => subscribeAppDialogs(setQueue), []);

  const current = queue[0] || null;

  useEffect(() => {
    if (!current) return;
    setInputValue(current.defaultValue ?? '');
    setCopied(false);
    const t = window.setTimeout(() => {
      if (current.kind === 'prompt') {
        inputRef.current?.focus();
        inputRef.current?.select();
      } else {
        confirmBtnRef.current?.focus();
      }
    }, 30);
    return () => window.clearTimeout(t);
  }, [current?.id]);

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (current.kind === 'confirm') resolveAppDialog(current.id, false);
        else if (current.kind === 'prompt') resolveAppDialog(current.id, null);
        else resolveAppDialog(current.id, undefined);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current]);

  if (!current) return null;

  const isDark = theme === 'dark';
  const defaultTitle =
    current.title ||
    (current.kind === 'confirm'
      ? t('dialog.confirmTitle')
      : current.kind === 'prompt'
      ? current.readOnly
        ? t('dialog.copyTitle')
        : t('dialog.inputTitle')
      : t('dialog.alertTitle'));

  const handleCancel = () => {
    if (current.kind === 'confirm') resolveAppDialog(current.id, false);
    else if (current.kind === 'prompt') resolveAppDialog(current.id, null);
    else resolveAppDialog(current.id, undefined);
  };

  const handleConfirm = () => {
    if (current.kind === 'confirm') resolveAppDialog(current.id, true);
    else if (current.kind === 'prompt') resolveAppDialog(current.id, inputValue);
    else resolveAppDialog(current.id, undefined);
  };

  const handleCopyPromptValue = async () => {
    try {
      await navigator.clipboard.writeText(inputValue);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      inputRef.current?.select();
    }
  };

  const confirmBtnClass = current.danger
    ? 'bg-rose-600 hover:bg-rose-700 text-white'
    : 'bg-purple-600 hover:bg-purple-700 text-white';

  const modal = (
    <div
      className="fixed inset-0 z-[12000] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={handleCancel}
      role="dialog"
      aria-modal="true"
      aria-label={defaultTitle}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-sm ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-scaleUp pb-[env(safe-area-inset-bottom,0px)]`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 shrink-0" />
        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2`}>
          <h3 className="font-black text-sm flex items-center gap-2">
            <Icon
              name={current.danger ? 'AlertTriangle' : current.kind === 'prompt' ? 'Key' : 'Info'}
              size={16}
              className={current.danger ? 'text-rose-500' : 'text-purple-500'}
            />
            {defaultTitle}
          </h3>
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 bg-transparent border-0 cursor-pointer"
            aria-label={t('common.close')}
          >
            <Icon name="X" size={16} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleConfirm();
          }}
          className="p-5 space-y-4"
        >
          <p className="text-xs sm:text-sm font-medium leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {current.message}
          </p>

          {current.kind === 'prompt' && (
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                readOnly={Boolean(current.readOnly)}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={current.placeholder}
                className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-xs font-mono outline-none focus:border-purple-500 ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              />
              {current.readOnly && (
                <button
                  type="button"
                  onClick={handleCopyPromptValue}
                  className="px-3 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer shrink-0 flex items-center gap-1 transition"
                >
                  <Icon name={copied ? 'Check' : 'Copy'} size={13} />
                  <span>{copied ? t('common.copied') : t('common.copy')}</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            {current.kind !== 'alert' && !current.readOnly && (
              <button
                type="button"
                onClick={handleCancel}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border-0 cursor-pointer transition ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {current.cancelLabel || t('common.cancel')}
              </button>
            )}
            <button
              ref={confirmBtnRef}
              type="submit"
              className={`px-4 py-2.5 rounded-xl text-xs font-black border-0 cursor-pointer transition active:scale-[0.98] ${confirmBtnClass}`}
            >
              {current.confirmLabel ||
                (current.readOnly ? t('common.close') : current.danger ? t('common.execute') : t('common.ok'))}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
};

export default React.memo(AppDialogHost);
