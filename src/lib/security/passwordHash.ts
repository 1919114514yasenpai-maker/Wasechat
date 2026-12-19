import {
  pqHashSecret,
  pqSaltedHashSecret,
  verifyPqSaltedSecret,
  isSecureHashFormat,
  constantTimeStringEqual,
} from './quantumCrypto';

// Legacy SHA-256 implementation kept read-only for backward verification of pre-migration hashes
export function hashSHA256(ascii: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const words: number[] = [];
  const asciiLength = ascii.length;
  for (let i = 0; i < asciiLength * 8; i += 8) {
    words[i >> 5] |= (ascii.charCodeAt(i / 8) & 0xff) << (24 - (i % 32));
  }

  const maxWordLength = ((asciiLength + 8) >> 6) + 1 << 4;
  words[asciiLength >> 2] |= 128 << (24 - ((asciiLength % 4) * 8));
  words[maxWordLength - 1] = asciiLength * 8;

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  const w = new Array(64);
  for (let i = 0; i < words.length; i += 16) {
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let j = 0; j < 64; j++) {
      if (j < 16) {
        w[j] = words[i + j] || 0;
      } else {
        const s0 = rightRotate(w[j - 15], 7) ^ rightRotate(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        const s1 = rightRotate(w[j - 2], 17) ^ rightRotate(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
      }

      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + k[j] + w[j]) | 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }

  const hex = (value: number) => {
    let s = '';
    for (let i = 0; i < 4; i++) {
      const b = (value >>> (24 - i * 8)) & 0xff;
      s += (b < 16 ? '0' : '') + b.toString(16);
    }
    return s;
  };

  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4) + hex(h5) + hex(h6) + hex(h7);
}

export const PBKDF2_V1_ITERATIONS = 600000;
const PBKDF2_V1_PREFIX = 'pbkdf2:v1:';
const PBKDF2_V1_RE = /^pbkdf2:v1:(\d{5,7}):([0-9a-f]{32}):([0-9a-f]{64})$/i;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

function getWebCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is not available in this environment');
}

export const isPbkdf2Hash = (str: string): boolean => {
  return typeof str === 'string' && PBKDF2_V1_RE.test(str);
};

export const needsPasswordRehash = (storedAnswer: string): boolean => {
  if (!storedAnswer) return false;
  const match = PBKDF2_V1_RE.exec(String(storedAnswer));
  if (!match) return true;
  return parseInt(match[1], 10) < PBKDF2_V1_ITERATIONS;
};

export const isSHA256 = (str: string): boolean => {
  return isPbkdf2Hash(str) || isSecureHashFormat(str);
};

export const hashNewInput = (str: string): string => {
  if (!str) return '';
  return pqSaltedHashSecret(str);
};

async function derivePbkdf2Hex(
  secret: string,
  salt: Uint8Array,
  iterations: number
): Promise<string> {
  const cryptoObj = getWebCrypto();
  const keyMaterial = await cryptoObj.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBuffer = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  const bits = await cryptoObj.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export const hashPasswordPbkdf2Async = async (
  str: string,
  iterations: number = PBKDF2_V1_ITERATIONS
): Promise<string> => {
  const trimmed = str.trim();
  if (!trimmed) return '';
  const safeIterations = Math.max(100000, Math.min(2000000, Math.floor(iterations)));
  const salt = new Uint8Array(16);
  getWebCrypto().getRandomValues(salt);
  const derivedHex = await derivePbkdf2Hex(trimmed, salt, safeIterations);
  return `${PBKDF2_V1_PREFIX}${safeIterations}:${bytesToHex(salt)}:${derivedHex}`;
};

export const verifyPasswordPbkdf2Async = async (
  inputAnswer: string,
  storedAnswer: string
): Promise<boolean> => {
  if (!inputAnswer || !storedAnswer) return false;
  const match = PBKDF2_V1_RE.exec(String(storedAnswer));
  if (!match) return false;
  const iterations = parseInt(match[1], 10);
  if (!Number.isFinite(iterations) || iterations < 100000 || iterations > 2000000) return false;
  const salt = hexToBytes(match[2]);
  if (!salt) return false;
  const expectedHex = match[3].toLowerCase();
  const actualHex = await derivePbkdf2Hex(inputAnswer.trim(), salt, iterations);
  return constantTimeStringEqual(expectedHex, actualHex);
};

export const checkAnswer = (inputAnswer: string, storedAnswer: string): boolean => {
  if (!storedAnswer || !inputAnswer) return false;
  const trimmedInput = inputAnswer.trim();
  const stored = String(storedAnswer);
  if (isPbkdf2Hash(stored)) return false;
  if (stored.startsWith('v4:')) {
    return verifyPqSaltedSecret(trimmedInput, stored);
  }
  const storedLower = stored.toLowerCase();
  if (!isSecureHashFormat(storedLower)) return false;
  if (constantTimeStringEqual(storedLower, pqHashSecret(trimmedInput))) return true;
  if (constantTimeStringEqual(storedLower, hashSHA256('wasechat_salt_v2_' + trimmedInput))) return true;
  if (constantTimeStringEqual(storedLower, hashSHA256(trimmedInput))) return true;
  return false;
};

export const checkAnswerAsync = async (
  inputAnswer: string,
  storedAnswer: string
): Promise<boolean> => {
  if (!storedAnswer || !inputAnswer) return false;
  if (isPbkdf2Hash(storedAnswer)) {
    return verifyPasswordPbkdf2Async(inputAnswer, storedAnswer);
  }
  return checkAnswer(inputAnswer, storedAnswer);
};
