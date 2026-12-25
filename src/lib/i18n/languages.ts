import { safeStorage } from '../storage/storage';

export type SupportedLanguage = 'ja' | 'en' | 'fr' | 'zh-CN' | 'zh-TW' | 'ko' | 'es';

export interface LanguageOption {
  code: SupportedLanguage;
  nativeLabel: string;
  englishLabel: string;
  bcp47: string;
  flag: string;
}

export const LANGUAGE_STORAGE_KEY = 'wasechat_language';

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'ja', nativeLabel: '日本語', englishLabel: 'Japanese', bcp47: 'ja-JP', flag: '🇯🇵' },
  { code: 'en', nativeLabel: 'English', englishLabel: 'English', bcp47: 'en-US', flag: '🇺🇸' },
  { code: 'fr', nativeLabel: 'Français', englishLabel: 'French', bcp47: 'fr-FR', flag: '🇫🇷' },
  { code: 'zh-CN', nativeLabel: '简体中文', englishLabel: 'Simplified Chinese', bcp47: 'zh-CN', flag: '🇨🇳' },
  { code: 'zh-TW', nativeLabel: '繁體中文', englishLabel: 'Traditional Chinese', bcp47: 'zh-TW', flag: '🇹🇼' },
  { code: 'ko', nativeLabel: '한국어', englishLabel: 'Korean', bcp47: 'ko-KR', flag: '🇰🇷' },
  { code: 'es', nativeLabel: 'Español', englishLabel: 'Spanish', bcp47: 'es-ES', flag: '🇪🇸' },
];

export function isSupportedLanguage(value: unknown): value is SupportedLanguage {
  return (
    value === 'ja' ||
    value === 'en' ||
    value === 'fr' ||
    value === 'zh-CN' ||
    value === 'zh-TW' ||
    value === 'ko' ||
    value === 'es'
  );
}

export function normalizeLanguageTag(raw?: string | null): SupportedLanguage | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isSupportedLanguage(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase().replace(/_/g, '-');
  if (lower.startsWith('ja')) return 'ja';
  if (lower.startsWith('en')) return 'en';
  if (lower.startsWith('fr')) return 'fr';
  if (lower.startsWith('ko')) return 'ko';
  if (lower.startsWith('es')) return 'es';
  if (lower.startsWith('zh')) {
    if (
      lower.includes('-tw') ||
      lower.includes('-hk') ||
      lower.includes('-mo') ||
      lower.includes('hant')
    ) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }
  return null;
}

export function detectBrowserLanguage(fallback: SupportedLanguage = 'ja'): SupportedLanguage {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return fallback;
  const candidates: string[] = [];
  if (Array.isArray(navigator.languages)) {
    for (const entry of navigator.languages) {
      if (typeof entry === 'string' && entry.trim()) candidates.push(entry);
    }
  }
  if (typeof navigator.language === 'string' && navigator.language.trim()) {
    candidates.push(navigator.language);
  }
  for (const cand of candidates) {
    const normalized = normalizeLanguageTag(cand);
    if (normalized) return normalized;
  }
  return fallback;
}

export function getInitialLanguage(): SupportedLanguage {
  try {
    const saved = safeStorage.getItem(LANGUAGE_STORAGE_KEY);
    const normalized = normalizeLanguageTag(saved);
    if (normalized) return normalized;
  } catch {}
  return detectBrowserLanguage('ja');
}

export function getLanguageMeta(lang: SupportedLanguage): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0];
}

export function formatTemplate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const val = vars[key];
    return val === undefined || val === null ? '' : String(val);
  });
}

let currentLanguage: SupportedLanguage = getInitialLanguage();
const listeners = new Set<(lang: SupportedLanguage) => void>();

export function syncDocumentLanguage(lang: SupportedLanguage): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = lang;
  }
}

syncDocumentLanguage(currentLanguage);

export function getCurrentLanguage(): SupportedLanguage {
  return currentLanguage;
}

export function getCurrentLocale(): string {
  return getLanguageMeta(currentLanguage).bcp47;
}

export function setAppLanguage(lang: SupportedLanguage, options?: { persist?: boolean }): void {
  const shouldPersist = options?.persist !== false;
  if (shouldPersist) {
    try {
      safeStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {}
  }
  syncDocumentLanguage(lang);
  if (currentLanguage === lang) return;
  currentLanguage = lang;
  listeners.forEach((fn) => {
    try {
      fn(lang);
    } catch {}
  });
}

export function resetAppLanguageToAuto(): SupportedLanguage {
  try {
    safeStorage.removeItem(LANGUAGE_STORAGE_KEY);
  } catch {}
  const detected = detectBrowserLanguage('ja');
  setAppLanguage(detected, { persist: false });
  return detected;
}

export function subscribeLanguage(listener: (lang: SupportedLanguage) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
