/**
 * Yamashita ERP service worker.
 *
 * Offline behaviour:
 *  - page HTML for every screen opened on this device is stored, so the screen
 *    opens again with no network. Client-side navigations (sidebar, router.push)
 *    do not fetch HTML, so once the navigation settles the worker warms that
 *    page's HTML in the background;
 *  - immutable build output and static public files (hashed chunks, CSS, fonts,
 *    images, the manifest) are cache-first, so a stored page can load its
 *    scripts offline. Other same-origin GETs are left to the browser;
 *  - anything never opened falls back to /offline.html.
 *
 * There is deliberately no RSC cache. If an in-app navigation cannot fetch its
 * RSC payload, Next.js performs a full navigation, which this worker serves
 * from the page cache — one code path instead of a second cache that can go
 * stale against the router's state tree.
 *
 * Data itself lives in Firestore: its persistent cache serves reads and queues
 * writes while offline, then syncs automatically on reconnect.
 *
 * The cache version comes from the registration URL (`/sw.js?v=<build id>`, see
 * pwa-register.tsx), so each deploy installs a new worker and discards the
 * previous build's caches.
 */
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
      })
    );
  });
} else {
  // `self.location.href` is the script URL, including its ?v=<build id> query.
  // The id is URL-encoded at registration, so its decoded value is safe to use
  // in a cache name as-is.
  const CACHE_VERSION = new URL(self.location.href).searchParams.get('v') || 'unversioned';
  const PAGES_CACHE = 'ymp-pages-' + CACHE_VERSION;
  const ASSETS_CACHE = 'ymp-assets-' + CACHE_VERSION;
  const OFFLINE_PAGE = '/offline.html';
  const ACTIVE_CACHES = [PAGES_CACHE, ASSETS_CACHE];
  const STATIC_PATHS = ['/manifest.webmanifest'];
  const STATIC_EXTENSIONS = /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|gif|svg|webp|avif|ico)$/i;

  /**
   * Only files whose URL identifies immutable content may be cached forever.
   * Everything else (API/data endpoints, dynamic images) is left to the browser,
   * so a user-specific response can never be stored and replayed from here.
   */
  function isCacheableAsset(pathname) {
    if (pathname.indexOf('/api/') === 0) return false;
    if (pathname === '/sw.js' || pathname === '/firebase-messaging-sw.js') return false;
    return pathname.indexOf('/_next/static/') === 0
      || STATIC_PATHS.indexOf(pathname) !== -1
      || STATIC_EXTENSIONS.test(pathname);
  }

  self.addEventListener('install', function(event) {
    self.skipWaiting();
    event.waitUntil(
      caches.open(ASSETS_CACHE)
        .then(function(cache) { return cache.add(OFFLINE_PAGE); })
        // A failed precache must not block the install; offlineFallback() has
        // an inline page for exactly this case.
        .catch(function() {})
    );
  });

  self.addEventListener('activate', function(event) {
    event.waitUntil(
      caches.keys().then(function(names) {
        return Promise.all(names.map(function(name) {
          // Only this app's caches; never touch storage owned by anything else.
          if (name.indexOf('ymp-') === 0 && ACTIVE_CACHES.indexOf(name) === -1) {
            return caches.delete(name);
          }
        }));
      }).then(function() {
        return self.clients.claim();
      })
    );
  });

  /** Store a response unless it is an error or a login redirect. */
  function putInCache(cacheName, request, response) {
    if (response.status !== 200 || response.redirected) return Promise.resolve();
    return caches.open(cacheName).then(function(cache) {
      return cache.put(request, response.clone());
    }).catch(function() {});
  }

  function offlineFallback() {
    return caches.match(OFFLINE_PAGE).then(function(offlinePage) {
      if (offlinePage) return offlinePage;
      return new Response(
        '<!doctype html><meta charset="utf-8"><title>Offline</title><p>Offline — Yamashita ERP.</p>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    });
  }

  /** A full navigation: network first, then the last copy opened here. */
  function handleNavigation(event, request) {
    // no-store keeps "network first" literal: a fresh deploy, or a different
    // signed-in user, must not be served from the browser's HTTP cache.
    return fetch(request, { cache: 'no-store' }).then(function(response) {
      if ((response.headers.get('content-type') || '').indexOf('text/html') === 0) {
        event.waitUntil(putInCache(PAGES_CACHE, request, response));
      }
      return response;
    }).catch(function() {
      return caches.open(PAGES_CACHE).then(function(cache) {
        // Search params are read by the page itself, so the bare route is enough.
        return cache.match(request, { ignoreSearch: true });
      }).then(function(cached) {
        return cached || offlineFallback();
      });
    });
  }

  /** Caches one build asset referenced by a warmed page. */
  async function warmAsset(assetUrl) {
    try {
      var url = new URL(assetUrl, self.location.origin);
      if (url.origin !== self.location.origin) return;
      var cache = await caches.open(ASSETS_CACHE);
      if (await cache.match(url.href)) return;
      var response = await fetch(url.href);
      if (response.status !== 200 || response.redirected) return;
      if ((response.headers.get('content-type') || '').indexOf('text/html') === 0) return;
      await putInCache(ASSETS_CACHE, url.href, response);
    } catch {
      // One missing chunk must not stop the rest of the warm.
    }
  }

  /**
   * A never-visited route's HTML references its entry chunks, but the browser
   * has not fetched them. Without those, the offline page loads and then fails.
   */
  async function warmPageAssets(html) {
    var urls = html.match(/\/_next\/static\/[^"'\\\s<>]+/g) || [];
    // A built dashboard page references 40+ initial chunks: webpack runtime,
    // framework, layout, page and shared UI. Capping lower than the real list
    // silently drops the page's own chunk, which only shows up offline.
    var MAX_PAGE_ASSETS = 80;
    var unique = [];
    for (var i = 0; i < urls.length && unique.length < MAX_PAGE_ASSETS; i += 1) {
      if (/\.(?:js|css)$/.test(urls[i]) && unique.indexOf(urls[i]) === -1) unique.push(urls[i]);
    }
    for (var j = 0; j < unique.length; j += 1) await warmAsset(unique[j]);
  }

  /**
   * Client-side navigation. The HTML for this route was never requested by the
   * browser, so fetch and store it; a later offline reload needs it. The
   * sign-in warm also stores the route's chunks, which a navigation would
   * already have loaded.
   */
  async function warmPageHtml(pageUrl, withPageAssets) {
    try {
      const cache = await caches.open(PAGES_CACHE);
      const cached = await cache.match(pageUrl.href, { ignoreSearch: true });
      if (cached) {
        if (withPageAssets) await warmPageAssets(await cached.text());
        return;
      }
      const response = await fetch(pageUrl.href, {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      // Only a real page is a page shell; a JSON error body, a login redirect
      // or a stale HTTP cache entry must not be stored under this route.
      if (response.status !== 200 || response.redirected) return;
      if ((response.headers.get('content-type') || '').indexOf('text/html') !== 0) return;
      const html = withPageAssets ? await response.clone().text() : null;
      await putInCache(PAGES_CACHE, pageUrl.href, response);
      if (html) await warmPageAssets(html);
    } catch {
      // Warming is best effort; the page still works online.
    }
  }

  const WARM_DELAY_MS = 2000;
  var warmTimer = null;
  var warmUrl = null;
  var warmResolve = null;

  /** A metered or very slow link gets no background renders. */
  function isMeteredConnection() {
    var connection = self.navigator && self.navigator.connection;
    if (!connection) return false;
    return Boolean(connection.saveData) || (connection.effectiveType || '').indexOf('2g') !== -1;
  }

  /**
   * Warm only the route the user settles on. Warming every navigation adds a
   * second server render and competes with the page's own requests on a busy
   * kiosk; a short quiet period collapses a burst of screen changes into one.
   */
  function scheduleWarmPage(request, event) {
    if (isMeteredConnection()) return;

    var pageUrl = new URL(request.url);
    pageUrl.search = '';
    warmUrl = pageUrl;

    // A newer navigation supersedes the waiting one; end its lifetime now.
    if (warmResolve) warmResolve();
    event.waitUntil(new Promise(function(resolve) { warmResolve = resolve; }));

    clearTimeout(warmTimer);
    warmTimer = setTimeout(function() {
      warmTimer = null;
      var target = warmUrl;
      var resolve = warmResolve;
      warmUrl = null;
      warmResolve = null;
      warmPageHtml(target).then(resolve, resolve);
    }, WARM_DELAY_MS);
  }

  /**
   * Warms a short list of app routes, e.g. the attendance screens a kiosk asks
   * for after sign-in. Sequential and cache-checked so it stays background work.
   */
  async function warmPagePaths(paths, withPageAssets) {
    if (self.navigator && self.navigator.onLine === false) return;
    if (isMeteredConnection()) return;
    for (var i = 0; i < paths.length; i += 1) {
      var url = new URL(paths[i], self.location.origin);
      if (url.origin !== self.location.origin) continue;
      url.search = '';
      await warmPageHtml(url, withPageAssets);
    }
  }

  self.addEventListener('message', function(event) {
    var data = event.data;
    if (!data || data.type !== 'warm-pages' || !Array.isArray(data.paths)) return;
    var paths = data.paths.filter(function(path) {
      return typeof path === 'string' && path.charAt(0) === '/' && path.charAt(1) !== '/';
    }).slice(0, 24);
    if (!paths.length) return;
    // Callers warm the page's chunks by default; a caller may opt out when it
    // only needs the HTML shell.
    event.waitUntil(warmPagePaths(paths, data.assets !== false));
  });

  /** App Router navigation payload: pass through, warming the page HTML. */
  function handleRsc(event, request) {
    return fetch(request).then(function(response) {
      if (response.status === 200 && !response.redirected) {
        scheduleWarmPage(request, event);
      }
      return response;
    }).catch(function() {
      // A network error makes Next.js fall back to a full navigation, which
      // handleNavigation serves from the page cache.
      return Response.error();
    });
  }

  /** Build output and public files never change within a build: cache first. */
  function handleAsset(event, request) {
    return caches.open(ASSETS_CACHE).then(function(cache) {
      return cache.match(request).then(function(cached) {
        if (cached) return cached;
        return fetch(request).then(function(response) {
          // A 200 HTML page at an asset URL is a routing/error fallback, not the
          // chunk or image requested; returning it is harmless, caching it is not.
          var type = response.headers.get('content-type') || '';
          if (type.indexOf('text/html') !== 0) {
            event.waitUntil(putInCache(ASSETS_CACHE, request, response));
          }
          return response;
        }).catch(function() {
          return new Response('', { status: 504, statusText: 'Offline' });
        });
      });
    }).catch(function() {
      // Cache Storage unavailable: degrade to a plain network fetch.
      return fetch(request);
    });
  }

  self.addEventListener('fetch', function(event) {
    var request = event.request;
    if (request.method !== 'GET') return;

    var url = new URL(request.url);
    // Firebase (Firestore/Auth/Storage) keeps its own transport and offline
    // behaviour; never proxy other origins through the cache.
    if (url.origin !== self.location.origin) return;

    if (request.mode === 'navigate') {
      event.respondWith(handleNavigation(event, request));
      return;
    }

    // Prefetch responses are fragments for the in-memory router, not a page
    // payload, so they are never stored or replayed.
    if (request.headers.get('Next-Router-Prefetch') === '1') return;

    if (request.headers.get('RSC') === '1') {
      event.respondWith(handleRsc(event, request));
      return;
    }

    if (!isCacheableAsset(url.pathname)) return;
    event.respondWith(handleAsset(event, request));
  });
}
