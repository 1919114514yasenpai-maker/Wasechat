import {
  formatTemplate,
  getCurrentLanguage,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguageTag,
  resetAppLanguageToAuto,
  setAppLanguage,
  SUPPORTED_LANGUAGES,
  translate,
  TRANSLATIONS,
} from './index';
import { jaMessages, type TranslationKey } from './locales/ja';
import { safeStorage } from '../storage/storage';

describe('i18n utilities and locale completeness', () => {
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  beforeAll(() => {
    if (typeof (globalThis as { localStorage?: Storage }).localStorage === 'undefined') {
      const store = new Map<string, string>();
      (globalThis as { localStorage?: Storage }).localStorage = {
        get length() {
          return store.size;
        },
        clear: () => store.clear(),
        getItem: (key: string) => store.get(key) ?? null,
        key: (index: number) => Array.from(store.keys())[index] ?? null,
        removeItem: (key: string) => {
          store.delete(key);
        },
        setItem: (key: string, value: string) => {
          store.set(key, String(value));
        },
      };
    }
  });

  afterAll(() => {
    if (originalLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
    }
  });

  afterEach(() => {
    try {
      safeStorage.removeItem(LANGUAGE_STORAGE_KEY);
    } catch {}
    setAppLanguage('ja', { persist: false });
  });

  it('normalizes regional language tags to supported languages', () => {
    expect(normalizeLanguageTag('ja-JP')).toBe('ja');
    expect(normalizeLanguageTag('en-US')).toBe('en');
    expect(normalizeLanguageTag('en_GB')).toBe('en');
    expect(normalizeLanguageTag('fr-CA')).toBe('fr');
    expect(normalizeLanguageTag('zh-CN')).toBe('zh-CN');
    expect(normalizeLanguageTag('zh-Hans-CN')).toBe('zh-CN');
    expect(normalizeLanguageTag('zh-TW')).toBe('zh-TW');
    expect(normalizeLanguageTag('zh-HK')).toBe('zh-TW');
    expect(normalizeLanguageTag('zh-Hant')).toBe('zh-TW');
    expect(normalizeLanguageTag('ko-KR')).toBe('ko');
    expect(normalizeLanguageTag('es-MX')).toBe('es');
    expect(normalizeLanguageTag('de-DE')).toBeNull();
  });

  it('interpolates template variables cleanly', () => {
    expect(formatTemplate('Hello {{name}} ({{count}})', { name: 'Wasechat', count: 3 })).toBe(
      'Hello Wasechat (3)',
    );
    expect(formatTemplate('No vars here')).toBe('No vars here');
  });

  it('switches language reactively and resets cleanly to fallback', () => {
    expect(getCurrentLanguage()).toBe('ja');
    setAppLanguage('fr');
    expect(getCurrentLanguage()).toBe('fr');
    expect(translate('common.close')).toBe('Fermer');
    expect(safeStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('fr');

    const detected = resetAppLanguageToAuto();
    expect(detected).toBe('ja');
    expect(getCurrentLanguage()).toBe('ja');
    expect(safeStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
  });

  it('provides non-empty translations for every key across all 7 languages', () => {
    const keys = Object.keys(jaMessages) as TranslationKey[];
    expect(keys.length).toBeGreaterThan(200);

    for (const lang of SUPPORTED_LANGUAGES) {
      const dict = TRANSLATIONS[lang.code];
      expect(dict).toBeDefined();
      for (const key of keys) {
        const value = dict[key];
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
