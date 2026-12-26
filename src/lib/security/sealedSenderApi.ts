import { fb } from '../../firebase/firebase';

export function resolveSealedSenderEndpoint(): string {
  const custom = String(import.meta.env?.VITE_SEALED_SENDER_URL || '').trim();
  if (custom) {
    const cleaned = custom.replace(/\/+$/, '');
    return cleaned.endsWith('/send') ? cleaned : `${cleaned}/send`;
  }
  const passkeyUrl = String(import.meta.env?.VITE_CLOUDFLARE_PASSKEY_URL || '').trim();
  if (passkeyUrl && /^https?:\/\//i.test(passkeyUrl)) {
    try {
      return `${new URL(passkeyUrl).origin}/sealed/send`;
    } catch {}
  }
  return '/api/sealed/send';
}

export interface SendSealedEnvelopeResult {
  ok: true;
  id: string;
  createdBucket: number;
}

export async function sendSealedEnvelopeToRelay(params: {
  recipientUid: string;
  envelope: string;
}): Promise<SendSealedEnvelopeResult> {
  const user = fb.auth.currentUser;
  if (!user) {
    throw new Error('ログインが必要です');
  }
  const idToken = await user.getIdToken();
  const endpoint = resolveSealedSenderEndpoint();

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      recipientUid: params.recipientUid,
      envelope: params.envelope,
    }),
  });

  const text = await resp.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }

  if (!resp.ok || !data?.ok) {
    const err: any = new Error(data?.error || `匿名中継サーバーエラー (${resp.status})`);
    err.status = resp.status;
    throw err;
  }
  return data as SendSealedEnvelopeResult;
}
