import { auth } from '../../firebase/firebase';
import type { TranslateLang } from './botEngine';

export type TranslateResult =
  | { ok: true; translatedText: string; detectedLang?: string }
  | { ok: false; error: string };

export async function translateWithBotApi(
  text: string,
  targetLang: TranslateLang,
  sourceLang = 'auto'
): Promise<TranslateResult> {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: 'テキストが空です' };

  try {
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    if (!token) {
      return { ok: false, error: 'ログインが必要です' };
    }
    const res = await fetch('/api/bot/translate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: trimmed.slice(0, 500),
        targetLang,
        sourceLang,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      translatedText: String(data.translatedText || ''),
      detectedLang: typeof data.detectedLang === 'string' ? data.detectedLang : undefined,
    };
  } catch {
    return { ok: false, error: '通信に失敗しました' };
  }
}
