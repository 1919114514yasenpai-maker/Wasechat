import {
  decodeFirestoreVal,
  DEFAULT_SHOP_FALLBACK,
  encodeFirestoreVal,
  handleEconomyAction,
  hasRecentUserPost,
  MISSION_SPEC,
  SPOTLIGHT_PRICES,
  TEMPLATE_PRICES,
} from '../../../cloudflare-worker-economy/src/economy';
import { DEFAULT_STICKERS, DEFAULT_THEMES } from '../constants/appDefaults';
import { DEFAULT_CARD_FRAMES } from './creatorEconomy';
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
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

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

  it('keeps authoritative prices and default shop fallbacks aligned with frontend constants', () => {
    expect(MISSION_SPEC.tweet_daily.reward).toBe(15);
    expect(MISSION_SPEC.blog_daily.reward).toBe(30);
    expect(MISSION_SPEC.react_daily.reward).toBe(10);
    expect(TEMPLATE_PRICES).toEqual({ tpl_frames_1: 100, tpl_comic_1: 80, tpl_word_1: 50 });
    expect(SPOTLIGHT_PRICES.short.price).toBe(20);
    expect(SPOTLIGHT_PRICES.standard.price).toBe(60);
    expect(SPOTLIGHT_PRICES.featured.price).toBe(110);

    for (const s of DEFAULT_STICKERS) {
      expect(DEFAULT_SHOP_FALLBACK.sticker[s.id]?.price).toBe(s.price);
    }
    for (const t of DEFAULT_THEMES) {
      expect(DEFAULT_SHOP_FALLBACK.theme[t.id]?.price).toBe(t.price);
    }
    for (const f of DEFAULT_CARD_FRAMES) {
      expect(DEFAULT_SHOP_FALLBACK.frame[f.id]).toEqual(f);
    }
  });

  it('orders primary mission check by time DESC and falls back when composite index query fails', async () => {
    const nowMs = 1_800_000_000_000;
    const calls: any[] = [];
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    global.fetch = jest.fn(async (_url: any, init: any) => {
      const body = JSON.parse(String(init?.body || '{}'));
      calls.push(body);
      if (calls.length === 1) {
        return new Response('FAILED_PRECONDITION: The query requires an index.', { status: 400 });
      }
      return new Response(
        JSON.stringify([
          {
            document: {
              fields: {
                u: { stringValue: 'alice' },
                time: { doubleValue: nowMs - 10_000 },
              },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as any;

    const result = await hasRecentUserPost(dummyDeps, 'tok', 'timeline', 'alice', nowMs);
    expect(result).toBe('found');
    expect(calls[0].structuredQuery.orderBy).toEqual([{ field: { fieldPath: 'time' }, direction: 'DESCENDING' }]);
    expect(calls[1].structuredQuery.where).toBeUndefined();
    expect(calls[1].structuredQuery.orderBy).toEqual([{ field: { fieldPath: 'time' }, direction: 'DESCENDING' }]);
    warnSpy.mockRestore();
  });

  it('returns error instead of not_found when both primary and fallback mission queries fail', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    global.fetch = jest.fn(async () => new Response('Unavailable', { status: 503 })) as any;

    const result = await hasRecentUserPost(dummyDeps, 'tok', 'blogs', 'alice', 1_800_000_000_000);
    expect(result).toBe('error');
    warnSpy.mockRestore();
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
