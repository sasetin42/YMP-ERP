'use client';

import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { getDb } from '@/lib/firebase/config';
import { createPunchWriter } from '@/lib/scan-wiring';
import {
  clearQueuedScans,
  flushQueuedAttendance,
  getQueuedScans,
  subscribeAttendanceQueue,
  type QueuedAttendanceScan,
} from '@/lib/offline/attendance-queue';
import { CheckCircle2, CloudOff, RefreshCw, Trash2, Wifi, WifiOff } from 'lucide-react';

const shiftLabel = (scan: QueuedAttendanceScan) =>
  scan.shiftKey === 'nightShift' ? 'Night Shift' : 'Day Shift';

export function OfflineAttendanceQueue() {
  const { toast } = useToast();
  const { online } = useNetworkStatus();
  const [scans, setScans] = React.useState<QueuedAttendanceScan[]>([]);
  const [syncing, setSyncing] = React.useState(false);

  const refresh = React.useCallback(() => setScans(getQueuedScans()), []);

  React.useEffect(() => {
    refresh();
    return subscribeAttendanceQueue(refresh);
  }, [refresh]);

  const handleRetry = async () => {
    if (!online) {
      toast({
        variant: 'destructive',
        title: 'Still offline',
        description: 'Reconnect to the network before retrying the sync.',
      });
      return;
    }

    setSyncing(true);
    try {
      // Each queued scan replays through the same transaction as a live punch.
      const synced = await flushQueuedAttendance(createPunchWriter(getDb()));
      refresh();
      toast({
        title: synced > 0 ? 'Offline scans synced' : 'Nothing to sync',
        description:
          synced > 0
            ? `${synced} queued attendance scan${synced === 1 ? '' : 's'} uploaded to daily attendance.`
            : 'The queue is already empty.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleClear = () => {
    clearQueuedScans();
    refresh();
    toast({
      variant: 'destructive',
      title: 'Queue cleared',
      description: 'Unsynced offline scans were removed from this device. They were not saved to attendance.',
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <CloudOff className="h-5 w-5" /> Offline Attendance Queue
          </CardTitle>
          <CardDescription>
            Scans captured by the QR Attendance scanner without a network connection wait here until they can be uploaded.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={online ? 'success' : 'destructive'} className="gap-1">
            {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {online ? 'Online' : 'Offline'}
          </Badge>
          <Badge variant={scans.length > 0 ? 'warning' : 'muted'}>
            {scans.length} pending
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {scans.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            <CheckCircle2 className="h-5 w-5 text-success" />
            No offline scans queued — every attendance scan has been synced.
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border">
            <div className="hidden grid-cols-[1.4fr_1fr_1fr_0.8fr_0.8fr] gap-3 border-b bg-muted/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid">
              <span>Employee</span>
              <span>Date</span>
              <span>Shift</span>
              <span>Time</span>
              <span>Type</span>
            </div>
            <ul className="divide-y">
              {scans.map((scan) => (
                <li
                  key={scan.id}
                  className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[1.4fr_1fr_1fr_0.8fr_0.8fr] sm:items-center sm:gap-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{scan.employeeName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {scan.empNo || scan.employeeId}
                    </p>
                  </div>
                  <span className="text-muted-foreground">{scan.dateKey}</span>
                  <span className="text-muted-foreground">{shiftLabel(scan)}</span>
                  <span className="font-mono tabular-nums">{scan.time}</span>
                  <Badge variant={scan.type === 'in' ? 'success' : 'info'} className="w-fit uppercase">
                    {scan.type === 'in' ? 'Clock In' : 'Clock Out'}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={handleRetry} disabled={syncing || scans.length === 0}>
            <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing…' : 'Retry Sync'}
          </Button>
          <Button variant="outline" onClick={refresh} disabled={syncing}>
            Refresh
          </Button>
          <Button variant="destructive" onClick={handleClear} disabled={syncing || scans.length === 0}>
            <Trash2 className="mr-2 h-4 w-4" />
            Clear Queue
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Queued scans are stored on this device only. Clearing them removes the records permanently, so retry the sync first.
        </p>
      </CardContent>
    </Card>
  );
}
