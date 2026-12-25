import {
  formatTemplate,
  getCurrentLanguage,
  getCurrentLocale,
  getLanguageMeta,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguageTag,
  resetAppLanguageToAuto,
  setAppLanguage,
  subscribeLanguage,
  SUPPORTED_LANGUAGES,
  type LanguageOption,
  type SupportedLanguage,
} from './languages';
import { jaMessages, type TranslationDictionary, type TranslationKey } from './locales/ja';
import { enMessages } from './locales/en';
import { frMessages } from './locales/fr';
import { zhCNMessages } from './locales/zhCN';
import { zhTWMessages } from './locales/zhTW';
import { koMessages } from './locales/ko';
import { esMessages } from './locales/es';

export const TRANSLATIONS: Record<SupportedLanguage, TranslationDictionary> = {
  ja: jaMessages,
  en: enMessages,
  fr: frMessages,
  'zh-CN': zhCNMessages,
  'zh-TW': zhTWMessages,
  ko: koMessages,
  es: esMessages,
};

export function translateForLanguage(
  lang: SupportedLanguage,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  const dict = TRANSLATIONS[lang] || jaMessages;
  const template = dict[key] || jaMessages[key] || key;
  return formatTemplate(template, vars);
}

export function translate(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translateForLanguage(getCurrentLanguage(), key, vars);
}

export const t = translate;

export {
  formatTemplate,
  getCurrentLanguage,
  getCurrentLocale,
  getLanguageMeta,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguageTag,
  resetAppLanguageToAuto,
  setAppLanguage,
  subscribeLanguage,
  SUPPORTED_LANGUAGES,
  type LanguageOption,
  type SupportedLanguage,
  type TranslationDictionary,
  type TranslationKey,
};
