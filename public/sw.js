const CACHE_NAME = 'ymp-erp-v6';
const OFFLINE_PAGE = '/offline.html';
const NAVIGATION_PAGE = '/dashboard/qr-attendance';

self.addEventListener('install', function(event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll([NAVIGATION_PAGE, OFFLINE_PAGE]).catch(function() {});
    })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(names) {
      return Promise.all(names.map(function(n) {
        if (n !== CACHE_NAME) return caches.delete(n);
      }));
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(event) {
  var request = event.request;
  
  // Only handle GET requests
  if (request.method !== 'GET') return;

  // Skip non-http(s) requests (e.g. chrome-extension, data URIs)
  var urlStr = request.url;
  if (!urlStr.startsWith('http')) return;

  try {
    var url = new URL(urlStr);

    // Handle root redirect: serve cached navigation page
    if (url.pathname === '/') {
      event.respondWith(
        caches.match(NAVIGATION_PAGE).then(function(cached) {
          if (cached) return cached;
          return fetch(new Request(NAVIGATION_PAGE, { redirect: 'follow' })).then(function(response) {
            if (response && response.status === 200) {
              var responseClone = response.clone();
              caches.open(CACHE_NAME).then(function(cache) {
                cache.put(NAVIGATION_PAGE, responseClone);
              });
            }
            return response;
          }).catch(function() {
            return caches.match(OFFLINE_PAGE);
          });
        })
      );
      return;
    }

    // Static assets: cache-first, fallback to network
    if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/static/')) {
      event.respondWith(
        caches.match(request).then(function(cached) {
          if (cached) return cached;
          return fetch(request, { redirect: 'follow' }).then(function(response) {
            if (response && response.status === 200) {
              var responseClone = response.clone();
              caches.open(CACHE_NAME).then(function(cache) {
                cache.put(request, responseClone);
              });
            }
            return response;
          }).catch(function() {
            return new Response('', { status: 404, statusText: 'Not Found' });
          });
        })
      );
      return;
    }

    // Manifest and icons
    if (url.pathname === '/manifest.webmanifest' || url.pathname.startsWith('/icon-') || url.pathname === '/favicon.ico') {
      event.respondWith(
        caches.match(request).then(function(cached) {
          if (cached) return cached;
          return fetch(request).catch(function() {
            return new Response('', { status: 404, statusText: 'Not Found' });
          });
        })
      );
      return;
    }

    // Navigations: network-first with redirect follow, fallback to cache, then offline.html
    if (request.mode === 'navigate') {
      event.respondWith(
        fetch(request, { redirect: 'follow' }).then(function(response) {
          // Keep the latest app shell so the scanner still opens without a network
          if (response && response.status === 200 && response.type === 'basic') {
            var responseClone = response.clone();
            caches.open(CACHE_NAME).then(function(cache) {
              cache.put(request, responseClone);
            });
          }
          return response;
        }).catch(function() {
          return caches.match(request).then(function(cached) {
            if (cached) return cached;
            return caches.match(NAVIGATION_PAGE).then(function(navPage) {
              if (navPage) return navPage;
              return caches.match(OFFLINE_PAGE).then(function(offlinePage) {
                if (offlinePage) return offlinePage;
                return new Response('Offline - Yamashita ERP', { status: 503, statusText: 'Service Unavailable' });
              });
            });
          });
        })
      );
      return;
    }

    // General routes: network-first, fallback to cache, then offline.html
    event.respondWith(
      fetch(request, { redirect: 'follow' }).catch(function() {
        return caches.match(request).then(function(cached) {
          if (cached) return cached;
          return caches.match(OFFLINE_PAGE).then(function(offlinePage) {
            if (offlinePage) return offlinePage;
            return new Response('Offline - Yamashita ERP', { status: 503, statusText: 'Service Unavailable' });
          });
        });
      })
    );
  } catch (e) {
    event.respondWith(
      Promise.resolve(new Response('Error', { status: 500, statusText: 'Internal Server Error' }))
    );
  }
});
