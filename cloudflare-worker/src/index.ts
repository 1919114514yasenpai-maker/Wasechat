// Cloudflare Worker: Wasechat FIDO2 / WebAuthn Passkey Key Issuer & Verifier
// Deployable on Cloudflare Workers Free Tier (no credit card required).
// Optional KV binding: PASSKEY_KV (for replay protection & edge public-key storage)

export interface Env {
  PASSKEY_HMAC_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  PASSKEY_KV?: KVNamespace;
}

interface KVNamespace {
  get(key: string, type?: 'text' | 'json'): Promise<any>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface ChallengePayload {
  challenge: string;
  userId?: string;
  rpId: string;
  origin: string;
  type: 'register' | 'authenticate';
  exp: number;
  nonce: string;
}

const DEFAULT_SECRET = 'wasechat-cloudflare-passkey-ephemeral-secret-change-me';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(base64url: string): Uint8Array {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) base64 += '=';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signChallengeToken(payload: ChallengePayload, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const body = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await getHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body) as BufferSource));
  return `${body}.${bytesToBase64Url(sig)}`;
}

async function verifyChallengeToken(token: string, secret: string): Promise<ChallengePayload> {
  if (!token || !token.includes('.')) throw new Error('Invalid challenge token');
  const [body, sigB64] = token.split('.');
  const enc = new TextEncoder();
  const key = await getHmacKey(secret);
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    base64UrlToBytes(sigB64) as BufferSource,
    enc.encode(body) as BufferSource
  );
  if (!ok) throw new Error('Invalid challenge signature');
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body))) as ChallengePayload;
  if (!payload.exp || Date.now() > payload.exp) throw new Error('Challenge expired');
  return payload;
}

function derEcdsaToP1363(der: Uint8Array, coordinateSize = 32): Uint8Array {
  if (der.length < 8 || der[0] !== 0x30) throw new Error('Invalid ECDSA DER signature');
  let offset = 2;
  if (der[1] & 0x80) offset = 2 + (der[1] & 0x7f);
  if (der[offset] !== 0x02) throw new Error('Invalid ECDSA r');
  const rLen = der[offset + 1];
  const rBytes = der.slice(offset + 2, offset + 2 + rLen);
  offset = offset + 2 + rLen;
  if (der[offset] !== 0x02) throw new Error('Invalid ECDSA s');
  const sLen = der[offset + 1];
  const sBytes = der.slice(offset + 2, offset + 2 + sLen);

  const out = new Uint8Array(coordinateSize * 2);
  const rTrim = rBytes.length > coordinateSize ? rBytes.slice(rBytes.length - coordinateSize) : rBytes;
  const sTrim = sBytes.length > coordinateSize ? sBytes.slice(sBytes.length - coordinateSize) : sBytes;
  out.set(rTrim, coordinateSize - rTrim.length);
  out.set(sTrim, coordinateSize * 2 - sTrim.length);
  return out;
}

function extractAuthDataFromAttestation(attestationObjectB64: string): Uint8Array | null {
  try {
    const bytes = base64UrlToBytes(attestationObjectB64);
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
      if (major !== 2) continue;
      let len = 0;
      let dataStart = pos + 1;
      if (info < 24) len = info;
      else if (info === 24) {
        len = bytes[pos + 1];
        dataStart = pos + 2;
      } else if (info === 25) {
        len = (bytes[pos + 1] << 8) | bytes[pos + 2];
        dataStart = pos + 3;
      } else continue;
      if (dataStart + len <= bytes.length && len >= 37) {
        return bytes.slice(dataStart, dataStart + len);
      }
    }
    return null;
  } catch {
    return null;
  }
}

function corsHeaders(origin: string | null, env: Env): Record<string, string> {
  let allowOrigin = origin || '*';
  if (env.ALLOWED_ORIGINS && origin) {
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
    if (!allowed.includes('*') && !allowed.includes(origin)) {
      allowOrigin = allowed[0] || origin;
    }
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
    'Cache-Control': 'no-store'
  };
}

function jsonResponse(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const reqOrigin = request.headers.get('Origin');
    const headers = corsHeaders(reqOrigin, env);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const secret = env.PASSKEY_HMAC_SECRET || DEFAULT_SECRET;

    try {
      if (request.method === 'GET' && (path === '' || path === '/health' || path === '/api/passkey/health')) {
        return jsonResponse(
          {
            ok: true,
            provider: 'cloudflare-workers',
            edgeColo: (request as any).cf?.colo || 'EDGE',
            kvEnabled: Boolean(env.PASSKEY_KV)
          },
          200,
          headers
        );
      }

      if (request.method === 'POST' && path.endsWith('/register/options')) {
        const body = (await request.json()) as any;
        const userId = String(body.userId || '').trim();
        const userName = String(body.userName || userId).trim();
        const origin = String(body.origin || reqOrigin || '');
        const rpId = String(body.rpId || (origin ? new URL(origin).hostname : url.hostname));
        if (!userId) return jsonResponse({ error: 'userId is required' }, 400, headers);

        const challenge = randomBase64Url(32);
        const nonce = randomBase64Url(16);
        const exp = Date.now() + 5 * 60 * 1000;
        const challengeToken = await signChallengeToken(
          { challenge, userId, rpId, origin, type: 'register', exp, nonce },
          secret
        );

        if (env.PASSKEY_KV) {
          await env.PASSKEY_KV.put(`chal:${nonce}`, '1', { expirationTtl: 300 });
        }

        return jsonResponse(
          {
            provider: 'cloudflare-workers',
            edgeColo: (request as any).cf?.colo || 'EDGE',
            challenge,
            challengeToken,
            rp: { name: 'Wasechat', id: rpId },
            user: {
              id: bytesToBase64Url(new TextEncoder().encode(userId)),
              name: userId,
              displayName: userName
            },
            pubKeyCredParams: [
              { alg: -7, type: 'public-key' },
              { alg: -257, type: 'public-key' }
            ],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              userVerification: 'preferred',
              residentKey: 'preferred'
            },
            timeout: 60000,
            attestation: 'none'
          },
          200,
          headers
        );
      }

      if (request.method === 'POST' && path.endsWith('/register/verify')) {
        const body = (await request.json()) as any;
        const { challengeToken, credential, origin: bodyOrigin, label } = body;
        const payload = await verifyChallengeToken(challengeToken, secret);
        if (payload.type !== 'register') return jsonResponse({ error: 'Invalid challenge type' }, 400, headers);

        if (env.PASSKEY_KV) {
          const exists = await env.PASSKEY_KV.get(`chal:${payload.nonce}`);
          if (!exists) return jsonResponse({ error: 'Challenge already used or expired' }, 400, headers);
          await env.PASSKEY_KV.delete(`chal:${payload.nonce}`);
        }

        const expectedOrigin = String(bodyOrigin || payload.origin || reqOrigin || '');
        const clientData = JSON.parse(new TextDecoder().decode(base64UrlToBytes(credential.response.clientDataJSON)));
        if (clientData.type !== 'webauthn.create') return jsonResponse({ error: 'Type mismatch' }, 400, headers);
        if (clientData.challenge !== payload.challenge) return jsonResponse({ error: 'Challenge mismatch' }, 400, headers);
        if (expectedOrigin && clientData.origin !== expectedOrigin) {
          return jsonResponse({ error: 'Origin mismatch' }, 400, headers);
        }

        if (credential.response.attestationObject) {
          const authData = extractAuthDataFromAttestation(credential.response.attestationObject);
          if (authData) {
            const expectedRpHash = await sha256(new TextEncoder().encode(payload.rpId));
            if (!constantTimeEqual(authData.slice(0, 32), expectedRpHash)) {
              return jsonResponse({ error: 'RP ID hash mismatch' }, 400, headers);
            }
            if ((authData[32] & 0x01) === 0) {
              return jsonResponse({ error: 'User presence flag missing' }, 400, headers);
            }
          }
        }

        const passkeyRecord = {
          id: credential.id,
          userId: payload.userId,
          publicKey: credential.response.publicKey || '',
          algorithm: Number(credential.response.publicKeyAlgorithm ?? -7),
          createdAt: Date.now(),
          label: label || 'Cloudflare FIDO2 パスキー',
          issuer: 'Cloudflare Workers WebAuthn',
          edgeColo: (request as any).cf?.colo || 'EDGE'
        };

        if (env.PASSKEY_KV && passkeyRecord.publicKey) {
          await env.PASSKEY_KV.put(`cred:${credential.id}`, JSON.stringify(passkeyRecord));
        }

        return jsonResponse({ verified: true, provider: 'cloudflare-workers', passkey: passkeyRecord }, 200, headers);
      }

      if (request.method === 'POST' && path.endsWith('/login/options')) {
        const body = (await request.json()) as any;
        const origin = String(body.origin || reqOrigin || '');
        const rpId = String(body.rpId || (origin ? new URL(origin).hostname : url.hostname));
        const allowIds: string[] = Array.isArray(body.allowIds) ? body.allowIds : [];

        const challenge = randomBase64Url(32);
        const nonce = randomBase64Url(16);
        const exp = Date.now() + 5 * 60 * 1000;
        const challengeToken = await signChallengeToken(
          { challenge, rpId, origin, type: 'authenticate', exp, nonce },
          secret
        );

        if (env.PASSKEY_KV) {
          await env.PASSKEY_KV.put(`chal:${nonce}`, '1', { expirationTtl: 300 });
        }

        return jsonResponse(
          {
            provider: 'cloudflare-workers',
            edgeColo: (request as any).cf?.colo || 'EDGE',
            challenge,
            challengeToken,
            rpId,
            userVerification: 'preferred',
            timeout: 60000,
            allowCredentials: allowIds.map((id) => ({ id, type: 'public-key' }))
          },
          200,
          headers
        );
      }

      if (request.method === 'POST' && path.endsWith('/login/verify')) {
        const body = (await request.json()) as any;
        const { challengeToken, credential, origin: bodyOrigin } = body;
        let { publicKey, algorithm } = body;
        const payload = await verifyChallengeToken(challengeToken, secret);
        if (payload.type !== 'authenticate') return jsonResponse({ error: 'Invalid challenge type' }, 400, headers);

        if (env.PASSKEY_KV) {
          const exists = await env.PASSKEY_KV.get(`chal:${payload.nonce}`);
          if (!exists) return jsonResponse({ error: 'Challenge already used or expired' }, 400, headers);
          await env.PASSKEY_KV.delete(`chal:${payload.nonce}`);

          if (!publicKey) {
            const stored = await env.PASSKEY_KV.get(`cred:${credential.id}`, 'json');
            if (stored) {
              publicKey = stored.publicKey;
              algorithm = stored.algorithm;
            }
          }
        }

        const expectedOrigin = String(bodyOrigin || payload.origin || reqOrigin || '');
        const clientDataBytes = base64UrlToBytes(credential.response.clientDataJSON);
        const clientData = JSON.parse(new TextDecoder().decode(clientDataBytes));
        if (clientData.type !== 'webauthn.get') return jsonResponse({ error: 'Type mismatch' }, 400, headers);
        if (clientData.challenge !== payload.challenge) return jsonResponse({ error: 'Challenge mismatch' }, 400, headers);
        if (expectedOrigin && clientData.origin !== expectedOrigin) {
          return jsonResponse({ error: 'Origin mismatch' }, 400, headers);
        }

        const authData = base64UrlToBytes(credential.response.authenticatorData);
        const expectedRpHash = await sha256(new TextEncoder().encode(payload.rpId));
        if (!constantTimeEqual(authData.slice(0, 32), expectedRpHash)) {
          return jsonResponse({ error: 'RP ID hash mismatch' }, 400, headers);
        }
        if ((authData[32] & 0x01) === 0) {
          return jsonResponse({ error: 'User presence flag missing' }, 400, headers);
        }

        let signatureVerified = false;
        if (publicKey) {
          const clientDataHash = await sha256(clientDataBytes);
          const signedData = new Uint8Array(authData.length + clientDataHash.length);
          signedData.set(authData, 0);
          signedData.set(clientDataHash, authData.length);
          const spki = base64UrlToBytes(publicKey);
          const sigBytes = base64UrlToBytes(credential.response.signature);
          const alg = Number(algorithm ?? -7);

          if (alg === -7) {
            const key = await crypto.subtle.importKey(
              'spki',
              spki as BufferSource,
              { name: 'ECDSA', namedCurve: 'P-256' },
              false,
              ['verify']
            );
            signatureVerified = await crypto.subtle.verify(
              { name: 'ECDSA', hash: 'SHA-256' },
              key,
              derEcdsaToP1363(sigBytes, 32) as BufferSource,
              signedData as BufferSource
            );
          } else if (alg === -257) {
            const key = await crypto.subtle.importKey(
              'spki',
              spki as BufferSource,
              { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
              false,
              ['verify']
            );
            signatureVerified = await crypto.subtle.verify(
              { name: 'RSASSA-PKCS1-v1_5' },
              key,
              sigBytes as BufferSource,
              signedData as BufferSource
            );
          }
          if (!signatureVerified) {
            return jsonResponse({ error: 'パスキーの署名検証に失敗しました' }, 401, headers);
          }
        }

        return jsonResponse(
          {
            verified: true,
            signatureVerified,
            provider: 'cloudflare-workers',
            edgeColo: (request as any).cf?.colo || 'EDGE',
            credentialId: credential.id
          },
          200,
          headers
        );
      }

      return jsonResponse({ error: 'Not found' }, 404, headers);
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Cloudflare Worker error' }, 400, headers);
    }
  }
};
