/**
 * Sync Status Context
 * Global state management for sync operations
 */

'use client';

import * as React from 'react';
import { SyncStatus, SyncQueueStats } from '../lib/offline/types';
import { syncOrchestrator } from '../lib/offline/sync-orchestrator';
import { syncQueue } from '../lib/offline/sync-queue';
import { useNetworkStatus } from '../hooks/use-network-status';

interface SyncStatusContextValue {
    status: SyncStatus;
    stats: SyncQueueStats;
    error: string | null;
    isOnline: boolean;
    triggerSync: () => Promise<void>;
}

const SyncStatusContext = React.createContext<SyncStatusContextValue | undefined>(undefined);

export function SyncStatusProvider({ children }: { children: React.ReactNode }) {
    const [status, setStatus] = React.useState<SyncStatus>('idle');
    const [stats, setStats] = React.useState<SyncQueueStats>({
        pending: 0,
        syncing: 0,
        failed: 0,
        synced: 0,
    });
    const [error, setError] = React.useState<string | null>(null);
    const networkStatus = useNetworkStatus();

    // Update stats periodically
    React.useEffect(() => {
        const updateStats = async () => {
            const queueStats = await syncQueue.getStats();
            setStats(queueStats);
        };

        updateStats();
        const interval = setInterval(updateStats, 5000); // Update every 5 seconds

        return () => clearInterval(interval);
    }, []);

    // Listen to sync events
    React.useEffect(() => {
        const unsubscribe = syncOrchestrator.on((event) => {
            switch (event.type) {
                case 'sync-start':
                    setStatus('syncing');
                    setError(null);
                    break;

                case 'sync-progress':
                    setStatus('syncing');
                    break;

                case 'sync-complete':
                    setStatus('synced');
                    // Reset to idle after 3 seconds
                    setTimeout(() => setStatus('idle'), 3000);
                    break;

                case 'sync-error':
                    setStatus('error');
                    setError(event.data?.error?.message || 'Sync failed');
                    break;

                case 'conflict-detected':
                    setStatus('error');
                    setError('Conflict detected - manual resolution required');
                    break;
            }
        });

        return unsubscribe;
    }, []);

    const triggerSync = React.useCallback(async () => {
        if (!networkStatus.online) {
            console.log('[SyncStatus] Cannot sync while offline');
            return;
        }

        try {
            await syncOrchestrator.sync();
        } catch (err) {
            console.error('[SyncStatus] Sync trigger failed:', err);
        }
    }, [networkStatus.online]);

    // Auto-sync when coming online
    React.useEffect(() => {
        if (networkStatus.online && stats.pending > 0) {
            console.log('[SyncStatus] Network online, triggering auto-sync');
            triggerSync();
        }
    }, [networkStatus.online, stats.pending, triggerSync]);

    const value: SyncStatusContextValue = {
        status,
        stats,
        error,
        isOnline: networkStatus.online,
        triggerSync,
    };

    return (
        <SyncStatusContext.Provider value={value}>
            {children}
        </SyncStatusContext.Provider>
    );
}

export function useSyncStatus() {
    const context = React.useContext(SyncStatusContext);
    if (!context) {
        throw new Error('useSyncStatus must be used within SyncStatusProvider');
    }
    return context;
}
