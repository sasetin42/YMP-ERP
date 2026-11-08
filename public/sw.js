const isDevHost = self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';

if (isDevHost) {
  // Completely disable and unregister service worker on localhost/dev environments.
  // This prevents development chunks from being intercepted or cached with 404s.
  self.addEventListener('install', function() {
    self.skipWaiting();
  });

  self.addEventListener('activate', function(event) {
    event.waitUntil(
      caches.keys().then(function(names) {
        return Promise.all(names.map(function(n) { return caches.delete(n); }));
      }).then(function() {
        return self.registration.unregister();
      }).then(function() {
        return self.clients.claim();
      })
    );
  });
} else {
  const CACHE_NAME = 'ymp-erp-v7';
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

    if (request.method !== 'GET') return;
    if (!request.url.startsWith('http')) return;

    try {
      var url = new URL(request.url);

      // Hashed build assets are immutable, so cache-first is safe and fast.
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

      // Navigation requests are network-first. Only the QR kiosk shell is cached.
      if (request.mode === 'navigate') {
        event.respondWith(
          fetch(request, { redirect: 'follow' }).then(function(response) {
            if (url.pathname === NAVIGATION_PAGE && response && response.status === 200 && response.type === 'basic') {
              var responseClone = response.clone();
              caches.open(CACHE_NAME).then(function(cache) {
                cache.put(NAVIGATION_PAGE, responseClone);
              });
            }
            return response;
          }).catch(function() {
            var cachedPage = url.pathname === NAVIGATION_PAGE
              ? caches.match(NAVIGATION_PAGE)
              : Promise.resolve(undefined);
            return cachedPage.then(function(cached) {
              if (cached) return cached;
              return caches.match(OFFLINE_PAGE).then(function(offlinePage) {
                if (offlinePage) return offlinePage;
                return new Response('Offline - Yamashita ERP', { status: 503, statusText: 'Service Unavailable' });
              });
            });
          })
        );
        return;
      }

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
}
