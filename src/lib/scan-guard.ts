import { sessionMinutes } from './attendance-logic';

/**
 * Duplicate-scan guard for the attendance terminal.
 *
 * One presentation of a badge can reach the terminal more than once: the camera
 * decodes every frame while the code stays in view, a HID gun can repeat its
 * burst, and two inputs can fire within the same tick. The decision is kept pure
 * — no refs, no clock, no Firestore — so it can be exercised directly.
 */

/**
 * A badge re-read right after its own punch — a camera still decoding it or a
 * gun repeating its burst — is ignored for this long.
 *
 * The window belongs to the badge that just punched, not to the terminal. A
 * queue at the kiosk must never lose the next employee's scan because somebody
 * else's badge landed a moment earlier.
 */
export const SAME_BADGE_BURST_MS = 1200;
/** The same badge must leave the terminal this long before it may punch again. */
export const SAME_BADGE_COOLDOWN_MS = 2500;
/** Minimum gap after Time In before an intentional Time Out in the same HH:mm minute is allowed. */
export const MIN_CLOCK_OUT_GAP_MS = 2000;

/** What the terminal knows about earlier scans. */
export interface ScanGuardState {
    /** `Date.now()` of the last punch that was recorded; 0 when none yet. */
    lastRecordedAt: number;
    /** Employee id of the last accepted scan. */
    lastScannedId: string | null;
    /** `Date.now()` of the last accepted scan. */
    lastScanTimestamp: number;
    /** `Date.now()` of each employee's most recent recorded punch on this terminal. */
    lastPunchByEmployee?: Record<string, number>;
}

/** The shape of a stored session the minute rule needs. */
export interface ScanGuardSession {
    clockIn?: string | null;
    clockOut?: string | null;
}

export interface ScanGuardInput {
    /** Employee the scan resolved to. */
    employeeId: string;
    /** Display name, used in the operator-facing message. */
    employeeName?: string;
    /** `Date.now()` when the scan arrived. */
    now: number;
    /** The punch time being written, as `HH:mm`. */
    time: string;
    /** Sessions already stored for the employee's logical day. */
    sessions: ScanGuardSession[];
    /** Earlier scans this terminal accepted. */
    state: ScanGuardState;
    /** `settings.antiSpam`; only an explicit `false` skips the badge cooldown. */
    antiSpam?: boolean | null;
    /** Block additional Time In/Out punches once a completed session exists for the day. */
    lockCompletedDay?: boolean;
    /** Minimum minutes required after Time In before allowing Time Out (0 disables). */
    minSessionMinutes?: number;
    /** Allow Time Out in the same HH:mm minute when the minimum ms gap has passed. */
    allowSameMinuteOut?: boolean;
}

export type ScanGuardRejection =
    | 'repeat-burst'
    | 'same-badge-cooldown'
    | 'same-minute'
    | 'already-complete'
    | 'min-session-guard';

export interface ScanGuardBlocked {
    allowed: false;
    reason: ScanGuardRejection;
    /** Trace detail for the scanner log. */
    detail: string;
    /** Set when the operator should be told why nothing was recorded. */
    toast?: { title: string; description: string };
    /** Existing recorded Time In (`HH:mm`), when available. */
    clockIn?: string;
    /** Existing recorded Time Out (`HH:mm`), when available. */
    clockOut?: string;
    /** Minutes remaining before Time Out is permitted. */
    remainingMinutes?: number;
    /** Optional voice announcement for policy-blocked scans. */
    voiceMessage?: string;
}

export type ScanGuardDecision = { allowed: true } | ScanGuardBlocked;

/**
 * Reads the stored `antiSpam` switch defensively.
 *
 * Duplicate protection is the default: a legacy or partial settings document
 * (missing key, `null`, or a non-boolean left by an older build) keeps the
 * cooldown on, and only an explicit `false` turns it off.
 */
export function resolveAntiSpamSetting(value: unknown): boolean {
    return value !== false;
}

/**
 * Decides whether a scan may write a punch.
 *
 * Order matters: a repeat of the badge that just punched first, then any badge
 * inside its own cooldown, then completed-day lock, then same-minute, then early
 * time-out guard.
 */
export function evaluateScanGuard(input: ScanGuardInput): ScanGuardDecision {
    const {
        employeeId,
        employeeName,
        now,
        time,
        sessions,
        state,
        antiSpam,
        lockCompletedDay = true,
        minSessionMinutes = 0,
        allowSameMinuteOut = false,
    } = input;

    const antiSpamEnabled = resolveAntiSpamSetting(antiSpam);

    // Only the badge that just punched is held back: another employee's badge
    // is a different punch and is never dropped by somebody else's scan.
    if (state.lastScannedId === employeeId && now - state.lastRecordedAt < SAME_BADGE_BURST_MS) {
        return {
            allowed: false,
            reason: 'repeat-burst',
            detail: 'Same badge re-read right after its punch',
        };
    }

    if (antiSpamEnabled && state.lastScannedId === employeeId && now - state.lastScanTimestamp < SAME_BADGE_COOLDOWN_MS) {
        const subject = employeeName ? `${employeeName}'s badge` : 'This badge';
        return {
            allowed: false,
            reason: 'same-badge-cooldown',
            detail: 'Same badge inside the cooldown',
            toast: {
                title: 'Already scanned',
                description: `${subject} was just recorded. Please wait a moment before scanning again.`,
            },
        };
    }

    const openSession = sessions.find((session) => !session.clockOut) || null;
    const hasCompletedSession = sessions.some((session) => Boolean(session.clockIn && session.clockOut));

    if (lockCompletedDay && !openSession && hasCompletedSession) {
        const firstClockIn = sessions.find((session) => session.clockIn)?.clockIn || undefined;
        const lastClockOut = [...sessions].reverse().find((session) => session.clockOut)?.clockOut || undefined;
        const subject = employeeName || 'This employee';
        return {
            allowed: false,
            reason: 'already-complete',
            detail: `Daily attendance already completed (${firstClockIn || '—'} - ${lastClockOut || '—'})`,
            clockIn: firstClockIn,
            clockOut: lastClockOut,
            toast: {
                title: 'Attendance Already Completed',
                description: `${subject} already recorded Time In (${firstClockIn || '—'}) and Time Out (${lastClockOut || '—'}) for today.`,
            },
            voiceMessage: `${employeeName || 'Employee'}, your time in and time out for today are already complete.`,
        };
    }

    const newestSession = sessions[sessions.length - 1];
    const collidingClockIn = openSession ? openSession.clockIn : newestSession?.clockIn;

    if (collidingClockIn === time && !(openSession && allowSameMinuteOut)) {
        return {
            allowed: false,
            reason: 'same-minute',
            detail: 'Same-minute punch ignored',
        };
    }

    if (openSession?.clockIn && minSessionMinutes > 0) {
        const elapsed = sessionMinutes({ clockIn: openSession.clockIn, clockOut: time });
        if (elapsed < minSessionMinutes) {
            const remaining = Math.max(1, minSessionMinutes - elapsed);
            const subject = employeeName || 'This employee';
            return {
                allowed: false,
                reason: 'min-session-guard',
                detail: `Early time-out blocked (${elapsed}m < ${minSessionMinutes}m minimum after ${openSession.clockIn})`,
                clockIn: openSession.clockIn,
                remainingMinutes: remaining,
                toast: {
                    title: 'Too Soon to Time Out',
                    description: `${subject} timed in at ${openSession.clockIn}. Please wait ${remaining} more minute${remaining === 1 ? '' : 's'} before timing out.`,
                },
                voiceMessage: `${employeeName || 'Employee'}, you already timed in at ${openSession.clockIn}. Please wait ${remaining} more minute${remaining === 1 ? '' : 's'} before timing out.`,
            };
        }
    }

    return { allowed: true };
}
