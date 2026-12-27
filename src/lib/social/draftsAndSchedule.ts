import { safeStorage } from '../storage/storage';
import { sealLocalJson, unsealLocalJson } from '../security/quantumCrypto';
import { scheduleIdleTask } from '../network/speedGate';
import type { TimelineVisibility } from './timelinePrivacyHelpers';

export interface BlogDraftItem {
  id: string;
  title: string;
  listName: string;
  content: string;
  updatedAt: number;
  isCollaborative?: boolean;
  collaborators?: string[];
}

export type ScheduledPostKind = 'blog' | 'tweet' | 'message';

export interface ScheduledPostBase {
  id: string;
  kind: ScheduledPostKind;
  scheduledAt: number;
  createdAt: number;
  status: 'pending' | 'sending' | 'failed';
  errorMsg?: string;
}

export interface ScheduledBlogItem extends ScheduledPostBase {
  kind: 'blog';
  title: string;
  listName: string;
  content: string;
  draftId?: string;
  isCollaborative?: boolean;
  collaborators?: string[];
}

export interface ScheduledTweetItem extends ScheduledPostBase {
  kind: 'tweet';
  text: string;
  img?: string | null;
  visibility: TimelineVisibility;
  isAnonymous: boolean;
}

export interface ScheduledMessageItem extends ScheduledPostBase {
  kind: 'message';
  roomId: string;
  roomLabel: string;
  text: string;
  img?: string | null;
  isAnonymous: boolean;
}

export type ScheduledPostItem = ScheduledBlogItem | ScheduledTweetItem | ScheduledMessageItem;

const MAX_BLOG_DRAFTS = 30;
const MAX_SCHEDULED_POSTS = 50;

const draftsKey = (userId: string) => `wase_blog_drafts_${userId}`;
const autosaveKey = (userId: string) => `wase_blog_autosave_${userId}`;
const scheduleKey = (userId: string) => `wase_scheduled_posts_${userId}`;

const pendingStorageComputes = new Map<string, () => string | null>();
const pendingStorageTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function cancelPendingCoalescedStorageWrites(): void {
  pendingStorageTimers.forEach((timer) => {
    clearTimeout(timer);
  });
  pendingStorageTimers.clear();
  pendingStorageComputes.clear();
}

export function scheduleCoalescedStorageWrite(key: string, computeSerialized: () => string | null, delayMs = 260): void {
  pendingStorageComputes.set(key, computeSerialized);
  if (pendingStorageTimers.has(key)) return;
  const timer = setTimeout(() => {
    pendingStorageTimers.delete(key);
    const fn = pendingStorageComputes.get(key);
    pendingStorageComputes.delete(key);
    if (!fn) return;
    scheduleIdleTask(() => {
      try {
        const serialized = fn();
        if (typeof serialized === 'string') {
          safeStorage.setItem(key, serialized);
        }
      } catch {}
    }, 1200);
  }, delayMs);
  pendingStorageTimers.set(key, timer);
}

function readSealedOrPlain<T>(key: string, fallback: T): T {
  try {
    const raw = safeStorage.getItem(key);
    if (!raw) return fallback;
    const unsealed = unsealLocalJson<T>(raw);
    if (unsealed.tampered) return fallback;
    if (unsealed.valid && unsealed.data !== null && unsealed.data !== undefined) {
      return unsealed.data;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'v' in parsed && 'm' in parsed) {
      return fallback;
    }
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function loadBlogDrafts(userId?: string | null): BlogDraftItem[] {
  if (!userId) return [];
  const data = readSealedOrPlain<BlogDraftItem[]>(draftsKey(userId), []);
  if (!Array.isArray(data)) return [];
  return data
    .filter((d) => d && typeof d.id === 'string')
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, MAX_BLOG_DRAFTS);
}

export function saveBlogDrafts(userId: string, drafts: BlogDraftItem[]): void {
  if (!userId) return;
  const trimmed = drafts
    .slice(0, MAX_BLOG_DRAFTS)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  scheduleCoalescedStorageWrite(draftsKey(userId), () => sealLocalJson(trimmed), 80);
}

export function loadBlogAutosave(userId?: string | null): Omit<BlogDraftItem, 'id'> | null {
  if (!userId) return null;
  const data = readSealedOrPlain<Omit<BlogDraftItem, 'id'> | null>(autosaveKey(userId), null);
  if (!data || typeof data !== 'object') return null;
  if (!data.title?.trim() && !data.content?.trim() && !data.listName?.trim()) return null;
  return data;
}

export function saveBlogAutosave(
  userId: string,
  draft: { title: string; listName: string; content: string }
): void {
  if (!userId) return;
  if (!draft.title.trim() && !draft.content.trim() && !draft.listName.trim()) {
    clearBlogAutosave(userId);
    return;
  }
  const payload = {
    title: draft.title.slice(0, 120),
    listName: draft.listName.slice(0, 64),
    content: draft.content.slice(0, 30000),
    updatedAt: Date.now(),
  };
  scheduleCoalescedStorageWrite(autosaveKey(userId), () => sealLocalJson(payload), 450);
}

export function clearBlogAutosave(userId?: string | null): void {
  if (!userId) return;
  const key = autosaveKey(userId);
  const existingTimer = pendingStorageTimers.get(key);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingStorageTimers.delete(key);
  }
  pendingStorageComputes.delete(key);
  try {
    safeStorage.removeItem(key);
  } catch {}
}

export function loadScheduledPosts(userId?: string | null): ScheduledPostItem[] {
  if (!userId) return [];
  const data = readSealedOrPlain<ScheduledPostItem[]>(scheduleKey(userId), []);
  if (!Array.isArray(data)) return [];
  return data
    .filter((item) => item && typeof item.id === 'string' && typeof item.scheduledAt === 'number')
    .map((item) => ({
      ...item,
      status: item.status === 'sending' ? 'pending' : item.status,
    }))
    .sort((a, b) => a.scheduledAt - b.scheduledAt)
    .slice(0, MAX_SCHEDULED_POSTS);
}

export function saveScheduledPosts(userId: string, items: ScheduledPostItem[]): void {
  if (!userId) return;
  const trimmed = items
    .slice(0, MAX_SCHEDULED_POSTS)
    .sort((a, b) => a.scheduledAt - b.scheduledAt);
  try {
    safeStorage.setItem(scheduleKey(userId), sealLocalJson(trimmed));
  } catch {
    try {
      const light = trimmed.map((it) =>
        it.kind !== 'blog' && it.img && it.img.length > 4096 ? { ...it, img: null } : it
      );
      safeStorage.setItem(scheduleKey(userId), sealLocalJson(light));
    } catch {}
  }
}

export function formatDateTimeLocalInput(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseDateTimeLocalInput(val: string): number | null {
  if (!val || typeof val !== 'string') return null;
  const parsed = new Date(val).getTime();
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function getScheduleQuickPresets(now = Date.now()): { label: string; timestamp: number }[] {
  const tenMin = now + 10 * 60 * 1000;
  const oneHour = now + 60 * 60 * 1000;

  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  if (tonight.getTime() <= now + 5 * 60 * 1000) {
    tonight.setDate(tonight.getDate() + 1);
  }

  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(tomorrowMorning.getDate() + 1);
  tomorrowMorning.setHours(9, 0, 0, 0);

  return [
    { label: '10分後', timestamp: tenMin },
    { label: '1時間後', timestamp: oneHour },
    { label: tonight.getDate() === new Date(now).getDate() ? '今夜20:00' : '明日20:00', timestamp: tonight.getTime() },
    { label: '明朝9:00', timestamp: tomorrowMorning.getTime() },
  ];
}

export function formatRemainingUntil(scheduledAt: number, now = Date.now()): string {
  const diff = scheduledAt - now;
  if (diff <= 0) return 'まもなく送信';
  const mins = Math.ceil(diff / 60000);
  if (mins < 60) return `あと${mins}分`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `あと${hours}時間${remMins}分` : `あと${hours}時間`;
  const days = Math.floor(hours / 24);
  return `あと${days}日`;
}
