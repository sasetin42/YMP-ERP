import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

// public/sw.js is a classic worker script, so it is executed in a fresh VM
// context with a fake Cache Storage and lifecycle events instead of imported.
const WORKER_SOURCE = readFileSync(
    fileURLToPath(new URL('../../public/sw.js', import.meta.url)),
    'utf8'
);
const ORIGIN = 'https://erp.yamashita.test';

function createCacheStorage(names = []) {
    const stores = new Map(names.map((name) => [name, new Map()]));
    const cache = (store) => ({
        add: async (request) => {
            store.set(String(request), null);
        },
        put: async (request, response) => {
            store.set(String(request), response);
        },
        match: async () => undefined,
    });
    return {
        stores,
        async open(name) {
            if (!stores.has(name)) stores.set(name, new Map());
            return cache(stores.get(name));
        },
        async keys() {
            return [...stores.keys()];
        },
        async delete(name) {
            return stores.delete(name);
        },
        async match() {
            return undefined;
        },
    };
}

/** Loads the worker as if it had been registered at /sw.js?v=<buildId>. */
function loadWorker(buildId, existingCaches = []) {
    const caches = createCacheStorage(existingCaches);
    const listeners = new Map();
    const self = {
        location: {
            href: `${ORIGIN}/sw.js?v=${encodeURIComponent(buildId)}`,
            origin: ORIGIN,
            hostname: new URL(ORIGIN).hostname,
        },
        addEventListener(type, listener) {
            listeners.set(type, listener);
        },
        skipWaiting() {},
        clients: { claim: async () => {} },
        registration: { unregister: async () => {} },
    };

    vm.runInNewContext(WORKER_SOURCE, { self, caches, URL, console });
    return { caches, listeners };
}

async function dispatch(listeners, type) {
    const listener = listeners.get(type);
    expect(listener, `worker registered a ${type} handler`).toBeTypeOf('function');
    let pending;
    listener({
        waitUntil(promise) {
            pending = promise;
        },
    });
    await pending;
}

async function installAndActivate(worker) {
    await dispatch(worker.listeners, 'install');
    await dispatch(worker.listeners, 'activate');
}

describe('service worker cache versioning', () => {
    it('names the caches from the build id in the worker URL', async () => {
        const worker = loadWorker('build-b');

        await dispatch(worker.listeners, 'install');

        expect([...worker.caches.stores.keys()]).toEqual(['ymp-assets-build-b']);
    });

    it("deletes the previous build's page, RSC and asset caches on activate", async () => {
        const previous = ['ymp-pages-build-a', 'ymp-rsc-build-a', 'ymp-assets-build-a'];
        const current = ['ymp-pages-build-b', 'ymp-assets-build-b'];
        const worker = loadWorker('build-b', [...previous, ...current, 'other-app-cache']);

        await installAndActivate(worker);

        expect(previous.filter((name) => worker.caches.stores.has(name))).toEqual([]);
        expect([...worker.caches.stores.keys()].sort()).toEqual(
            ['other-app-cache', ...current].sort()
        );
    });
});
