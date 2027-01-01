const STATIC_CACHE = 'kv2-static-v22';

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

// TIẾT KIỆM BĂNG THÔNG TỐI ĐA:
// 1. File tĩnh có tham số phiên bản (?v=...) như /js/*.js?v=..., /icons/*.png?v=..., /manifest.json?v=... -> CACHE-FIRST (0 byte tải lại từ Render!)
// 2. Trang HTML điều hướng (/, /index.html) -> NETWORK-FIRST (với ETag 304 ~0 byte nếu không đổi, fallback cache khi mất mạng)
// 3. KHÔNG chặn /api/ hay POST để giữ nguyên tốc độ & HTTP ETag 304 trực tiếp của trình duyệt
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/download/')) return;

  const isImmutableVersioned =
    Boolean(url.searchParams.get('v')) &&
    (url.pathname.startsWith('/js/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.json');

  if (isImmutableVersioned) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          });
        })
      )
    );
    return;
  }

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
      icon: '/icons/icon-192.png?v=5',
      badge: '/icons/icon-192.png?v=5',
      vibrate: [200, 100, 200],
      tag: payload.tag || 'kv2-notif',
      requireInteraction: Boolean(payload.requireInteraction),
      data: { url: payload.url || '/' }
    })
  );
});

// MỞ ĐÚNG MÀN HÌNH KHI BẤM VÀO THÔNG BÁO TRÊN ĐIỆN THOẠI (KHÔNG RELOAD LẠI NẾU APP ĐANG MỞ)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          try {
            const curPath = new URL(client.url).pathname;
            if (curPath === '/' || curPath === '/index.html') {
              client.postMessage({ type: 'KV2_OPEN_TARGET', url: targetUrl });
              return client.focus();
            }
          } catch (e) {}
          if ('navigate' in client) client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
