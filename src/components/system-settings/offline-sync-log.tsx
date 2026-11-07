'use client';

import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import {
  clearAttendanceSyncLog,
  getAttendanceSyncLog,
  subscribeAttendanceSyncLog,
  type AttendanceSyncLogEntry,
} from '@/lib/offline/attendance-queue';
import { CheckCircle2, Printer, ScrollText, Trash2 } from 'lucide-react';

const formatStamp = (value: number) =>
  new Date(value).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

const formatDelay = (entry: AttendanceSyncLogEntry) => {
  const seconds = Math.max(0, Math.round((entry.syncedAt - entry.queuedAt) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
};

/**
 * Printable record of every attendance scan captured on this device while
 * offline, when it was scanned, and when it reached Firestore.
 */
export function OfflineSyncLog() {
  const { toast } = useToast();
  const [entries, setEntries] = React.useState<AttendanceSyncLogEntry[]>([]);
  const [printedAt, setPrintedAt] = React.useState(() => Date.now());

  const refresh = React.useCallback(() => setEntries(getAttendanceSyncLog()), []);

  React.useEffect(() => {
    refresh();
    return subscribeAttendanceSyncLog(refresh);
  }, [refresh]);

  const handlePrint = () => {
    setPrintedAt(Date.now());
    // Let the print-only header pick up the fresh timestamp before printing.
    window.setTimeout(() => window.print(), 60);
  };

  const handleClear = () => {
    clearAttendanceSyncLog();
    refresh();
    toast({
      title: 'Sync log cleared',
      description: 'The printable log on this device was emptied. Attendance records are unaffected.',
    });
  };

  const attendanceDates = Array.from(new Set(entries.map((entry) => entry.dateKey))).sort();

  return (
    <div className="printable-area">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <ScrollText className="h-5 w-5" /> Offline Attendance Sync Log
            </CardTitle>
            <CardDescription>
              Every scan captured without a network connection, with the time it was scanned and the
              time it reached Firestore.
            </CardDescription>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={handlePrint} disabled={entries.length === 0}>
              <Printer className="mr-2 h-4 w-4" /> Print Log
            </Button>
            <Button variant="destructive" onClick={handleClear} disabled={entries.length === 0}>
              <Trash2 className="mr-2 h-4 w-4" /> Clear Log
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Print header — hidden on screen, shown on paper. */}
          <div className="print-only hidden">
            <h1>Yamashita ERP — Offline Attendance Sync Log</h1>
            <p>
              Generated {formatStamp(printedAt)} · {entries.length} synced scan
              {entries.length === 1 ? '' : 's'}
              {attendanceDates.length > 0
                ? ` · Attendance date${attendanceDates.length === 1 ? '' : 's'}: ${attendanceDates.join(', ')}`
                : ''}
            </p>
            <p>
              Each row below was scanned on this device while offline and uploaded to the
              dailyAttendance collection.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="success">{entries.length} synced</Badge>
            <span>
              {entries.length > 0
                ? `Kept on this device: the last ${entries.length} uploaded scan${entries.length === 1 ? '' : 's'}.`
                : 'Nothing has been uploaded from this device yet.'}
            </span>
          </div>

          {entries.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
              <CheckCircle2 className="h-5 w-5 text-success" />
              No offline scans have been synced from this device yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-2 text-left font-semibold">Employee</th>
                    <th className="px-4 py-2 text-left font-semibold">Date</th>
                    <th className="px-4 py-2 text-left font-semibold">Shift</th>
                    <th className="px-4 py-2 text-left font-semibold">Time</th>
                    <th className="px-4 py-2 text-left font-semibold">Type</th>
                    <th className="px-4 py-2 text-left font-semibold">Scanned Locally</th>
                    <th className="px-4 py-2 text-left font-semibold">Reached Firestore</th>
                    <th className="px-4 py-2 text-left font-semibold">Delay</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="min-w-0 px-4 py-2.5">
                        <p className="truncate font-medium text-foreground">{entry.employeeName}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {entry.empNo || entry.employeeId}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{entry.dateKey}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {entry.shiftKey === 'nightShift' ? 'Night' : 'Day'}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums">{entry.time}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant={entry.type === 'in' ? 'success' : 'info'} className="uppercase">
                          {entry.type === 'in' ? 'In' : 'Out'}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {formatStamp(entry.queuedAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {formatStamp(entry.syncedAt)}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-muted-foreground">
                        {formatDelay(entry)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="no-print text-xs text-muted-foreground">
            The log is kept on this device only and holds the last 300 synced scans. Printing hides
            the rest of the page, so the sheet contains just this table.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
