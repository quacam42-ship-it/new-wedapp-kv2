self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener('fetch', (event) => {
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});

// NHẬN THÔNG BÁO PUSH VỀ ĐIỆN THOẠI
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Điều Phối KV2',
    body: 'Bạn có thông báo mới từ hệ thống.',
    url: '/'
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch (e) {
    if (event.data) payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: 'https://cdn-icons-png.flaticon.com/512/1048/1048313.png',
      badge: 'https://cdn-icons-png.flaticon.com/512/1048/1048313.png',
      vibrate: [200, 100, 200],
      data: { url: payload.url || '/' }
    })
  );
});

// MỞ ĐÚNG MÀN HÌNH KHI BẤM VÀO THÔNG BÁO TRÊN ĐIỆN THOẠI
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
