/**
 * Sync Orchestrator
 * Coordinates sync operations between local queue and Firestore
 */

import {
    doc,
    setDoc,
    updateDoc,
    deleteDoc,
    getDoc,
    serverTimestamp,
    Timestamp
} from 'firebase/firestore';
import { getDb } from '../firebase/config';
import { syncQueue } from './sync-queue';
import { conflictResolver } from './conflict-resolver';
import { QueuedOperation, SyncResult, SyncError, ConflictData } from './types';
import { getBackoffDelay, isRetryableError, getClientId } from './utils';

type SyncEventType = 'sync-start' | 'sync-progress' | 'sync-complete' | 'sync-error' | 'conflict-detected';

interface SyncEvent {
    type: SyncEventType;
    data?: any;
}

class SyncOrchestrator {
    private isSyncing = false;
    private listeners: Array<(event: SyncEvent) => void> = [];
    private readonly MAX_RETRIES = 3;
    private readonly BATCH_SIZE = 50;
    private readonly BATCH_DELAY = 5000; // 5 seconds between batches

    /**
     * Start sync process
     */
    async sync(): Promise<void> {
        if (this.isSyncing) {
            console.log('[SyncOrchestrator] Sync already in progress');
            return;
        }

        this.isSyncing = true;
        this.emit({ type: 'sync-start' });

        try {
            let hasMore = true;
            let processedCount = 0;

            while (hasMore) {
                const batch = await syncQueue.getNextBatch(this.BATCH_SIZE);

                if (batch.length === 0) {
                    hasMore = false;
                    break;
                }

                // Process batch
                const results = await this.processBatch(batch);
                processedCount += results.filter(r => r.success).length;

                this.emit({
                    type: 'sync-progress',
                    data: { processed: processedCount, total: batch.length }
                });

                // Delay between batches to avoid overwhelming server
                if (hasMore) {
                    await this.delay(this.BATCH_DELAY);
                }
            }

            this.emit({ type: 'sync-complete', data: { count: processedCount } });
        } catch (error) {
            console.error('[SyncOrchestrator] Sync failed:', error);
            this.emit({ type: 'sync-error', data: { error } });
        } finally {
            this.isSyncing = false;
        }
    }

    /**
     * Process a batch of operations
     */
    private async processBatch(operations: QueuedOperation[]): Promise<SyncResult[]> {
        const results: SyncResult[] = [];

        for (const operation of operations) {
            const result = await this.processOperation(operation);
            results.push(result);

            // Handle result
            if (result.success) {
                await syncQueue.complete(operation.id);
            } else if (result.error?.retryable && operation.retryCount < this.MAX_RETRIES) {
                await syncQueue.retry(operation.id);

                // Wait before next operation (exponential backoff)
                const delay = getBackoffDelay(operation.retryCount);
                await this.delay(delay);
            } else {
                // Permanent failure or max retries exceeded
                console.error('[SyncOrchestrator] Operation failed permanently:', operation.id, result.error);

                // For now, remove from queue. In production, might want to move to dead-letter queue
                await syncQueue.remove(operation.id);

                this.emit({
                    type: 'sync-error',
                    data: { operation, error: result.error }
                });
            }
        }

        return results;
    }

    /**
     * Process single operation
     */
    private async processOperation(operation: QueuedOperation): Promise<SyncResult> {
        try {
            const db = getDb();
            const docRef = doc(db, operation.collection, operation.documentId);

            // Check for conflicts (except for create operations)
            if (operation.type !== 'create') {
                const serverDoc = await getDoc(docRef);

                if (serverDoc.exists()) {
                    const serverData = serverDoc.data();
                    const conflict = this.detectConflict(operation, serverData);

                    if (conflict) {
                        return await this.handleConflict(operation, conflict);
                    }
                }
            }

            // Execute operation
            switch (operation.type) {
                case 'create':
                case 'update':
                    const dataToWrite = {
                        ...operation.data,
                        _lastModified: serverTimestamp(),
                        _version: (operation.version || 0) + 1,
                        _clientId: getClientId(),
                    };

                    if (operation.type === 'create') {
                        await setDoc(docRef, dataToWrite);
                    } else {
                        await updateDoc(docRef, dataToWrite);
                    }
                    break;

                case 'delete':
                    await deleteDoc(docRef);
                    break;
            }

            return {
                success: true,
                operationId: operation.id,
            };

        } catch (error: any) {
            console.error('[SyncOrchestrator] Operation failed:', operation.id, error);

            const syncError: SyncError = {
                code: this.categorizeError(error),
                message: error.message || 'Unknown error',
                retryable: isRetryableError(error),
            };

            return {
                success: false,
                operationId: operation.id,
                error: syncError,
            };
        }
    }

    /**
     * Detect conflict between local and server data
     */
    private detectConflict(operation: QueuedOperation, serverData: any): ConflictData | null {
        // No conflict if server version matches or is older
        const serverVersion = serverData._version || 0;
        const localVersion = operation.version || 0;

        if (serverVersion <= localVersion) {
            return null;
        }

        // Conflict detected
        const serverTimestamp = serverData._lastModified instanceof Timestamp
            ? serverData._lastModified.toMillis()
            : Date.now();

        return {
            localVersion: operation.data,
            serverVersion: serverData,
            lastModified: {
                local: operation.timestamp,
                server: serverTimestamp,
            },
        };
    }

    /**
     * Handle conflict
     */
    private async handleConflict(
        operation: QueuedOperation,
        conflict: ConflictData
    ): Promise<SyncResult> {
        // Use collection-specific resolution
        const resolution = conflictResolver.resolveByCollection(operation.collection, conflict);

        if (resolution.requiresUserInput) {
            // Emit conflict event for UI to handle
            this.emit({
                type: 'conflict-detected',
                data: { operation, conflict, resolution },
            });

            return {
                success: false,
                operationId: operation.id,
                error: {
                    code: 'conflict',
                    message: 'Manual conflict resolution required',
                    retryable: false,
                },
                conflictData: conflict,
            };
        }

        // Auto-resolve conflict
        const db = getDb();
        const docRef = doc(db, operation.collection, operation.documentId);

        await updateDoc(docRef, {
            ...resolution.resolvedData,
            _lastModified: serverTimestamp(),
            _version: (conflict.serverVersion._version || 0) + 1,
            _clientId: getClientId(),
        });

        return {
            success: true,
            operationId: operation.id,
        };
    }

    /**
     * Categorize error for proper handling
     */
    private categorizeError(error: any): SyncError['code'] {
        if (error.code === 'unavailable' || error.code === 'network') {
            return 'network';
        }
        if (error.code === 'unauthenticated' || error.code === 'permission-denied') {
            return 'auth';
        }
        if (error.code === 'invalid-argument') {
            return 'validation';
        }
        return 'unknown';
    }

    /**
     * Subscribe to sync events
     */
    on(listener: (event: SyncEvent) => void): () => void {
        this.listeners.push(listener);

        // Return unsubscribe function
        return () => {
            this.listeners = this.listeners.filter(l => l !== listener);
        };
    }

    /**
     * Emit sync event
     */
    private emit(event: SyncEvent): void {
        this.listeners.forEach(listener => listener(event));
    }

    /**
     * Utility: delay
     */
    private delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Get sync status
     */
    get isActive(): boolean {
        return this.isSyncing;
    }
}

// Singleton instance
export const syncOrchestrator = new SyncOrchestrator();
