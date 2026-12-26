import { deriveDmAesKey, type StoredE2eeKeyPair } from './e2ee';

export const SEALED_ENVELOPE_PREFIX = 'sealed:v1:';
export const SEALED_MAX_ENVELOPE_LENGTH = 130000;
export const SEALED_TIME_BUCKET_MS = 5 * 60 * 1000;

const SAFE_ID_RE = /^[a-zA-Z0-9_\-]{1,48}$/;
const SAFE_MSG_ID_RE = /^msg_[a-zA-Z0-9_\-]{1,124}$/;
const SAFE_PUBKEY_RE = /^[A-Za-z0-9_\-]{60,120}$/;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isSealedEnvelope(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(SEALED_ENVELOPE_PREFIX);
}

export function roundTimestampToBucket(tsMs: number, bucketMs: number = SEALED_TIME_BUCKET_MS): number {
  const safeTs = Number.isFinite(tsMs) && tsMs > 0 ? tsMs : Date.now();
  const safeBucket = Number.isFinite(bucketMs) && bucketMs > 0 ? bucketMs : SEALED_TIME_BUCKET_MS;
  return Math.floor(safeTs / safeBucket) * safeBucket;
}

export function buildCanonicalDmRoomId(userA: string, userB: string): string {
  return [String(userA || ''), String(userB || '')].sort().reduce((acc, id, idx) => (idx === 0 ? `dm_${id}` : `${acc}_${id}`), '');
}

function matchesDmPair(dmRoomId: string, userA: string, userB: string): boolean {
  if (!dmRoomId || !userA || !userB || userA === userB) return false;
  return dmRoomId === `dm_${userA}_${userB}` || dmRoomId === `dm_${userB}_${userA}`;
}

async function deriveOuterAesKey(
  privKey: CryptoKey,
  otherPubRawBytes: Uint8Array,
  ephPubB64: string,
  recipientPubB64: string
): Promise<CryptoKey> {
  const otherPubKey = await crypto.subtle.importKey(
    'raw',
    otherPubRawBytes as BufferSource,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: otherPubKey },
    privKey,
    256
  );
  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const enc = new TextEncoder();
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: enc.encode('wasechat-sealed-v1') as BufferSource,
      info: enc.encode(`${ephPubB64}:${recipientPubB64}`) as BufferSource,
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface SealSenderParams {
  senderId: string;
  recipientId: string;
  dmRoomId: string;
  msgId: string;
  time: number;
  text: string;
  img?: string | null;
  isSticker?: boolean;
  viewOnce?: boolean;
  senderKeyPair: StoredE2eeKeyPair;
  recipientPubB64: string;
}

export interface UnsealedSenderMessage {
  msgId: string;
  dmRoomId: string;
  senderId: string;
  senderPubKey: string;
  time: number;
  text: string;
  img: string | null;
  isSticker: boolean;
  viewOnce: boolean;
}

export interface UnsealSenderParams {
  envelope: string;
  myUserId: string;
  recipientKeyPairs: StoredE2eeKeyPair[];
  getKnownSenderPubKeys?: (senderId: string) => string[];
}

export async function sealSenderEnvelope(params: SealSenderParams): Promise<string> {
  const {
    senderId,
    recipientId,
    dmRoomId,
    msgId,
    time,
    text,
    img = null,
    isSticker = false,
    viewOnce = false,
    senderKeyPair,
    recipientPubB64,
  } = params;

  if (!SAFE_ID_RE.test(senderId) || !SAFE_ID_RE.test(recipientId)) {
    throw new Error('送受信者IDが不正です');
  }
  if (!matchesDmPair(dmRoomId, senderId, recipientId)) {
    throw new Error('DMルームIDが不正です');
  }
  if (!SAFE_MSG_ID_RE.test(msgId)) {
    throw new Error('メッセージIDが不正です');
  }
  if (!senderKeyPair?.privJwk || !SAFE_PUBKEY_RE.test(senderKeyPair.pubB64 || '')) {
    throw new Error('送信者のE2EE鍵が準備できていません');
  }
  const cleanRecipientPub = String(recipientPubB64 || '').trim();
  if (!SAFE_PUBKEY_RE.test(cleanRecipientPub)) {
    throw new Error('相手のE2EE公開鍵が見つかりません');
  }

  // Inner layer: pairwise ECDH-derived AES-GCM authenticates senderId unforgeably
  const pairwiseKey = await deriveDmAesKey(senderKeyPair, cleanRecipientPub, dmRoomId);
  if (!pairwiseKey) {
    throw new Error('送信者認証用のE2EE鍵導出に失敗しました');
  }
  const enc = new TextEncoder();
  const innerIv = crypto.getRandomValues(new Uint8Array(12));
  const innerAad = enc.encode(`sealed-inner:v1:${dmRoomId}:${senderId}:${recipientId}`);
  const innerJson = JSON.stringify({
    v: 1,
    text: String(text || ''),
    img: img ? String(img) : null,
    isSticker: Boolean(isSticker),
    viewOnce: Boolean(viewOnce),
    msgId,
    time: Number(time) || Date.now(),
  });
  const innerCt = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: innerIv as BufferSource, additionalData: innerAad as BufferSource },
      pairwiseKey,
      enc.encode(innerJson) as BufferSource
    )
  );
  const innerBundle = `${bytesToBase64Url(innerIv)}.${bytesToBase64Url(innerCt)}`;

  // Outer layer: fresh ephemeral ECDH P-256 hides senderId, senderPubKey, dmRoomId, and inner payload
  const ephPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const ephPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', ephPair.publicKey));
  const ephPubB64 = bytesToBase64Url(ephPubRaw);
  const outerKey = await deriveOuterAesKey(
    ephPair.privateKey,
    base64UrlToBytes(cleanRecipientPub),
    ephPubB64,
    cleanRecipientPub
  );

  const outerIv = crypto.getRandomValues(new Uint8Array(12));
  const outerAad = enc.encode(`sealed-outer:v1:${ephPubB64}`);
  const outerJson = JSON.stringify({
    v: 1,
    senderId,
    senderPubKey: senderKeyPair.pubB64,
    dmRoomId,
    msgId,
    time: Number(time) || Date.now(),
    viewOnce: Boolean(viewOnce),
    inner: innerBundle,
  });
  const outerCt = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: outerIv as BufferSource, additionalData: outerAad as BufferSource },
      outerKey,
      enc.encode(outerJson) as BufferSource
    )
  );

  const envelope = `${SEALED_ENVELOPE_PREFIX}${ephPubB64}:${bytesToBase64Url(outerIv)}:${bytesToBase64Url(outerCt)}`;
  if (envelope.length > SEALED_MAX_ENVELOPE_LENGTH) {
    throw new Error('匿名封筒のサイズ上限を超えました（画像を小さくしてください）');
  }
  return envelope;
}

export async function unsealSenderEnvelope(params: UnsealSenderParams): Promise<UnsealedSenderMessage | null> {
  const { envelope, myUserId, recipientKeyPairs, getKnownSenderPubKeys } = params;
  if (!isSealedEnvelope(envelope) || !SAFE_ID_RE.test(myUserId)) return null;
  if (!Array.isArray(recipientKeyPairs) || recipientKeyPairs.length === 0) return null;

  const parts = envelope.slice(SEALED_ENVELOPE_PREFIX.length).split(':');
  if (parts.length !== 3) return null;
  const [ephPubB64, outerIvB64, outerCtB64] = parts;
  if (!SAFE_PUBKEY_RE.test(ephPubB64) || !outerIvB64 || !outerCtB64) return null;

  let ephPubBytes: Uint8Array;
  let outerIv: Uint8Array;
  let outerCt: Uint8Array;
  try {
    ephPubBytes = base64UrlToBytes(ephPubB64);
    outerIv = base64UrlToBytes(outerIvB64);
    outerCt = base64UrlToBytes(outerCtB64);
  } catch {
    return null;
  }
  if (outerIv.length !== 12) return null;

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const outerAad = enc.encode(`sealed-outer:v1:${ephPubB64}`);

  let matchedKp: StoredE2eeKeyPair | null = null;
  let outerPayload: any = null;

  for (const kp of recipientKeyPairs) {
    if (!kp?.privJwk || !SAFE_PUBKEY_RE.test(kp.pubB64 || '')) continue;
    try {
      const privKey = await crypto.subtle.importKey(
        'jwk',
        kp.privJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveBits']
      );
      const outerKey = await deriveOuterAesKey(privKey, ephPubBytes, ephPubB64, kp.pubB64);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: outerIv as BufferSource, additionalData: outerAad as BufferSource },
        outerKey,
        outerCt as BufferSource
      );
      const parsed = JSON.parse(dec.decode(plainBuf));
      if (parsed && parsed.v === 1) {
        matchedKp = kp;
        outerPayload = parsed;
        break;
      }
    } catch {
      continue;
    }
  }

  if (!matchedKp || !outerPayload) return null;

  const senderId = String(outerPayload.senderId || '');
  const senderPubKey = String(outerPayload.senderPubKey || '');
  const dmRoomId = String(outerPayload.dmRoomId || '');
  const msgId = String(outerPayload.msgId || '');
  const innerBundle = String(outerPayload.inner || '');

  if (
    !SAFE_ID_RE.test(senderId) ||
    !SAFE_PUBKEY_RE.test(senderPubKey) ||
    !matchesDmPair(dmRoomId, senderId, myUserId) ||
    !SAFE_MSG_ID_RE.test(msgId) ||
    !innerBundle.includes('.')
  ) {
    return null;
  }

  if (getKnownSenderPubKeys) {
    const knownKeys = getKnownSenderPubKeys(senderId);
    if (knownKeys.length > 0 && !knownKeys.includes(senderPubKey)) {
      return null;
    }
  }

  const [innerIvB64, innerCtB64] = innerBundle.split('.');
  if (!innerIvB64 || !innerCtB64) return null;

  try {
    const pairwiseKey = await deriveDmAesKey(matchedKp, senderPubKey, dmRoomId);
    if (!pairwiseKey) return null;
    const innerIv = base64UrlToBytes(innerIvB64);
    const innerCt = base64UrlToBytes(innerCtB64);
    if (innerIv.length !== 12) return null;
    const innerAad = enc.encode(`sealed-inner:v1:${dmRoomId}:${senderId}:${myUserId}`);
    const innerPlain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: innerIv as BufferSource, additionalData: innerAad as BufferSource },
      pairwiseKey,
      innerCt as BufferSource
    );
    const inner = JSON.parse(dec.decode(innerPlain));
    if (!inner || inner.v !== 1 || inner.msgId !== msgId) return null;

    return {
      msgId,
      dmRoomId,
      senderId,
      senderPubKey,
      time: Number(inner.time || outerPayload.time || Date.now()),
      text: typeof inner.text === 'string' ? inner.text : '',
      img: typeof inner.img === 'string' && inner.img ? inner.img : null,
      isSticker: Boolean(inner.isSticker),
      viewOnce: Boolean(inner.viewOnce),
    };
  } catch {
    return null;
  }
}
