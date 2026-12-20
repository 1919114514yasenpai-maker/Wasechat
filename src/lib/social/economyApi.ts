import { fb } from '../../firebase/firebase';

const DEFAULT_ECONOMY_API_URL = 'https://wasechat-economy-worker.1919114514yasenpai.workers.dev';
const rawEconomyUrl = (import.meta.env?.VITE_ECONOMY_API_URL || DEFAULT_ECONOMY_API_URL)
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/health$/, '');

export function isEconomyBackendEnabled(): boolean {
  return Boolean(rawEconomyUrl);
}

export function getEconomyApiBaseUrl(): string {
  return rawEconomyUrl;
}

export async function callEconomyApi<T = any>(
  action: string,
  payload: Record<string, any>
): Promise<T> {
  if (!rawEconomyUrl) {
    throw new Error('バックエンド経済APIが未設定です');
  }
  const user = fb.auth.currentUser;
  if (!user) {
    throw new Error('ログインが必要です');
  }
  const idToken = await user.getIdToken();
  const resp = await fetch(`${rawEconomyUrl}/${action.replace(/^\/+/, '')}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  const text = await resp.text();
  let data: any = null;
  if (contentType.includes('application/json') || text.trim().startsWith('{')) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!resp.ok) {
    const err: any = new Error(data?.error || `サーバーエラー (${resp.status})`);
    err.status = resp.status;
    err.data = data;
    throw err;
  }

  if (!data || typeof data !== 'object' || data.ok !== true) {
    throw new Error('経済サーバーの応答が不正です（VITE_ECONOMY_API_URL の設定をご確認ください）');
  }
  return data as T;
}
