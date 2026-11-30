// @vitest-environment jsdom
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
    onAuthStateChanged: vi.fn(),
    announceOpenTab: vi.fn(),
    clearPageCaches: vi.fn(async () => {}),
    clearFirestoreUserCaches: vi.fn(async () => {}),
    auth: { currentUser: null as null | { uid: string } },
}));

vi.mock('firebase/auth', () => ({
    onAuthStateChanged: mocks.onAuthStateChanged,
}));

vi.mock('@/lib/firebase/config', () => ({
    auth: mocks.auth,
}));

vi.mock('@/lib/offline/user-cache', () => ({
    announceOpenTab: mocks.announceOpenTab,
    clearPageCaches: mocks.clearPageCaches,
    clearFirestoreUserCaches: mocks.clearFirestoreUserCaches,
}));

import { OfflineCacheGuard } from '../offline-cache-guard';

type AuthListener = (user: { uid: string } | null) => void;
let listener: AuthListener | null = null;

describe('OfflineCacheGuard', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        listener = null;
        mocks.auth.currentUser = { uid: 'user-1' };
        mocks.onAuthStateChanged.mockImplementation(
            (_auth: unknown, callback: AuthListener) => {
                listener = callback;
                return () => {
                    listener = null;
                };
            }
        );
        mocks.announceOpenTab.mockClear();
        mocks.clearPageCaches.mockClear();
        mocks.clearFirestoreUserCaches.mockClear();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('clears page caches immediately on sign-out and delays only Firestore', async () => {
        render(React.createElement(OfflineCacheGuard));

        act(() => {
            listener?.(null);
        });

        // The tab may close before any timer runs: page caches cannot wait.
        expect(mocks.clearPageCaches).toHaveBeenCalledTimes(1);
        expect(mocks.clearFirestoreUserCaches).not.toHaveBeenCalled();

        await act(async () => {
            vi.advanceTimersByTime(1199);
        });
        expect(mocks.clearFirestoreUserCaches).not.toHaveBeenCalled();

        await act(async () => {
            vi.advanceTimersByTime(1);
        });
        expect(mocks.clearFirestoreUserCaches).toHaveBeenCalledTimes(1);
    });

    it('purges a leftover cache on a signed-out cold start', async () => {
        mocks.auth.currentUser = null;
        render(React.createElement(OfflineCacheGuard));

        act(() => {
            listener?.(null);
        });
        await act(async () => {
            vi.advanceTimersByTime(0);
        });

        expect(mocks.clearFirestoreUserCaches).toHaveBeenCalledTimes(1);
    });

    it('cancels the startup purge when a restored session appears', async () => {
        mocks.auth.currentUser = null;
        render(React.createElement(OfflineCacheGuard));

        act(() => {
            listener?.(null);
        });
        act(() => {
            listener?.({ uid: 'user-3' });
        });
        await act(async () => {
            vi.advanceTimersByTime(5000);
        });

        expect(mocks.clearPageCaches).not.toHaveBeenCalled();
        expect(mocks.clearFirestoreUserCaches).not.toHaveBeenCalled();
    });

    it('cancels the Firestore purge when the user signs back in', async () => {
        render(React.createElement(OfflineCacheGuard));

        act(() => {
            listener?.(null);
        });
        act(() => {
            listener?.({ uid: 'user-2' });
        });

        await act(async () => {
            vi.advanceTimersByTime(5000);
        });

        expect(mocks.clearPageCaches).toHaveBeenCalledTimes(1);
        expect(mocks.clearFirestoreUserCaches).not.toHaveBeenCalled();
    });
});
