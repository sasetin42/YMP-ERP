/**
 * Offline attendance queue for the QR Attendance scanner.
 *
 * Scans captured without a network connection are stored on the device
 * (localStorage, so they survive a reload) and merged into the attendance
 * view immediately. When the connection returns they are written to
 * Firestore in the background and removed from the queue.
 */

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

    if (scan.type === 'in') {
      shift.clockIn = shift.clockIn || scan.time;
    } else {
      shift.clockOut = scan.time;
    }

    employee[scan.shiftKey] = shift;
    employee.status = employee.status || 'Present';
    employee.offlinePending = true;
    day[scan.employeeId] = employee;
    merged[scan.dateKey] = day;
  }

  return merged;
}

/**
 * Write queued scans to Firestore. Each date is merged into the latest
 * known record before writing, then only that date's scans are cleared
 * so a failure keeps the rest queued.
 */
export async function flushQueuedAttendance(
  write: (dateKey: string, record: Record<string, any>) => Promise<unknown>,
  records: Record<string, any> = {}
): Promise<number> {
  if (attendanceFlushing) return 0;
  attendanceFlushing = true;
  try {
    return await flushQueuedAttendanceInner(write, records);
  } finally {
    attendanceFlushing = false;
  }
}

async function flushQueuedAttendanceInner(
  write: (dateKey: string, record: Record<string, any>) => Promise<unknown>,
  records: Record<string, any> = {}
): Promise<number> {
  const scans = getQueuedScans();
  if (!scans.length) return 0;

  const byDate = scans.reduce<Record<string, QueuedAttendanceScan[]>>((acc, scan) => {
    acc[scan.dateKey] = acc[scan.dateKey] || [];
    acc[scan.dateKey].push(scan);
    return acc;
  }, {});

  let synced = 0;

  for (const [dateKey, dateScans] of Object.entries(byDate)) {
    const knownDay = records[dateKey] || { id: dateKey };
    const employeeIds = Array.from(new Set(dateScans.map((scan) => scan.employeeId)));
    // Only send the employees touched while offline, so a stale cache can never
    // overwrite fresher records for the rest of the workforce.
    const scopedDay: Record<string, any> = { id: dateKey };
    employeeIds.forEach((employeeId) => {
      if (knownDay[employeeId]) scopedDay[employeeId] = knownDay[employeeId];
    });
    const merged = applyQueuedScans({ [dateKey]: scopedDay })[dateKey];
    employeeIds.forEach((employeeId) => {
      const entry = merged[employeeId];
      if (entry && typeof entry === 'object') {
        const { offlinePending, ...persisted } = entry;
        merged[employeeId] = persisted;
      }
    });
    try {
      await write(dateKey, merged);
      synced += dateScans.length;
      appendAttendanceSyncLog(dateScans);
      const ids = new Set(dateScans.map((scan) => scan.id));
      persist(getQueuedScans().filter((scan) => !ids.has(scan.id)));
    } catch (error) {
      console.error('[AttendanceQueue] Sync failed for', dateKey, error);
    }
  }

  return synced;
}
