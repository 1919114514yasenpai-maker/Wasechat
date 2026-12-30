import {
  isStrongHmacSecret,
  signChallengeToken,
  verifyChallengeToken,
} from './webauthnServer';
import { isSafeRegexPattern } from '../bots/botEngine';
import { isTrustedPublicHost, resolvePublicBaseUrl } from '@/server/ogpShareRoutes';

describe('Security Hardening Guards', () => {
  describe('isStrongHmacSecret', () => {
    it('rejects empty, short, low-entropy, and placeholder secrets', () => {
      expect(isStrongHmacSecret('')).toBe(false);
      expect(isStrongHmacSecret('short-secret')).toBe(false);
      expect(isStrongHmacSecret('aaaaaaaaaaaaaaaaaaaa')).toBe(false);
      expect(isStrongHmacSecret('CHANGE_ME_TO_A_RANDOM_SECRET')).toBe(false);
      expect(isStrongHmacSecret('your_secret_value_here_12345')).toBe(false);
      expect(isStrongHmacSecret('placeholder-secret-0123456')).toBe(false);
    });

    it('accepts high-entropy random secrets of sufficient length', () => {
      expect(isStrongHmacSecret('k9Vm2Qx8Lp4Zr7Tn1Wc5Yb3Hf6Jd0Ms9')).toBe(true);
    });
  });

  describe('Passkey challenge callerUid binding', () => {
    it('preserves callerUid inside signed challenge token and rejects tampering', async () => {
      const secret = 'k9Vm2Qx8Lp4Zr7Tn1Wc5Yb3Hf6Jd0Ms9';
      const token = await signChallengeToken(
        {
          challenge: 'abcDEF123_-',
          userId: 'alice',
          callerUid: 'firebase-uid-alice',
          rpId: 'wasechat-c6d1f.web.app',
          origin: 'https://wasechat-c6d1f.web.app',
          type: 'register',
          exp: Date.now() + 60_000,
          nonce: 'nonce1234567890ab',
        },
        secret
      );
      const verified = await verifyChallengeToken(token, secret);
      expect(verified.callerUid).toBe('firebase-uid-alice');
      expect(verified.userId).toBe('alice');

      const [body, sig] = token.split('.');
      const tampered = `${body.slice(0, -2)}AA.${sig}`;
      await expect(verifyChallengeToken(tampered, secret)).rejects.toThrow();
    });
  });

  describe('OGP share host validation', () => {
    it('rejects untrusted forwarded host headers and falls back to canonical origin', () => {
      const prevAppUrl = process.env.APP_URL;
      delete process.env.APP_URL;
      try {
        expect(isTrustedPublicHost('evil-attacker.example.com')).toBe(false);
        expect(isTrustedPublicHost('wasechat-c6d1f.web.app')).toBe(true);
        expect(isTrustedPublicHost('localhost:3000')).toBe(true);

        const spoofedReq = {
          protocol: 'https',
          headers: {
            'x-forwarded-host': 'evil.attacker.example',
            'x-forwarded-proto': 'http',
            host: 'evil.attacker.example',
          },
        };
        expect(resolvePublicBaseUrl(spoofedReq)).toBe('https://wasechat-c6d1f.web.app');

        const trustedReq = {
          protocol: 'https',
          headers: {
            host: 'wasechat-c6d1f.web.app',
            'x-forwarded-proto': 'https',
          },
        };
        expect(resolvePublicBaseUrl(trustedReq)).toBe('https://wasechat-c6d1f.web.app');
      } finally {
        if (prevAppUrl !== undefined) {
          process.env.APP_URL = prevAppUrl;
        }
      }
    });
  });

  describe('Custom bot ReDoS regex guard', () => {
    it('rejects nested quantifiers, quantified alternations, backreferences, and excessive quantifiers', () => {
      expect(isSafeRegexPattern('(a+)+$')).toBe(false);
      expect(isSafeRegexPattern('([a-zA-Z]+)*foo')).toBe(false);
      expect(isSafeRegexPattern('(a|aa)+')).toBe(false);
      expect(isSafeRegexPattern('(foo|bar){1,10}')).toBe(false);
      expect(isSafeRegexPattern('(abc)\\1+')).toBe(false);
      expect(isSafeRegexPattern('a+b+c+d+e+f+g+')).toBe(false);
    });

    it('permits normal bounded bot patterns', () => {
      expect(isSafeRegexPattern('^!dice\\s+(\\d{1,3})$')).toBe(true);
      expect(isSafeRegexPattern('hello|hi')).toBe(true);
    });
  });
});
