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
                text: 'Offline mode — changes are saved on this device and sync automatically when the connection returns.',
                bgColor: 'bg-destructive',
                textColor: 'text-destructive-foreground',
            };
        }

        if (status === 'syncing') {
            return {
                icon: RefreshCw,
                text: `Syncing ${stats.pending} pending changes...`,
                bgColor: 'bg-primary',
                textColor: 'text-white',
                animate: true,
            };
        }

        if (status === 'error') {
            return {
                icon: AlertCircle,
                text: error || 'Sync error occurred',
                bgColor: 'bg-warning',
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
            "fixed bottom-3 left-3 right-3 z-[100] sm:bottom-4 sm:left-4 sm:right-4",
            config.bgColor,
            config.textColor,
            "px-3 py-2.5 sm:px-4 sm:py-3 rounded-lg shadow-lg",
            "flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between",
            "animate-in slide-in-from-bottom-5 duration-300"
        )}>
            <div className="flex min-w-0 items-start gap-2 sm:items-center">
                <Icon className={cn("mt-0.5 h-5 w-5 shrink-0 sm:mt-0", config.animate && "animate-spin")} />
                <span className="min-w-0 text-sm font-medium leading-snug">{config.text}</span>
            </div>

            {stats.pending > 0 && isOnline && status !== 'syncing' && (
                <button
                    onClick={triggerSync}
                    className="shrink-0 rounded bg-white/20 px-3 py-1 text-sm font-medium transition-colors hover:bg-white/30"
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
