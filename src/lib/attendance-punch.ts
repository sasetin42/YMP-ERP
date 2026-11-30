import {
    calculateSessionsMetrics,
    employeeShiftWindow,
    formatMinutes,
    sessionMinutes,
    sessionsFromRecord,
    sortSessions,
} from './attendance-logic';

type ShiftWindowEmployee = Parameters<typeof employeeShiftWindow>[0];
type ShiftTemplates = Parameters<typeof employeeShiftWindow>[1];
type SalaryConfig = Parameters<typeof employeeShiftWindow>[2];

export interface PunchContext {
    employeeId: string;
    /** The employee record the shift window and legacy slots come from. */
    employee: ShiftWindowEmployee;
    /** Punch time, `HH:mm`. */
    time: string;
    /** The employee's configured shift name. */
    empShift: string;
    shiftKey: 'dayShift' | 'nightShift';
    /** `Day` or `Night`, for the operator-facing wording. */
    shiftDisplayName: string;
    shiftTemplates?: ShiftTemplates;
    salaryConfig?: SalaryConfig;
    /** Block new Time In/Out punches once a completed session exists for the day. */
    lockCompletedDay?: boolean;
    /** Minimum minutes required after Time In before allowing Time Out (0 disables). */
    minSessionMinutes?: number;
    /** Allow closing an open session in the same HH:mm minute after the burst gap. */
    allowSameMinuteOut?: boolean;
}

export type PunchResult =
    | { recorded: false; reason: 'same-minute' }
    | { recorded: false; reason: 'already-complete'; clockIn?: string; clockOut?: string }
    | { recorded: false; reason: 'min-session-guard'; clockIn: string; remainingMinutes: number }
    | {
          recorded: true;
          /** The employee's complete entry for the day, ready to write. */
          entry: Record<string, any>;
          scanType: 'in' | 'out';
          newStatus: string;
          voiceMessage: string;
      };

/**
 * Decides what one scan does to one employee's day.
 *
 * Pure on purpose: the attendance terminal runs it inside a Firestore
 * transaction, so a retry re-reads the day and decides again from whatever the
 * other terminal just wrote. Given the same entry and context it always
 * produces the same result, which is what makes the retry safe.
 */
export function decidePunch(entry: Record<string, any> | undefined, context: PunchContext): PunchResult {
    const {
        time,
        empShift,
        shiftKey,
        shiftDisplayName,
        employee,
        shiftTemplates,
        salaryConfig,
        lockCompletedDay = true,
        minSessionMinutes = 0,
        allowSameMinuteOut = false,
    } = context;
    const current = entry || {};

    const sessions = [...sessionsFromRecord(current, empShift, salaryConfig)];
    const openSession = sessions.find((session) => !session.clockOut) || null;
    const hasCompletedSession = sessions.some((session) => Boolean(session.clockIn && session.clockOut));

    if (!openSession && lockCompletedDay && hasCompletedSession) {
        return {
            recorded: false,
            reason: 'already-complete',
            clockIn: sessions[0]?.clockIn || undefined,
            clockOut: [...sessions].reverse().find((session) => session.clockOut)?.clockOut || undefined,
        };
    }

    const newestSession = sessions[sessions.length - 1];

    // Times are stored to the minute, so a punch equal to the clock-in it would
    // close (or to the newest clock-in) is the same presentation unless a real
    // clock-out gap has elapsed.
    const collidingClockIn = openSession ? openSession.clockIn : newestSession?.clockIn;
    if (collidingClockIn === time && !(openSession && allowSameMinuteOut)) {
        return { recorded: false, reason: 'same-minute' };
    }

    let scanType: 'in' | 'out';
    let newStatus: string;
    let voiceMessage: string;

    if (openSession) {
        if (minSessionMinutes > 0 && openSession.clockIn) {
            const elapsed = sessionMinutes({ clockIn: openSession.clockIn, clockOut: time });
            if (elapsed < minSessionMinutes) {
                return {
                    recorded: false,
                    reason: 'min-session-guard',
                    clockIn: openSession.clockIn,
                    remainingMinutes: Math.max(1, minSessionMinutes - elapsed),
                };
            }
        }
        // Clock out. A night shift ending after midnight is just a smaller clock
        // face; sessionMinutes() handles the day rollover.
        openSession.clockOut = time;
        scanType = 'out';
        const renderedToday = formatMinutes(
            sessions.reduce((total, session) => total + sessionMinutes(session), 0)
        );
        newStatus = `Clocked Out (${shiftDisplayName} Shift)`;
        voiceMessage = `${employee.name} clocked out from ${shiftDisplayName.toLowerCase()} shift. Rendered today: ${renderedToday}.`;
    } else {
        // A finished day is never a dead end: the next scan opens a new session,
        // which is how extra hours become overtime.
        const shiftWindow = employeeShiftWindow(employee, shiftTemplates, salaryConfig);
        sessions.push({ clockIn: time, clockOut: null });
        scanType = 'in';
        newStatus = `Clocked In (${shiftDisplayName} Shift)`;
        voiceMessage = `${employee.name} clocked in for ${shiftDisplayName.toLowerCase()} shift (${shiftWindow.start}-${shiftWindow.end}).`;
    }

    const orderedSessions = sortSessions(sessions, empShift, salaryConfig);
    const metrics = calculateSessionsMetrics(orderedSessions, salaryConfig, empShift);
    const firstClockIn = orderedSessions[0]?.clockIn;
    const lastClockOut = [...orderedSessions].reverse().find((session) => session.clockOut)?.clockOut;

    return {
        recorded: true,
        scanType,
        newStatus,
        voiceMessage,
        entry: {
            ...current,
            sessions: orderedSessions.map((session) => ({
                clockIn: session.clockIn,
                clockOut: session.clockOut || null,
            })),
            // Legacy shift slots stay in sync so older screens keep showing this person.
            [shiftKey]: {
                clockIn: firstClockIn,
                clockOut: lastClockOut || undefined,
            },
            clockIn: firstClockIn,
            clockOut: lastClockOut || undefined,
            status: 'Present',
            workedMinutes: metrics.netWorkMinutes,
            overtimeMinutes: metrics.overtimeMinutes,
            isComplete: metrics.isComplete,
        },
    };
}
