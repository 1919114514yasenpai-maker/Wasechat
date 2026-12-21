import {
  decodeFirestoreVal,
  encodeFirestoreVal,
  handleEconomyAction,
  MISSION_SPEC,
  SPOTLIGHT_PRICES,
  TEMPLATE_PRICES,
} from '../../../cloudflare-worker-economy/src/economy';
import { normalizeEconomyApiUrl } from './economyApi';

const dummyDeps = {
  appId: 'test-app',
  sa: {
    projectId: 'wasechat-c6d1f',
    clientEmail: 'test@example.com',
    privateKeyPem: 'unused',
  },
  getAccessToken: async () => 'unused',
};

describe('economy backend engine', () => {
  it('encodes and decodes Firestore REST values cleanly', () => {
    const encoded = encodeFirestoreVal({
      coins: 50,
      active: true,
      name: 'alice',
      ts: { __firestoreTimestamp: '2026-12-20T00:00:00.000Z' },
      nested: { a: 1 },
      list: ['x', 2],
    });
    const decoded = decodeFirestoreVal(encoded);
    expect(decoded.coins).toBe(50);
    expect(decoded.active).toBe(true);
    expect(decoded.name).toBe('alice');
    expect(decoded.ts).toBe(Date.parse('2026-12-20T00:00:00.000Z'));
    expect(decoded.nested).toEqual({ a: 1 });
    expect(decoded.list).toEqual(['x', 2]);
  });

  it('rejects requests without Bearer token', async () => {
    const res = await handleEconomyAction(dummyDeps, 'bonus/news', null, { userId: 'alice' });
    expect(res.status).toBe(401);
  });

  it('rejects malformed Bearer tokens', async () => {
    const res = await handleEconomyAction(dummyDeps, 'bonus/news', 'Bearer not-a-jwt', { userId: 'alice' });
    expect(res.status).toBe(401);
  });

  it('keeps authoritative prices aligned with frontend constants', () => {
    expect(MISSION_SPEC.tweet_daily.reward).toBe(15);
    expect(MISSION_SPEC.blog_daily.reward).toBe(30);
    expect(MISSION_SPEC.react_daily.reward).toBe(10);
    expect(TEMPLATE_PRICES).toEqual({ tpl_frames_1: 100, tpl_comic_1: 80, tpl_word_1: 50 });
    expect(SPOTLIGHT_PRICES.short.price).toBe(20);
    expect(SPOTLIGHT_PRICES.standard.price).toBe(60);
    expect(SPOTLIGHT_PRICES.featured.price).toBe(110);
  });

  it.each([
    'frame/create',
    'gift/send',
    'cheer/send',
    'cheer/claim',
    'cheer/cancel',
    'admin/coins/set',
    'admin/ban',
  ])('rejects unauthenticated access to %s', async (action) => {
    const res = await handleEconomyAction(dummyDeps, action, null, {});
    expect(res.status).toBe(401);
  });

  it('normalizes VITE_ECONOMY_API_URL when protocol, trailing slash, or /health is present/missing', () => {
    expect(normalizeEconomyApiUrl('wasechat-economy-worker.1919114514yasenpai.workers.dev')).toBe(
      'https://wasechat-economy-worker.1919114514yasenpai.workers.dev'
    );
    expect(normalizeEconomyApiUrl('  wasechat-economy-worker.1919114514yasenpai.workers.dev/health/  ')).toBe(
      'https://wasechat-economy-worker.1919114514yasenpai.workers.dev'
    );
    expect(normalizeEconomyApiUrl('https://example.workers.dev/')).toBe('https://example.workers.dev');
    expect(normalizeEconomyApiUrl('localhost:3000/')).toBe('http://localhost:3000');
    expect(normalizeEconomyApiUrl('')).toBe('https://wasechat-economy-worker.1919114514yasenpai.workers.dev');
  });
});
