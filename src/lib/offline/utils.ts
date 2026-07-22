/**
 * Offline Utilities
 * Helper functions for offline sync system
 */

import { QueuedOperation } from './types';

/**
 * Create deterministic hash for operation (duplicate detection)
 */
export function createHash(operation: Partial<QueuedOperation>): string {
    const payload = JSON.stringify({
        type: operation.type,
        collection: operation.collection,
        documentId: operation.documentId,
        data: operation.data,
    });

    // Simple hash function (consider using crypto.subtle.digest for production)
    let hash = 0;
    for (let i = 0; i < payload.length; i++) {
        const char = payload.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash; // Convert to 32-bit integer
    }

    return hash.toString(36);
}

/**
 * Get unique client ID (persisted in localStorage)
 */
export function getClientId(): string {
    const STORAGE_KEY = 'yamashita-client-id';

    let clientId = localStorage.getItem(STORAGE_KEY);
    if (!clientId) {
        clientId = crypto.randomUUID();
        localStorage.setItem(STORAGE_KEY, clientId);
    }

    return clientId;
}

/**
 * Calculate exponential backoff delay
 */
export function getBackoffDelay(retryCount: number, baseDelay: number = 1000): number {
    const maxDelay = 60000; // 1 minute max
    const delay = Math.min(baseDelay * Math.pow(2, retryCount), maxDelay);

    // Add jitter to prevent thundering herd
    const jitter = Math.random() * 0.3 * delay;
    return delay + jitter;
}

/**
 * Check if error is retryable
 */
export function isRetryableError(error: any): boolean {
    // Network errors
    if (error.code === 'unavailable' || error.code === 'network') {
        return true;
    }

    // Temporary server errors
    if (error.code === 'resource-exhausted' || error.code === 'deadline-exceeded') {
        return true;
    }

    // Auth errors might be retryable after token refresh
    if (error.code === 'unauthenticated') {
        return true;
    }

    return false;
}

/**
 * Serialize data for storage (handle special types)
 */
export function serializeData(data: any): any {
    return JSON.parse(JSON.stringify(data, (key, value) => {
        // Handle Firestore Timestamps
        if (value && typeof value === 'object' && value.toDate) {
            return { _timestamp: value.toDate().toISOString() };
        }
        return value;
    }));
}

/**
 * Deserialize data from storage
 */
export function deserializeData(data: any): any {
    return JSON.parse(JSON.stringify(data), (key, value) => {
        if (value && typeof value === 'object' && value._timestamp) {
            return new Date(value._timestamp);
        }
        return value;
    });
}

/**
 * Deep merge objects (for conflict resolution)
 */
export function deepMerge(target: any, source: any): any {
    const output = { ...target };

    for (const key in source) {
        if (source[key] instanceof Object && key in target) {
            output[key] = deepMerge(target[key], source[key]);
        } else {
            output[key] = source[key];
        }
    }

    return output;
}

/**
 * Check if two objects are deeply equal
 */
export function deepEqual(obj1: any, obj2: any): boolean {
    return JSON.stringify(obj1) === JSON.stringify(obj2);
}
