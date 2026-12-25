import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getCurrentLanguage,
  getLanguageMeta,
  resetAppLanguageToAuto,
  setAppLanguage,
  subscribeLanguage,
  SUPPORTED_LANGUAGES,
  translateForLanguage,
  type LanguageOption,
  type SupportedLanguage,
  type TranslationKey,
} from './index';

export interface I18nContextValue {
  language: SupportedLanguage;
  locale: string;
  languages: readonly LanguageOption[];
  setLanguage: (lang: SupportedLanguage) => void;
  resetToAuto: () => SupportedLanguage;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const defaultTranslate = (key: TranslationKey, vars?: Record<string, string | number>) =>
  translateForLanguage(getCurrentLanguage(), key, vars);

const I18nContext = createContext<I18nContextValue>({
  language: getCurrentLanguage(),
  locale: getLanguageMeta(getCurrentLanguage()).bcp47,
  languages: SUPPORTED_LANGUAGES,
  setLanguage: (lang) => setAppLanguage(lang),
  resetToAuto: () => resetAppLanguageToAuto(),
  t: defaultTranslate,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLangState] = useState<SupportedLanguage>(() => getCurrentLanguage());

  useEffect(() => {
    setLangState(getCurrentLanguage());
    return subscribeLanguage((nextLang) => {
      setLangState(nextLang);
    });
  }, []);

  const handleSetLanguage = useCallback((lang: SupportedLanguage) => {
    setAppLanguage(lang);
  }, []);

  const handleResetToAuto = useCallback(() => {
    return resetAppLanguageToAuto();
  }, []);

  const translateFn = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) =>
      translateForLanguage(language, key, vars),
    [language],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      locale: getLanguageMeta(language).bcp47,
      languages: SUPPORTED_LANGUAGES,
      setLanguage: handleSetLanguage,
      resetToAuto: handleResetToAuto,
      t: translateFn,
    }),
    [language, handleSetLanguage, handleResetToAuto, translateFn],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
