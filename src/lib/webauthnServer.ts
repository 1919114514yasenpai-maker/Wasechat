// Zero-dependency FIDO2 / WebAuthn server verification helper using Web Crypto API
// Compatible with both Node 20+ (server.ts) and Cloudflare Workers.

export interface ChallengePayload {
  challenge: string;
  userId?: string;
  rpId: string;
  origin: string;
  type: 'register' | 'authenticate';
  exp: number;
  nonce: string;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function base64UrlToBytes(base64url: string): Uint8Array {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signChallengeToken(payload: ChallengePayload, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const body = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await getHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
  return `${body}.${bytesToBase64Url(sig)}`;
}

export async function verifyChallengeToken(token: string, secret: string): Promise<ChallengePayload> {
  if (!token || !token.includes('.')) {
    throw new Error('無効なチャレンジトークンです');
  }
  const [body, sigB64] = token.split('.');
  const enc = new TextEncoder();
  const key = await getHmacKey(secret);
  const sigBytes = base64UrlToBytes(sigB64);
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes as BufferSource,
    enc.encode(body) as BufferSource
  );
  if (!ok) {
    throw new Error('チャレンジトークンの署名検証に失敗しました');
  }
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body))) as ChallengePayload;
  if (!payload.exp || Date.now() > payload.exp) {
    throw new Error('パスキーの認証有効期限が切れました。もう一度お試しください');
  }
  return payload;
}

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return new Uint8Array(digest);
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

// Convert ASN.1 DER ECDSA signature from WebAuthn authenticator to IEEE P1363 raw (r || s)
export function derEcdsaToP1363(der: Uint8Array, coordinateSize = 32): Uint8Array {
  if (der.length < 8 || der[0] !== 0x30) {
    throw new Error('不正なECDSA署名形式です');
  }
  let offset = 2;
  if (der[1] & 0x80) {
    const lenBytes = der[1] & 0x7f;
    offset = 2 + lenBytes;
  }
  if (der[offset] !== 0x02) throw new Error('ECDSA署名(r)の解析に失敗しました');
  const rLen = der[offset + 1];
  const rStart = offset + 2;
  const rBytes = der.slice(rStart, rStart + rLen);
  offset = rStart + rLen;

  if (der[offset] !== 0x02) throw new Error('ECDSA署名(s)の解析に失敗しました');
  const sLen = der[offset + 1];
  const sStart = offset + 2;
  const sBytes = der.slice(sStart, sStart + sLen);

  const out = new Uint8Array(coordinateSize * 2);
  const rTrim = rBytes.length > coordinateSize ? rBytes.slice(rBytes.length - coordinateSize) : rBytes;
  const sTrim = sBytes.length > coordinateSize ? sBytes.slice(sBytes.length - coordinateSize) : sBytes;
  out.set(rTrim, coordinateSize - rTrim.length);
  out.set(sTrim, coordinateSize * 2 - sTrim.length);
  return out;
}

export function parseAuthData(authData: Uint8Array): {
  rpIdHash: Uint8Array;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  signCount: number;
} {
  if (authData.length < 37) {
    throw new Error('authenticatorDataが不正です');
  }
  const rpIdHash = authData.slice(0, 32);
  const flags = authData[32];
  const signCount =
    ((authData[33] << 24) | (authData[34] << 16) | (authData[35] << 8) | authData[36]) >>> 0;
  return {
    rpIdHash,
    flags,
    userPresent: (flags & 0x01) !== 0,
    userVerified: (flags & 0x04) !== 0,
    signCount
  };
}

// Minimal CBOR map decoder for WebAuthn attestationObject -> authData extraction
export function extractAuthDataFromAttestation(attestationObjectB64: string): Uint8Array | null {
  try {
    const bytes = base64UrlToBytes(attestationObjectB64);
    // Look for "authData" ASCII key (68 61 75 74 68 44 61 74 61 -> preceded by 0x68 'h' length 8)
    const target = [0x68, 0x61, 0x75, 0x74, 0x68, 0x44, 0x61, 0x74, 0x61];
    for (let i = 0; i <= bytes.length - target.length - 3; i++) {
      let match = true;
      for (let j = 0; j < target.length; j++) {
        if (bytes[i + j] !== target[j]) {
          match = false;
          break;
        }
      }
      if (!match) continue;
      const pos = i + target.length;
      const major = bytes[pos] >> 5;
      const info = bytes[pos] & 0x1f;
      if (major !== 2) continue; // byte string
      let len = 0;
      let dataStart = pos + 1;
      if (info < 24) {
        len = info;
      } else if (info === 24) {
        len = bytes[pos + 1];
        dataStart = pos + 2;
      } else if (info === 25) {
        len = (bytes[pos + 1] << 8) | bytes[pos + 2];
        dataStart = pos + 3;
      } else {
        continue;
      }
      if (dataStart + len <= bytes.length && len >= 37) {
        return bytes.slice(dataStart, dataStart + len);
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function verifyClientDataAndRp(
  clientDataJSONB64: string,
  expectedType: 'webauthn.create' | 'webauthn.get',
  expectedChallenge: string,
  expectedOrigin: string
) {
  const clientDataRaw = base64UrlToBytes(clientDataJSONB64);
  const clientData = JSON.parse(new TextDecoder().decode(clientDataRaw));
  if (clientData.type !== expectedType) {
    throw new Error(`WebAuthn type mismatch: ${clientData.type}`);
  }
  if (clientData.challenge !== expectedChallenge) {
    throw new Error('チャレンジ値が一致しません');
  }
  if (expectedOrigin && clientData.origin !== expectedOrigin) {
    throw new Error(`オリジン不一致: ${clientData.origin}`);
  }
  return { clientData, clientDataRaw };
}

export async function verifyWebAuthnAssertionSignature(params: {
  publicKeySpkiB64: string;
  algorithm: number;
  authenticatorDataB64: string;
  clientDataJSONB64: string;
  signatureB64: string;
  rpId: string;
}): Promise<boolean> {
  const { publicKeySpkiB64, algorithm, authenticatorDataB64, clientDataJSONB64, signatureB64, rpId } = params;
  const authData = base64UrlToBytes(authenticatorDataB64);
  const parsed = parseAuthData(authData);
  const expectedRpHash = await sha256(new TextEncoder().encode(rpId));
  if (!constantTimeEqual(parsed.rpIdHash, expectedRpHash)) {
    throw new Error('RP IDハッシュが一致しません');
  }
  if (!parsed.userPresent) {
    throw new Error('ユーザー確認フラグ(UP)が無効です');
  }

  const clientDataHash = await sha256(base64UrlToBytes(clientDataJSONB64));
  const signedData = new Uint8Array(authData.length + clientDataHash.length);
  signedData.set(authData, 0);
  signedData.set(clientDataHash, authData.length);

  const spkiBytes = base64UrlToBytes(publicKeySpkiB64);
  const sigBytes = base64UrlToBytes(signatureB64);

  if (algorithm === -7) {
    // ES256 (ECDSA P-256 + SHA-256)
    const key = await crypto.subtle.importKey(
      'spki',
      spkiBytes as BufferSource,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const p1363Sig = derEcdsaToP1363(sigBytes, 32);
    return crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      p1363Sig as BufferSource,
      signedData as BufferSource
    );
  }

  if (algorithm === -257) {
    // RS256 (RSASSA-PKCS1-v1_5 + SHA-256)
    const key = await crypto.subtle.importKey(
      'spki',
      spkiBytes as BufferSource,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    return crypto.subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      key,
      sigBytes as BufferSource,
      signedData as BufferSource
    );
  }

  throw new Error(`未対応の公開鍵アルゴリズムです: ${algorithm}`);
}
