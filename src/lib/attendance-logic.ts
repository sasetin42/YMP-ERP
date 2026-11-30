import { parse, isValid, getHours, isAfter } from "date-fns";
import { SHIFT_DAY_CUTOVER_MINUTES } from './time-utils';

export const formatMinutes = (minutes: number): string => {
    if (minutes <= 0) return '—';
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = Math.round(minutes % 60);
    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (remainingMinutes > 0) parts.push(`${remainingMinutes}m`);
    return parts.join(' ') || '—';
};

export const calculateBreakHours = (clockInDate: Date, clockOutDate: Date): number => {
    if (!clockInDate || !clockOutDate || isNaN(clockInDate.getTime()) || isNaN(clockOutDate.getTime())) {
        return 0;
    }
    const shiftDurationHours = differenceInMilliseconds(clockOutDate, clockInDate) / (1000 * 60 * 60);
    if (shiftDurationHours > 6) return 1;
    return 0;
};

function differenceInMilliseconds(a: Date, b: Date) {
    return a.getTime() - b.getTime();
}

// ─── Flexible 8-hour policy ───────────────────────────────────────────────────
// Attendance is hour-based, not clock-based:
//   • Employees may time in at any hour of the day.
//   • A day is fulfilled once the required hours (default 8) are rendered.
//   • Nothing beyond the required hours is penalised: no late, no undertime.
//   • Every minute past the required hours is overtime.
//   • After finishing, scanning again starts a brand-new session, so a night
//     shift worker who already worked 20:00–05:00 can still log 08:00–15:00 as
//     overtime and then time in again for the next assigned shift.

export const DEFAULT_SHIFT_TIMES = {
    day: { start: '08:00', end: '17:00' },
    night: { start: '20:00', end: '05:00' },
} as const;

export const DEFAULT_WORK_HOURS_PER_DAY = 8;

/**
 * How early before a shift starts a clock-in still belongs to that shift.
 *
 * Night-shift staff often arrive hours before 20:00 (17:00–19:00). Without an
 * allowance the terminal reads that as an off-shift scan and refuses it, even
 * though the hours are real work. The default covers a 17:00 arrival for a
 * 20:00 shift; HR can change it in HRM Setup → Company Schedule.
 *
 * The cap is a bound on the setting itself. Keeping the accepted arrival inside
 * the 14:00 shift-day cutover is the job of validateShiftTime(), which pulls the
 * allowance back for any window that starts before 18:00.
 */
export const DEFAULT_EARLY_TIME_IN_MINUTES = 180;
export const MAX_EARLY_TIME_IN_MINUTES = 4 * 60;

/** Reads the company early time-in allowance, capped and never negative. */
export const resolveEarlyTimeInMinutes = (salaryConfig?: any): number => {
    const raw = Number(salaryConfig?.earlyTimeInMinutes);
    if (!Number.isFinite(raw)) return DEFAULT_EARLY_TIME_IN_MINUTES;
    return Math.min(MAX_EARLY_TIME_IN_MINUTES, Math.max(0, raw));
};

/**
 * A session of at least 5 hours carries a one-hour unpaid break.
 *
 * This is the rule the Attendance daily record shows, so payroll charges the
 * same break for the same punch instead of letting a 5–8½ hour shift pay one
 * hour more than the Attendance table reports.
 */
export const BREAK_THRESHOLD_MINUTES = 5 * 60;
export const BREAK_MINUTES = 60;

/**
 * Unpaid break owed for `grossMinutes` of presence. The single place the break
 * policy lives: the Attendance table and the payroll engine both call it, so
 * the two screens cannot drift apart again.
 */
export const unpaidBreakMinutes = (grossMinutes: number): number =>
    grossMinutes >= BREAK_THRESHOLD_MINUTES ? BREAK_MINUTES : 0;

export interface AttendanceSession {
    clockIn: string;
    clockOut?: string | null;
}

export interface ShiftWindow {
    start: string;
    end: string;
    isNight: boolean;
}

/** "HH:mm" or "HH:mm:ss" → minutes since midnight, or null when unparseable. */
export const toMinutes = (value?: string | null): number | null => {
    if (!value) return null;
    const match = value.match(/^(\d{1,2}):(\d{2})/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
};

/**
 * The employee's scheduled window. Defaults: Day Shift 08:00–17:00,
 * Night Shift 20:00–05:00. A shift template overrides the defaults, so HR can
 * customise the schedule per employee.
 */
export const resolveShiftWindow = (
    employeeShift?: string,
    shiftTemplate?: any,
    salaryConfig?: any
): ShiftWindow => {
    const isNight = (employeeShift || '').toLowerCase().includes('night');
    const templateStart = shiftTemplate?.startTime;
    const templateEnd = shiftTemplate?.endTime;
    if (templateStart && templateEnd) {
        const startMin = toMinutes(templateStart);
        const endMin = toMinutes(templateEnd);
        return {
            start: templateStart,
            end: templateEnd,
            isNight: isNight || (startMin !== null && endMin !== null && startMin > endMin),
        };
    }

    // Company defaults from HRM Settings → Work Schedules (fall back to constants).
    const schedule = isNight ? salaryConfig?.schedules?.night : salaryConfig?.schedules?.day;
    const scheduleStart = schedule?.startTime || schedule?.start;
    const scheduleEnd = schedule?.endTime || schedule?.end;
    if (scheduleStart && scheduleEnd) {
        return {
            start: scheduleStart,
            end: scheduleEnd,
            isNight: isNight || (toMinutes(scheduleStart) ?? 0) > (toMinutes(scheduleEnd) ?? 0),
        };
    }

    return isNight
        ? { ...DEFAULT_SHIFT_TIMES.night, isNight: true }
        : { ...DEFAULT_SHIFT_TIMES.day, isNight: false };
};

/**
 * Effective window for one employee, highest priority first:
 *   1. their own custom start/end (set in the employee form),
 *   2. the assigned shift template,
 *   3. the company defaults from HRM Settings → Work Schedules.
 * Hours rendered still decide the day; the window is the scheduled frame.
 */
export const employeeShiftWindow = (
    employee: any,
    shiftTemplates?: any[],
    salaryConfig?: any
): ShiftWindow => {
    const start =
        employee?.shiftStartTime ||
        employee?.shiftWindow?.startTime ||
        employee?.shiftWindow?.start;
    const end =
        employee?.shiftEndTime ||
        employee?.shiftWindow?.endTime ||
        employee?.shiftWindow?.end;

    if (start && end) {
        return {
            start,
            end,
            isNight: (toMinutes(start) ?? 0) > (toMinutes(end) ?? 0),
        };
    }

    const shiftName = employee?.shift || employee?.schedule;
    const template = (shiftTemplates || []).find((entry) => entry?.name === shiftName);
    return resolveShiftWindow(shiftName, template, salaryConfig);
};

/** "08:00–17:00" — ready for roster badges and logs. */
export const shiftWindowLabel = (window: ShiftWindow): string =>
    `${window.start}–${window.end}`;

/** True when the clock time sits inside the shift window (cyclic over midnight). */
export const isWithinShiftWindow = (time: string, window: ShiftWindow): boolean => {
    const value = toMinutes(time);
    const start = toMinutes(window.start);
    const end = toMinutes(window.end);
    if (value === null || start === null || end === null) return true;
    if (start === end) return true;
    return start < end ? value >= start && value < end : value >= start || value < end;
};

/**
 * The shift-window policy applied when the terminal has `restrictTime` on.
 *
 * A clock-in is accepted from the window's start to its end, widened on both
 * sides by the configured grace period (`salaryConfig.gracePeriodInMinutes`)
 * and widened further on the early side by the early time-in allowance
 * (`salaryConfig.earlyTimeInMinutes`, or the grace when that is smaller), which
 * is what keeps a 17:00 arrival for a 20:00 night shift inside its own shift.
 * A scan that closes an open session is a clock-out and is always accepted, so
 * strict hours can never strand somebody inside a shift they already started.
 *
 * Windows that cross midnight are handled by measuring from the start, which is
 * what makes 23:00 valid and 12:00 invalid for a 20:00–05:00 night shift.
 *
 * One window supplies both the hours and the shift day, so the early allowance
 * is cut back to the shift-day cutover: a 240-minute allowance on a 17:00 shift
 * would otherwise accept 13:00, which resolveShiftDay() files under yesterday.
 */
export const validateShiftTime = (
    employeeShift: string,
    currentTime: Date,
    hasClockIn: boolean = false,
    salaryConfig?: any,
    shiftWindow?: ShiftWindow
): { isValid: boolean; message: string } => {
    if (hasClockIn) return { isValid: true, message: '' };

    // The terminal already resolved the employee's own window (custom start/end,
    // then template, then company default); validate against that same window.
    const window =
        shiftWindow?.start && shiftWindow?.end
            ? shiftWindow
            : resolveShiftWindow(employeeShift, undefined, salaryConfig);
    const start = toMinutes(window.start);
    const end = toMinutes(window.end);
    if (start === null || end === null) return { isValid: true, message: '' };

    const value = currentTime.getHours() * 60 + currentTime.getMinutes();
    const grace = Math.max(0, Number(salaryConfig?.gracePeriodInMinutes) || 0);
    const allowance = Math.max(grace, resolveEarlyTimeInMinutes(salaryConfig));
    const span = (end - start + 1440) % 1440;
    const sinceStart = (value - start + 1440) % 1440;
    const early = (start - value + 1440) % 1440;

    // Only an overnight window can file a punch under the previous date, and it
    // does so for anything before the cutover. Holding the allowance there keeps
    // every accepted arrival on tonight's shift day.
    const earlyBound = end < start
        ? Math.min(allowance, Math.max(0, start - SHIFT_DAY_CUTOVER_MINUTES))
        : allowance;

    if (span === 0 || sinceStart <= span + grace || early <= earlyBound) {
        return { isValid: true, message: '' };
    }

    return {
        isValid: false,
        message: `Outside ${employeeShift?.trim() || 'shift'} window (${window.start}–${window.end})`,
    };
};

/**
 * Detects if the work time falls outside the employee's designated shift window.
 * Kept for reporting; it no longer blocks attendance.
 */
export const detectCrossShift = (
    clockInStr: string,
    clockOutStr: string | undefined,
    employeeShift: string,
    dateKey: string
): boolean => {
    if (!clockInStr || !employeeShift) return false;

    const clockInDate = parse(`${dateKey} ${clockInStr}`, 'yyyy-MM-dd HH:mm', new Date());
    if (!isValid(clockInDate)) return false;

    const window = resolveShiftWindow(employeeShift);
    return !isWithinShiftWindow(clockInStr, window);
};

// ─── Sessions ─────────────────────────────────────────────────────────────────

/** Gross minutes of a session; a clock-out earlier than the clock-in crosses midnight. */
export const sessionMinutes = (session: AttendanceSession | null | undefined): number => {
    if (!session?.clockIn || !session?.clockOut) return 0;
    const inMin = toMinutes(session.clockIn);
    const outMin = toMinutes(session.clockOut);
    if (inMin === null || outMin === null) return 0;
    let diff = outMin - inMin;
    if (diff === 0) return 0;
    if (diff < 0) diff += 24 * 60;
    return diff;
};

/** Paid minutes of a session: only long sessions lose the unpaid break hour. */
export const sessionNetMinutes = (session: AttendanceSession | null | undefined): number => {
    const gross = sessionMinutes(session);
    if (gross <= 0) return 0;
    return Math.max(0, gross - unpaidBreakMinutes(gross));
};

export interface ShiftDayPortion {
    /** Calendar date the minutes were actually rendered on. */
    dateKey: string;
    /** Paid minutes rendered on this date. */
    netMinutes: number;
    /** OT minutes attributed to this date. */
    overtimeMinutes: number;
    /** Gross minutes rendered on this date. */
    grossMinutes: number;
}

const addDaysToDateKey = (dateKey: string, days: number): string => {
    const [year, month, day] = dateKey.split('-').map(Number);
    if (!year || !month || !day) return dateKey;
    const next = new Date(year, month - 1, day + days);
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
};

const nextDateKey = (dateKey: string): string => addDaysToDateKey(dateKey, 1);

/**
 * Prorates one session across the calendar dates it covered. A 20:00–05:00 night
 * shift starts on one date and ends on the next, so payroll cutoffs need the
 * hours split at midnight: the break hour is shared proportionally and OT
 * follows the minutes each date actually rendered.
 */
export const splitSessionAcrossDates = (
    session: AttendanceSession | null | undefined,
    shiftDayKey: string,
    requiredWorkMinutes: number = DEFAULT_WORK_HOURS_PER_DAY * 60
): ShiftDayPortion[] => {
    const gross = sessionMinutes(session);
    if (gross <= 0) return [];

    const inMinutes = toMinutes(session?.clockIn);
    const outMinutes = toMinutes(session?.clockOut);
    const crossedMidnight =
        inMinutes !== null && outMinutes !== null && outMinutes <= inMinutes;
    const breakMinutes = unpaidBreakMinutes(gross);

    const raw = crossedMidnight
        ? (() => {
              const beforeMidnight = 24 * 60 - (inMinutes as number);
              const afterMidnight = gross - beforeMidnight;
              const breakBefore = Math.round((breakMinutes * beforeMidnight) / gross);
              return [
                  {
                      dateKey: shiftDayKey,
                      gross: beforeMidnight,
                      net: beforeMidnight - breakBefore,
                  },
                  {
                      dateKey: nextDateKey(shiftDayKey),
                      gross: afterMidnight,
                      net: afterMidnight - (breakMinutes - breakBefore),
                  },
              ];
          })()
        : [{ dateKey: shiftDayKey, gross, net: gross - breakMinutes }];

    const portions = raw.filter((portion) => portion.gross > 0);
    const totalNet = portions.reduce((total, portion) => total + portion.net, 0);
    const overtime = Math.max(0, totalNet - requiredWorkMinutes);

    let allocated = 0;
    return portions.map((portion, index) => {
        const isLast = index === portions.length - 1;
        const overtimeMinutes = isLast
            ? overtime - allocated
            : totalNet > 0
              ? Math.round((overtime * portion.net) / totalNet)
              : 0;
        allocated += overtimeMinutes;

        return {
            dateKey: portion.dateKey,
            grossMinutes: portion.gross,
            netMinutes: portion.net,
            overtimeMinutes: Math.max(0, overtimeMinutes),
        };
    });
};

/**
 * Day-level variant of splitSessionAcrossDates: prorates every session of one
 * shift day across the calendar dates it covered, then computes overtime from
 * the whole day's paid minutes (OT is a day-level figure, not per session) and
 * allocates it across the portions in proportion to their paid minutes.
 */
export const splitShiftDayAcrossDates = (
    sessions: AttendanceSession[] | undefined,
    shiftDayKey: string,
    requiredWorkMinutes: number = DEFAULT_WORK_HOURS_PER_DAY * 60
): ShiftDayPortion[] => {
    const buckets = new Map<string, { gross: number; net: number }>();
    const ordered = (sessions || []).filter((session) => session?.clockIn);

    // Sessions arrive ordered along the shift. A session that starts earlier on
    // the clock than the one before it has rolled past midnight, so its calendar
    // date is the next day (e.g. 03:00–09:00 after a 20:00–02:00 run).
    let dayOffset = 0;
    let previousStart = toMinutes(ordered[0]?.clockIn) ?? 0;

    ordered.forEach((session) => {
        const start = toMinutes(session.clockIn);
        if (start === null) return;
        if (start < previousStart) dayOffset += 1;
        previousStart = start;

        const sessionDayKey = addDaysToDateKey(shiftDayKey, dayOffset);
        splitSessionAcrossDates(session, sessionDayKey, requiredWorkMinutes).forEach((portion) => {
            const bucket = buckets.get(portion.dateKey) || { gross: 0, net: 0 };
            bucket.gross += portion.grossMinutes;
            bucket.net += portion.netMinutes;
            buckets.set(portion.dateKey, bucket);
        });
    });

    const dateKeys = Array.from(buckets.keys()).sort();
    const totalNet = dateKeys.reduce((total, key) => total + (buckets.get(key)?.net || 0), 0);
    const overtime = Math.max(0, totalNet - requiredWorkMinutes);

    let allocated = 0;
    return dateKeys.map((dateKey, index) => {
        const bucket = buckets.get(dateKey)!;
        const isLast = index === dateKeys.length - 1;
        const overtimeMinutes = isLast
            ? overtime - allocated
            : totalNet > 0
              ? Math.round((overtime * bucket.net) / totalNet)
              : 0;
        allocated += overtimeMinutes;

        return {
            dateKey,
            grossMinutes: bucket.gross,
            netMinutes: bucket.net,
            overtimeMinutes: Math.max(0, overtimeMinutes),
        };
    });
};

/**
 * Orders sessions along the logical day, starting at the employee's shift start.
 *
 * An allowed early arrival sorts *before* the shift start (17:00 on a
 * 20:00–05:00 shift is −180), so it stays the day's first clock-in instead of
 * being pushed to the end as if it happened after midnight.
 */
export const sortSessions = (
    sessions: AttendanceSession[],
    employeeShift?: string,
    salaryConfig?: any
): AttendanceSession[] => {
    const windowStart = toMinutes(resolveShiftWindow(employeeShift, undefined, salaryConfig).start) ?? 0;
    const earlyAllowance = resolveEarlyTimeInMinutes(salaryConfig);
    const shiftDayOrder = (value?: string | null): number => {
        const minutes = toMinutes(value);
        if (minutes === null) return 0;
        const diff = minutes - windowStart;
        if (diff >= 0) return diff;
        // Anything earlier than the allowance has rolled past midnight (the
        // shift's post-midnight overtime), so it belongs at the end of the day.
        return diff >= -earlyAllowance ? diff : diff + 24 * 60;
    };

    return [...sessions].sort((a, b) => shiftDayOrder(a.clockIn) - shiftDayOrder(b.clockIn));
};

/**
 * Reads every work session of the day, preferring the new `sessions` array and
 * falling back to the legacy dayShift / nightShift / flat shapes.
 */
export const sessionsFromRecord = (
    record: any,
    employeeShift?: string,
    salaryConfig?: any
): AttendanceSession[] => {
    const sessions: AttendanceSession[] = [];

    if (Array.isArray(record?.sessions)) {
        record.sessions.forEach((entry: any) => {
            if (entry?.clockIn) {
                sessions.push({ clockIn: entry.clockIn, clockOut: entry.clockOut || null });
            }
        });
    }

    if (!sessions.length) {
        if (record?.dayShift?.clockIn) {
            sessions.push({
                clockIn: record.dayShift.clockIn,
                clockOut: record.dayShift.clockOut || null,
            });
        }
        if (record?.nightShift?.clockIn) {
            sessions.push({
                clockIn: record.nightShift.clockIn,
                clockOut: record.nightShift.clockOut || null,
            });
        }
        if (!sessions.length && record?.clockIn) {
            sessions.push({ clockIn: record.clockIn, clockOut: record.clockOut || null });
        }
    }

    return sortSessions(sessions, employeeShift, salaryConfig);
};

// ─── Metrics ──────────────────────────────────────────────────────────────────

/**
 * Day metrics for one employee: total rendered hours, a completed-day flag and
 * overtime for every minute past the required hours. No late, no undertime.
 */
export const calculateSessionsMetrics = (
    sessions: AttendanceSession[] | undefined,
    salaryConfig: any,
    employeeShift?: string
) => {
    const requiredWorkMinutes =
        (salaryConfig?.workHoursPerDay || DEFAULT_WORK_HOURS_PER_DAY) * 60;

    const ordered = sortSessions(
        (sessions || []).filter((session) => !!session?.clockIn),
        employeeShift,
        salaryConfig
    );

    const empty = {
        late: '—',
        earlyLeaving: '—',
        overtime: '—',
        totalWork: '—',
        break: '—',
        lateMinutes: 0,
        earlyLeavingMinutes: 0,
        overtimeMinutes: 0,
        clockIn: undefined as string | undefined,
        clockOut: undefined as string | undefined,
        netWorkMinutes: 0,
        requiredWorkMinutes,
        isComplete: false,
        runningSince: null as string | null,
        sessionCount: 0,
        isCrossShift: false,
        crossShiftOvertimeMinutes: 0,
    };

    if (!ordered.length) return empty;

    const openSession = ordered.find((session) => !session.clockOut) || null;
    const netWorkMinutes = ordered.reduce((total, session) => total + sessionNetMinutes(session), 0);
    const grossMinutes = ordered.reduce((total, session) => total + sessionMinutes(session), 0);
    const overtimeMinutes = Math.max(0, netWorkMinutes - requiredWorkMinutes);
    const lastCompletedOut = [...ordered].reverse().find((session) => session.clockOut)?.clockOut;
    const breakMinutes = Math.max(0, grossMinutes - netWorkMinutes);

    return {
        clockIn: ordered[0].clockIn,
        clockOut: lastCompletedOut || undefined,
        late: '—',
        lateMinutes: 0,
        earlyLeaving: '—',
        earlyLeavingMinutes: 0,
        overtime: formatMinutes(overtimeMinutes),
        overtimeMinutes,
        totalWork: openSession ? 'Running' : formatMinutes(netWorkMinutes),
        break: formatMinutes(breakMinutes),
        netWorkMinutes,
        requiredWorkMinutes,
        isComplete: netWorkMinutes >= requiredWorkMinutes,
        runningSince: openSession?.clockIn ?? null,
        sessionCount: ordered.length,
        isCrossShift: false,
        crossShiftOvertimeMinutes: 0,
    };
};

/**
 * Single-pair compatibility wrapper used by payroll, attendance and reports.
 * It follows the same flexible rules: no late/undertime, overtime past the
 * required hours.
 */
export const calculateShiftMetrics = (
    clockInStr: string | undefined,
    clockOutStr: string | undefined,
    _dateKey: string,
    _shiftTemplate: any,
    salaryConfig: any,
    employeeShift?: string
) => {
    if (!clockInStr) return calculateSessionsMetrics([], salaryConfig, employeeShift);
    if (!clockOutStr) {
        return {
            ...calculateSessionsMetrics([{ clockIn: clockInStr, clockOut: null }], salaryConfig, employeeShift),
            totalWork: 'Running',
        };
    }
    return calculateSessionsMetrics(
        [{ clockIn: clockInStr, clockOut: clockOutStr }],
        salaryConfig,
        employeeShift
    );
};

/**
 * Net worked minutes of every session in a day (helper for rosters and exports).
 */
export const recordWorkedMinutes = (
    record: any,
    employeeShift?: string,
    salaryConfig?: any
): number =>
    sessionsFromRecord(record, employeeShift, salaryConfig).reduce(
        (total, session) => total + sessionNetMinutes(session),
        0
    );

export interface ManualAttendanceEdit {
    dayClockIn?: string;
    dayClockOut?: string;
    nightClockIn?: string;
    nightClockOut?: string;
}

/**
 * Applies a manual correction from the Attendance edit form.
 *
 * The form owns the day: it shows one day span and one night span, so saving
 * replaces the stored sessions with those two slots. Rebuilding them here is
 * what makes a correction reach the hours — `sessionsFromRecord` prefers the
 * `sessions` array, so a record that already had sessions kept every total at
 * its pre-edit value no matter what was typed into the clock fields.
 *
 * The stored metrics are refreshed in the same pass, so the `workedMinutes` /
 * `overtimeMinutes` the live feed reads cannot drift from the new sessions.
 */
export const applyManualEdit = (
    record: any,
    edit: ManualAttendanceEdit,
    employeeShift?: string,
    salaryConfig?: any
): any => {
    const dayShift = { clockIn: edit.dayClockIn || '', clockOut: edit.dayClockOut || '' };
    const nightShift = { clockIn: edit.nightClockIn || '', clockOut: edit.nightClockOut || '' };

    const sessions = sortSessions(
        [dayShift, nightShift]
            .filter((slot) => !!slot.clockIn)
            .map((slot) => ({ clockIn: slot.clockIn, clockOut: slot.clockOut || null })),
        employeeShift,
        salaryConfig
    );
    const metrics = calculateSessionsMetrics(sessions, salaryConfig, employeeShift);

    return {
        ...record,
        // Legacy flat slots keep mirroring the day shift, as the form always did.
        clockIn: dayShift.clockIn,
        clockOut: dayShift.clockOut,
        status: sessions.length ? 'Present' : 'Absent',
        dayShift,
        nightShift,
        sessions: sessions.map((session) => ({
            clockIn: session.clockIn,
            clockOut: session.clockOut || null,
        })),
        workedMinutes: metrics.netWorkMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        isComplete: metrics.isComplete,
    };
};

/** True when the record has an open (clocked-in, not yet out) session. */
export const hasOpenSession = (record: any, employeeShift?: string): boolean =>
    sessionsFromRecord(record, employeeShift).some((session) => !session.clockOut);

/** Kept for older call sites that inspected shift hours by name. */
export const shiftStartHour = (employeeShift: string, shiftTemplate?: any, salaryConfig?: any): number => {
    const window = resolveShiftWindow(employeeShift, shiftTemplate, salaryConfig);
    return getHours(parse(`2000-01-01 ${window.start}`, 'yyyy-MM-dd HH:mm', new Date()));
};

/** Exposed so callers can compare a clock-out against its clock-in. */
export const isClockOutAfterClockIn = (clockIn: string, clockOut: string): boolean => {
    const inMin = toMinutes(clockIn);
    const outMin = toMinutes(clockOut);
    if (inMin === null || outMin === null) return false;
    if (outMin === inMin) return true;
    return isAfter(new Date(2000, 0, 1, 0, outMin), new Date(2000, 0, 1, 0, inMin)) || outMin < inMin;
};

function shiftRelativeOffset(clockMin: number, schedStartMin: number): number {
    let diff = clockMin - schedStartMin;
    if (diff < -4 * 60) diff += 24 * 60;
    if (diff > 20 * 60) diff -= 24 * 60;
    return diff;
}

/**
 * Signed minutes from the scheduled start to a clock-in, on the shift day.
 *
 * A punch before the start is early. Only a punch that landed after midnight but
 * still inside the window (01:00 on a 20:00–05:00 shift) wraps forward and
 * counts as late; an arrival at 17:00 is 180 minutes early, never 21 hours late.
 */
function clockInOffset(
    clockMin: number,
    schedStartMin: number,
    schedEndMin: number | null,
    earlyAllowance: number
): number {
    const diff = clockMin - schedStartMin;
    if (diff >= 0) return diff;
    if (-diff <= earlyAllowance) return diff;

    if (schedEndMin !== null) {
        const span = (schedEndMin - schedStartMin + 1440) % 1440;
        const sinceStart = diff + 1440;
        if (span > 0 && sinceStart < span) return sinceStart;
    } else if (diff >= -4 * 60) {
        return diff + 1440;
    }

    return diff;
}

/**
 * Shared late-arrival and early-departure calculation across Attendance,
 * Employee Profile, and Payroll.
 *
 * Arrival inside `gracePeriodInMinutes` is on time; after it, the full minutes
 * past the scheduled start count as late. An allowed early arrival is never
 * late, and the minutes it rendered before the shift start count against an
 * early departure — so a 17:00 arrival that clocks out at 00:00 is two hours
 * short of a 20:00–05:00 shift, not five.
 */
export function computeLateAndEarlyMinutes(
    clockIn: string | null | undefined,
    clockOut: string | null | undefined,
    shiftWindow: { start: string; end: string; isNight?: boolean },
    gracePeriodInMinutes = 0,
    earlyAllowanceMinutes = 0
): { lateMinutes: number; earlyLeavingMinutes: number } {
    const schedStartMin = toMinutes(shiftWindow.start);
    const schedEndMin = toMinutes(shiftWindow.end);
    const actualInMin = toMinutes(clockIn);
    const actualOutMin = toMinutes(clockOut);
    const grace = Number(gracePeriodInMinutes || 0);
    const earlyAllowance = Math.max(0, Number(earlyAllowanceMinutes) || 0);

    let lateMinutes = 0;
    let earlyArrivalMinutes = 0;
    if (schedStartMin !== null && actualInMin !== null) {
        const inOffset = clockInOffset(actualInMin, schedStartMin, schedEndMin, earlyAllowance);
        lateMinutes = inOffset > grace ? inOffset : 0;
        if (inOffset < 0) earlyArrivalMinutes = Math.min(-inOffset, earlyAllowance);
    }

    let earlyLeavingMinutes = 0;
    if (schedStartMin !== null && schedEndMin !== null && actualOutMin !== null) {
        let schedOutOffset = schedEndMin - schedStartMin;
        if (schedOutOffset <= 0) schedOutOffset += 24 * 60;
        const outOffset = shiftRelativeOffset(actualOutMin, schedStartMin);
        earlyLeavingMinutes = Math.max(
            0,
            Math.max(0, schedOutOffset - outOffset) - earlyArrivalMinutes
        );
    }

    return { lateMinutes, earlyLeavingMinutes };
}
