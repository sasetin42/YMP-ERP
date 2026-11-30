'use client';

import { useEffect } from 'react';

/**
 * Registers the service worker that keeps the application shell available with
 * no network, and asks the browser to keep this origin's offline caches instead
 * of evicting them when storage gets tight.
 */
export function PWARegister() {
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') return;

        // The build id in the script URL is the cache version: a deploy
        // installs a new worker and discards the previous build's caches.
        // next.config.mjs always defines it; without one, skip registration
        // rather than cache every build under a shared fallback version.
        const buildId = process.env.NEXT_PUBLIC_BUILD_ID;
        const register = async () => {
            if (!buildId) return;
            try {
                await navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(buildId)}`, {
                    updateViaCache: 'none',
                });
            } catch (e) {}
        };
        // The dashboard mounts after hydration, so `load` may already have fired.
        if (document.readyState === 'complete') {
            void register();
        } else {
            window.addEventListener('load', register, { once: true });
        }

        // Without persistent storage the browser may evict the Firestore cache
        // and the page cache, silently losing offline mode on a full disk.
        if (navigator.storage && typeof navigator.storage.persist === 'function') {
            void navigator.storage.persist().catch(() => {});
        }
    }, []);
    return null;
}
