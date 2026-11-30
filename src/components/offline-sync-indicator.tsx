'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useOfflineSync } from '@/hooks/use-offline-sync';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { CheckCircle2, CloudOff, RefreshCw, Wifi, WifiOff } from 'lucide-react';

/**
 * Header chip that always shows the connection state and how many records
 * are waiting on this device, with a manual sync action.
 */
export function OfflineSyncIndicator({ className }: { className?: string } = {}) {
  const { online, attendanceCount, mutationCount, pendingCount, syncing, lastSyncedAt, flush } =
    useOfflineSync();
  const { toast } = useToast();

  const handleSync = async () => {
    if (!online) {
      toast({
        variant: 'destructive',
        title: 'Still offline',
        description: 'Reconnect to the network before syncing queued records.',
      });
      return;
    }

    const synced = await flush();
    refreshToast(synced);
  };

  const refreshToast = (synced: number) => {
    toast({
      title: synced > 0 ? 'Queued records synced' : 'Nothing to sync',
      description:
        synced > 0
          ? `${synced} queued record${synced === 1 ? '' : 's'} uploaded to Firestore.`
          : 'Everything saved on this device is already in Firestore.',
    });
  };

  const label = !online ? 'Offline' : pendingCount > 0 ? `${pendingCount} queued` : 'Online';

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'h-8 px-2 sm:h-9 sm:px-2.5 gap-1 sm:gap-1.5',
            className,
            !online && 'border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/10',
            online && pendingCount > 0 && 'border-warning/30 bg-warning/5 text-warning hover:bg-warning/10'
          )}
        >
          {!online ? (
            <WifiOff className="h-3.5 w-3.5" />
          ) : pendingCount > 0 ? (
            <CloudOff className="h-3.5 w-3.5" />
          ) : (
            <Wifi className="h-3.5 w-3.5" />
          )}
          <span className="hidden text-[12px] sm:inline">{label}</span>
          {pendingCount > 0 && (
            <span className="grid h-4 min-w-4 place-items-center rounded-full bg-warning px-1 text-[10px] font-semibold leading-none text-warning-foreground">
              {pendingCount}
            </span>
          )}
          <span className="sr-only">Offline sync status</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[320px] overflow-hidden p-0">
        <div className="border-b border-border/70 px-4 py-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold tracking-tight">Offline Sync</h3>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold',
                online ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'
              )}
            >
              {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {online ? 'Connected' : 'No network'}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Records saved on this device are uploaded automatically when the connection returns.
          </p>
        </div>

        <div className="space-y-2.5 px-4 py-3 text-[12px]">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">QR attendance scans</span>
            <span className="font-semibold tabular-nums">{attendanceCount}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Other queued records</span>
            <span className="font-semibold tabular-nums">{mutationCount}</span>
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Last synced</span>
            <span className="font-medium">
              {lastSyncedAt
                ? new Date(lastSyncedAt).toLocaleTimeString(undefined, {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'This session'}
            </span>
          </div>
          {pendingCount === 0 && (
            <p className="flex items-center gap-1.5 rounded-lg bg-success/10 px-2.5 py-2 text-[11px] font-medium text-success">
              <CheckCircle2 className="h-3.5 w-3.5" />
              All records are in Firestore.
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 border-t border-border/70 bg-muted/30 p-1.5">
          <Button
            size="sm"
            className="flex-1 text-[12px]"
            onClick={handleSync}
            disabled={syncing || !online || pendingCount === 0}
          >
            <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', syncing && 'animate-spin')} />
            {syncing ? 'Syncing…' : 'Sync now'}
          </Button>
          <Button variant="ghost" size="sm" className="text-[12px] text-primary hover:text-primary" asChild>
            <Link href="/dashboard/system-settings">Details</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
