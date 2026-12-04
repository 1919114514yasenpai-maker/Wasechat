import { bytesToBase64Url, base64UrlToBytes, isValidBase64Url } from './webauthnServer';

export const PUBLIC_VIDEO_KEY_REGEX = /^videos\/[a-zA-Z0-9_.\-]{1,200}$/;
export const PRIVATE_VIDEO_KEY_REGEX = /^private_videos\/[a-zA-Z0-9_\-]{1,128}\/[a-zA-Z0-9_.-]{1,200}$/;
export const SAFE_VIDEO_ROOM_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;

export interface VideoTicketPayload {
  k: string;
  u: string;
  p: 0 | 1;
  e: number;
}

export function extractVideoFileKeyFromInput(keyOrUrl: unknown): {
  fileKey: string;
  isPrivate: boolean;
  scopeId: string;
} | null {
  if (typeof keyOrUrl !== 'string') return null;
  const trimmed = keyOrUrl.trim();
  if (!trimmed || trimmed.length > 1024 || trimmed.includes('..') || trimmed.includes('\\')) {
    return null;
  }

  let candidateKey = trimmed;
  let routeRequiresPrivate: boolean | null = null;

  if (trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed, 'https://wasechat.local');
      if (/private-video-proxy$/i.test(parsed.pathname)) {
        routeRequiresPrivate = true;
      } else if (/video-proxy$/i.test(parsed.pathname)) {
        routeRequiresPrivate = false;
      } else {
        return null;
      }
      candidateKey = String(parsed.searchParams.get('key') || '').trim();
    } catch {
      return null;
    }
  }

  if (!candidateKey || candidateKey.includes('..') || candidateKey.startsWith('/')) {
    return null;
  }

  if (PRIVATE_VIDEO_KEY_REGEX.test(candidateKey)) {
    if (routeRequiresPrivate === false) return null;
    const parts = candidateKey.split('/');
    return {
      fileKey: candidateKey,
      isPrivate: true,
      scopeId: parts[1] || '',
    };
  }

  if (PUBLIC_VIDEO_KEY_REGEX.test(candidateKey)) {
    if (routeRequiresPrivate === true) return null;
    return {
      fileKey: candidateKey,
      isPrivate: false,
      scopeId: '',
    };
  }

  return null;
}

export function sanitizeVideoParticipantUids(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const clean = String(item || '').trim();
    if (!clean || clean.length > 128 || !/^[a-zA-Z0-9_:-]{1,128}$/.test(clean) || seen.has(clean)) {
      continue;
    }
    seen.add(clean);
    out.push(clean);
    if (out.length >= 32) break;
  }
  return out;
}

export function messageDocReferencesVideoKey(
  doc: Record<string, any> | null | undefined,
  fileKey: string
): boolean {
  if (!doc || typeof doc.img !== 'string' || !fileKey) return false;
  const parsed = extractVideoFileKeyFromInput(doc.img);
  if (parsed && parsed.fileKey === fileKey) return true;
  return false;
}

export function docAllowsVideoKeyOrEncrypted(
  doc: Record<string, any> | null | undefined,
  fileKey: string
): boolean {
  if (!doc || typeof doc.img !== 'string' || !fileKey) return false;
  if (doc.img.startsWith('e2ee:v1:')) return true;
  return messageDocReferencesVideoKey(doc, fileKey);
}

async function getVideoTicketHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`wasechat-video-ticket-v1:${secret}`) as BufferSource
  );
  return crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signVideoTicket(payload: VideoTicketPayload, secret: string): Promise<string> {
  if (!secret || secret.length < 16) {
    throw new Error('Video ticket signing secret is missing');
  }
  const enc = new TextEncoder();
  const body = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await getVideoTicketHmacKey(secret);
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, enc.encode(body) as BufferSource)
  );
  return `${body}.${bytesToBase64Url(sig)}`;
}

export async function verifyVideoTicket(
  ticket: string,
  expectedFileKey: string,
  secret: string,
  nowMs = Date.now()
): Promise<VideoTicketPayload> {
  if (!secret || secret.length < 16) {
    throw new Error('動画チケット検証シークレットが未設定です');
  }
  if (!ticket || typeof ticket !== 'string' || ticket.length > 1024 || !ticket.includes('.')) {
    throw new Error('動画再生チケット形式が不正です');
  }
  const parts = ticket.split('.');
  if (parts.length !== 2) {
    throw new Error('動画再生チケット形式が不正です');
  }
  const [body, sigB64] = parts;
  if (!isValidBase64Url(body, 768) || !isValidBase64Url(sigB64, 128)) {
    throw new Error('動画再生チケット文字種が不正です');
  }
  const enc = new TextEncoder();
  const key = await getVideoTicketHmacKey(secret);
  const sigBytes = base64UrlToBytes(sigB64);
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes as BufferSource,
    enc.encode(body) as BufferSource
  );
  if (!ok) {
    throw new Error('動画再生チケットの署名が無効です');
  }
  let payload: VideoTicketPayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body)));
  } catch {
    throw new Error('動画再生チケットの解析に失敗しました');
  }
  if (!payload || typeof payload.k !== 'string' || payload.k !== expectedFileKey) {
    throw new Error('動画再生チケットの対象キーが一致しません');
  }
  if (typeof payload.u !== 'string' || !payload.u) {
    throw new Error('動画再生チケットのユーザー情報が不正です');
  }
  const expectedPrivateFlag = expectedFileKey.startsWith('private_videos/') ? 1 : 0;
  if (payload.p !== expectedPrivateFlag) {
    throw new Error('動画再生チケットの公開区分が一致しません');
  }
  if (typeof payload.e !== 'number' || !Number.isFinite(payload.e) || nowMs > payload.e) {
    throw new Error('動画再生チケットの有効期限が切れています');
  }
  return payload;
}
