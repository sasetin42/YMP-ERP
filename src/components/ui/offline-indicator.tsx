'use client';

import * as React from 'react';
import { WifiOff, RefreshCw, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSyncStatus } from '@/contexts/sync-status-context';

export function OfflineIndicator() {
    const { status, stats, error, isOnline, triggerSync } = useSyncStatus();

    // Don't show if online and no pending operations
    if (isOnline && stats.pending === 0 && status === 'idle') {
        return null;
    }

    const getStatusConfig = () => {
        if (!isOnline) {
            return {
                icon: WifiOff,
                text: 'You are offline. Changes will save automatically when reconnected.',
                bgColor: 'bg-destructive',
                textColor: 'text-destructive-foreground',
            };
        }

        if (status === 'syncing') {
            return {
                icon: RefreshCw,
                text: `Syncing ${stats.pending} pending changes...`,
                bgColor: 'bg-blue-600',
                textColor: 'text-white',
                animate: true,
            };
        }

        if (status === 'error') {
            return {
                icon: AlertCircle,
                text: error || 'Sync error occurred',
                bgColor: 'bg-orange-600',
                textColor: 'text-white',
            };
        }

        if (status === 'synced') {
            return {
                icon: CheckCircle2,
                text: 'All changes synced successfully',
                bgColor: 'bg-green-600',
                textColor: 'text-white',
            };
        }

        if (stats.pending > 0) {
            return {
                icon: Clock,
                text: `${stats.pending} changes pending sync`,
                bgColor: 'bg-yellow-600',
                textColor: 'text-white',
            };
        }

        return null;
    };

    const config = getStatusConfig();
    if (!config) return null;

    const Icon = config.icon;

    return (
        <div className={cn(
            "fixed bottom-4 left-4 right-4 z-[100]",
            config.bgColor,
            config.textColor,
            "px-4 py-3 rounded-lg shadow-lg",
            "flex items-center justify-between gap-2",
            "animate-in slide-in-from-bottom-5 duration-300"
        )}>
            <div className="flex items-center gap-2">
                <Icon className={cn("h-5 w-5", config.animate && "animate-spin")} />
                <span className="font-medium text-sm">{config.text}</span>
            </div>

            {stats.pending > 0 && isOnline && status !== 'syncing' && (
                <button
                    onClick={triggerSync}
                    className="px-3 py-1 bg-white/20 hover:bg-white/30 rounded text-sm font-medium transition-colors"
                >
                    Sync Now
                </button>
            )}

            {stats.failed > 0 && (
                <span className="text-xs opacity-80">
                    ({stats.failed} failed)
                </span>
            )}
        </div>
    );
}
