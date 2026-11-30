
'use client';

import { getDb, auth } from '@/lib/firebase/config';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  type DocumentData,
  type QueryConstraint,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { setDocument, addDocument, getDocument, updateDocument, deleteDocument, writeBatchOperation, deleteField } from './firestore-server';
import { readDataSyncStamp, writeDataSyncStamp } from './offline/data-sync-stamp';


// ── Shared collection subscriptions ──────────────────────────────────────────
// Every component that reads the same collection used to open its own
// onSnapshot listener (the dashboard mounted duplicates of settings/roles and
// notifications/employees). Subscriptions are now ref-counted per collection:
// one Firestore listener serves every consumer and is released when the last
// consumer unmounts.
type CollectionState = {
  data: any[];
  loading: boolean;
  fromCache: boolean;
  lastSyncedAt: number | null;
};
type CollectionSubscriber = (state: CollectionState) => void;

interface CollectionEntry extends CollectionState {
  subscribers: Set<CollectionSubscriber>;
  stopAuth?: () => void;
  stopSnapshot?: () => void;
}

const collectionRegistry = new Map<string, CollectionEntry>();

function getCollectionEntry(name: string): CollectionEntry {
  let entry = collectionRegistry.get(name);
  if (!entry) {
    entry = { data: [], loading: true, subscribers: new Set(), fromCache: false, lastSyncedAt: null };
    collectionRegistry.set(name, entry);
  }
  return entry;
}

function publishCollection(entry: CollectionEntry) {
  entry.subscribers.forEach((subscriber) => {
    subscriber({
      data: entry.data,
      loading: entry.loading,
      fromCache: entry.fromCache,
      lastSyncedAt: entry.lastSyncedAt,
    });
  });
}

function startCollection(name: string) {
  const entry = getCollectionEntry(name);
  if (entry.stopAuth) return;

  // Firestore rules require authentication, so subscribe once a user is signed in.
  entry.stopAuth = onAuthStateChanged(auth, (user) => {
    entry.stopSnapshot?.();
    entry.stopSnapshot = undefined;

    if (!user) {
      entry.data = [];
      entry.loading = false;
      entry.fromCache = false;
      entry.lastSyncedAt = null;
      publishCollection(entry);
      return;
    }

    // The cache snapshot itself carries no time; start from the last server
    // confirmation this device recorded, then refresh it on a server answer.
    entry.fromCache = false;
    entry.lastSyncedAt = readDataSyncStamp(name);
    entry.stopSnapshot = onSnapshot(
      collection(getDb(), name),
      { includeMetadataChanges: true },
      (querySnapshot) => {
        const fromCache = querySnapshot.metadata.fromCache;
        if (!fromCache) {
          entry.lastSyncedAt = Date.now();
          writeDataSyncStamp(name, entry.lastSyncedAt);
        }
        entry.fromCache = fromCache;
        entry.data = querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        entry.loading = false;
        publishCollection(entry);
      },
      (error) => {
        if (error.code === 'permission-denied' && !auth.currentUser) return;
        console.error(`Error fetching collection ${name}:`, error);
        entry.data = [];
        entry.loading = false;
        entry.fromCache = false;
        publishCollection(entry);
      }
    );
  });
}

function stopCollectionIfIdle(name: string) {
  const entry = collectionRegistry.get(name);
  if (!entry || entry.subscribers.size > 0) return;

  entry.stopAuth?.();
  entry.stopSnapshot?.();
  entry.stopAuth = undefined;
  entry.stopSnapshot = undefined;
  // Keep the cached rows for an instant remount, but re-fetch on next subscribe.
  entry.loading = entry.data.length === 0;
}

// Reusable hook for fetching a collection
export function useCollection<T extends { id?: string }>(collectionName: string) {
  const [data, setData] = useState<T[]>(() => getCollectionEntry(collectionName).data as T[]);
  const [loading, setLoading] = useState(() => getCollectionEntry(collectionName).loading);
  const [fromCache, setFromCache] = useState(() => getCollectionEntry(collectionName).fromCache);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => getCollectionEntry(collectionName).lastSyncedAt);

  useEffect(() => {
    const entry = getCollectionEntry(collectionName);
    const subscriber: CollectionSubscriber = (state) => {
      setData(state.data as T[]);
      setLoading(state.loading);
      setFromCache(state.fromCache);
      setLastSyncedAt(state.lastSyncedAt);
    };

    entry.subscribers.add(subscriber);
    startCollection(collectionName);
    // Catch data that arrived between render and subscription.
    subscriber({
      data: entry.data,
      loading: entry.loading,
      fromCache: entry.fromCache,
      lastSyncedAt: entry.lastSyncedAt,
    });

    return () => {
      entry.subscribers.delete(subscriber);
      stopCollectionIfIdle(collectionName);
    };
  }, [collectionName]);

  return { data, loading, fromCache, lastSyncedAt };
}

export interface CollectionFreshness {
  fromCache: boolean;
  lastSyncedAt: number | null;
}

/**
 * Metadata for collections that the page already subscribes to with
 * useCollection. Combining them lets one badge describe every figure on screen
 * without opening a second listener per collection.
 */
export function useCollectionsFreshness(collectionNames: string[]): CollectionFreshness[] {
  const namesKey = JSON.stringify(collectionNames);
  const [freshness, setFreshness] = useState<CollectionFreshness[]>(() =>
    collectionNames.map((name) => {
      const entry = getCollectionEntry(name);
      return { fromCache: entry.fromCache, lastSyncedAt: entry.lastSyncedAt };
    })
  );

  useEffect(() => {
    const names: string[] = JSON.parse(namesKey);
    const entries = names.map((name) => getCollectionEntry(name));
    const subscriber = () => {
      setFreshness((current) => {
        const unchanged =
          current.length === entries.length &&
          entries.every(
            (entry, index) =>
              current[index].fromCache === entry.fromCache &&
              current[index].lastSyncedAt === entry.lastSyncedAt
          );
        if (unchanged) return current;
        return entries.map((entry) => ({
          fromCache: entry.fromCache,
          lastSyncedAt: entry.lastSyncedAt,
        }));
      });
    };

    entries.forEach((entry) => entry.subscribers.add(subscriber));
    subscriber();

    return () => {
      entries.forEach((entry) => entry.subscribers.delete(subscriber));
    };
  }, [namesKey]);

  return freshness;
}

/**
 * True once every named collection holds a server-confirmed snapshot.
 *
 * A caller that persists a computed figure (payroll freezes a run at payment)
 * must not act on a collection that is still loading or on the offline cache
 * alone, because the next snapshot can change the number. Pass exactly the
 * collections the computation reads, so every input is covered by one check.
 */
export function useCollectionsLoaded(collectionNames: string[]): boolean {
  const namesKey = JSON.stringify(collectionNames);
  const isLoaded = (entry: CollectionEntry) => !entry.loading && !entry.fromCache;
  const [loaded, setLoaded] = useState(() => collectionNames.map(getCollectionEntry).every(isLoaded));

  useEffect(() => {
    const entries: CollectionEntry[] = JSON.parse(namesKey).map(getCollectionEntry);
    const subscriber = () => setLoaded(entries.every(isLoaded));

    entries.forEach((entry) => entry.subscribers.add(subscriber));
    subscriber();

    return () => {
      entries.forEach((entry) => entry.subscribers.delete(subscriber));
    };
  }, [namesKey]);

  return loaded;
}

// Reusable hook for fetching a collection with queries
export function useQueryCollection<T extends { id?: string }>(
  collectionName: string,
  constraints: QueryConstraint[] = []
) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubscribeSnapshot: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeSnapshot?.();
      unsubscribeSnapshot = undefined;

      if (!user) {
        setData([]);
        setLoading(false);
        return;
      }

      const q = query(collection(getDb(), collectionName), ...constraints);
      unsubscribeSnapshot = onSnapshot(
        q,
        (querySnapshot) => {
          const items: T[] = [];
          querySnapshot.forEach((doc) => {
            items.push({ id: doc.id, ...doc.data() } as T);
          });
          setData(items);
          setLoading(false);
        },
        (error) => {
          if (error.code === 'permission-denied' && !auth.currentUser) return;
          console.error(`Error fetching collection ${collectionName} with query:`, error);
          setData([]);
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      unsubscribeSnapshot?.();
    };
  }, [collectionName, constraints]);

  return { data, loading };
}

// Re-export server functions for client-side use if needed, though direct server actions are often better.
export { setDocument, addDocument, getDocument, updateDocument, deleteDocument, writeBatchOperation, deleteField };
