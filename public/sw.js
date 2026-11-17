self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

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
  const uniqueTag = data.tag || ('wasechat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
  const options = {
    body: data.body,
    icon: iconUrl,
    tag: uniqueTag,
    renotify: true,
    data: {
      dateOfArrival: Date.now(),
      url: data.url || '/'
    }
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
      .catch(err => {
        console.error("Safely caught showNotification error, retrying with minimalist configuration:", err);
        // Fallback for iOS/Safari versions that crash or throw errors on any metadata properties
        return self.registration.showNotification(data.title, {
          body: data.body,
          icon: iconUrl
        });
      })
  );
});

// Click action on the notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  const targetUrl = event.notification.data && event.notification.data.url ? event.notification.data.url : '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Check if there is already a window/tab open with the target URL
      for (const client of clientList) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      // If no window/tab is open, open a new one
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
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
