/**
 * When each collection was last confirmed by the Firestore server on this
 * device. A cache-only snapshot has no timestamp of its own, so this stamp is
 * what the cached-data indicator shows after an offline reload.
 *
 * These stamps are user data: they are cleared with the page caches on sign-out.
 */

const STORAGE_PREFIX = 'ymp-data-sync:';

export function readDataSyncStamp(collectionName: string): number | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(STORAGE_PREFIX + collectionName);
        const stamp = raw === null ? Number.NaN : Number(raw);
        return Number.isFinite(stamp) && stamp > 0 ? stamp : null;
    } catch {
        return null;
    }
}

export function writeDataSyncStamp(collectionName: string, stamp: number): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(STORAGE_PREFIX + collectionName, String(stamp));
    } catch {
        // Storage can be denied or full. A missing stamp only weakens the label.
    }
}

export function clearDataSyncStamps(): void {
    if (typeof window === 'undefined') return;
    try {
        for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
            const key = window.localStorage.key(index);
            if (key && key.startsWith(STORAGE_PREFIX)) {
                window.localStorage.removeItem(key);
            }
        }
    } catch {
        // Sign-out cleanup is best effort.
    }
}
