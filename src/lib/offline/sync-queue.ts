/**
 * Sync Queue Manager
 * Manages offline operations queue with IndexedDB persistence
 */

import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { QueuedOperation, SyncQueueStats } from './types';
import { createHash } from './utils';

interface SyncQueueDB extends DBSchema {
    operations: {
        key: string;
        value: QueuedOperation;
        indexes: {
            'by-timestamp': number;
            'by-priority': number;
            'by-collection': string;
        };
    };
}

class SyncQueueManager {
    private db: IDBPDatabase<SyncQueueDB> | null = null;
    private readonly DB_NAME = 'yamashita-sync-queue';
    private readonly DB_VERSION = 1;

    async initialize(): Promise<void> {
        this.db = await openDB<SyncQueueDB>(this.DB_NAME, this.DB_VERSION, {
            upgrade(db) {
                const store = db.createObjectStore('operations', { keyPath: 'id' });
                store.createIndex('by-timestamp', 'timestamp');
                store.createIndex('by-priority', 'priority');
                store.createIndex('by-collection', 'collection');
            },
        });
    }

    /**
     * Add operation to queue with duplicate detection
     */
    async enqueue(operation: Omit<QueuedOperation, 'id' | 'hash' | 'retryCount'>): Promise<string> {
        if (!this.db) await this.initialize();

        const id = crypto.randomUUID();
        const hash = createHash(operation);

        // Check for duplicates
        const existing = await this.findByHash(hash);
        if (existing) {
            console.log('[SyncQueue] Duplicate operation detected, skipping:', hash);
            return existing.id;
        }

        const queuedOp: QueuedOperation = {
            ...operation,
            id,
            hash,
            retryCount: 0,
        };

        await this.db!.add('operations', queuedOp);
        console.log('[SyncQueue] Operation enqueued:', id);
        return id;
    }

    /**
     * Get next batch of operations to sync (ordered by priority, then timestamp)
     */
    async getNextBatch(limit: number = 50): Promise<QueuedOperation[]> {
        if (!this.db) await this.initialize();

        const tx = this.db!.transaction('operations', 'readonly');
        const index = tx.store.index('by-priority');

        const operations: QueuedOperation[] = [];
        let cursor = await index.openCursor(null, 'prev'); // Descending priority

        while (cursor && operations.length < limit) {
            operations.push(cursor.value);
            cursor = await cursor.continue();
        }

        await tx.done;

        // Sort by timestamp within same priority
        return operations.sort((a, b) => a.timestamp - b.timestamp);
    }

    /**
     * Mark operation as completed and remove from queue
     */
    async complete(operationId: string): Promise<void> {
        if (!this.db) await this.initialize();
        await this.db!.delete('operations', operationId);
        console.log('[SyncQueue] Operation completed:', operationId);
    }

    /**
     * Increment retry count for failed operation
     */
    async retry(operationId: string): Promise<void> {
        if (!this.db) await this.initialize();

        const operation = await this.db!.get('operations', operationId);
        if (!operation) return;

        operation.retryCount += 1;
        await this.db!.put('operations', operation);
        console.log('[SyncQueue] Operation retry count:', operationId, operation.retryCount);
    }

    /**
     * Remove operation from queue (permanent failure)
     */
    async remove(operationId: string): Promise<void> {
        if (!this.db) await this.initialize();
        await this.db!.delete('operations', operationId);
        console.log('[SyncQueue] Operation removed:', operationId);
    }

    /**
     * Get queue statistics
     */
    async getStats(): Promise<SyncQueueStats> {
        if (!this.db) await this.initialize();

        const all = await this.db!.getAll('operations');

        return {
            pending: all.filter(op => op.retryCount === 0).length,
            syncing: 0, // Updated by sync orchestrator
            failed: all.filter(op => op.retryCount > 0).length,
            synced: 0, // Historical data not tracked in queue
        };
    }

    /**
     * Clear all operations (use with caution)
     */
    async clear(): Promise<void> {
        if (!this.db) await this.initialize();
        await this.db!.clear('operations');
        console.log('[SyncQueue] Queue cleared');
    }

    /**
     * Find operation by hash (duplicate detection)
     */
    private async findByHash(hash: string): Promise<QueuedOperation | undefined> {
        if (!this.db) await this.initialize();

        const all = await this.db!.getAll('operations');
        return all.find(op => op.hash === hash);
    }

    /**
     * Get operations by collection
     */
    async getByCollection(collection: string): Promise<QueuedOperation[]> {
        if (!this.db) await this.initialize();

        const tx = this.db!.transaction('operations', 'readonly');
        const index = tx.store.index('by-collection');
        const operations = await index.getAll(collection);
        await tx.done;

        return operations;
    }
}

// Singleton instance
export const syncQueue = new SyncQueueManager();
