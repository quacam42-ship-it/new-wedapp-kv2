const STATIC_CACHE = 'kv2-static-v3';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k)))
    ).then(() => clients.claim())
  );
});

// Chỉ cache file tĩnh GET cùng origin (KHÔNG chặn /api/ hay POST để tránh overhead cho 300+ user)
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const cloned = res.clone();
          caches.open(STATIC_CACHE).then((cache) => cache.put(req, cloned)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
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
