/**
 * Sign-out cleanup for the offline caches.
 *
 * The service worker stores every visited page shell (and its RSC payloads) so
 * the terminal keeps working without a network. Those caches belong to the
 * signed-in user, so they are dropped when the session ends; otherwise the next
 * person at a shared kiosk could open the previous user's screens offline.
 *
 * Firestore's IndexedDB cache is also user data, but clearing it terminates the
 * client and discards writes that have not synced yet. It is therefore cleared
 * only when this is the last open tab, so a second tab that is still working is
 * never yanked out from under the user. The guard also retries the purge on a
 * signed-out cold start, which recovers a purge lost to a tab closed too early.
 */

'use client';

import { clearIndexedDbPersistence, terminate } from 'firebase/firestore';
import { auth, getDb, resetDb } from '@/lib/firebase/config';
import { clearDataSyncStamps } from './data-sync-stamp';

/** Caches that hold user-specific pages; build assets are deliberately kept. */
const USER_CACHE_PREFIXES = ['ymp-pages-', 'ymp-rsc-'];
const TAB_LOCK = 'ymp-erp-open-tab';

/** One shared lock per tab, however many times the guard mounts. */
let tabLockRequest: Promise<unknown> | null = null;
/** True only once this tab's own shared lock has been granted. */
let tabLockHeld = false;

/**
 * Marks this tab as alive for as long as it is open. Web Locks are released by
 * the browser when the tab closes, so `navigator.locks.query()` can tell whether
 * a sign-out is happening in the only remaining tab.
 *
 * Calling this twice from one tab (React StrictMode double-mounts effects, and
 * a remount re-runs them) must not hold the lock twice: the count would then
 * look like a second tab and the Firestore purge would be skipped forever.
 */
export function announceOpenTab(): void {
    if (typeof navigator === 'undefined' || !navigator.locks || tabLockRequest) return;
    tabLockRequest = navigator.locks
        .request(TAB_LOCK, { mode: 'shared' }, () => {
            tabLockHeld = true;
            return new Promise<void>(() => {});
        })
        .catch(() => {
            // Let a later mount retry; a tab without its own lock stays
            // conservative and the Firestore purge is skipped.
            tabLockHeld = false;
            tabLockRequest = null;
        });
}

async function isOnlyOpenTab(): Promise<boolean> {
    if (!tabLockHeld || typeof navigator === 'undefined' || !navigator.locks || typeof navigator.locks.query !== 'function') {
        // Without our own held lock we cannot tell our tab apart from another
        // one, so leave the shared Firestore cache alone rather than risk
        // terminating a client that another tab is still using. This also
        // covers browsers without the Web Locks API.
        return false;
    }
    try {
        const { held } = await navigator.locks.query();
        const appTabs = (held ?? []).filter((lock) => lock.name === TAB_LOCK);
        // Exactly one lock, and it is ours: no other tab has announced itself.
        return appTabs.length === 1;
    } catch {
        return false;
    }
}

/** Drops page shells, the cached-data timestamps; keeps static assets. */
export async function clearPageCaches(): Promise<void> {
    clearDataSyncStamps();
    if (typeof caches === 'undefined') return;
    try {
        const names = await caches.keys();
        await Promise.all(
            names
                .filter((name) => USER_CACHE_PREFIXES.some((prefix) => name.startsWith(prefix)))
                .map((name) => caches.delete(name))
        );
    } catch (error) {
        // Storage can be denied (private mode, quota); never reject a fire-and-
        // forget sign-out cleanup.
        console.warn('[offline] Page caches could not be cleared', error);
    }
}

async function clearFirestoreCache(): Promise<void> {
    let db: ReturnType<typeof getDb>;
    try {
        db = getDb();
    } catch (error) {
        console.warn('[offline] Firestore client could not be created for the cache purge', error);
        return;
    }
    try {
        // terminate() also unregisters the client from the Firebase app, so the
        // next getDb() (after resetDb) builds a fresh instance instead of
        // handing back a terminated one.
        await terminate(db);
    } catch {
        // Already terminated is fine; the cache is still cleared below.
    }
    try {
        await clearIndexedDbPersistence(db);
    } catch (error) {
        console.warn('[offline] Firestore cache could not be cleared', error);
    } finally {
        // Let the next sign-in initialize a fresh persistent client.
        resetDb();
    }
}

/**
 * Purges the last tab's Firestore cache when no session is active. Skipped when
 * a user signed back in or another tab is open, since terminating the shared
 * client would disrupt it; a later sign-out or signed-out startup retries.
 */
export async function clearFirestoreUserCaches(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (auth.currentUser) return;
    if (!(await isOnlyOpenTab())) return;
    // Re-check after the async lock query: a sign-in may have completed while
    // it was running, and that session's client must not be terminated.
    if (auth.currentUser) return;

    try {
        await clearFirestoreCache();
    } catch (error) {
        console.warn('[offline] Firestore cache could not be cleared', error);
    }
}
