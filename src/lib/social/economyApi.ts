import { fb } from '../../firebase/firebase';

const rawEconomyUrl = (import.meta.env?.VITE_ECONOMY_API_URL || '').trim().replace(/\/+$/, '');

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
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err: any = new Error(data?.error || `サーバーエラー (${resp.status})`);
    err.status = resp.status;
    err.data = data;
    throw err;
  }
  return data as T;
}
