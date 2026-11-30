'use client';

import { useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';

/**
 * Screens the attendance kiosk may need while offline. Their HTML is cached in
 * the background after sign-in, so the terminal does not have to visit each one
 * first. The sign-out cleanup clears the page cache as usual.
 */
const OFFLINE_ATTENDANCE_PATHS = [
    '/dashboard/qr-attendance',
    '/dashboard/attendance',
    '/dashboard/employees',
];

/** Let the kiosk finish camera and data start-up before spending bandwidth. */
const WARM_DELAY_MS = 3000;

export function OfflineWarmPages() {
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') return;

        let timer: ReturnType<typeof setTimeout> | null = null;
        let cancelled = false;

        const requestWarm = async () => {
            try {
                // Never cache pages for a session that already ended.
                if (!auth.currentUser) return;
                // Registration is PWARegister's job; never create one here.
                const existing = await navigator.serviceWorker.getRegistration();
                if (!existing || cancelled || !auth.currentUser) return;
                const registration = await navigator.serviceWorker.ready;
                if (cancelled || !auth.currentUser) return;
                registration.active?.postMessage({
                    type: 'warm-pages',
                    paths: OFFLINE_ATTENDANCE_PATHS,
                });
            } catch {
                // Warming is best effort; the kiosk still works online.
            }
        };

        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (!user) {
                // Sign-out: do not warm after the caches were cleared.
                if (timer) clearTimeout(timer);
                timer = null;
                return;
            }
            if (timer || cancelled) return;
            timer = setTimeout(() => {
                timer = null;
                void requestWarm();
            }, WARM_DELAY_MS);
        });

        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
            unsubscribe();
        };
    }, []);

    return null;
}
