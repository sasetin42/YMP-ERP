/**
 * Offline attendance queue for the QR Attendance scanner.
 *
 * Scans captured without a network connection are stored on the device
 * (localStorage, so they survive a reload) and merged into the attendance
 * view immediately. When the connection returns they are written to
 * Firestore in the background and removed from the queue.
 */

import type { PunchContext } from '../attendance-punch';
import type { PunchStamp, PunchWriteResult } from '../attendance-write';

export interface QueuedAttendanceScan {
  id: string;
  dateKey: string;
  employeeId: string;
  employeeName: string;
  empNo?: string;
  shiftKey: 'dayShift' | 'nightShift';
  time: string;
  type: 'in' | 'out';
  status?: string;
  /** The id of the live write attempt, so a replay of this scan is idempotent. */
  punchId?: string;
  /** The punch as it was decided at scan time, replayed through the transaction. */
  punch?: PunchContext;
  /** Device clock and terminal that captured the scan. */
  deviceTime?: string;
  terminalId?: string;
  timestamp: number;
}

export interface AttendanceSyncLogEntry {
  id: string;
  employeeId: string;
  employeeName: string;
  empNo?: string;
  dateKey: string;
  shiftKey: 'dayShift' | 'nightShift';
  time: string;
  type: 'in' | 'out';
  status?: string;
  /** When the scan was captured on this device. */
  queuedAt: number;
  /** When the scan was confirmed written to Firestore. */
  syncedAt: number;
}

const STORAGE_KEY = 'yamashita-attendance-queue-v1';
const SYNC_LOG_KEY = 'yamashita-attendance-sync-log-v1';
const QUEUE_EVENT = 'yamashita-attendance-queue';
const MAX_SYNC_LOG = 300;

// The page, the header indicator and the settings panel can all ask for a
// flush; only one write pass may run so a scan is never logged twice.
let attendanceFlushing = false;

function safeParse(raw: string | null): QueuedAttendanceScan[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persist(scans: QueuedAttendanceScan[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scans));
  } catch (error) {
    console.warn('[AttendanceQueue] Unable to persist queue', error);
  }
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

export function getQueuedScans(): QueuedAttendanceScan[] {
  if (typeof window === 'undefined') return [];
  return safeParse(window.localStorage.getItem(STORAGE_KEY));
}

export function getQueuedCount(): number {
  return getQueuedScans().length;
}

/** Subscribe to queue changes (scan queued, synced or cleared). */
export function subscribeAttendanceQueue(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(QUEUE_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(QUEUE_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

/**
 * Store a scan taken while offline. Identical scans (same employee, day,
 * shift and direction) are collapsed so repeated taps cannot duplicate.
 */
export function queueAttendanceScan(scan: Omit<QueuedAttendanceScan, 'id' | 'timestamp'>): QueuedAttendanceScan {
  const scans = getQueuedScans();
  const duplicate = scans.find(
    (item) =>
      item.employeeId === scan.employeeId &&
      item.dateKey === scan.dateKey &&
      item.shiftKey === scan.shiftKey &&
      item.type === scan.type
  );
  if (duplicate) return duplicate;

  const entry: QueuedAttendanceScan = {
    ...scan,
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `scan-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    timestamp: Date.now(),
  };
  persist([...scans, entry]);
  return entry;
}

export function clearQueuedScans() {
  persist([]);
}

function readSyncLog(): AttendanceSyncLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SYNC_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Printable audit trail of scans taken offline and later synced. */
export function getAttendanceSyncLog(): AttendanceSyncLogEntry[] {
  return readSyncLog();
}

/** The sync log shares the queue event, so one subscription covers both. */
export function subscribeAttendanceSyncLog(listener: () => void): () => void {
  return subscribeAttendanceQueue(listener);
}

export function clearAttendanceSyncLog() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SYNC_LOG_KEY);
  } catch (error) {
    console.warn('[AttendanceQueue] Unable to clear the sync log', error);
  }
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

function appendAttendanceSyncLog(scans: QueuedAttendanceScan[]) {
  if (typeof window === 'undefined' || !scans.length) return;
  const syncedAt = Date.now();
  const entries: AttendanceSyncLogEntry[] = scans.map((scan) => ({
    id: `${scan.id}-${syncedAt}`,
    employeeId: scan.employeeId,
    employeeName: scan.employeeName,
    empNo: scan.empNo,
    dateKey: scan.dateKey,
    shiftKey: scan.shiftKey,
    time: scan.time,
    type: scan.type,
    status: scan.status,
    queuedAt: scan.timestamp,
    syncedAt,
  }));

  try {
    const log = [...entries, ...readSyncLog()].slice(0, MAX_SYNC_LOG);
    window.localStorage.setItem(SYNC_LOG_KEY, JSON.stringify(log));
  } catch (error) {
    console.warn('[AttendanceQueue] Unable to record the sync log', error);
  }
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

/**
 * Overlay queued scans onto the Firestore attendance map so the scanner
 * screen shows offline check-ins exactly like synced ones.
 */
export function applyQueuedScans(
  base: Record<string, any>,
  queuedScans: QueuedAttendanceScan[] = getQueuedScans()
): Record<string, any> {
  const scans = queuedScans;
  if (!scans.length) return base;

  const merged: Record<string, any> = { ...base };

  for (const scan of scans) {
    const day = merged[scan.dateKey] ? { ...merged[scan.dateKey] } : { id: scan.dateKey };
    const employee = day[scan.employeeId] ? { ...day[scan.employeeId] } : {};
    const shift = employee[scan.shiftKey] ? { ...employee[scan.shiftKey] } : {};
    // The roster reads the `sessions` array first, so an offline punch has to
    // land there too — otherwise a night clock-out stays invisible until sync.
    const sessions = Array.isArray(employee.sessions)
      ? employee.sessions.map((session: any) => ({ ...session }))
      : [];
    const openSession = sessions.find((session: any) => session?.clockIn && !session?.clockOut) || null;

    if (scan.type === 'in') {
      shift.clockIn = shift.clockIn || scan.time;
      if (!openSession) sessions.push({ clockIn: scan.time, clockOut: null });
    } else {
      shift.clockOut = scan.time;
      if (openSession) {
        openSession.clockOut = scan.time;
      } else if (sessions.length) {
        const last = sessions[sessions.length - 1];
        if (last?.clockIn && !last.clockOut) last.clockOut = scan.time;
      } else {
        sessions.push({ clockIn: shift.clockIn || scan.time, clockOut: scan.time });
      }
    }

    if (sessions.length) employee.sessions = sessions;
    employee[scan.shiftKey] = shift;
    employee.status = employee.status || 'Present';
    employee.offlinePending = true;
    day[scan.employeeId] = employee;
    merged[scan.dateKey] = day;
  }

  return merged;
}

/**
 * Writes one punch the same way a live scan does: through the terminal's
 * transaction, not by rewriting the whole day document.
 */
export type QueuedPunchWriter = (
  dateKey: string,
  punch: PunchContext,
  stamp: PunchStamp
) => Promise<PunchWriteResult>;

/**
 * Rebuilds the punch for an entry written before the context was stored.
 * Such an entry has no payroll window details, so it replays with the shift
 * name it was queued under and the transaction still decides from the day.
 */
function replayPunch(scan: QueuedAttendanceScan): PunchContext {
  if (scan.punch) return scan.punch;
  const shiftName = scan.shiftKey === 'nightShift' ? 'Night Shift' : 'Day Shift';
  return {
    employeeId: scan.employeeId,
    employee: {
      id: scan.employeeId,
      name: scan.employeeName,
      shift: shiftName,
    } as PunchContext['employee'],
    time: scan.time,
    empShift: shiftName,
    shiftKey: scan.shiftKey,
    shiftDisplayName: scan.shiftKey === 'nightShift' ? 'Night' : 'Day',
  };
}

/**
 * Replays the offline queue through the punch transaction.
 *
 * Each scan carries the punch id of the write that queued it. If that write
 * actually committed — a lost acknowledgement — the transaction finds the id on
 * the stored entry and writes nothing, so a punch can never be counted twice.
 * Only the scanned employee's key is written, so another terminal's punches in
 * the same day survive the flush.
 *
 * Scans leave the queue once they are settled: recorded, already applied, or
 * refused by a policy rule that cannot change on a later attempt. A failed
 * write stops the pass so everything from that scan on stays queued.
 */
export async function flushQueuedAttendance(write: QueuedPunchWriter): Promise<number> {
  if (attendanceFlushing) return 0;
  attendanceFlushing = true;
  try {
    return await flushQueuedAttendanceInner(write);
  } finally {
    attendanceFlushing = false;
  }
}

async function flushQueuedAttendanceInner(write: QueuedPunchWriter): Promise<number> {
  // Oldest first: a queued Time In has to land before the Time Out after it.
  const scans = [...getQueuedScans()].sort((a, b) => a.timestamp - b.timestamp);
  if (!scans.length) return 0;

  let synced = 0;

  for (const scan of scans) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) break;

    const stamp: PunchStamp = {
      deviceTime: scan.deviceTime ?? new Date(scan.timestamp).toISOString(),
      terminalId: scan.terminalId ?? 'offline-queue',
      punchId: scan.punchId ?? scan.id,
    };

    let result: PunchWriteResult;
    try {
      result = await write(scan.dateKey, replayPunch(scan), stamp);
    } catch (error) {
      // Network or acknowledgement failure: keep this scan and the ones after
      // it, so the next pass retries them in order.
      console.error('[AttendanceQueue] Sync failed for', scan.dateKey, error);
      break;
    }

    const settled = Boolean(result.alreadyApplied) || result.punch.recorded;
    const status = result.punch.recorded
      ? scan.status
      : result.alreadyApplied
        ? scan.status
        : `Not recorded (${result.punch.reason})`;

    appendAttendanceSyncLog([{ ...scan, status }]);
    if (settled) {
      synced += 1;
    } else {
      console.warn('[AttendanceQueue] Queued scan can no longer be recorded', scan.id, status);
    }

    persist(getQueuedScans().filter((item) => item.id !== scan.id));
  }

  return synced;
}
