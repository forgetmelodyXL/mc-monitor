/* ============================================================
   MC Monitor Service Worker
   策略：Network First，失败时回退到 Cache
   缓存名带版本号：每次发版只需改 CACHE_VERSION，
   activate 时会自动清理其它版本缓存，避免旧样式永远不失效。
   ============================================================ */
const CACHE_VERSION = '1.8.0';
const CACHE_NAME = 'mcmonitor-' + CACHE_VERSION;
const STATIC_ASSETS = [
  '/static/style.css',
  '/static/ui.js',
  '/static/dashboard.js',
  '/static/pjax.js',
  '/static/manifest.json',
];

// Install: 预缓存静态资产（只缓存 /static/，不缓存需要登录的页面）
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(STATIC_ASSETS).catch(() => {
        // 忽略安装失败，避免阻塞
      });
    })
  );
  self.skipWaiting();
});

// Activate: 清理旧版本缓存
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k.startsWith('mcmonitor-') && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// Fetch: Network First，失败回退到缓存（仅 GET 且同源静态资源）
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (url.origin !== location.origin) return;

  // 认证 / 接口类请求不走缓存
  if (request.url.includes('/api/') || request.url.includes('/login') || request.url.includes('/admin')) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then(response => {
        // 成功时克隆并缓存静态资源
        if (response && response.status === 200 && url.pathname.startsWith('/static/')) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => {
        // 网络失败，从缓存读取
        return caches.match(request).then(cached => {
          if (cached) return cached;
          return new Response('离线', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        });
      })
  );
});
