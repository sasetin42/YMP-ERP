import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

// public/sw.js is a classic worker script, so it is executed in a fresh VM
// context with a fake Cache Storage and a controllable clock instead of
// imported. The mocked fetch lets each test decide what the network does.
const WORKER_SOURCE = readFileSync(
    fileURLToPath(new URL('../../public/sw.js', import.meta.url)),
    'utf8'
);
const ORIGIN = 'https://erp.yamashita.test';
const BUILD_ID = 'build-b';
const PAGES_CACHE = `ymp-pages-${BUILD_ID}`;
const ASSETS_CACHE = `ymp-assets-${BUILD_ID}`;

function cacheKey(input, ignoreSearch = false) {
    const raw = typeof input === 'string' ? input : input.url;
    const url = new URL(raw, ORIGIN);
    if (ignoreSearch) url.search = '';
    return url.href;
}

function createCaches() {
    const stores = new Map();

    function cacheFor(store) {
        return {
            put: async (input, response) => {
                store.set(cacheKey(input), response);
            },
            match: async (input, options = {}) => {
                const target = cacheKey(input, options.ignoreSearch);
                if (!options.ignoreSearch) return store.get(target);
                for (const [key, response] of store) {
                    if (cacheKey(key, true) === target) return response;
                }
                return undefined;
            },
            add: async () => {},
        };
    }

    return {
        stores,
        async open(name) {
            if (!stores.has(name)) stores.set(name, new Map());
            return cacheFor(stores.get(name));
        },
        async keys() {
            return [...stores.keys()];
        },
        async delete(name) {
            return stores.delete(name);
        },
        async match(input, options) {
            for (const store of stores.values()) {
                const hit = await cacheFor(store).match(input, options);
                if (hit) return hit;
            }
            return undefined;
        },
    };
}

/** A timer queue the test can drain, so the 2s warm delay is deterministic. */
function createTimers() {
    const pending = new Map();
    let nextId = 1;
    return {
        setTimeout(fn) {
            const id = nextId;
            nextId += 1;
            pending.set(id, fn);
            return id;
        },
        clearTimeout(id) {
            pending.delete(id);
        },
        async runAll() {
            const callbacks = [...pending.values()];
            pending.clear();
            for (const callback of callbacks) callback();
        },
    };
}

function loadWorker(fetchImpl = async () => { throw new TypeError('offline'); }) {
    const caches = createCaches();
    const timers = createTimers();
    const listeners = new Map();
    const self = {
        location: {
            href: `${ORIGIN}/sw.js?v=${BUILD_ID}`,
            origin: ORIGIN,
            hostname: new URL(ORIGIN).hostname,
        },
        navigator: { onLine: true },
        addEventListener(type, listener) {
            listeners.set(type, listener);
        },
        skipWaiting() {},
        clients: { claim: async () => {} },
        registration: { unregister: async () => {} },
    };
    const fetch = vi.fn(async (input, init) => {
        const url = typeof input === 'string' ? input : input.url;
        return fetchImpl(url, input, init);
    });

    vm.runInNewContext(WORKER_SOURCE, {
        self,
        caches,
        fetch,
        URL,
        Response,
        console,
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
    });

    return { caches, fetch, listeners, timers };
}

function requestFor(path, { mode = 'cors', headers = {} } = {}) {
    return {
        url: path.startsWith('http') ? path : `${ORIGIN}${path}`,
        method: 'GET',
        mode,
        headers: new Headers(headers),
    };
}

function htmlResponse(body, status = 200) {
    return new Response(body, {
        status,
        headers: { 'content-type': 'text/html; charset=utf-8' },
    });
}

async function seed(worker, cacheName, path, response) {
    const cache = await worker.caches.open(cacheName);
    await cache.put(path, response);
}

function dispatchFetch(worker, request) {
    const listener = worker.listeners.get('fetch');
    expect(listener, 'worker registered a fetch handler').toBeTypeOf('function');
    const waits = [];
    let responsePromise = null;
    listener({
        request,
        respondWith(promise) {
            responsePromise = promise;
        },
        waitUntil(promise) {
            waits.push(promise);
        },
    });
    return { responsePromise, waits };
}

async function dispatchAndSettle(worker, request) {
    const { responsePromise, waits } = dispatchFetch(worker, request);
    const response = responsePromise ? await responsePromise : undefined;
    // RSC responses schedule the HTML warm through waitUntil; drain the delay
    // and then await that lifetime, exactly as the browser would.
    await worker.timers.runAll();
    if (waits.length) await Promise.all(waits);
    return { response, responded: Boolean(responsePromise) };
}

function dispatchMessage(worker, data) {
    const listener = worker.listeners.get('message');
    expect(listener, 'worker registered a message handler').toBeTypeOf('function');
    let pending;
    listener({
        data,
        waitUntil(promise) {
            pending = promise;
        },
    });
    return pending;
}

describe('service worker fetch paths', () => {
    it('serves the cached page when a navigation cannot reach the network', async () => {
        const worker = loadWorker();
        await seed(worker, PAGES_CACHE, '/dashboard/attendance', htmlResponse('cached attendance'));

        const { response } = await dispatchAndSettle(
            worker,
            requestFor('/dashboard/attendance?tab=today', { mode: 'navigate' })
        );

        expect(response).toBeDefined();
        expect(response.status).toBe(200);
        expect(await response.text()).toBe('cached attendance');
    });

    it('warms the HTML after an RSC navigation, and only once', async () => {
        let pageFetches = 0;
        const worker = loadWorker(async (url) => {
            if (new URL(url).searchParams.has('_rsc')) {
                return new Response('rsc payload', { status: 200 });
            }
            pageFetches += 1;
            return htmlResponse('<html>attendance</html>');
        });
        const navigation = () =>
            requestFor('/dashboard/attendance?_rsc=abc', { headers: { RSC: '1' } });

        const first = await dispatchAndSettle(worker, navigation());
        expect(first.response.status).toBe(200);
        expect(pageFetches).toBe(1);

        const cached = await (await worker.caches.open(PAGES_CACHE)).match(
            `${ORIGIN}/dashboard/attendance`
        );
        expect(cached).toBeDefined();

        const second = await dispatchAndSettle(worker, navigation());
        expect(second.response.status).toBe(200);
        expect(pageFetches).toBe(1);
    });

    it('leaves router prefetch requests to the browser', async () => {
        const worker = loadWorker();

        const { responded } = await dispatchAndSettle(
            worker,
            requestFor('/dashboard/employees?_rsc=abc', {
                headers: { RSC: '1', 'Next-Router-Prefetch': '1' },
            })
        );

        expect(responded).toBe(false);
        expect(worker.fetch).not.toHaveBeenCalled();
    });

    it('returns a network error for an RSC request when offline', async () => {
        const worker = loadWorker();

        const { response } = await dispatchAndSettle(
            worker,
            requestFor('/dashboard/attendance?_rsc=abc', { headers: { RSC: '1' } })
        );

        expect(response).toBeDefined();
        expect(response.type).toBe('error');
        expect(response.status).toBe(0);
    });

    it('serves the precached offline page when the requested page was never stored', async () => {
        const worker = loadWorker();
        await seed(worker, ASSETS_CACHE, '/offline.html', htmlResponse('<html>offline shell</html>'));

        const { response } = await dispatchAndSettle(
            worker,
            requestFor('/dashboard/employees', { mode: 'navigate' })
        );

        expect(response.status).toBe(200);
        expect(await response.text()).toContain('offline shell');
    });

    it('falls back to an inline offline response when even the offline page is unavailable', async () => {
        const worker = loadWorker();

        const { response } = await dispatchAndSettle(
            worker,
            requestFor('/dashboard/employees', { mode: 'navigate' })
        );

        expect(response.status).toBe(503);
        expect(await response.text()).toContain('Offline');
    });

    it('warms the page chunks referenced by the HTML by default', async () => {
        const worker = loadWorker(async (url) => {
            if (url.includes('/_next/static/')) {
                return new Response('chunk', {
                    status: 200,
                    headers: { 'content-type': 'application/javascript' },
                });
            }
            return htmlResponse(
                '<html><script src="/_next/static/chunks/app/dashboard/employees/page.js"></script></html>'
            );
        });

        await dispatchMessage(worker, {
            type: 'warm-pages',
            paths: ['/dashboard/employees'],
        });

        expect(worker.fetch).toHaveBeenCalledTimes(2);
        const chunk = await (await worker.caches.open(ASSETS_CACHE)).match(
            `${ORIGIN}/_next/static/chunks/app/dashboard/employees/page.js`
        );
        expect(chunk).toBeDefined();
    });

    it('warms page HTML and its JS/CSS chunks into the versioned caches', async () => {
        const pagePath = '/dashboard/attendance';
        const html = [
            '<html><head>',
            '<link rel="stylesheet" href="/_next/static/css/app/layout.css">',
            '</head><body>',
            '<script src="/_next/static/chunks/webpack.js"></script>',
            '<script src="/_next/static/chunks/app/dashboard/attendance/page.js"></script>',
            '</body></html>',
        ].join('');
        const worker = loadWorker(async (url) => {
            if (url === `${ORIGIN}${pagePath}`) return htmlResponse(html);
            if (url.endsWith('.css')) {
                return new Response('body{}', {
                    status: 200,
                    headers: { 'content-type': 'text/css' },
                });
            }
            return new Response('chunk', {
                status: 200,
                headers: { 'content-type': 'application/javascript' },
            });
        });

        await dispatchMessage(worker, {
            type: 'warm-pages',
            paths: [pagePath],
        });

        expect(worker.fetch).toHaveBeenCalledTimes(4);
        expect(await worker.caches.keys()).toEqual(
            expect.arrayContaining([PAGES_CACHE, ASSETS_CACHE])
        );

        const pages = await worker.caches.open(PAGES_CACHE);
        const page = await pages.match(`${ORIGIN}${pagePath}`);
        expect(page, 'page HTML was cached').toBeDefined();
        expect(await page.text()).toBe(html);

        const assets = await worker.caches.open(ASSETS_CACHE);
        const chunks = [
            '/_next/static/css/app/layout.css',
            '/_next/static/chunks/webpack.js',
            '/_next/static/chunks/app/dashboard/attendance/page.js',
        ];
        for (const chunk of chunks) {
            const cached = await assets.match(`${ORIGIN}${chunk}`);
            expect(cached, `${chunk} was cached`).toBeDefined();
        }
    });

    it('warms every initial chunk even when a page references more than 30', async () => {
        const scripts = Array.from(
            { length: 40 },
            (_, index) => `<script src="/_next/static/chunks/chunk-${index}.js"></script>`
        ).join('');
        const worker = loadWorker(async (url) => {
            if (url.includes('/_next/static/')) {
                return new Response('chunk', {
                    status: 200,
                    headers: { 'content-type': 'application/javascript' },
                });
            }
            return htmlResponse(`<html>${scripts}</html>`);
        });

        await dispatchMessage(worker, {
            type: 'warm-pages',
            paths: ['/dashboard/employees'],
        });

        expect(worker.fetch).toHaveBeenCalledTimes(41);
        const assets = await worker.caches.open(ASSETS_CACHE);
        for (let index = 0; index < 40; index += 1) {
            const cached = await assets.match(
                `${ORIGIN}/_next/static/chunks/chunk-${index}.js`
            );
            expect(cached, `chunk ${index} was warmed`).toBeDefined();
        }
    });

    it('warms the page HTML without fetching its chunks when assets are disabled', async () => {
        const worker = loadWorker(async (url) => {
            if (url.includes('/_next/static/')) throw new Error('chunks should not be warmed');
            return htmlResponse(
                '<html><script src="/_next/static/chunks/app/dashboard/employees/page.js"></script></html>'
            );
        });

        await dispatchMessage(worker, {
            type: 'warm-pages',
            paths: ['/dashboard/employees'],
            assets: false,
        });

        expect(worker.fetch).toHaveBeenCalledTimes(1);
        const cached = await (await worker.caches.open(PAGES_CACHE)).match(
            `${ORIGIN}/dashboard/employees`
        );
        expect(cached).toBeDefined();
    });
});
