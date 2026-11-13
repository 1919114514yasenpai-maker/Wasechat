/// <reference types="vite/client" />
import { safeStorage } from './storage';

export interface PasskeyInfo {
  id: string; // Base64URL encoded credential ID
  userId: string;
  userName?: string;
  publicKey?: string; // Base64URL encoded SPKI public key
  algorithm?: number; // COSE algorithm ID (-7 ES256, -257 RS256)
  issuer?: string;
  createdAt: number;
  label?: string;
}

const CLOUDFLARE_PASSKEY_BASE = (
  import.meta.env?.VITE_CLOUDFLARE_PASSKEY_URL || '/api/passkey'
).replace(/\/+$/, '');

export function getPasskeyIssuerName(): string {
  return import.meta.env?.VITE_CLOUDFLARE_PASSKEY_URL
    ? 'Cloudflare Workers (FIDO2)'
    : 'Cloudflare/WebAuthn サーバー';
}

// ArrayBuffer <-> Base64URL utilities
export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function base64UrlToBuffer(base64url: string): ArrayBuffer {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// ブラウザがパスキー（WebAuthn）に対応しているか判定
export async function isPasskeySupported(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!window.PublicKeyCredential) return false;
  if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch (e) {
    return false;
  }
}

// パスキーのローカル保存キャッシュの取得
const LOCAL_PASSKEYS_KEY = 'wase_passkeys_cache';

export function getLocalPasskeys(): PasskeyInfo[] {
  try {
    const raw = safeStorage.getItem(LOCAL_PASSKEYS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export function saveLocalPasskey(passkey: PasskeyInfo) {
  const current = getLocalPasskeys();
  const filtered = current.filter(p => p.id !== passkey.id);
  filtered.push(passkey);
  safeStorage.setItem(LOCAL_PASSKEYS_KEY, JSON.stringify(filtered));
}

export function removeLocalPasskey(credentialId: string) {
  const current = getLocalPasskeys();
  const filtered = current.filter(p => p.id !== credentialId);
  safeStorage.setItem(LOCAL_PASSKEYS_KEY, JSON.stringify(filtered));
}

async function postPasskeyApi<T = any>(path: string, body: Record<string, any>): Promise<T> {
  const res = await fetch(`${CLOUDFLARE_PASSKEY_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `パスキー発行サーバーエラー (${res.status})`);
  }
  return data as T;
}

// パスキー（Cloudflare / FIDO2 チャレンジ発行・検証付き）の登録
export async function registerPasskey(userId: string, userName?: string, label?: string): Promise<PasskeyInfo> {
  if (!window.PublicKeyCredential) {
    throw new Error('このブラウザまたは端末はパスキーに対応していません。');
  }

  // 1. Cloudflare / WebAuthn バックエンドから暗号化チャレンジとオプションを取得
  const optionsResp = await postPasskeyApi<any>('/register/options', {
    userId,
    userName: userName || userId,
    rpId: window.location.hostname,
    origin: window.location.origin
  });

  const creationOptions: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToBuffer(optionsResp.challenge),
    rp: {
      name: optionsResp.rp?.name || 'Wasechat',
      id: optionsResp.rp?.id || window.location.hostname
    },
    user: {
      id: base64UrlToBuffer(optionsResp.user.id),
      name: optionsResp.user.name || userId,
      displayName: optionsResp.user.displayName || userName || userId
    },
    pubKeyCredParams: optionsResp.pubKeyCredParams || [
      { alg: -7, type: 'public-key' },   // ES256
      { alg: -257, type: 'public-key' }  // RS256
    ],
    authenticatorSelection: optionsResp.authenticatorSelection || {
      authenticatorAttachment: 'platform',
      userVerification: 'preferred',
      residentKey: 'preferred'
    },
    timeout: optionsResp.timeout || 60000,
    attestation: 'none'
  };

  // 2. 端末の生体認証（Touch ID / Face ID / Windows Hello）で公開鍵ペアを生成
  const credential = await navigator.credentials.create({
    publicKey: creationOptions
  }) as PublicKeyCredential;

  if (!credential) {
    throw new Error('パスキーの作成がキャンセルされました。');
  }

  const attestationRes = credential.response as AuthenticatorAttestationResponse;
  const spkiBuffer = typeof attestationRes.getPublicKey === 'function' ? attestationRes.getPublicKey() : null;
  const publicKeyAlgorithm =
    typeof attestationRes.getPublicKeyAlgorithm === 'function'
      ? attestationRes.getPublicKeyAlgorithm()
      : -7;
  const publicKeyB64 = spkiBuffer ? bufferToBase64Url(spkiBuffer) : '';
  const credentialId = bufferToBase64Url(credential.rawId);

  // 3. Cloudflare / WebAuthn バックエンドでチャレンジと公開鍵を検証・発行確定
  const verifyResp = await postPasskeyApi<any>('/register/verify', {
    challengeToken: optionsResp.challengeToken,
    origin: window.location.origin,
    label: label || 'Cloudflare FIDO2 パスキー',
    credential: {
      id: credentialId,
      rawId: credentialId,
      type: credential.type,
      response: {
        clientDataJSON: bufferToBase64Url(attestationRes.clientDataJSON),
        attestationObject: bufferToBase64Url(attestationRes.attestationObject),
        publicKey: publicKeyB64,
        publicKeyAlgorithm
      }
    }
  });

  const passkeyInfo: PasskeyInfo = {
    id: credentialId,
    userId,
    userName: userName || userId,
    publicKey: verifyResp?.passkey?.publicKey || publicKeyB64,
    algorithm: verifyResp?.passkey?.algorithm ?? publicKeyAlgorithm,
    issuer: verifyResp?.provider === 'cloudflare-workers'
      ? `Cloudflare Workers (${verifyResp.edgeColo || 'EDGE'})`
      : (verifyResp?.passkey?.issuer || 'Wasechat FIDO2 WebAuthn'),
    createdAt: verifyResp?.passkey?.createdAt || Date.now(),
    label: label || '生体認証 (Touch ID / Face ID / 端末)'
  };

  saveLocalPasskey(passkeyInfo);
  return passkeyInfo;
}

// パスキーによる認証・署名検証ログイン
export async function authenticatePasskey(
  allowIds?: string[],
  lookupCredential?: (credentialId: string) => { userId?: string; publicKey?: string; algorithm?: number } | undefined
): Promise<{ credentialId: string; userId?: string; signatureVerified?: boolean; provider?: string }> {
  if (!window.PublicKeyCredential) {
    throw new Error('このブラウザまたは端末はパスキーに対応していません。');
  }

  // 1. Cloudflare / WebAuthn バックエンドから認証用チャレンジを取得
  const optionsResp = await postPasskeyApi<any>('/login/options', {
    allowIds,
    rpId: window.location.hostname,
    origin: window.location.origin
  });

  const allowCredentials = allowIds && allowIds.length > 0
    ? allowIds.map(id => ({
        id: base64UrlToBuffer(id),
        type: 'public-key' as const
      }))
    : undefined;

  const requestOptions: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToBuffer(optionsResp.challenge),
    rpId: optionsResp.rpId || window.location.hostname,
    userVerification: 'preferred',
    timeout: optionsResp.timeout || 60000,
    allowCredentials
  };

  // 2. 端末の生体認証でチャレンジに署名
  const assertion = await navigator.credentials.get({
    publicKey: requestOptions
  }) as PublicKeyCredential;

  if (!assertion) {
    throw new Error('パスキー認証がキャンセルされました。');
  }

  const assertionRes = assertion.response as AuthenticatorAssertionResponse;
  const credentialId = bufferToBase64Url(assertion.rawId);

  const localList = getLocalPasskeys();
  const localMatched = localList.find(p => p.id === credentialId);
  const externalMatched = lookupCredential ? lookupCredential(credentialId) : undefined;
  const matchedPublicKey = externalMatched?.publicKey || localMatched?.publicKey;
  const matchedAlgorithm = externalMatched?.algorithm ?? localMatched?.algorithm ?? -7;

  // 3. Cloudflare / WebAuthn バックエンドで署名・チャレンジを検証
  const verifyResp = await postPasskeyApi<any>('/login/verify', {
    challengeToken: optionsResp.challengeToken,
    origin: window.location.origin,
    publicKey: matchedPublicKey,
    algorithm: matchedAlgorithm,
    credential: {
      id: credentialId,
      rawId: credentialId,
      type: assertion.type,
      response: {
        clientDataJSON: bufferToBase64Url(assertionRes.clientDataJSON),
        authenticatorData: bufferToBase64Url(assertionRes.authenticatorData),
        signature: bufferToBase64Url(assertionRes.signature),
        userHandle: assertionRes.userHandle ? bufferToBase64Url(assertionRes.userHandle) : null
      }
    }
  });

  return {
    credentialId,
    userId: externalMatched?.userId || localMatched?.userId,
    signatureVerified: Boolean(verifyResp?.signatureVerified),
    provider: verifyResp?.provider
  };
}
