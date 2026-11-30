import {
    calculateSessionsMetrics,
    employeeShiftWindow,
    resolveEarlyTimeInMinutes,
    sessionsFromRecord,
    shiftWindowLabel,
} from './attendance-logic';

/**
 * Terminal roster + KPI engine.
 *
 * Pure functions so the QR terminal's day/shift resolution can be tested
 * without React or Firestore. Every employee is read on their own shift day:
 * a 20:00–05:00 night shift is filed under the date it started, so the 05:00
 * clock-out on the next calendar date is part of the same attendance day.
 */

export type TerminalShiftFilter = 'all' | 'day' | 'night';

export interface TerminalEmployee {
    id: string;
    employeeId?: string;
    empNo?: string;
    name: string;
    position?: string;
    designation?: string;
    department?: string;
    shift?: string;
    schedule?: string;
    profilePicture?: string;
    shiftStartTime?: string;
    shiftEndTime?: string;
    [key: string]: any;
}

/** A scan kept in the terminal's local history (instant feedback before sync). */
export interface TerminalScan {
    employeeId: string;
    date: string;
    time: string;
    /** Optional because a failed scan may carry no direction. */
    type?: 'in' | 'out';
    success: boolean;
    isLate?: boolean;
}

export interface TerminalRosterRow {
    id: string;
    employeeId: string;
    empNo: string;
    name: string;
    designation: string;
    department: string;
    shift: string;
    /** Scheduled window, e.g. "20:00–05:00". */
    shiftWindow: string;
    /** Display label of the shift day, e.g. "Nov 9". */
    shiftDay: string;
    /** ISO key of the document this row was read from. */
    shiftDayKey: string;
    /** True when the clock-out landed on the next calendar date. */
    crossedMidnight: boolean;
    /** True while a session is still open (clocked in, not yet out). */
    isOpen: boolean;
    /** Clock-in of the open session, when there is one. */
    openSince: string | null;
    /** Number of sessions recorded on this shift day. */
    sessionCount: number;
    isNightShift: boolean;
    /** Number of punches recorded for this shift day. */
    scanCount: number;
    profilePicture?: string;
    timeIn: string | null;
    timeOut: string | null;
    isLate: boolean;
    workedMinutes: number;
    overtimeMinutes: number;
}

export interface TerminalCoverage {
    day: { present: number; total: number };
    night: { present: number; total: number };
}

export interface TerminalStats {
    totalScans: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    presentPercentage: number;
    onTimeRate: number;
    totalEmployees: number;
    coverage: TerminalCoverage;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-09" → "Nov 9" — the date a shift started. */
export const formatShiftDayLabel = (dateKey: string): string => {
    const [, month, day] = dateKey.split('-').map(Number);
    if (!month || !day) return dateKey;
    return `${MONTH_LABELS[month - 1]} ${day}`;
};

export const isNightShiftName = (shiftName?: string | null): boolean =>
    (shiftName || '').toLowerCase().includes('night');

const toClockMinutes = (value: string | null): number | null => {
    if (!value) return null;
    const [hours, minutes] = value.split(':').map(Number);
    if (!Number.isFinite(hours)) return null;
    return hours * 60 + (Number.isFinite(minutes) ? minutes : 0);
};

/**
 * Places a clock time inside its shift day, in minutes from the shift start.
 * Overnight windows wrap: on a 20:00–05:00 shift the 05:00 clock-out sorts as
 * 29:00 and a 06:00 overtime clock-in as 30:00, so punches recorded on two
 * calendar dates can still be compared in the order they happened.
 */
const shiftDayMinutes = (
    value: string | null,
    startMinutes: number | null,
    wrapsMidnight: boolean,
    earlyAllowance: number = 0
): number | null => {
    const minutes = toClockMinutes(value);
    if (minutes === null) return null;
    if (!wrapsMidnight || startMinutes === null) return minutes;
    if (minutes >= startMinutes) return minutes;
    // An allowed early arrival (17:00 for a 20:00 shift) sits before the start,
    // not after midnight, so it stays the day's newest-or-oldest punch correctly.
    return startMinutes - minutes <= earlyAllowance
        ? minutes - startMinutes
        : minutes + 24 * 60;
};

const latestActivitySeconds = (row: TerminalRosterRow): number => {
    const seconds = (value: string | null) => {
        if (!value) return -1;
        const [h = 0, m = 0, s = 0] = value.split(':').map(Number);
        return h * 3600 + m * 60 + (Number.isFinite(s) ? s : 0);
    };
    // A cross-midnight clock-out happened on the following calendar day, so it
    // is newer than any time on the shift's own date.
    const clockOut = seconds(row.timeOut) + (row.crossedMidnight ? 86_400 : 0);
    return Math.max(seconds(row.timeIn), clockOut);
};

/** True when the employee belongs to the requested shift scope. */
export const matchesShiftFilter = (
    employee: Pick<TerminalEmployee, 'shift' | 'schedule'>,
    filter: TerminalShiftFilter
): boolean => {
    if (filter === 'all') return true;
    const isNight = isNightShiftName(employee.shift || employee.schedule);
    return filter === 'night' ? isNight : !isNight;
};

/**
 * Builds one row per employee that has attendance on their own shift day.
 * `dateKeyFor` is the caller's shift-day resolver (see resolveShiftDayKey).
 */
export const buildTerminalRoster = (
    employees: TerminalEmployee[],
    attendanceRecords: Record<string, Record<string, any> | undefined>,
    dateKeyFor: (employee: TerminalEmployee) => string,
    salaryConfig?: any,
    shiftTemplates?: any[],
    localScans: TerminalScan[] = []
): TerminalRosterRow[] => {
    const rows: TerminalRosterRow[] = employees.map((emp) => {
        const shiftDayKey = dateKeyFor(emp);
        const record = attendanceRecords[shiftDayKey]?.[emp.id];
        const shiftName = emp.shift || emp.schedule || '';

        const shiftWindow = employeeShiftWindow(emp, shiftTemplates, salaryConfig);
        const windowStart = toClockMinutes(shiftWindow.start);
        const windowEnd = toClockMinutes(shiftWindow.end);
        const wrapsMidnight =
            shiftWindow.isNight ||
            (windowStart !== null && windowEnd !== null && windowStart > windowEnd);
        const earlyAllowance = resolveEarlyTimeInMinutes(salaryConfig);
        const shiftDayOrder = (value: string | null) =>
            shiftDayMinutes(value, windowStart, wrapsMidnight, earlyAllowance);

        const sessions = record ? sessionsFromRecord(record, shiftName, salaryConfig) : [];
        const metrics = sessions.length
            ? calculateSessionsMetrics(sessions, salaryConfig, shiftName)
            : null;

        const openSession = sessions.find((session) => !session.clockOut) || null;
        let timeIn: string | null = sessions[0]?.clockIn || null;
        // A clock-out is only shown once the shift day is closed. While a session
        // is open (including overtime after a finished night shift), showing the
        // earlier clock-out would report the employee as already out.
        let timeOut: string | null = openSession ? null : metrics?.clockOut || null;
        let workedMinutes = metrics?.netWorkMinutes || 0;
        let overtimeMinutes = metrics?.overtimeMinutes || 0;
        let scanCount = sessions.reduce((total, session) => total + (session.clockOut ? 2 : 1), 0);

        // Local history covers the gap between a scan and the Firestore snapshot.
        // `localScans` is newest-first, so the newest punch decides the row.
        const scans = localScans.filter(
            (scan) => scan.success && scan.employeeId === emp.id && scan.date === shiftDayKey
        );
        const latestScan = scans[0] || null;
        // The shift day's first clock-in is the oldest 'in' entry.
        const localClockIn = [...scans].reverse().find((scan) => scan.type === 'in')?.time || null;

        // A local punch may only change the recorded state when it lands at or
        // after every punch already on the record. Another kiosk can write a
        // later clock-in (06:00 overtime after a 20:00–05:00 shift), so this
        // terminal's stale 05:00 clock-out must not report the employee as out;
        // likewise a local clock-in after the recorded clock-out reopens the day.
        const lastRecordedPunch = openSession ? openSession.clockIn : metrics?.clockOut || timeIn || null;
        const lastRecordedOrder = shiftDayOrder(lastRecordedPunch);
        const latestScanOrder = shiftDayOrder(latestScan?.time || null);
        const localScanIsCurrent =
            lastRecordedOrder === null ||
            latestScanOrder === null ||
            latestScanOrder >= lastRecordedOrder;

        const localClosedTime =
            latestScan?.type === 'out' && localScanIsCurrent ? latestScan.time : null;
        const localOpenTime =
            latestScan?.type === 'in' && localScanIsCurrent ? latestScan.time : null;

        if (!timeIn) timeIn = localClockIn;
        else if (localClockIn && localClockIn.startsWith(`${timeIn}:`)) {
            // Preserve exact HH:mm:ss from local scan once Firestore syncs HH:mm.
            timeIn = localClockIn;
        }
        if (localClosedTime) timeOut = localClosedTime;
        else if (localOpenTime) timeOut = null;
        scanCount = Math.max(scanCount, scans.length);

        const isOpen = !localClosedTime && (!!openSession || !!localOpenTime);

        const inMinutes = toClockMinutes(timeIn);
        const outMinutes = toClockMinutes(timeOut);
        const crossedMidnight =
            inMinutes !== null && outMinutes !== null && outMinutes < inMinutes;

        return {
            id: emp.id,
            employeeId: emp.employeeId || emp.id,
            empNo: emp.empNo || '',
            name: emp.name,
            designation: emp.position || emp.designation || 'Staff',
            department: emp.department || 'General',
            shift: shiftName || 'Regular Shift',
            shiftWindow: shiftWindowLabel(shiftWindow),
            shiftDay: formatShiftDayLabel(shiftDayKey),
            shiftDayKey,
            crossedMidnight,
            isOpen,
            openSince: isOpen ? localOpenTime || openSession?.clockIn || timeIn || null : null,
            sessionCount: sessions.length,
            isNightShift: isNightShiftName(shiftName),
            scanCount,
            profilePicture: emp.profilePicture,
            timeIn,
            timeOut,
            // Flexible 8-hour policy: lateness is never charged.
            isLate: false,
            workedMinutes,
            overtimeMinutes,
        };
    });

    // Only employees with a punch belong on the roster; newest activity first.
    return rows
        .filter((row) => row.timeIn !== null || row.timeOut !== null)
        .sort((a, b) => latestActivitySeconds(b) - latestActivitySeconds(a));
};

/** Applies the All / Day / Night scope to already-built rows. */
export const filterTerminalRoster = (
    rows: TerminalRosterRow[],
    filter: TerminalShiftFilter
): TerminalRosterRow[] => {
    if (filter === 'all') return rows;
    return rows.filter((row) => (filter === 'night' ? row.isNightShift : !row.isNightShift));
};

/**
 * Present / absent / scan KPIs. Presence comes from the rows (each read on its
 * shift day); totals come from the full employee list so the scoped KPIs can
 * still report who is absent. Coverage always spans both shifts.
 */
export const summarizeTerminalRoster = (
    roster: TerminalRosterRow[],
    employees: TerminalEmployee[],
    shiftFilter: TerminalShiftFilter = 'all'
): TerminalStats => {
    const presentIds = new Set(roster.filter((row) => row.timeIn).map((row) => row.id));

    const coverage: TerminalCoverage = {
        day: { present: 0, total: 0 },
        night: { present: 0, total: 0 },
    };

    employees.forEach((emp) => {
        const key = isNightShiftName(emp.shift || emp.schedule) ? 'night' : 'day';
        coverage[key].total++;
        if (presentIds.has(emp.id)) coverage[key].present++;
    });

    const scoped = employees.filter((emp) => matchesShiftFilter(emp, shiftFilter));
    const scopedPresentIds = new Set(
        scoped.filter((emp) => presentIds.has(emp.id)).map((emp) => emp.id)
    );

    const presentCount = scopedPresentIds.size;
    const lateCount = 0;
    const totalScans = roster.reduce(
        (total, row) => (scopedPresentIds.has(row.id) ? total + row.scanCount : total),
        0
    );

    return {
        totalScans,
        presentCount,
        lateCount,
        absentCount: Math.max(0, scoped.length - presentCount),
        presentPercentage: scoped.length > 0 ? Math.round((presentCount / scoped.length) * 100) : 0,
        onTimeRate: presentCount > 0 ? Math.round(((presentCount - lateCount) / presentCount) * 100) : 0,
        totalEmployees: scoped.length,
        coverage,
    };
};
