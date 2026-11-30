// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  terminate: vi.fn(async () => {}),
  clearIndexedDbPersistence: vi.fn(async () => {}),
  resetDb: vi.fn(),
  auth: { currentUser: null as null | { uid: string } },
}));

vi.mock('firebase/firestore', () => ({
  terminate: mocks.terminate,
  clearIndexedDbPersistence: mocks.clearIndexedDbPersistence,
}));

vi.mock('@/lib/firebase/config', () => ({
  auth: mocks.auth,
  getDb: () => ({}),
  resetDb: mocks.resetDb,
}));

const TAB_LOCK = 'ymp-erp-open-tab';

type UserCache = typeof import('@/lib/offline/user-cache');

/**
 * The tab lock is module state, so each test needs a fresh module instance to
 * control whether this tab has announced itself.
 */
async function loadUserCache(): Promise<UserCache> {
  vi.resetModules();
  return import('@/lib/offline/user-cache');
}

function stubCaches(names: string[]) {
  const remaining = new Set(names);
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    value: {
      keys: async () => [...remaining],
      delete: async (name: string) => {
        remaining.delete(name);
        return true;
      },
    },
  });
  return remaining;
}

/**
 * Mimics the Web Locks API: `held` is what `query()` reports, and the request
 * callback runs immediately (as it does when a shared lock is free).
 */
function stubLocks(held: string[] | null) {
  const request = vi.fn(
    (_name: string, _options: unknown, callback: () => unknown) => {
      callback();
      return new Promise<void>(() => {});
    }
  );
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: held
      ? {
          request,
          query: async () => ({
            held: held.map((name) => ({ name, mode: 'shared' })),
          }),
        }
      : undefined,
  });
  return request;
}

describe('offline user cache clearing', () => {
  beforeEach(() => {
    mocks.terminate.mockClear();
    mocks.clearIndexedDbPersistence.mockClear();
    mocks.resetDb.mockClear();
    mocks.auth.currentUser = null;
  });

  afterEach(() => {
    delete (globalThis as { caches?: unknown }).caches;
    stubLocks(null);
  });

  it('drops page and RSC caches but keeps build assets', async () => {
    const { clearPageCaches } = await loadUserCache();
    const remaining = stubCaches(['ymp-pages-v8', 'ymp-rsc-v8', 'ymp-assets-v8']);

    await clearPageCaches();

    expect([...remaining]).toEqual(['ymp-assets-v8']);
  });

  it('leaves the Firestore client alone while another tab is open', async () => {
    const { announceOpenTab, clearFirestoreUserCaches } = await loadUserCache();
    stubLocks([TAB_LOCK, TAB_LOCK]);

    announceOpenTab();
    await clearFirestoreUserCaches();

    expect(mocks.terminate).not.toHaveBeenCalled();
    expect(mocks.clearIndexedDbPersistence).not.toHaveBeenCalled();
    expect(mocks.resetDb).not.toHaveBeenCalled();
  });

  it('does not purge when this tab never got its own lock', async () => {
    const { clearFirestoreUserCaches } = await loadUserCache();
    // One lock exists, but it belongs to another tab, not this one.
    stubLocks([TAB_LOCK]);

    await clearFirestoreUserCaches();

    expect(mocks.terminate).not.toHaveBeenCalled();
    expect(mocks.resetDb).not.toHaveBeenCalled();
  });

  it('clears the Firestore cache when the sign-out happens in the last tab', async () => {
    const { announceOpenTab, clearFirestoreUserCaches } = await loadUserCache();
    stubLocks([TAB_LOCK]);

    announceOpenTab();
    await clearFirestoreUserCaches();

    expect(mocks.terminate).toHaveBeenCalledTimes(1);
    expect(mocks.clearIndexedDbPersistence).toHaveBeenCalledTimes(1);
    expect(mocks.resetDb).toHaveBeenCalledTimes(1);
  });

  it('skips the Firestore purge if a user signed back in during cleanup', async () => {
    const { announceOpenTab, clearFirestoreUserCaches } = await loadUserCache();
    stubLocks([TAB_LOCK]);
    mocks.auth.currentUser = { uid: 'user-2' };

    announceOpenTab();
    await clearFirestoreUserCaches();

    expect(mocks.terminate).not.toHaveBeenCalled();
  });

  it('holds one shared tab lock even when the guard mounts twice', async () => {
    const { announceOpenTab } = await loadUserCache();
    const request = stubLocks([]);

    announceOpenTab();
    announceOpenTab();

    expect(request).toHaveBeenCalledTimes(1);
  });
});
