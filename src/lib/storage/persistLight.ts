import { scheduleCoalescedStorageWrite } from '../social/draftsAndSchedule';

export const stripHeavyInlineImages = <T extends Record<string, any>>(items: T[], maxCount: number): T[] => {
  if (!Array.isArray(items)) return [];
  return items.slice(-maxCount).map((item) => {
    if (!item || typeof item !== 'object') return item;
    let cloned: any = item;
    if (item.viewOnce === true) {
      cloned = { ...cloned, t: '', img: '' };
      return cloned;
    }
    if (typeof item.img === 'string' && item.img.startsWith('data:') && item.img.length > 2048) {
      cloned = { ...cloned, img: '' };
    }
    if (typeof item.t === 'string' && item.t.startsWith('data:') && item.t.length > 2048) {
      cloned = { ...cloned, t: '' };
    }
    return cloned;
  });
};

export const persistMessagesLight = (
  messages: any[],
  _storage?: { setItem: (k: string, v: string) => void }
) => {
  const snapshot = Array.isArray(messages) ? messages : [];
  scheduleCoalescedStorageWrite(
    'wase_all_messages',
    () => {
      const sorted = [...snapshot]
        .filter((item) => !item || item.viewOnce !== true)
        .sort((a, b) => (a?.time || 0) - (b?.time || 0));
      const trimmed = stripHeavyInlineImages(sorted, 120);
      return JSON.stringify(trimmed);
    },
    240
  );
};

export const persistListLight = (
  key: string,
  items: any[],
  maxCount: number,
  _storage?: { setItem: (k: string, v: string) => void }
) => {
  const snapshot = Array.isArray(items) ? items.slice(0, maxCount) : [];
  scheduleCoalescedStorageWrite(
    key,
    () => {
      const trimmed = stripHeavyInlineImages(snapshot, maxCount);
      return JSON.stringify(trimmed);
    },
    240
  );
};

export const persistUsersLight = (
  safeDict: Record<string, any>,
  _storage?: { setItem: (k: string, v: string) => void }
) => {
  const dictSnapshot = safeDict && typeof safeDict === 'object' ? { ...safeDict } : {};
  scheduleCoalescedStorageWrite(
    'wase_db_users',
    () => {
      const lightDict: Record<string, any> = {};
      Object.keys(dictSnapshot).forEach((k) => {
        const u = dictSnapshot[k];
        if (!u || typeof u !== 'object') return;
        if (typeof u.avatarUrl === 'string' && u.avatarUrl.startsWith('data:') && u.avatarUrl.length > 4096) {
          lightDict[k] = { ...u, avatarUrl: '' };
        } else {
          lightDict[k] = u;
        }
      });
      return JSON.stringify(lightDict);
    },
    320
  );
};
