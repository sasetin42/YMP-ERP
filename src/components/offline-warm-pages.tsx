'use client';

import { useEffect } from 'react';
import { auth } from '@/lib/firebase/config';

/**
 * Screens the attendance kiosk can actually open, keyed by the permission that
 * unlocks them, so a QR-only terminal does not download HR screens. Their HTML
 * is cached in the background after sign-in, so the terminal does not have to
 * visit each one first. The sign-out cleanup clears the page cache as usual.
 */
const KIOSK_SCREENS = [
    { path: '/dashboard/qr-attendance', permission: 'qr:scan:clockin' },
    { path: '/dashboard/attendance', permission: 'attendance:read:all' },
    { path: '/dashboard/employees', permission: 'employees:read' },
];

export function kioskWarmPaths(permissions: Set<string>): string[] {
    return KIOSK_SCREENS.filter((screen) => permissions.has(screen.permission)).map(
        (screen) => screen.path
    );
}

/** Let the landing screen finish its first render and data reads. */
const WARM_DELAY_MS = 3000;

export function OfflineWarmPages({ paths }: { paths: string[] }) {
    useEffect(() => {
        if (paths.length === 0) return;
        if (!('serviceWorker' in navigator)) return;
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') return;
        // The dashboard only mounts this for a signed-in kiosk session.
        if (!auth.currentUser) return;

        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                if (!auth.currentUser) return;
                // PWARegister owns registration; `ready` never creates one.
                const registration = await navigator.serviceWorker.ready;
                if (cancelled || !auth.currentUser) return;
                registration.active?.postMessage({
                    type: 'warm-pages',
                    paths,
                });
            } catch {
                // Warming is best effort; the kiosk still works online.
            }
        }, WARM_DELAY_MS);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [paths]);

    return null;
}
