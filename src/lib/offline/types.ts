/**
 * Offline Sync Types
 * Defines core types for the offline-first architecture
 */

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'synced';

export type OperationType = 'create' | 'update' | 'delete';

export type CollectionName =
    | 'employees'
    | 'dailyAttendance'
    | 'journalEntries'
    | 'purchaseOrders'
    | 'salesOrders'
    | 'inventory';

export interface QueuedOperation {
    id: string; // UUID
    type: OperationType;
    collection: CollectionName;
    documentId: string;
    data: any;
    timestamp: number; // Client timestamp
    retryCount: number;
    priority: number; // 1-10, higher = more important
    hash: string; // For duplicate detection
    clientId: string; // Unique client identifier
    version?: number; // For conflict resolution
}

export interface SyncResult {
    success: boolean;
    operationId: string;
    error?: SyncError;
    conflictData?: ConflictData;
}

export interface SyncError {
    code: 'network' | 'auth' | 'validation' | 'conflict' | 'unknown';
    message: string;
    retryable: boolean;
}

export interface ConflictData {
    localVersion: any;
    serverVersion: any;
    lastModified: {
        local: number;
        server: number;
    };
}

export interface SyncQueueStats {
    pending: number;
    syncing: number;
    failed: number;
    synced: number;
}

export interface NetworkStatus {
    online: boolean;
    effectiveType?: 'slow-2g' | '2g' | '3g' | '4g';
    downlink?: number; // Mbps
    rtt?: number; // Round-trip time in ms
}
