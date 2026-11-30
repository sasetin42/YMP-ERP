import { format } from 'date-fns';
import { employeeShiftWindow, sessionsFromRecord, validateShiftTime } from './attendance-logic';
import { decidePunch, type PunchContext, type PunchResult } from './attendance-punch';
import type { PunchStamp, PunchWriteResult } from './attendance-write';
import { describeClockSkew, isClockSkewed } from './clock-skew';
import { parseDailyCheckInPass } from './daily-checkin-code';
import { findEmployeeByQrCode } from './employee-qr';
import { evaluateScanGuard, MIN_CLOCK_OUT_GAP_MS, type ScanGuardState } from './scan-guard';
import type { QueuedAttendanceScan } from './offline/attendance-queue';
import type { ScanTraceEntry } from './scanner-trace';
import { resolveShiftDay } from './time-utils';

/**
 * The attendance scan pipeline: resolve the badge, run the duplicate guard,
 * take the punch, and publish the feed entry.
 *
 * It lives here rather than inside the page so the rules that keep a single
 * presentation from becoming two punches are covered by tests that drive the
 * real orchestration. Everything with a side effect — Firestore, audio, speech,
 * toasts, history — arrives through {@link ScanPipelineDeps}, so a test can
 * assert exactly what a scan did.
 */

export interface ScanEmployee {
    id: string;
    name: string;
    empNo?: string;
    position?: string;
    designation?: string;
    shift?: string;
    schedule?: string;
    profilePicture?: string;
}

/** One row of the terminal's live feed. */
export interface ScanFeedEntry {
    success: boolean;
    name: string;
    designation: string;
    shift: string;
    message: string;
    time: string;
    date: string;
    employeeId: string;
    empNo?: string;
    profilePicture?: string;
    type?: 'in' | 'out';
    isLate?: boolean;
    policyReason?: 'already-complete' | 'min-session-guard';
    recordedTimeIn?: string;
    recordedTimeOut?: string;
}

export interface ScanToastOptions {
    title: string;
    description?: string;
    variant?: 'default' | 'destructive';
}

export type ScanTraceInput = Omit<ScanTraceEntry, 'id' | 'at'> & {
    employeeId?: string | null;
};

export type ScanAudio = 'success' | 'error' | 'warning';

/** What the queue needs to replay a scan taken without a network. */
export type QueuedScanInput = Omit<QueuedAttendanceScan, 'id' | 'timestamp'>;

export interface ScanPipelineDeps {
    employees: ScanEmployee[];
    attendanceRecords: Record<string, Record<string, any>>;
    /**
     * `settings.antiSpam`; only an explicit `false` skips the badge cooldown.
     * A missing or malformed stored value leaves duplicate protection on.
     */
    antiSpam: boolean | null;
    /** `settings.restrictTime`; when off the shift window never blocks a scan. */
    restrictTime: boolean;
    /** Block extra Time In/Out punches once a completed session exists for the day. */
    lockCompletedDay?: boolean;
    /** Minimum minutes after Time In before Time Out is permitted (defaults to 0 / instant). */
    minSessionMinutes?: number;
    /** Optional instant optimistic UI callback invoked synchronously before Firestore writes complete. */
    onInstantPreview?: (scan: ScanFeedEntry, voiceMessage: string) => void;
    /** Optional rollback callback if the optimistic preview was rejected by the transaction. */
    onRevertPreview?: (employeeId: string, dateKey: string) => void;
    shiftTemplates?: any[] | null;
    salaryConfig?: any;
    /** Injected clock, so tests can place a scan at an exact minute. */
    now: Date;
    isOnline: boolean;
    terminalId: string;
    /** The LogicOwl self-test payload; it routes but never writes. */
    selfTestCode: string;
    /** Per-terminal duplicate memory, mutated as scans are accepted. */
    guard: ScanGuardState;

    writePunch: (
        dateKey: string,
        punch: PunchContext,
        stamp: PunchStamp
    ) => Promise<PunchWriteResult>;
    queueScan: (scan: QueuedScanInput) => void;
    /** A scan joined the offline queue; the terminal refreshes its badge. */
    onQueued: () => void;
    reportWriteFailure: (dateKey: string, payload: Record<string, any>) => void;

    trace: (entry: ScanTraceInput) => void;
    toast: (options: ScanToastOptions) => void;
    playAudio: (kind: ScanAudio) => void;
    speak: (message: string) => void;
    showResult: (scan: ScanFeedEntry) => void;
    pushHistory: (scan: ScanFeedEntry) => void;
}

export async function runScanPipeline(
    scannedText: string,
    options: { employeeId?: string } | undefined,
    deps: ScanPipelineDeps
): Promise<void> {
    const { now } = deps;
    const nowTime = now.getTime();
    const cleanedData = scannedText.trim();

    // Terminal self-test: the LogicOwl card replays a badge burst through the
    // real keystroke listener. Confirm routing without writing attendance.
    if (cleanedData === deps.selfTestCode) {
        deps.playAudio('success');
        deps.showResult({
            success: true,
            name: 'LogicOwl Self-Test',
            designation: 'Simulated badge',
            shift: 'Terminal check',
            message: 'Barcode captured and routed — no attendance written.',
            time: format(now, 'HH:mm:ss'),
            date: format(now, 'yyyy-MM-dd'),
            employeeId: 'logicowl-self-test',
            type: 'in',
        });
        deps.toast({
            title: 'LogicOwl self-test passed',
            description:
                'The terminal captured a simulated badge burst and routed it to attendance. No record was written.',
        });
        return;
    }

    // A daily check-in pass is a site-level code, not an employee badge: it only
    // becomes attendance once the panel names the employee it belongs to.
    const dailyPass = parseDailyCheckInPass(cleanedData);
    let employee: ScanEmployee | null;

    if (dailyPass) {
        employee = options?.employeeId
            ? deps.employees.find((candidate) => candidate.id === options.employeeId) || null
            : null;

        if (!employee) {
            deps.trace({
                raw: cleanedData,
                outcome: 'unknown',
                detail: 'Daily pass scanned without a selected employee',
            });
            deps.playAudio('warning');
            deps.toast({
                variant: 'destructive',
                title: 'Select an employee',
                description:
                    'That is a daily check-in pass. Choose the employee it belongs to on the Daily code tab.',
            });
            return;
        }

        const passDayKey = resolveShiftDay(
            now,
            employee.shift || employee.schedule || '',
            employeeShiftWindow(employee, deps.shiftTemplates ?? undefined, deps.salaryConfig),
            deps.salaryConfig?.gracePeriodInMinutes
        );
        if (dailyPass.date !== passDayKey) {
            deps.trace({
                raw: cleanedData,
                employeeName: employee.name,
                employeeId: employee.id,
                outcome: 'error',
                detail: `Pass is for ${dailyPass.date}`,
            });
            deps.playAudio('error');
            deps.toast({
                variant: 'destructive',
                title: 'Daily pass date mismatch',
                description: `This pass is valid for ${dailyPass.date}, but ${employee.name}'s attendance day is ${passDayKey}.`,
            });
            return;
        }
    } else {
        // Shared tolerant resolver: raw employee number, employee ID, JSON and
        // URL badge payloads, ignoring case and separators.
        employee = findEmployeeByQrCode(deps.employees, cleanedData);
    }

    if (!employee) {
        deps.trace({ raw: cleanedData, outcome: 'unknown', detail: 'No employee matches this badge' });
        const unknownEntry: ScanFeedEntry = {
            success: false,
            name: 'Unknown Employee',
            designation: 'N/A',
            shift: 'N/A',
            message: 'Employee not found.',
            time: format(now, 'HH:mm:ss'),
            date: format(now, 'yyyy-MM-dd'),
            employeeId: 'unknown',
            type: 'in',
        };
        deps.pushHistory(unknownEntry);
        deps.showResult({
            ...unknownEntry,
            name: 'Unknown Badge',
            designation: cleanedData.slice(0, 24),
            shift: 'Not Recognized',
            message: 'Employee not found. Please scan again.',
        });
        deps.playAudio('error');
        deps.speak('Employee not found. Please use a valid QR code.');
        return;
    }

    // Determine Shift FIRST to calculate correct Date Key
    const empShift = employee.shift || employee.schedule || '';
    // The employee's own window decides the shift day, so a custom overnight
    // schedule (or a template that crosses midnight under any name) keeps its
    // 05:00 clock-out on the date the shift started instead of opening a new day.
    const shiftWindow = employeeShiftWindow(
        employee,
        deps.shiftTemplates ?? undefined,
        deps.salaryConfig
    );
    const dateKey = resolveShiftDay(
        now,
        empShift,
        shiftWindow,
        deps.salaryConfig?.gracePeriodInMinutes
    );
    const time = format(now, 'HH:mm');

    const currentDayRecord = deps.attendanceRecords[dateKey] || {};
    const currentEmployeeAttendance = currentDayRecord[employee.id] || {};
    const existingSessions = sessionsFromRecord(
        currentEmployeeAttendance,
        empShift,
        deps.salaryConfig
    );

    const alreadyClockedIn = existingSessions.some((session) => !session.clockOut);
    const lastEmpPunchAt =
        deps.guard.lastPunchByEmployee?.[employee.id] ??
        (currentEmployeeAttendance?.lastPunch?.deviceTime
            ? Date.parse(currentEmployeeAttendance.lastPunch.deviceTime)
            : NaN);
    const allowSameMinuteOut =
        alreadyClockedIn &&
        Number.isFinite(lastEmpPunchAt) &&
        nowTime - lastEmpPunchAt >= MIN_CLOCK_OUT_GAP_MS;

    const lockCompletedDay = deps.lockCompletedDay ?? true;
    const minSessionMinutes = deps.minSessionMinutes ?? 0;

    // ── One badge, one punch ──────────────────────────────────────────────
    // The camera keeps decoding a badge in front of it and a gun can repeat its
    // burst. The rules live in scan-guard.ts; this only reports the decision.
    const guard = evaluateScanGuard({
        employeeId: employee.id,
        employeeName: employee.name,
        now: nowTime,
        time,
        sessions: existingSessions,
        antiSpam: deps.antiSpam,
        lockCompletedDay,
        minSessionMinutes,
        allowSameMinuteOut,
        state: deps.guard,
    });

    if (!guard.allowed) {
        if (guard.reason === 'already-complete' || guard.reason === 'min-session-guard') {
            // Arm the burst/cooldown memory so holding the badge in front of the
            // camera does not replay the modal and speech on every frame.
            deps.guard.lastScannedId = employee.id;
            deps.guard.lastScanTimestamp = nowTime;
            deps.guard.lastRecordedAt = nowTime;

            deps.trace({
                raw: cleanedData,
                employeeName: employee.name,
                employeeId: employee.id,
                outcome: guard.reason === 'already-complete' ? 'already-complete' : 'duplicate',
                detail: guard.detail,
            });

            const blockedEntry: ScanFeedEntry = {
                success: false,
                name: employee.name,
                designation: employee.position || employee.designation || 'Staff',
                shift: empShift || 'Regular Shift',
                message:
                    guard.reason === 'already-complete'
                        ? `Completed today (${guard.clockIn || '—'} – ${guard.clockOut || '—'})`
                        : `Timed in at ${guard.clockIn || '—'} • Wait ${guard.remainingMinutes ?? 1}m to Time Out`,
                time: format(now, 'HH:mm:ss'),
                date: dateKey,
                employeeId: employee.id,
                empNo: employee.empNo || '',
                profilePicture: employee.profilePicture,
                policyReason: guard.reason,
                recordedTimeIn: guard.clockIn,
                recordedTimeOut: guard.clockOut,
            };
            deps.pushHistory(blockedEntry);
            deps.showResult(blockedEntry);

            if (guard.toast) {
                deps.toast({ variant: 'destructive', ...guard.toast });
            }
            deps.playAudio('warning');
            if (guard.voiceMessage) {
                deps.speak(guard.voiceMessage);
            }
            return;
        }

        deps.trace({
            raw: cleanedData,
            employeeName: employee.name,
            employeeId: employee.id,
            outcome: 'duplicate',
            detail: guard.detail,
        });
        if (guard.toast) {
            deps.toast({ variant: 'destructive', ...guard.toast });
            deps.playAudio('warning');
        }
        return;
    }

    // Get current attendance status to check for existing clock-in
    // A scan that closes an open session is a clock-out, which the window never
    // blocks — otherwise strict hours could strand somebody mid-shift.
    const shiftTemplate = (deps.shiftTemplates || []).find(
        (template: any) => template.name === empShift
    );
    // `restrictTime` is the only setting that lets the clock refuse a clock-in.
    const shiftValidation = deps.restrictTime
        ? validateShiftTime(empShift, now, alreadyClockedIn, shiftTemplate, deps.salaryConfig)
        : { isValid: true, message: '' };

    if (!shiftValidation.isValid) {
        deps.trace({
            raw: cleanedData,
            employeeName: employee.name,
            employeeId: employee.id,
            outcome: 'shift-blocked',
            detail: shiftValidation.message,
        });
        deps.pushHistory({
            success: false,
            name: employee.name,
            designation: employee.position || employee.designation || 'Staff',
            shift: empShift,
            message: shiftValidation.message,
            time: format(now, 'HH:mm:ss'),
            date: format(now, 'yyyy-MM-dd'),
            employeeId: employee.id,
            empNo: employee.empNo || '',
            profilePicture: employee.profilePicture,
            type: 'in',
        });
        deps.playAudio('error');
        deps.speak(`${employee.name}, ${shiftValidation.message}`);
        deps.toast({
            variant: 'destructive',
            title: 'Invalid Shift Time',
            description: shiftValidation.message,
        });
        return;
    }

    // Determine the shift from the profile, then from the window itself so a
    // custom overnight schedule is recorded as a night shift under any name.
    const normalizedShift = empShift.toLowerCase();
    const shiftKey = normalizedShift.includes('night')
        ? 'nightShift'
        : normalizedShift.includes('day')
            ? 'dayShift'
            : shiftWindow.isNight
                ? 'nightShift'
                : null;

    if (!shiftKey) {
        deps.trace({
            raw: cleanedData,
            employeeName: employee.name,
            employeeId: employee.id,
            outcome: 'error',
            detail: 'Shift is not configured as Day or Night',
        });
        deps.toast({
            variant: 'destructive',
            title: 'Invalid Shift Configuration',
            description: 'Employee shift is not properly configured.',
        });
        return;
    }

    const shiftDisplayName = shiftKey === 'nightShift' ? 'Night' : 'Day';

    // The punch itself is decided by decidePunch(), which the write runs again on
    // the stored entry so a concurrent punch is respected.
    const punch: PunchContext = {
        employeeId: employee.id,
        employee,
        time,
        empShift,
        shiftKey,
        shiftDisplayName,
        shiftTemplates: deps.shiftTemplates ?? undefined,
        salaryConfig: deps.salaryConfig,
        lockCompletedDay,
        minSessionMinutes,
        allowSameMinuteOut,
    };

    // The punch is decided: arm the guard before the write so neither the camera
    // nor a second input can duplicate it while it lands. Arming here — not when
    // the badge matched — keeps a scan the clock refused (shift window,
    // unconfigured shift) from locking that badge out of an immediate retry.
    deps.guard.lastScannedId = employee.id;
    deps.guard.lastScanTimestamp = nowTime;
    deps.guard.lastRecordedAt = nowTime;
    deps.guard.lastPunchByEmployee = {
        ...(deps.guard.lastPunchByEmployee || {}),
        [employee.id]: nowTime,
    };

    const offline = !deps.isOnline;
    // One id for this scan, shared by the live write and any offline replay of
    // it: if the write commits but its acknowledgement is lost, the replay
    // transaction finds the id and skips the punch instead of counting it again.
    const punchId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `punch-${nowTime}-${Math.random().toString(36).slice(2, 10)}`;
    let instantPreviewSent = false;
    const formattedClockTime = format(now, 'HH:mm:ss');

    if (!offline && deps.onInstantPreview) {
        const preview = decidePunch(deps.attendanceRecords[dateKey]?.[employee.id] || undefined, punch);
        if (preview.recorded) {
            instantPreviewSent = true;
            deps.onInstantPreview(
                {
                    success: true,
                    name: employee.name,
                    designation: employee.position || employee.designation || 'Staff',
                    shift: `${shiftDisplayName} Shift`,
                    message: preview.newStatus,
                    time: formattedClockTime,
                    date: dateKey,
                    profilePicture: employee.profilePicture,
                    employeeId: employee.id,
                    empNo: employee.empNo || '',
                    type: preview.scanType,
                    isLate: false,
                },
                preview.voiceMessage
            );
        }
    }

    let outcome: PunchResult;
    let skewMs: number | null = null;
    let wroteToCloud = false;

    try {
        if (offline) {
            outcome = decidePunch(deps.attendanceRecords[dateKey]?.[employee.id] || undefined, punch);
        } else {
            const written = await deps.writePunch(dateKey, punch, {
                deviceTime: now.toISOString(),
                terminalId: deps.terminalId,
                punchId,
            });
            outcome = written.punch;
            skewMs = written.skewMs;
            wroteToCloud = true;
        }
    } catch {
        // Cloud write failed: decide from the local snapshot so the operator
        // still gets feedback, and queue the punch for the replay.
        const local = decidePunch(deps.attendanceRecords[dateKey]?.[employee.id] || undefined, punch);
        deps.trace({
            raw: cleanedData,
            employeeName: employee.name,
            employeeId: employee.id,
            outcome: 'queued',
            detail: 'Cloud write failed — queued for sync',
        });
        deps.reportWriteFailure(
            dateKey,
            local.recorded ? { id: dateKey, [employee.id]: local.entry } : {}
        );
        outcome = local;
    }

    if (!outcome.recorded) {
        if (instantPreviewSent) {
            deps.onRevertPreview?.(employee.id, dateKey);
        }
        if (outcome.reason === 'already-complete') {
            const detail = `Daily attendance already completed (${outcome.clockIn || '—'} - ${outcome.clockOut || '—'})`;
            deps.trace({
                raw: cleanedData,
                employeeName: employee.name,
                employeeId: employee.id,
                outcome: 'already-complete',
                detail,
            });
            const blockedEntry: ScanFeedEntry = {
                success: false,
                name: employee.name,
                designation: employee.position || employee.designation || 'Staff',
                shift: empShift || 'Regular Shift',
                message: `Completed today (${outcome.clockIn || '—'} – ${outcome.clockOut || '—'})`,
                time: format(now, 'HH:mm:ss'),
                date: dateKey,
                employeeId: employee.id,
                empNo: employee.empNo || '',
                profilePicture: employee.profilePicture,
                policyReason: 'already-complete',
                recordedTimeIn: outcome.clockIn,
                recordedTimeOut: outcome.clockOut,
            };
            deps.pushHistory(blockedEntry);
            deps.showResult(blockedEntry);
            deps.toast({
                variant: 'destructive',
                title: 'Attendance Already Completed',
                description: `${employee.name} already recorded Time In (${outcome.clockIn || '—'}) and Time Out (${outcome.clockOut || '—'}) for today.`,
            });
            deps.playAudio('warning');
            deps.speak(`${employee.name}, your time in and time out for today are already complete.`);
            return;
        }

        if (outcome.reason === 'min-session-guard') {
            const detail = `Early time-out blocked (${outcome.remainingMinutes}m remaining after ${outcome.clockIn})`;
            deps.trace({
                raw: cleanedData,
                employeeName: employee.name,
                employeeId: employee.id,
                outcome: 'duplicate',
                detail,
            });
            const blockedEntry: ScanFeedEntry = {
                success: false,
                name: employee.name,
                designation: employee.position || employee.designation || 'Staff',
                shift: empShift || 'Regular Shift',
                message: `Timed in at ${outcome.clockIn} • Wait ${outcome.remainingMinutes}m to Time Out`,
                time: format(now, 'HH:mm:ss'),
                date: dateKey,
                employeeId: employee.id,
                empNo: employee.empNo || '',
                profilePicture: employee.profilePicture,
                policyReason: 'min-session-guard',
                recordedTimeIn: outcome.clockIn,
            };
            deps.pushHistory(blockedEntry);
            deps.showResult(blockedEntry);
            deps.toast({
                variant: 'destructive',
                title: 'Too Soon to Time Out',
                description: `${employee.name} timed in at ${outcome.clockIn}. Please wait ${outcome.remainingMinutes} more minute${outcome.remainingMinutes === 1 ? '' : 's'} before timing out.`,
            });
            deps.playAudio('warning');
            deps.speak(`${employee.name}, you already timed in at ${outcome.clockIn}. Please wait ${outcome.remainingMinutes} more minute${outcome.remainingMinutes === 1 ? '' : 's'} before timing out.`);
            return;
        }

        deps.trace({
            raw: cleanedData,
            employeeName: employee.name,
            employeeId: employee.id,
            outcome: 'duplicate',
            detail: 'Same-minute punch ignored',
        });
        // The transaction can reject a punch the terminal expected to record:
        // the badge was already punched in this minute, or another terminal
        // wrote that punch first. Give it the guard's duplicate feedback so the
        // operator sees why nothing was recorded instead of a silent no-op.
        deps.toast({
            variant: 'destructive',
            title: 'Already recorded this minute',
            description: `${employee.name} already has a punch at ${time}. Wait a minute before scanning again — nothing new was recorded.`,
        });
        deps.playAudio('warning');
        return;
    }

    const { scanType, newStatus, voiceMessage } = outcome;

    // The punch is kept, but a drifted terminal is never silent about it.
    if (skewMs !== null && isClockSkewed(skewMs)) {
        const drift = describeClockSkew(skewMs);
        deps.trace({
            raw: cleanedData,
            employeeName: employee.name,
            employeeId: employee.id,
            outcome: 'error',
            detail: `Terminal clock is ${drift}`,
        });
        deps.toast({
            variant: 'destructive',
            title: 'Terminal clock is off',
            description: `This punch was recorded, but the terminal is ${drift}. Fix the clock so attendance and overtime stay accurate.`,
        });
    }

    if (!wroteToCloud) {
        deps.queueScan({
            dateKey,
            employeeId: employee.id,
            employeeName: employee.name,
            empNo: employee.empNo,
            shiftKey,
            time,
            type: scanType,
            status: newStatus,
            punchId,
            deviceTime: now.toISOString(),
            terminalId: deps.terminalId,
            // Trimmed to what the replay transaction needs: the full employee
            // record (pictures, history) would bloat localStorage.
            punch: {
                ...punch,
                employee: {
                    id: employee.id,
                    name: employee.name,
                    shift: employee.shift,
                    schedule: employee.schedule,
                    shiftStartTime: (employee as any).shiftStartTime,
                    shiftEndTime: (employee as any).shiftEndTime,
                } as PunchContext['employee'],
            },
        });
        deps.onQueued();
        deps.toast(
            offline
                ? {
                    title: 'Saved offline',
                    description: `${employee.name} — attendance queued and will sync when the connection returns.`,
                }
                : {
                    title: 'Queued for sync',
                    description: `${employee.name} — the cloud write failed, so this punch is queued.`,
                }
        );
    }

    const scanData: ScanFeedEntry = {
        success: true,
        name: employee.name,
        designation: employee.position || employee.designation || 'Staff',
        shift: `${shiftDisplayName} Shift`,
        message: newStatus,
        time: format(now, 'HH:mm:ss'),
        date: dateKey,
        profilePicture: employee.profilePicture,
        employeeId: employee.id,
        empNo: employee.empNo || '',
        type: scanType,
        // Flexible 8-hour policy: lateness is never charged.
        isLate: false,
    };

    deps.trace({
        raw: cleanedData,
        employeeName: employee.name,
        employeeId: employee.id,
        outcome: wroteToCloud ? 'recorded' : 'queued',
        detail: newStatus,
    });
    if (!instantPreviewSent) {
        deps.pushHistory(scanData);
        deps.showResult(scanData);
        deps.playAudio('success');
        deps.speak(voiceMessage);
    }
}
