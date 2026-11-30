/**
 * Shared offline sync state: connection status, queued counts and the
 * background flush that runs when the network comes back.
 */

'use client';

import * as React from 'react';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { getDb } from '@/lib/firebase/config';
import { createPunchWriter } from '@/lib/scan-wiring';
import {
  flushQueuedAttendance,
  getQueuedCount,
  subscribeAttendanceQueue,
} from '@/lib/offline/attendance-queue';
import {
  flushQueuedMutations,
  getQueuedMutationCount,
  subscribeMutationQueue,
} from '@/lib/offline/mutation-queue';

export function useOfflineSync() {
  const { online } = useNetworkStatus();
  const [attendanceCount, setAttendanceCount] = React.useState(0);
  const [mutationCount, setMutationCount] = React.useState(0);
  const [syncing, setSyncing] = React.useState(false);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<number | null>(null);

  const refresh = React.useCallback(() => {
    setAttendanceCount(getQueuedCount());
    setMutationCount(getQueuedMutationCount());
  }, []);

  React.useEffect(() => {
    refresh();
    const unsubscribeAttendance = subscribeAttendanceQueue(refresh);
    const unsubscribeMutations = subscribeMutationQueue(refresh);
    return () => {
      unsubscribeAttendance();
      unsubscribeMutations();
    };
  }, [refresh]);

  const flush = React.useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
    if (!getQueuedCount() && !getQueuedMutationCount()) return 0;

    setSyncing(true);
    try {
      // Each queued scan replays through the same transaction as a live punch.
      const attendance = await flushQueuedAttendance(createPunchWriter(getDb()));
      const others = await flushQueuedMutations();
      const total = attendance + others;
      if (total > 0) setLastSyncedAt(Date.now());
      refresh();
      return total;
    } finally {
      setSyncing(false);
    }
  }, [refresh]);

  // Flush automatically shortly after the connection is restored.
  React.useEffect(() => {
    if (!online) return;
    const timer = setTimeout(() => {
      void flush();
    }, 1500);
    return () => clearTimeout(timer);
  }, [online, flush]);

  return {
    online,
    attendanceCount,
    mutationCount,
    pendingCount: attendanceCount + mutationCount,
    syncing,
    lastSyncedAt,
    flush,
    refresh,
  };
}
