'use client';

import { useEffect, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';

/**
 * Main screens a signed-in dashboard may need during an outage. The service
 * worker caches each page's HTML and the build chunks it references, so a
 * never-opened screen can render offline instead of loading an inert shell.
 */
const MAIN_DASHBOARD_PATHS = [
    '/dashboard',
    '/dashboard/employees',
    '/dashboard/attendance',
    '/dashboard/payroll',
    '/dashboard/payroll/13th-month',
    '/dashboard/leave-request',
    '/dashboard/overtime-request',
    '/dashboard/qr-attendance',
    '/dashboard/accounting',
    '/dashboard/inventory',
    '/dashboard/sales',
    '/dashboard/fixed-assets',
    '/dashboard/manufacturing',
    '/dashboard/settings',
    '/dashboard/system-settings',
    '/dashboard/hrm-settings',
];

/** Let the current screen finish its own data and chunk work first. */
const WARM_DELAY_MS = 5000;
/** A busy tab still gets a chance to warm after this long without idle time. */
const IDLE_TIMEOUT_MS = 10000;

type IdleWindow = Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
};

function isMeteredConnection(): boolean {
    const connection = (navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    return Boolean(connection?.saveData) || (connection?.effectiveType || '').indexOf('2g') !== -1;
}

/** Runs once the browser is idle; the timeout is a fallback on busy screens. */
function scheduleIdle(callback: () => void): () => void {
    const idleWindow = window as IdleWindow;
    if (typeof idleWindow.requestIdleCallback === 'function') {
        const handle = idleWindow.requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
        return () => idleWindow.cancelIdleCallback?.(handle);
    }
    const handle = window.setTimeout(callback, 2500);
    return () => window.clearTimeout(handle);
}

/**
 * Warms the HTML of the main dashboard screens while the app is idle and
 * online. This is mounted once in the dashboard layout; it never creates a
 * service worker registration, and sign-out clears the page caches it fills.
 */
export function IdleDashboardWarmup() {
    const sentRef = useRef(false);

    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') return;

        let delayTimer: ReturnType<typeof setTimeout> | null = null;
        let cancelIdle: (() => void) | null = null;
        let cancelled = false;

        const canWarm = () =>
            !cancelled &&
            !sentRef.current &&
            Boolean(auth.currentUser) &&
            navigator.onLine &&
            !isMeteredConnection();

        const clearScheduled = () => {
            if (delayTimer) {
                clearTimeout(delayTimer);
                delayTimer = null;
            }
            cancelIdle?.();
            cancelIdle = null;
        };

        const requestWarm = async () => {
            if (!canWarm()) return;
            try {
                // Registration belongs to PWARegister; never create one here.
                const existing = await navigator.serviceWorker.getRegistration();
                if (!existing || !canWarm()) return;
                const registration = await navigator.serviceWorker.ready;
                if (!canWarm() || !registration.active) return;
                registration.active.postMessage({
                    type: 'warm-pages',
                    paths: MAIN_DASHBOARD_PATHS,
                });
                sentRef.current = true;
            } catch {
                // Warming is best effort; the current screen is unaffected.
            }
        };

        const schedule = () => {
            if (!canWarm() || delayTimer || cancelIdle) return;
            delayTimer = setTimeout(() => {
                delayTimer = null;
                if (!canWarm()) return;
                cancelIdle = scheduleIdle(() => {
                    cancelIdle = null;
                    void requestWarm();
                });
            }, WARM_DELAY_MS);
        };

        const handleOnline = () => schedule();
        const handleOffline = () => clearScheduled();

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (!user) {
                // A sign-out clears the page cache; do not refill it.
                clearScheduled();
                sentRef.current = false;
                return;
            }
            schedule();
        });

        if (auth.currentUser) schedule();

        return () => {
            cancelled = true;
            clearScheduled();
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            unsubscribe();
        };
    }, []);

    return null;
}
