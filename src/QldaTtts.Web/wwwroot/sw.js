/* Service worker: lưu sẵn khung giao diện để mở nhanh trên điện thoại; dữ liệu nghiệp vụ (/api) luôn lấy từ máy chủ */
const CACHE = 'qlda-shell-v80';
const SHELL = ['/', '/css/app.css', '/css/congnghe.css', '/css/moi.css', '/css/khoi.css', '/js/seed.js', '/js/core.js', '/js/views-1.js', '/js/views-2.js', '/js/views-3.js', '/js/views-4.js', '/js/import.js', '/js/opening.js', '/js/views-vp.js', '/js/views-vp2.js', '/js/views-vp3.js', '/js/views-home.js', '/js/views-hs.js', '/js/views-dash.js', '/js/views-quy.js', '/js/views-aiodau.js', '/js/views-moi.js', '/js/views-khoi.js', '/js/views-da.js', '/lib/xlsx.full.min.js', '/lib/exceljs.min.js', '/icons/icon.svg', '/manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // Ưu tiên mạng để luôn có bản mới nhất; mất mạng thì dùng bản đã lưu
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(u.pathname === '/' ? '/' : e.request, c)); } return r; })
    .catch(() => caches.match(u.pathname === '/' ? '/' : e.request, { ignoreSearch: true })));
});
/* Bản 1.10.30: thông báo đẩy (nhắc nhận nhiệm vụ buổi sáng), hiện cả khi không mở ứng dụng; bấm vào thì mở đúng trang */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'e-work', { body: d.body || '', icon: '/icons/icon.svg', badge: '/icons/icon.svg', tag: d.tag || 'ework', renotify: true, data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if (new URL(c.url).origin === location.origin) { c.focus(); return c.navigate ? c.navigate(url) : null; }
    return self.clients.openWindow(url);
  }));
});
