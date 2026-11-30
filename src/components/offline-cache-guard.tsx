'use client';

import { useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';
import {
    announceOpenTab,
    clearFirestoreUserCaches,
    clearPageCaches,
} from '@/lib/offline/user-cache';

/** Time the redirect to /login gets before Firestore's client is terminated. */
const FIRESTORE_PURGE_DELAY_MS = 1200;

/**
 * Watches the shared Firebase session and wipes the device's offline caches
 * when it ends, whichever path signed the user out (menu, forced sign-out for a
 * disabled account, password-change gate, …).
 *
 * Page and RSC caches are cleared synchronously: closing the tab right after
 * sign-out must not leave the previous user's screens behind. Only the Firestore
 * purge is delayed, so unmounting listeners do not race the termination.
 *
 * Mounted once in the root layout so it also covers the login screen.
 */
export function OfflineCacheGuard() {
    useEffect(() => {
        announceOpenTab();

        let previousUid = auth.currentUser?.uid ?? null;
        let purgeTimer: ReturnType<typeof setTimeout> | null = null;

        const cancelPurge = () => {
            if (!purgeTimer) return;
            clearTimeout(purgeTimer);
            purgeTimer = null;
        };

        const schedulePurge = (delayMs: number) => {
            cancelPurge();
            purgeTimer = setTimeout(() => {
                purgeTimer = null;
                void clearFirestoreUserCaches();
            }, delayMs);
        };

        const unsubscribe = onAuthStateChanged(auth, (user) => {
            const nextUid = user?.uid ?? null;

            if (previousUid && !nextUid) {
                void clearPageCaches();
                // Let the redirect unmount Firestore listeners before the client
                // is terminated; page caches were already cleared above.
                schedulePurge(FIRESTORE_PURGE_DELAY_MS);
            } else if (nextUid) {
                cancelPurge();
            } else if (!previousUid) {
                // Signed out on a cold start: an earlier purge may have been lost
                // (the tab closed before the delayed purge, or several tabs were
                // open). With no session there is nothing to wait for.
                schedulePurge(0);
            }

            previousUid = nextUid;
        });

        return () => {
            unsubscribe();
            cancelPurge();
        };
    }, []);

    return null;
}
