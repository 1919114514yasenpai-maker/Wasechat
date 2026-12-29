import {
  formatBlogWebhookCardMessage,
  getBlogWebhookPlainSummary,
  MAX_BLOG_CARD_MESSAGE_LEN,
  parseBlogWebhookCardMessage,
} from './blogWebhookCard';

describe('blogWebhookCard', () => {
  test('round-trips publish and update blog card payloads', () => {
    const raw = formatBlogWebhookCardMessage({
      id: 'blog_123',
      action: 'publish',
      title: 'リリースノート v2',
      author: 'alice',
      coauthors: ['bob', 'alice'],
      category: 'お知らせ',
      content: '詳細な本文が入ります。',
      ts: 1700000000000,
    });
    const parsed = parseBlogWebhookCardMessage(raw);
    expect(parsed).toEqual({
      v: 1,
      id: 'blog_123',
      action: 'publish',
      title: 'リリースノート v2',
      author: 'alice',
      coauthors: ['bob'],
      category: 'お知らせ',
      excerpt: '詳細な本文が入ります。',
      ts: 1700000000000,
    });
    expect(getBlogWebhookPlainSummary(parsed!)).toContain('新着記事');
    expect(getBlogWebhookPlainSummary(parsed!)).toContain('@bob');
  });

  test('keeps serialized card strictly within message length budget even for huge input', () => {
    const raw = formatBlogWebhookCardMessage({
      id: 'blog_huge',
      action: 'update',
      title: 'あ'.repeat(200),
      author: 'author_name',
      coauthors: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'],
      category: 'カテゴリ'.repeat(20),
      content: '本文テスト'.repeat(500),
    });
    expect(raw.length).toBeLessThanOrEqual(MAX_BLOG_CARD_MESSAGE_LEN);
    const parsed = parseBlogWebhookCardMessage(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.action).toBe('update');
  });

  test('rejects invalid or non-card messages', () => {
    expect(parseBlogWebhookCardMessage('通常のメッセージ')).toBeNull();
    expect(parseBlogWebhookCardMessage('[[blog-card:{bad json}]]')).toBeNull();
    expect(parseBlogWebhookCardMessage('[[blog-card:{"v":2,"title":"a","author":"b"}]]')).toBeNull();
  });
});
