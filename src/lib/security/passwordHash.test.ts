import { checkAnswer, hashNewInput, hashSHA256, isSHA256 } from './passwordHash';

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
  });

  test('supports legacy salted and unsalted SHA-256 hashes read-only', () => {
    const legacySalted = hashSHA256('wasechat_salt_v2_tokyo');
    const legacyRaw = hashSHA256('shinjuku');
    expect(checkAnswer('tokyo', legacySalted)).toBe(true);
    expect(checkAnswer('shinjuku', legacyRaw)).toBe(true);
    expect(checkAnswer('other', legacyRaw)).toBe(false);
  });

  test('rejects empty inputs and malformed hash formats', () => {
    expect(hashNewInput('')).toBe('');
    expect(checkAnswer('', 'v4:deadbeef')).toBe(false);
    expect(checkAnswer('abc', '')).toBe(false);
    expect(checkAnswer('abc', 'plaintext_not_hash')).toBe(false);
  });
});
