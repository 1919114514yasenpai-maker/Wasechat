import React from 'react';
import { Globe, RotateCcw } from 'lucide-react';
import { useI18n } from '../../lib/i18n/useI18n';
import type { SupportedLanguage } from '../../lib/i18n';

interface LanguageSelectorProps {
  variant?: 'compact' | 'settings';
  theme?: 'dark' | 'light' | string;
}

export function LanguageSelector({ variant = 'compact', theme = 'light' }: LanguageSelectorProps) {
  const { language, languages, setLanguage, resetToAuto, t } = useI18n();
  const isDark = theme === 'dark';

  if (variant === 'compact') {
    return (
      <label
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium shadow-sm transition-colors ${
          isDark
            ? 'bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700'
            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
        }`}
        aria-label={t('common.language')}
      >
        <Globe className="w-3.5 h-3.5 shrink-0 opacity-80" />
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
          aria-label={t('common.language')}
          className={`bg-transparent text-xs font-medium focus:outline-none cursor-pointer ${
            isDark ? 'text-slate-100' : 'text-slate-800'
          }`}
        >
          {languages.map((opt) => (
            <option
              key={opt.code}
              value={opt.code}
              className={isDark ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-900'}
            >
              {opt.flag} {opt.nativeLabel}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <div
      className={`rounded-2xl border p-4 space-y-3 ${
        isDark ? 'bg-slate-800/70 border-slate-700' : 'bg-slate-50 border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <h4 className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
              {t('settings.languageTitle')}
            </h4>
            <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {t('settings.languageDesc')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => resetToAuto()}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            isDark
              ? 'border-slate-600 bg-slate-900/70 text-slate-300 hover:bg-slate-700'
              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          <RotateCcw className="w-3 h-3" />
          {t('settings.languageAutoBtn')}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {languages.map((opt) => {
          const active = opt.code === language;
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => setLanguage(opt.code)}
              aria-pressed={active}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-all ${
                active
                  ? isDark
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200 font-bold shadow-sm'
                    : 'border-sky-500 bg-sky-50 text-sky-800 font-bold shadow-sm'
                  : isDark
                    ? 'border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span className="text-base leading-none shrink-0">{opt.flag}</span>
              <span className="truncate">{opt.nativeLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
