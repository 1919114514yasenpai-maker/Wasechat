import {
  checkAnswer,
  checkAnswerAsync,
  hashNewInput,
  hashPasswordPbkdf2Async,
  hashSHA256,
  isPbkdf2Hash,
  isSHA256,
  needsPasswordRehash,
} from './passwordHash';

describe('passwordHash verification and salted v4 generation', () => {
  test('generates verifiable salted v4 hashes that differ per invocation', () => {
    const h1 = hashNewInput('WasechatSecret#2026');
    const h2 = hashNewInput('WasechatSecret#2026');
    expect(h1.startsWith('v4:')).toBe(true);
    expect(h2.startsWith('v4:')).toBe(true);
    expect(h1).not.toBe(h2);
    expect(isSHA256(h1)).toBe(true);
    expect(checkAnswer('  WasechatSecret#2026  ', h1)).toBe(true);
    expect(checkAnswer('WrongPassword', h1)).toBe(false);
    expect(needsPasswordRehash(h1)).toBe(true);
  });

  test('supports PBKDF2-SHA256 v1 hashing, async verification, and rehash detection', async () => {
    const h1 = await hashPasswordPbkdf2Async('WasechatPbkdf2#2026');
    const h2 = await hashPasswordPbkdf2Async('WasechatPbkdf2#2026');
    expect(isPbkdf2Hash(h1)).toBe(true);
    expect(h1.length).toBeLessThanOrEqual(128);
    expect(h1).not.toBe(h2);
    expect(isSHA256(h1)).toBe(true);
    expect(needsPasswordRehash(h1)).toBe(false);
    expect(await checkAnswerAsync('  WasechatPbkdf2#2026  ', h1)).toBe(true);
    expect(await checkAnswerAsync('WrongPassword', h1)).toBe(false);

    const lowerIter = await hashPasswordPbkdf2Async('LegacyIter#2026', 100000);
    expect(needsPasswordRehash(lowerIter)).toBe(true);
    expect(await checkAnswerAsync('LegacyIter#2026', lowerIter)).toBe(true);
  });

  test('supports legacy salted and unsalted SHA-256 hashes read-only', async () => {
    const legacySalted = hashSHA256('wasechat_salt_v2_tokyo');
    const legacyRaw = hashSHA256('shinjuku');
    expect(checkAnswer('tokyo', legacySalted)).toBe(true);
    expect(await checkAnswerAsync('tokyo', legacySalted)).toBe(true);
    expect(checkAnswer('shinjuku', legacyRaw)).toBe(true);
    expect(checkAnswer('other', legacyRaw)).toBe(false);
    expect(needsPasswordRehash(legacyRaw)).toBe(true);
  });

  test('rejects empty inputs and malformed hash formats', async () => {
    expect(hashNewInput('')).toBe('');
    expect(await hashPasswordPbkdf2Async('   ')).toBe('');
    expect(checkAnswer('', 'v4:deadbeef')).toBe(false);
    expect(checkAnswer('abc', '')).toBe(false);
    expect(checkAnswer('abc', 'plaintext_not_hash')).toBe(false);
    expect(await checkAnswerAsync('abc', 'pbkdf2:v1:1000:bad:bad')).toBe(false);
  });
});
