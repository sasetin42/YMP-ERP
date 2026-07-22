/**
 * Offline-Aware Firestore Operations
 * Wrapper functions that automatically queue operations when offline
 */

import {
    doc,
    setDoc,
    updateDoc,
    deleteDoc,
    DocumentReference,
    SetOptions
} from 'firebase/firestore';
import { getDb } from '../firebase/config';
import { syncQueue } from './sync-queue';
import { CollectionName, OperationType } from './types';
import { getClientId, serializeData } from './utils';

/**
 * Check if currently online
 */
function isOnline(): boolean {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

/**
 * Create or update document (offline-aware)
 */
export async function offlineSetDoc(
    collection: CollectionName,
    documentId: string,
    data: any,
    options?: SetOptions
): Promise<void> {
    const serializedData = serializeData(data);

    if (!isOnline()) {
        // Queue for later sync
        await syncQueue.enqueue({
            type: 'create',
            collection,
            documentId,
            data: serializedData,
            timestamp: Date.now(),
            priority: getPriority(collection),
            clientId: getClientId(),
        });

        console.log('[OfflineFirestore] Operation queued (offline):', collection, documentId);
        return;
    }

    // Execute immediately if online
    try {
        const db = getDb();
        const docRef = doc(db, collection, documentId);

        const dataWithMetadata = {
            ...serializedData,
            _lastModified: new Date(),
            _clientId: getClientId(),
        };

        await setDoc(docRef, dataWithMetadata, options || {});
        console.log('[OfflineFirestore] Document created:', collection, documentId);
    } catch (error) {
        console.error('[OfflineFirestore] Failed to create document, queuing:', error);

        // If online operation fails, queue it
        await syncQueue.enqueue({
            type: 'create',
            collection,
            documentId,
            data: serializedData,
            timestamp: Date.now(),
            priority: getPriority(collection),
            clientId: getClientId(),
        });
    }
}

/**
 * Update document (offline-aware)
 */
export async function offlineUpdateDoc(
    collection: CollectionName,
    documentId: string,
    data: any
): Promise<void> {
    const serializedData = serializeData(data);

    if (!isOnline()) {
        await syncQueue.enqueue({
            type: 'update',
            collection,
            documentId,
            data: serializedData,
            timestamp: Date.now(),
            priority: getPriority(collection),
            clientId: getClientId(),
        });

        console.log('[OfflineFirestore] Update queued (offline):', collection, documentId);
        return;
    }

    try {
        const db = getDb();
        const docRef = doc(db, collection, documentId);

        const dataWithMetadata = {
            ...serializedData,
            _lastModified: new Date(),
            _clientId: getClientId(),
        };

        await updateDoc(docRef, dataWithMetadata);
        console.log('[OfflineFirestore] Document updated:', collection, documentId);
    } catch (error) {
        console.error('[OfflineFirestore] Failed to update document, queuing:', error);

        await syncQueue.enqueue({
            type: 'update',
            collection,
            documentId,
            data: serializedData,
            timestamp: Date.now(),
            priority: getPriority(collection),
            clientId: getClientId(),
        });
    }
}

/**
 * Delete document (offline-aware)
 */
export async function offlineDeleteDoc(
    collection: CollectionName,
    documentId: string
): Promise<void> {
    if (!isOnline()) {
        await syncQueue.enqueue({
            type: 'delete',
            collection,
            documentId,
            data: {},
            timestamp: Date.now(),
            priority: getPriority(collection),
            clientId: getClientId(),
        });

        console.log('[OfflineFirestore] Delete queued (offline):', collection, documentId);
        return;
    }

    try {
        const db = getDb();
        const docRef = doc(db, collection, documentId);
        await deleteDoc(docRef);
        console.log('[OfflineFirestore] Document deleted:', collection, documentId);
    } catch (error) {
        console.error('[OfflineFirestore] Failed to delete document, queuing:', error);

        await syncQueue.enqueue({
            type: 'delete',
            collection,
            documentId,
            data: {},
            timestamp: Date.now(),
            priority: getPriority(collection),
            clientId: getClientId(),
        });
    }
}

/**
 * Get priority based on collection type
 */
function getPriority(collection: CollectionName): number {
    const priorities: Record<CollectionName, number> = {
        dailyAttendance: 9, // High priority
        journalEntries: 8,
        purchaseOrders: 7,
        salesOrders: 7,
        employees: 5,
        inventory: 5,
    };

    return priorities[collection] || 5;
}

/**
 * Batch operations helper
 */
export async function offlineBatchWrite(
    operations: Array<{
        type: OperationType;
        collection: CollectionName;
        documentId: string;
        data: any;
    }>
): Promise<void> {
    for (const op of operations) {
        switch (op.type) {
            case 'create':
            case 'update':
                await offlineSetDoc(op.collection, op.documentId, op.data);
                break;
            case 'delete':
                await offlineDeleteDoc(op.collection, op.documentId);
                break;
        }
    }
}
