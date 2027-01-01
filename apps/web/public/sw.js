// 只负责收推送和点开通知。不缓存页面和接口：缓存了会绕过登录保护，也会让人看到过期的价格。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // 内容坏了也要弹一条，iPhone 收到推送不显示会被停掉权限
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'トレカ検索', {
      body: data.body || '',
      icon: '/icon-192.png',
      tag: data.tag,
      data: { url: sitePath(data.url) },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const open = clients[0];
      if (!open) return self.clients.openWindow(url);
      return open.focus().then((c) => c.navigate(url)).catch(() => self.clients.openWindow(url));
    }),
  );
});

// 只打开本站页面
function sitePath(raw) {
  try {
    const url = new URL(raw || '/', self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search : '/';
  } catch {
    return '/';
  }
}
