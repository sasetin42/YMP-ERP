'use client';

import { format } from 'date-fns';
import { CloudOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface DataFreshnessSource {
    fromCache: boolean;
    lastSyncedAt: number | null;
}

/**
 * Shown only while at least one source is a cache snapshot. The timestamp is the
 * oldest last-server-sync time among those sources, so the badge never claims
 * the figures are fresher than they are.
 */
export function DataFreshnessIndicator({
    sources,
    className,
}: {
    sources: DataFreshnessSource[];
    className?: string;
}) {
    const cached = sources.filter((source) => source.fromCache);
    if (cached.length === 0) return null;

    const complete = cached.every(
        (source) => typeof source.lastSyncedAt === 'number' && source.lastSyncedAt > 0
    );
    const oldest = complete
        ? Math.min(...cached.map((source) => source.lastSyncedAt as number))
        : null;

    const label = oldest
        ? `Cached data · as of ${format(new Date(oldest), 'MMM d, h:mm a')}`
        : 'Cached data · sync time unavailable';

    return (
        <Badge
            variant="warning"
            className={cn('shrink-0 gap-1.5 whitespace-nowrap font-medium', className)}
            title="These figures came from this device's offline cache, not a live Firestore response. They update when the terminal reconnects."
            aria-label={`Cached data. ${label}`}
        >
            <CloudOff aria-hidden="true" />
            <span>{label}</span>
        </Badge>
    );
}
