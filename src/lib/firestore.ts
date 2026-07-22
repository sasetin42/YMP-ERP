
'use client';

import { getDb } from '@/lib/firebase/config';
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
import { setDocument, addDocument, updateDocument, deleteDocument, writeBatchOperation, deleteField } from './firestore-server';


// Global in-memory cache for fast page loads and seamless UX
const globalCollectionCache: Record<string, any[]> = {};
const globalQueryCache: Record<string, any[]> = {};

// Reusable hook for fetching a collection
export function useCollection<T extends { id?: string }>(collectionName: string) {
  // Initialize state instantly from the cache if it was loaded previously
  const [data, setData] = useState<T[]>(() => {
    return (globalCollectionCache[collectionName] as T[]) || [];
  });
  
  // Only set loading to true if the collection is not in cache yet
  const [loading, setLoading] = useState(() => {
    return !globalCollectionCache[collectionName];
  });

  useEffect(() => {
    const db = getDb();
    const collRef = collection(db, collectionName);

    const unsubscribe = onSnapshot(
      collRef,
      (querySnapshot) => {
        const items: T[] = [];
        querySnapshot.forEach((doc) => {
          items.push({ id: doc.id, ...doc.data() } as T);
        });
        // Update global cache
        globalCollectionCache[collectionName] = items;
        setData(items);
        setLoading(false);
      },
      (error) => {
        console.error(`Error fetching collection ${collectionName}:`, error);
        setData([]); // Set to empty on error
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [collectionName]);

  return { data, loading };
}

// Reusable hook for fetching a collection with queries
export function useQueryCollection<T extends { id?: string }>(
  collectionName: string,
  constraints: QueryConstraint[] = []
) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const db = getDb();
    const collRef = collection(db, collectionName);
    const q = query(collRef, ...constraints);

    const unsubscribe = onSnapshot(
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
        console.error(`Error fetching collection ${collectionName} with query:`, error);
        setData([]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [collectionName, constraints]); 

  return { data, loading };
}

// Re-export server functions for client-side use if needed, though direct server actions are often better.
export { setDocument, addDocument, updateDocument, deleteDocument, writeBatchOperation, deleteField };
