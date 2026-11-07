/**
 * Device-side queue for form submissions made without a network connection.
 *
 * Leave requests and inventory stock adjustments are stored in localStorage
 * (so they survive a reload), overlaid on the screens that show them, and
 * written to Firestore in the background once the connection returns.
 */

'use client';

import { addDocument, updateDocument } from '@/lib/firestore';

export type QueuedMutationOperation = 'create' | 'update';

export interface QueuedMutationSummaryRow {
  label: string;
  value: string;
}

export interface QueuedMutation {
  id: string;
  operation: QueuedMutationOperation;
  collection: string;
  /** Required for `update` operations. */
  docId?: string;
  data: Record<string, any>;
  /** Short human label, e.g. "Leave request · Juan Cruz". */
  label: string;
  summary?: QueuedMutationSummaryRow[];
  createdAt: number;
}

const STORAGE_KEY = 'yamashita-mutation-queue-v1';
const QUEUE_EVENT = 'yamashita-mutation-queue';

let flushing = false;

function safeParse(raw: string | null): QueuedMutation[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persist(mutations: QueuedMutation[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(mutations));
  } catch (error) {
    console.warn('[MutationQueue] Unable to persist queue', error);
  }
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

export function getQueuedMutations(collection?: string): QueuedMutation[] {
  if (typeof window === 'undefined') return [];
  const mutations = safeParse(window.localStorage.getItem(STORAGE_KEY));
  return collection ? mutations.filter((item) => item.collection === collection) : mutations;
}

export function getQueuedMutationCount(collection?: string): number {
  return getQueuedMutations(collection).length;
}

/** Subscribe to queue changes (queued, synced or cleared). */
export function subscribeMutationQueue(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(QUEUE_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(QUEUE_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

/** Store a form submission taken while offline. */
export function queueMutation(
  mutation: Omit<QueuedMutation, 'id' | 'createdAt'>
): QueuedMutation {
  const entry: QueuedMutation = {
    ...mutation,
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `mutation-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    createdAt: Date.now(),
  };
  persist([...getQueuedMutations(), entry]);
  return entry;
}

export function removeQueuedMutation(id: string) {
  persist(getQueuedMutations().filter((item) => item.id !== id));
}

export function clearQueuedMutations(collection?: string) {
  persist(
    collection ? getQueuedMutations().filter((item) => item.collection !== collection) : []
  );
}

/**
 * Overlay queued `create` mutations on a Firestore list so tables show the
 * row immediately, tagged with `offlinePending`.
 */
export function applyQueuedMutations<T extends Record<string, any>>(
  items: T[],
  collection: string
): (T & { offlinePending?: boolean })[] {
  const pending = getQueuedMutations(collection).filter((item) => item.operation === 'create');
  if (!pending.length) return items;

  const overlayed = pending.map((mutation) => ({
    ...(mutation.data as T),
    id: `offline-${mutation.id}`,
    offlinePending: true,
  })) as (T & { offlinePending?: boolean })[];

  // Pending rows are prepended so staff see the newest local entry first.
  return [...overlayed, ...items];
}

/**
 * Write queued mutations to Firestore. Successful entries leave the queue;
 * failures stay queued so a flaky connection can be retried safely.
 */
export async function flushQueuedMutations(): Promise<number> {
  if (flushing) return 0;
  const pending = getQueuedMutations();
  if (!pending.length) return 0;

  flushing = true;
  let synced = 0;

  try {
    for (const mutation of pending) {
      try {
        if (mutation.operation === 'create') {
          await addDocument(mutation.collection, mutation.data);
        } else if (mutation.docId) {
          await updateDocument(mutation.collection, mutation.docId, mutation.data);
        } else {
          console.warn('[MutationQueue] Skipping update without a document id', mutation.id);
          removeQueuedMutation(mutation.id);
          continue;
        }
        synced += 1;
        removeQueuedMutation(mutation.id);
      } catch (error) {
        console.error('[MutationQueue] Sync failed for', mutation.collection, error);
      }
    }
  } finally {
    flushing = false;
  }

  return synced;
}
