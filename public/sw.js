self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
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

  const rawRoomId = typeof data.roomId === 'string' && /^[a-zA-Z0-9_\-]{1,128}$/.test(data.roomId.trim()) ? data.roomId.trim() : '';
  const rawUrl = typeof data.url === 'string' ? data.url.trim() : '';
  let targetUrl = rawRoomId ? '/?room=' + encodeURIComponent(rawRoomId) : '/';
  if (rawUrl && rawUrl.startsWith('/') && !rawUrl.startsWith('//') && !rawUrl.includes('\\')) {
    try {
      const checked = new URL(rawUrl, self.location.origin);
      if (checked.origin === self.location.origin) {
        targetUrl = checked.pathname + checked.search + checked.hash;
      }
    } catch {}
  }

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
  let roomId = typeof notifData.roomId === 'string' && /^[a-zA-Z0-9_\-]{1,128}$/.test(notifData.roomId.trim()) ? notifData.roomId.trim() : '';
  const rawTarget = typeof notifData.url === 'string' ? notifData.url.trim() : '/';
  let targetUrl = '/';
  if (rawTarget.startsWith('/') && !rawTarget.startsWith('//') && !rawTarget.includes('\\')) {
    try {
      const checked = new URL(rawTarget, self.location.origin);
      if (checked.origin === self.location.origin) {
        targetUrl = checked.pathname + checked.search + checked.hash;
      }
    } catch {}
  }

  if (!roomId && targetUrl) {
    try {
      const parsed = new URL(targetUrl, self.location.origin);
      const qRoom = parsed.searchParams.get('room');
      if (qRoom && /^[a-zA-Z0-9_\-]{1,128}$/.test(qRoom.trim())) roomId = qRoom.trim();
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
  if (event.data && event.data.action === 'schedule-notification') {
    const delay = event.data.delay || 5000;
    const title = event.data.title || 'Wasechat タイマー通知';
    const body = event.data.body || '通知センターへのテスト通知です！';
    
    const iconUrl = self.location.origin + '/pwa_icon_512.jpg';
    // Use self.registration to trigger the notification
    setTimeout(() => {
      self.registration.showNotification(title, {
        body: body,
        icon: iconUrl,
        badge: iconUrl,
        vibrate: [100, 50, 100],
      });
    }, delay);
  }
});
