/**
 * Conflict Resolver
 * Handles data conflicts during sync with configurable strategies
 */

import { ConflictData } from './types';
import { deepMerge, deepEqual } from './utils';

export type ConflictStrategy = 'last-write-wins' | 'server-wins' | 'client-wins' | 'manual';

export interface ConflictResolution {
    strategy: ConflictStrategy;
    resolvedData: any;
    requiresUserInput: boolean;
}

class ConflictResolver {
    /**
     * Resolve conflict between local and server data
     */
    resolve(
        conflict: ConflictData,
        strategy: ConflictStrategy = 'last-write-wins'
    ): ConflictResolution {
        // If data is identical, no conflict
        if (deepEqual(conflict.localVersion, conflict.serverVersion)) {
            return {
                strategy,
                resolvedData: conflict.serverVersion,
                requiresUserInput: false,
            };
        }

        switch (strategy) {
            case 'last-write-wins':
                return this.lastWriteWins(conflict);

            case 'server-wins':
                return {
                    strategy,
                    resolvedData: conflict.serverVersion,
                    requiresUserInput: false,
                };

            case 'client-wins':
                return {
                    strategy,
                    resolvedData: conflict.localVersion,
                    requiresUserInput: false,
                };

            case 'manual':
                return {
                    strategy,
                    resolvedData: null,
                    requiresUserInput: true,
                };

            default:
                return this.lastWriteWins(conflict);
        }
    }

    /**
     * Last-Write-Wins: Use timestamp to determine winner
     */
    private lastWriteWins(conflict: ConflictData): ConflictResolution {
        const localNewer = conflict.lastModified.local > conflict.lastModified.server;

        return {
            strategy: 'last-write-wins',
            resolvedData: localNewer ? conflict.localVersion : conflict.serverVersion,
            requiresUserInput: false,
        };
    }

    /**
     * Merge strategy: Combine non-conflicting fields
     */
    merge(conflict: ConflictData): ConflictResolution {
        // Start with server version as base
        const merged = deepMerge(conflict.serverVersion, conflict.localVersion);

        return {
            strategy: 'last-write-wins', // Using LWW for individual fields
            resolvedData: merged,
            requiresUserInput: false,
        };
    }

    /**
     * Collection-specific conflict resolution
     */
    resolveByCollection(
        collection: string,
        conflict: ConflictData
    ): ConflictResolution {
        switch (collection) {
            case 'employees':
                // For employees, merge non-conflicting fields
                return this.merge(conflict);

            case 'dailyAttendance':
                // For attendance, server wins (prevent duplicate clock-ins)
                return this.resolve(conflict, 'server-wins');

            case 'journalEntries':
                // For accounting, manual resolution required
                return this.resolve(conflict, 'manual');

            default:
                return this.resolve(conflict, 'last-write-wins');
        }
    }

    /**
     * Check if conflict requires user intervention
     */
    requiresManualResolution(collection: string, conflict: ConflictData): boolean {
        // Critical collections require manual resolution
        const criticalCollections = ['journalEntries', 'purchaseOrders', 'salesOrders'];

        if (criticalCollections.includes(collection)) {
            // Check if changes are significant
            const hasSignificantChanges = this.hasSignificantChanges(
                conflict.localVersion,
                conflict.serverVersion
            );

            return hasSignificantChanges;
        }

        return false;
    }

    /**
     * Detect significant changes that warrant user review
     */
    private hasSignificantChanges(local: any, server: any): boolean {
        // Fields that are considered significant
        const significantFields = ['amount', 'status', 'approvedBy', 'total'];

        for (const field of significantFields) {
            if (local[field] !== server[field]) {
                return true;
            }
        }

        return false;
    }

    /**
     * Create conflict metadata for UI display
     */
    createConflictMetadata(conflict: ConflictData) {
        const localDate = new Date(conflict.lastModified.local);
        const serverDate = new Date(conflict.lastModified.server);

        return {
            local: {
                timestamp: localDate.toLocaleString(),
                data: conflict.localVersion,
            },
            server: {
                timestamp: serverDate.toLocaleString(),
                data: conflict.serverVersion,
            },
            timeDifference: Math.abs(conflict.lastModified.local - conflict.lastModified.server),
        };
    }
}

// Singleton instance
export const conflictResolver = new ConflictResolver();
