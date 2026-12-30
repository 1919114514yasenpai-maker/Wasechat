const ASSETS_CACHE = 'wasechat-assets-v12';
const SHELL_CACHE = 'wasechat-shell-v12';
const MAX_ASSETS_ENTRIES = 80;
const SHELL_PRECACHE_URLS = ['/', '/beta.html', '/manifest.json', '/boot-head.js', '/boot-recover.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) =>
        Promise.all(
          SHELL_PRECACHE_URLS.map(async (path) => {
            try {
              const resp = await fetch(new Request(path, { cache: 'no-store' }));
              if (resp && resp.status === 200 && resp.type === 'basic') {
                await cache.put(path, resp);
              }
            } catch {}
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== ASSETS_CACHE && k !== SHELL_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) {
          const cachedCt = (cached.headers.get('content-type') || '').toLowerCase();
          if (!cachedCt.includes('text/html')) {
            return cached;
          }
          await cache.delete(req).catch(() => {});
        }
        const resp = await fetch(req);
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        const isCodeAsset = url.pathname.endsWith('.js') || url.pathname.endsWith('.mjs') || url.pathname.endsWith('.css');
        if (isCodeAsset && ct.includes('text/html')) {
          await caches.delete(SHELL_CACHE).catch(() => {});
          return Response.error();
        }
        if (resp && resp.status === 200 && resp.type === 'basic') {
          cache.put(req, resp.clone()).then(async () => {
            try {
              const keys = await cache.keys();
              if (keys.length > MAX_ASSETS_ENTRIES) {
                const excess = keys.length - MAX_ASSETS_ENTRIES;
                await Promise.all(keys.slice(0, excess).map((k) => cache.delete(k)));
              }
            } catch {}
          }).catch(() => {});
        }
        return resp;
      })
    );
    return;
  }

  if (req.mode === 'navigate') {
    const isBetaNav = url.pathname === '/beta' || url.pathname === '/beta.html';
    const shellCacheKey = isBetaNav ? '/beta.html' : '/';
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cached = (await cache.match(req)) || (await cache.match(shellCacheKey));
        const networkPromise = fetch(new Request(req.url, { cache: 'no-store', credentials: 'same-origin' }))
          .then((resp) => {
            const ct = (resp.headers.get('content-type') || '').toLowerCase();
            if (resp && resp.status === 200 && resp.type === 'basic' && ct.includes('text/html')) {
              cache.put(shellCacheKey, resp.clone()).catch(() => {});
            }
            return resp;
          })
          .catch(() => null);

        event.waitUntil(networkPromise);

        if (!cached) {
          return (await networkPromise) || Response.error();
        }

        const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), 1200));
        const winner = await Promise.race([networkPromise, timeoutPromise]);
        if (winner) return winner;
        return cached;
      })()
    );
    return;
  }

  if (
    url.pathname === '/manifest.json' ||
    url.pathname === '/pwa_icon_512.jpg' ||
    url.pathname === '/terms' ||
    url.pathname === '/privacy' ||
    url.pathname === '/terms.html' ||
    url.pathname === '/privacy.html'
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const fetchPromise = fetch(new Request(req.url, { cache: 'no-cache' }))
          .then((resp) => {
            if (resp && resp.status === 200 && resp.type === 'basic') {
              cache.put(req, resp.clone()).catch(() => {});
            }
            return resp;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});

function hashPushKey(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function sanitizeRoomId(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_\-]{1,128}$/.test(trimmed) ? trimmed : '';
}

function sanitizeNotificationUrl(rawUrl, fallbackRoomId) {
  const safeRoom = sanitizeRoomId(fallbackRoomId);
  const defaultPath = safeRoom ? '/?room=' + encodeURIComponent(safeRoom) : '/';
  if (typeof rawUrl !== 'string') return defaultPath;
  const trimmed = rawUrl.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return defaultPath;
  }
  try {
    const resolved = new URL(trimmed, self.location.origin);
    if (resolved.origin !== self.location.origin) return '/';
    return (resolved.pathname || '/') + (resolved.search || '');
  } catch {
    return '/';
  }
}

const PUSH_KEYS_DB_NAME = 'wasechat_push_keys_v1';
const PUSH_KEYS_DB_VERSION = 1;
const PUSH_KEYS_STORE = 'room_keys';
const E2EE_TEXT_PREFIX = 'e2ee:v1:';

function openPushKeysDbSw() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), 2000);
    try {
      const req = indexedDB.open(PUSH_KEYS_DB_NAME, PUSH_KEYS_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PUSH_KEYS_STORE)) {
          db.createObjectStore(PUSH_KEYS_STORE);
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

async function readPushRoomKeysSw(roomId) {
  const db = await openPushKeysDbSw();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PUSH_KEYS_STORE, 'readonly');
      const req = tx.objectStore(PUSH_KEYS_STORE).get(roomId);
      req.onsuccess = () => {
        const rec = req.result;
        resolve(Array.isArray(rec && rec.keys) ? rec.keys : []);
      };
      req.onerror = () => resolve([]);
      tx.oncomplete = () => {
        try { db.close(); } catch {}
      };
    } catch {
      resolve([]);
    }
  });
}

function base64UrlToBytesSw(b64u) {
  let b64 = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function formatDecryptedPushBody(rawPlain, isSticker, isPrivateRoom, senderLabel) {
  let text = '';
  if (isSticker) {
    text = 'スタンプを送信しました';
  } else {
    const cleaned = String(rawPlain || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
    if (!cleaned) {
      text = '画像を送信しました';
    } else if (cleaned === '__custom_sticker__') {
      text = 'スタンプを送信しました';
    } else {
      text = cleaned.length > 140 ? cleaned.slice(0, 140) + '…' : cleaned;
    }
  }
  if (isPrivateRoom && senderLabel) {
    return String(senderLabel).slice(0, 50) + ': ' + text;
  }
  return text;
}

async function tryDecryptPushCipher(data, roomId) {
  if (!roomId || (!roomId.startsWith('dm_') && !roomId.startsWith('pri_'))) return null;
  const cipherText = typeof data.cipherText === 'string' ? data.cipherText : '';
  if (!cipherText || !cipherText.startsWith(E2EE_TEXT_PREFIX)) return null;
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const keys = await readPushRoomKeysSw(roomId);
  if (!keys.length) return null;
  const rest = cipherText.slice(E2EE_TEXT_PREFIX.length);
  const sep = rest.indexOf(':');
  if (sep <= 0) return null;
  let iv;
  let ct;
  try {
    iv = base64UrlToBytesSw(rest.slice(0, sep));
    ct = base64UrlToBytesSw(rest.slice(sep + 1));
  } catch {
    return null;
  }
  const aad = new TextEncoder().encode(roomId);
  for (let i = 0; i < keys.length; i++) {
    try {
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv, additionalData: aad },
        keys[i],
        ct
      );
      const plain = new TextDecoder().decode(plainBuf);
      return formatDecryptedPushBody(
        plain,
        data.isSticker === true,
        data.isPrivateRoom === true || roomId.startsWith('pri_'),
        typeof data.senderLabel === 'string' ? data.senderLabel : ''
      );
    } catch {}
  }
  return null;
}

function sanitizeNotificationText(raw, maxLen, fallback) {
  const cleaned = String(raw || '')
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

self.addEventListener('push', (event) => {
  let data = { title: 'Wasechat', body: '新着通知があります！', url: '/' };
  if (event.data) {
    try {
      data = { ...data, ...event.data.json() };
    } catch (e) {
      data = { ...data, body: event.data.text() };
    }
  }

  const iconUrl = self.location.origin + '/pwa_icon_512.jpg';
  const safeTitle = sanitizeNotificationText(data.title, 120, 'Wasechat');
  const timeBucket = Math.floor(Date.now() / 20000);
  const stableTag =
    (typeof data.tag === 'string' && data.tag.trim())
      ? data.tag.trim().slice(0, 128)
      : 'wasechat-' + hashPushKey(safeTitle + '|' + String(data.body || '')) + '-' + timeBucket;

  const rawRoomId = sanitizeRoomId(data.roomId);
  const targetUrl = sanitizeNotificationUrl(data.url, rawRoomId);

  event.waitUntil(
    (async () => {
      let resolvedBody = data.body;
      try {
        const decryptedBody = await tryDecryptPushCipher(data, rawRoomId);
        if (decryptedBody) resolvedBody = decryptedBody;
      } catch {}
      const safeBody = sanitizeNotificationText(resolvedBody, 280, '新着通知があります！');

      const options = {
        body: safeBody,
        icon: iconUrl,
        badge: iconUrl,
        tag: stableTag,
        renotify: false,
        data: {
          dateOfArrival: Date.now(),
          url: targetUrl,
          roomId: rawRoomId
        }
      };

      try {
        await self.registration.showNotification(safeTitle, options);
      } catch (err) {
        console.error("Safely caught showNotification error, retrying with minimalist configuration:", err);
        await self.registration.showNotification(safeTitle, {
          body: safeBody,
          icon: iconUrl,
          tag: stableTag,
          data: {
            url: targetUrl,
            roomId: rawRoomId
          }
        });
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData = (event.notification && event.notification.data) || {};
  let roomId = sanitizeRoomId(notifData.roomId);
  let targetUrl = sanitizeNotificationUrl(notifData.url, roomId);

  if (!roomId && targetUrl) {
    try {
      const parsed = new URL(targetUrl, self.location.origin);
      if (parsed.origin === self.location.origin) {
        const qRoom = sanitizeRoomId(parsed.searchParams.get('room') || parsed.searchParams.get('inviteRoom'));
        if (qRoom) roomId = qRoom;
      }
    } catch {}
  }
  if (roomId && targetUrl === '/') {
    targetUrl = '/?room=' + encodeURIComponent(roomId);
  }
  const absoluteTargetUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          if (new URL(client.url).origin === self.location.origin) {
            if (roomId && typeof client.postMessage === 'function') {
              client.postMessage({ type: 'OPEN_ROOM', roomId, url: targetUrl });
            }
            if ('focus' in client) {
              return client.focus();
            }
          }
        } catch {}
      }
      if (clients.openWindow) {
        return clients.openWindow(absoluteTargetUrl);
      }
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.origin && event.origin !== self.location.origin) return;
  if (event.source && 'url' in event.source && event.source.url) {
    try {
      if (new URL(event.source.url).origin !== self.location.origin) return;
    } catch {
      return;
    }
  }
  if (event.data && event.data.action === 'schedule-notification') {
    const rawDelay = Number(event.data.delay);
    const delay = Number.isFinite(rawDelay) ? Math.min(Math.max(0, rawDelay), 60000) : 5000;
    const title = String(event.data.title || 'Wasechat タイマー通知').slice(0, 120);
    const body = String(event.data.body || '通知センターへのテスト通知です！').slice(0, 300);
    const iconUrl = self.location.origin + '/pwa_icon_512.jpg';

    event.waitUntil(
      new Promise((resolve) => {
        setTimeout(() => {
          self.registration
            .showNotification(title, {
              body,
              icon: iconUrl,
              badge: iconUrl,
              vibrate: [100, 50, 100],
            })
            .catch(() => {})
            .finally(resolve);
        }, delay);
      })
    );
  }
});
