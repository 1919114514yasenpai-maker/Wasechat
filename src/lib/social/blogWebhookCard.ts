import { buildBlogExcerpt, sanitizePlainText } from './blogExportAndOgp';

export const BLOG_WEBHOOK_CARD_PREFIX = '[[blog-card:';
export const BLOG_WEBHOOK_CARD_SUFFIX = ']]';
export const MAX_BLOG_CARD_MESSAGE_LEN = 960;

export type BlogWebhookAction = 'publish' | 'update';

export interface BlogWebhookCardPayload {
  v: 1;
  id: string;
  action: BlogWebhookAction;
  title: string;
  author: string;
  coauthors?: string[];
  category?: string;
  excerpt?: string;
  ts: number;
}

export function formatBlogWebhookCardMessage(input: {
  id: string;
  action: BlogWebhookAction;
  title: string;
  author: string;
  coauthors?: string[];
  category?: string | null;
  content?: string;
  ts?: number;
}): string {
  const safeId = sanitizePlainText(input.id, 80).replace(/[^a-zA-Z0-9_-]/g, '');
  const safeAuthor = sanitizePlainText(input.author, 48).replace(/^@+/, '');
  const safeCoauthors = (Array.isArray(input.coauthors) ? input.coauthors : [])
    .map((c) => sanitizePlainText(c, 32).replace(/^@+/, ''))
    .filter((c) => Boolean(c) && c !== safeAuthor)
    .slice(0, 5);
  const safeCategory = sanitizePlainText(input.category || '', 36);
  const action: BlogWebhookAction = input.action === 'update' ? 'update' : 'publish';
  const ts = typeof input.ts === 'number' && Number.isFinite(input.ts) && input.ts > 0 ? Math.floor(input.ts) : Date.now();

  let title = sanitizePlainText(input.title, 90) || '無題の記事';
  let excerpt = buildBlogExcerpt(input.content || '', 120);

  const build = (t: string, ex: string) => {
    const payload: BlogWebhookCardPayload = {
      v: 1,
      id: safeId,
      action,
      title: t,
      author: safeAuthor,
      ...(safeCoauthors.length > 0 ? { coauthors: safeCoauthors } : {}),
      ...(safeCategory ? { category: safeCategory } : {}),
      ...(ex ? { excerpt: ex } : {}),
      ts,
    };
    return `${BLOG_WEBHOOK_CARD_PREFIX}${JSON.stringify(payload)}${BLOG_WEBHOOK_CARD_SUFFIX}`;
  };

  let serialized = build(title, excerpt);
  // Guarantee we always fit cleanly within Firestore's 1000-char messages.t limit (with E2EE overhead margin).
  if (serialized.length > MAX_BLOG_CARD_MESSAGE_LEN) {
    excerpt = excerpt.slice(0, 50);
    serialized = build(title, excerpt);
  }
  if (serialized.length > MAX_BLOG_CARD_MESSAGE_LEN) {
    excerpt = '';
    title = title.slice(0, 48);
    serialized = build(title, excerpt);
  }
  return serialized;
}

export function parseBlogWebhookCardMessage(rawText: string | undefined | null): BlogWebhookCardPayload | null {
  if (typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  if (!trimmed.startsWith(BLOG_WEBHOOK_CARD_PREFIX) || !trimmed.endsWith(BLOG_WEBHOOK_CARD_SUFFIX)) {
    return null;
  }
  const jsonText = trimmed.slice(BLOG_WEBHOOK_CARD_PREFIX.length, -BLOG_WEBHOOK_CARD_SUFFIX.length);
  if (!jsonText || jsonText.length > 1000) return null;
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return null;
    const id = typeof parsed.id === 'string' ? sanitizePlainText(parsed.id, 80).replace(/[^a-zA-Z0-9_-]/g, '') : '';
    const title = typeof parsed.title === 'string' ? sanitizePlainText(parsed.title, 120) : '';
    const author = typeof parsed.author === 'string' ? sanitizePlainText(parsed.author, 48).replace(/^@+/, '') : '';
    if (!title || !author) return null;
    const action: BlogWebhookAction = parsed.action === 'update' ? 'update' : 'publish';
    const coauthors = Array.isArray(parsed.coauthors)
      ? parsed.coauthors
          .map((c: unknown) => sanitizePlainText(c, 32).replace(/^@+/, ''))
          .filter((c: string) => Boolean(c) && c !== author)
          .slice(0, 5)
      : [];
    const category = typeof parsed.category === 'string' ? sanitizePlainText(parsed.category, 40) : '';
    const excerpt = typeof parsed.excerpt === 'string' ? sanitizePlainText(parsed.excerpt, 160) : '';
    const ts = typeof parsed.ts === 'number' && Number.isFinite(parsed.ts) && parsed.ts > 0 ? parsed.ts : Date.now();
    return {
      v: 1,
      id,
      action,
      title,
      author,
      ...(coauthors.length > 0 ? { coauthors } : {}),
      ...(category ? { category } : {}),
      ...(excerpt ? { excerpt } : {}),
      ts,
    };
  } catch {
    return null;
  }
}

export function getBlogWebhookPlainSummary(payload: BlogWebhookCardPayload): string {
  const actionLabel = payload.action === 'update' ? '記事更新' : '新着記事';
  const coText =
    payload.coauthors && payload.coauthors.length > 0
      ? `（共著: ${payload.coauthors.map((c) => `@${c}`).join(', ')}）`
      : '';
  return `[${actionLabel}] ${payload.title} — @${payload.author}${coText}`;
}
