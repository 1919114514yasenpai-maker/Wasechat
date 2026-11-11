import { safeStorage } from './storage';

export interface PasskeyInfo {
  id: string; // Base64URL encoded credential ID
  userId: string;
  userName?: string;
  createdAt: number;
  label?: string;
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

// パスキー（生体認証/画面ロック）の登録
export async function registerPasskey(userId: string, userName?: string, label?: string): Promise<PasskeyInfo> {
  if (!window.PublicKeyCredential) {
    throw new Error('このブラウザまたは端末はパスキーに対応していません。');
  }

  const challenge = window.crypto.getRandomValues(new Uint8Array(32));
  const userIdBuffer = new TextEncoder().encode(userId);

  const creationOptions: PublicKeyCredentialCreationOptions = {
    challenge,
    rp: {
      name: 'Wasechat',
      id: window.location.hostname
    },
    user: {
      id: userIdBuffer,
      name: userId,
      displayName: userName || userId
    },
    pubKeyCredParams: [
      { alg: -7, type: 'public-key' },   // ES256
      { alg: -257, type: 'public-key' }  // RS256
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform', // Touch ID / Face ID / Windows Hello
      userVerification: 'preferred',
      residentKey: 'preferred'
    },
    timeout: 60000,
    attestation: 'none'
  };

  const credential = await navigator.credentials.create({
    publicKey: creationOptions
  }) as PublicKeyCredential;

  if (!credential) {
    throw new Error('パスキーの作成がキャンセルされました。');
  }

  const credentialId = bufferToBase64Url(credential.rawId);
  const passkeyInfo: PasskeyInfo = {
    id: credentialId,
    userId,
    userName: userName || userId,
    createdAt: Date.now(),
    label: label || '生体認証 (Touch ID / Face ID / 端末)'
  };

  saveLocalPasskey(passkeyInfo);
  return passkeyInfo;
}

// パスキーによる認証・ログイン
export async function authenticatePasskey(allowIds?: string[]): Promise<{ credentialId: string; userId?: string }> {
  if (!window.PublicKeyCredential) {
    throw new Error('このブラウザまたは端末はパスキーに対応していません。');
  }

  const challenge = window.crypto.getRandomValues(new Uint8Array(32));
  const allowCredentials = allowIds && allowIds.length > 0
    ? allowIds.map(id => ({
        id: base64UrlToBuffer(id),
        type: 'public-key' as const
      }))
    : undefined;

  const requestOptions: PublicKeyCredentialRequestOptions = {
    challenge,
    rpId: window.location.hostname,
    userVerification: 'preferred',
    timeout: 60000,
    allowCredentials
  };

  const assertion = await navigator.credentials.get({
    publicKey: requestOptions
  }) as PublicKeyCredential;

  if (!assertion) {
    throw new Error('パスキー認証がキャンセルされました。');
  }

  const credentialId = bufferToBase64Url(assertion.rawId);
  
  // ローカルキャッシュからユーザーIDを照合
  const localList = getLocalPasskeys();
  const matched = localList.find(p => p.id === credentialId);

  return {
    credentialId,
    userId: matched?.userId
  };
}
