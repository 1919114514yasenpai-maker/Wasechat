const ASSETS_CACHE = 'wasechat-assets-v8';
const SHELL_CACHE = 'wasechat-shell-v8';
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

  // Never intercept cross-origin APIs (Firestore/Firebase/Google) or local /api/ or /sw.js
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

  // 1. Hashed Vite bundles (/assets/*): Cache-First with strict MIME check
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
          // Stale HTML requested a deleted hashed bundle and Firebase rewrote to index.html.
          // Purge shell cache so the next navigation loads the latest HTML.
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

  // 2. App shell navigation: Network-First (bypassing HTTP cache) with safe cached fallback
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

        const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), 2500));
        const winner = await Promise.race([networkPromise, timeoutPromise]);
        if (winner) return winner;
        return cached;
      })()
    );
    return;
  }

  // 3. Lightweight static shell files (manifest, icon, terms, privacy): Stale-While-Revalidate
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

// Deterministic short hash for deduplicating identical pushes when tag is absent
function hashPushKey(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// Strict same-origin relative path & roomId sanitizer to prevent open redirect / external URL injection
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

// Background Push Notification handling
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
  const timeBucket = Math.floor(Date.now() / 20000);
  const stableTag =
    (typeof data.tag === 'string' && data.tag.trim())
      ? data.tag.trim()
      : 'wasechat-' + hashPushKey(String(data.title || '') + '|' + String(data.body || '')) + '-' + timeBucket;

  const rawRoomId = sanitizeRoomId(data.roomId);
  const targetUrl = sanitizeNotificationUrl(data.url, rawRoomId);

  const isTestPush =
    Boolean(data.isTest) ||
    stableTag.toLowerCase().includes('test') ||
    String(data.title || '').includes('テスト');

  const options = {
    body: data.body,
    icon: iconUrl,
    tag: stableTag,
    renotify: false,
    data: {
      dateOfArrival: Date.now(),
      url: targetUrl,
      roomId: rawRoomId
    }
  };

  event.waitUntil(
    (async () => {
      if (!isTestPush) {
        try {
          const clientList = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true
          });
          const hasVisibleClient = clientList.some((client) => {
            try {
              if (new URL(client.url).origin !== self.location.origin) return false;
              return client.visibilityState === 'visible' || client.focused === true;
            } catch {
              return false;
            }
          });
          if (hasVisibleClient) {
            return;
          }
        } catch {}
      }

      try {
        await self.registration.showNotification(data.title, options);
      } catch (err) {
        console.error("Safely caught showNotification error, retrying with minimalist configuration:", err);
        await self.registration.showNotification(data.title, {
          body: data.body,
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

// Click action on the notification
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

// Handle custom scheduled notification from the app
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
