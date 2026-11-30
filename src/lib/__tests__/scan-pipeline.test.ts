import { describe, expect, it, vi } from 'vitest';
import type { PunchResult } from '../attendance-punch';
import {
    runScanPipeline,
    type QueuedScanInput,
    type ScanEmployee,
    type ScanFeedEntry,
    type ScanPipelineDeps,
    type ScanToastOptions,
    type ScanTraceInput,
} from '../scan-pipeline';

const T0 = new Date('2026-11-13T08:00:00').getTime();

const ANA: ScanEmployee = {
    id: 'emp-1',
    name: 'Ana Cruz',
    empNo: 'EMP-001',
    shift: 'Day Shift',
    position: 'Staff',
};

const PUNCHED_IN: PunchResult = {
    recorded: true,
    scanType: 'in',
    newStatus: 'Clocked In (Day Shift)',
    voiceMessage: 'Ana Cruz clocked in for day shift.',
    entry: { clockIn: '08:00', sessions: [{ clockIn: '08:00', clockOut: null }] },
};

function makeDeps(overrides: Partial<ScanPipelineDeps> = {}) {
    const traces: ScanTraceInput[] = [];
    const history: ScanFeedEntry[] = [];
    const queued: QueuedScanInput[] = [];
    const toasts: ScanToastOptions[] = [];

    const deps: ScanPipelineDeps = {
        employees: [ANA],
        attendanceRecords: {},
        antiSpam: true,
        restrictTime: false,
        shiftTemplates: [],
        salaryConfig: undefined,
        now: new Date(T0),
        isOnline: true,
        terminalId: 'terminal-a',
        selfTestCode: 'LOGICOWL-SELFTEST',
        guard: { lastRecordedAt: 0, lastScannedId: null, lastScanTimestamp: 0 },
        writePunch: vi.fn(async () => ({ punch: PUNCHED_IN, skewMs: 150 })),
        queueScan: vi.fn((scan: QueuedScanInput) => {
            queued.push(scan);
        }),
        onQueued: vi.fn(),
        reportWriteFailure: vi.fn(),
        trace: (entry) => traces.push(entry),
        toast: (options) => toasts.push(options),
        playAudio: vi.fn(),
        speak: vi.fn(),
        showResult: vi.fn(),
        pushHistory: (scan) => history.push(scan),
        ...overrides,
    };

    return { deps, traces, history, queued, toasts };
}

describe('runScanPipeline', () => {
    it('writes one punch and publishes one feed entry for a badge', async () => {
        const { deps, traces, history } = makeDeps();

        await runScanPipeline('emp-1', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        const [dateKey, punch, stamp] = vi.mocked(deps.writePunch).mock.calls[0];
        expect(dateKey).toBe('2026-11-13');
        expect(punch).toMatchObject({
            employeeId: 'emp-1',
            time: '08:00',
            empShift: 'Day Shift',
            shiftKey: 'dayShift',
        });
        expect(stamp).toMatchObject({ terminalId: 'terminal-a' });
        expect(stamp.deviceTime).toBe(new Date(T0).toISOString());

        // Exactly one row in the live feed, recorded once in the trace.
        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({
            name: 'Ana Cruz',
            employeeId: 'emp-1',
            message: 'Clocked In (Day Shift)',
            type: 'in',
        });
        expect(traces.filter((entry) => entry.outcome === 'recorded')).toHaveLength(1);
    });

    it('refuses the second scan of the same badge without touching Firestore', async () => {
        const { deps, traces, history } = makeDeps();

        await runScanPipeline('emp-1', undefined, deps);
        const writesAfterFirst = vi.mocked(deps.writePunch).mock.calls.length;

        await runScanPipeline('emp-1', undefined, deps);

        expect(writesAfterFirst).toBe(1);
        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        expect(history).toHaveLength(1);
        expect(traces.at(-1)).toMatchObject({ outcome: 'duplicate' });
    });

    it('lets a different badge through immediately after another punch', async () => {
        const ben: ScanEmployee = { id: 'emp-2', name: 'Ben Reyes', shift: 'Day Shift' };
        const { deps } = makeDeps({ employees: [ANA, ben] });

        await runScanPipeline('emp-1', undefined, deps);
        deps.now = new Date(T0 + 250);
        await runScanPipeline('emp-2', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(2);
        expect(vi.mocked(deps.writePunch).mock.calls[1][1].employeeId).toBe('emp-2');
    });

    it('stops at an unknown badge: no write, one failed feed row', async () => {
        const { deps, traces, history } = makeDeps();

        await runScanPipeline('not-a-badge', undefined, deps);

        expect(deps.writePunch).not.toHaveBeenCalled();
        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({ success: false, name: 'Unknown Employee' });
        expect(traces.at(-1)).toMatchObject({ outcome: 'unknown' });
    });

    it('routes the self-test payload without writing attendance', async () => {
        const { deps, history } = makeDeps();

        await runScanPipeline('LOGICOWL-SELFTEST', undefined, deps);

        expect(deps.writePunch).not.toHaveBeenCalled();
        expect(history).toHaveLength(0);
        expect(deps.showResult).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'LogicOwl Self-Test' })
        );
    });

    it('warns the operator when the transaction rejects the punch as same-minute', async () => {
        const { deps, traces, history, toasts } = makeDeps({
            writePunch: vi.fn(async () => ({
                punch: { recorded: false as const, reason: 'same-minute' as const },
                skewMs: null,
            })),
        });

        await runScanPipeline('emp-1', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        expect(history).toHaveLength(0);
        expect(traces.at(-1)).toMatchObject({
            outcome: 'duplicate',
            detail: 'Same-minute punch ignored',
        });
        // Same visible warning and sound as a duplicate scan, not a silent drop.
        expect(toasts.at(-1)).toMatchObject({
            variant: 'destructive',
            title: 'Already recorded this minute',
        });
        expect(deps.playAudio).toHaveBeenCalledWith('warning');
    });

    it('queues the punch instead of writing when the terminal is offline', async () => {
        const { deps, queued, history, toasts } = makeDeps({ isOnline: false });

        await runScanPipeline('emp-1', undefined, deps);

        expect(deps.writePunch).not.toHaveBeenCalled();
        expect(queued).toHaveLength(1);
        expect(queued[0]).toMatchObject({
            dateKey: '2026-11-13',
            employeeId: 'emp-1',
            type: 'in',
        });
        // The operator still sees the punch and the feed still lists it.
        expect(history).toHaveLength(1);
        expect(deps.onQueued).toHaveBeenCalledTimes(1);
        expect(toasts.some((options) => options.title === 'Saved offline')).toBe(true);
    });

    it('queues the punch when the cloud write fails, and reports the failure', async () => {
        const { deps, queued, history } = makeDeps({
            writePunch: vi.fn(async () => {
                throw new Error('permission-denied');
            }),
        });

        await runScanPipeline('emp-1', undefined, deps);

        expect(queued).toHaveLength(1);
        expect(history).toHaveLength(1);
        expect(deps.reportWriteFailure).toHaveBeenCalledWith(
            '2026-11-13',
            expect.objectContaining({ id: '2026-11-13', 'emp-1': expect.any(Object) })
        );
    });

    it('records the punch but warns when the terminal clock has drifted', async () => {
        const { deps, traces, toasts, history } = makeDeps({
            writePunch: vi.fn(async () => ({ punch: PUNCHED_IN, skewMs: 5 * 60_000 })),
        });

        await runScanPipeline('emp-1', undefined, deps);

        expect(history).toHaveLength(1);
        expect(traces.some((entry) => entry.detail?.includes('Terminal clock is'))).toBe(true);
        expect(toasts.some((options) => options.title === 'Terminal clock is off')).toBe(true);
    });

    it('blocks a 03:00 clock-in for a day shift when restrictTime is on', async () => {
        const { deps, traces, history, toasts } = makeDeps({
            restrictTime: true,
            now: new Date('2026-11-13T03:00:00'),
        });

        await runScanPipeline('emp-1', undefined, deps);

        // Nothing reaches Firestore, and the refusal is visible three ways.
        expect(deps.writePunch).not.toHaveBeenCalled();
        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({
            success: false,
            name: 'Ana Cruz',
            employeeId: 'emp-1',
            shift: 'Day Shift',
        });
        expect(history[0].message).toContain('Outside Day Shift window');
        expect(traces.at(-1)).toMatchObject({ outcome: 'shift-blocked', employeeId: 'emp-1' });
        expect(traces.at(-1)?.detail).toContain('Outside Day Shift window');
        expect(toasts.some((options) => options.title === 'Invalid Shift Time')).toBe(true);
        expect(deps.playAudio).toHaveBeenCalledWith('error');
        expect(deps.speak).toHaveBeenCalledWith(
            expect.stringContaining('Ana Cruz, Outside Day Shift window')
        );
    });

    it('does not lock a badge out when the clock refuses the punch', async () => {
        const { deps, traces } = makeDeps({
            restrictTime: true,
            now: new Date('2026-11-13T03:00:00'),
        });

        await runScanPipeline('emp-1', undefined, deps);
        await runScanPipeline('emp-1', undefined, deps);

        // Nothing was written, so the badge is not remembered as "just
        // recorded": both attempts reach the shift rule instead of the second
        // one being turned away as a duplicate.
        expect(traces.filter((entry) => entry.outcome === 'shift-blocked')).toHaveLength(2);
        expect(deps.guard.lastScannedId).toBeNull();
    });

    it('keeps the badge cooldown when a legacy settings doc has no anti-spam value', async () => {
        const { deps, traces } = makeDeps({ antiSpam: null });

        await runScanPipeline('emp-1', undefined, deps);

        // Past the burst window but inside the badge cooldown: a missing
        // setting must not let the same badge record a second punch.
        deps.now = new Date(T0 + 1800);
        await runScanPipeline('emp-1', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        expect(traces.at(-1)).toMatchObject({ outcome: 'duplicate', employeeId: 'emp-1' });
    });

    it('ignores the shift window entirely when restrictTime is off', async () => {
        const { deps } = makeDeps({
            restrictTime: false,
            now: new Date('2026-11-13T03:00:00'),
        });

        await runScanPipeline('emp-1', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
    });

    it('accepts a 17:00 night-shift clock-in inside the early time-in allowance', async () => {
        const nico: ScanEmployee = { id: 'emp-night', name: 'Nico Santos', shift: 'Night Shift' };
        const { deps, traces, history } = makeDeps({
            employees: [nico],
            restrictTime: true,
            now: new Date('2026-11-13T17:00:00'),
            salaryConfig: {
                workHoursPerDay: 8,
                gracePeriodInMinutes: 15,
                schedules: { night: { startTime: '20:00', endTime: '05:00' } },
            },
        });

        await runScanPipeline('emp-night', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        const [dateKey, punch] = vi.mocked(deps.writePunch).mock.calls[0];
        expect(dateKey).toBe('2026-11-13');
        expect(punch).toMatchObject({ time: '17:00', shiftKey: 'nightShift' });
        expect(traces.at(-1)).toMatchObject({ outcome: 'recorded', employeeId: 'emp-night' });
        expect(history[0]).toMatchObject({ success: true, type: 'in' });
    });

    it('still refuses a night-shift clock-in earlier than the allowance', async () => {
        const nico: ScanEmployee = { id: 'emp-night', name: 'Nico Santos', shift: 'Night Shift' };
        const { deps, traces } = makeDeps({
            employees: [nico],
            restrictTime: true,
            // 210 minutes early: past the 180-minute early time-in allowance.
            now: new Date('2026-11-13T16:30:00'),
            salaryConfig: {
                workHoursPerDay: 8,
                gracePeriodInMinutes: 15,
                schedules: { night: { startTime: '20:00', endTime: '05:00' } },
            },
        });

        await runScanPipeline('emp-night', undefined, deps);

        expect(deps.writePunch).not.toHaveBeenCalled();
        expect(traces.at(-1)).toMatchObject({ outcome: 'shift-blocked', employeeId: 'emp-night' });
    });

    it('lets an open session clock out after the window closes', async () => {
        const { deps } = makeDeps({
            restrictTime: true,
            now: new Date('2026-11-13T18:30:00'),
            attendanceRecords: {
                '2026-11-13': {
                    'emp-1': {
                        sessions: [{ clockIn: '08:00', clockOut: null }],
                        dayShift: { clockIn: '08:00', clockOut: '' },
                        status: 'Present',
                    },
                },
            },
        });

        await runScanPipeline('emp-1', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
    });

    it('files a 05:00 night-shift clock-out on the date the shift started', async () => {
        const nora: ScanEmployee = { id: 'emp-n', name: 'Nora Night', shift: 'Night Shift' };
        const { deps } = makeDeps({
            employees: [nora],
            now: new Date('2026-11-14T05:00:00'),
            attendanceRecords: {
                '2026-11-13': {
                    'emp-n': { sessions: [{ clockIn: '20:00', clockOut: null }] },
                },
            },
        });

        await runScanPipeline('emp-n', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        const [dateKey, punch] = vi.mocked(deps.writePunch).mock.calls[0];
        expect(dateKey).toBe('2026-11-13');
        expect(punch).toMatchObject({ shiftKey: 'nightShift', time: '05:00' });
    });

    it('treats a custom overnight window as a night shift under any name', async () => {
        const graveyard = {
            id: 'emp-g',
            name: 'Gio Graveyard',
            shift: 'Graveyard',
            shiftStartTime: '22:00',
            shiftEndTime: '06:00',
        } as unknown as ScanEmployee;
        const { deps } = makeDeps({
            employees: [graveyard],
            now: new Date('2026-11-14T05:00:00'),
        });

        await runScanPipeline('emp-g', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        const [dateKey, punch] = vi.mocked(deps.writePunch).mock.calls[0];
        expect(dateKey).toBe('2026-11-13');
        expect(punch).toMatchObject({ shiftKey: 'nightShift' });
    });

    it('lets an employee with no day/night label clock in on the day slot', async () => {
        const rotating: ScanEmployee = { id: 'emp-3', name: 'Cy Lim', shift: 'Rotating' };
        const { deps, history } = makeDeps({ employees: [rotating] });

        await runScanPipeline('emp-3', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        const [dateKey, punch] = vi.mocked(deps.writePunch).mock.calls[0];
        expect(dateKey).toBe('2026-11-13');
        expect(punch).toMatchObject({ shiftKey: 'dayShift', time: '08:00' });
        expect(history[0]).toMatchObject({ success: true, type: 'in' });
    });

    it('lets an employee with a custom same-day window clock in', async () => {
        const mid = {
            id: 'emp-mid',
            name: 'Mia Mid',
            shift: 'Mid',
            shiftStartTime: '09:00',
            shiftEndTime: '18:00',
        } as unknown as ScanEmployee;
        const { deps, traces } = makeDeps({
            employees: [mid],
            restrictTime: true,
            now: new Date('2026-11-13T09:00:00'),
        });

        await runScanPipeline('emp-mid', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        const [dateKey, punch] = vi.mocked(deps.writePunch).mock.calls[0];
        expect(dateKey).toBe('2026-11-13');
        expect(punch).toMatchObject({ shiftKey: 'dayShift', time: '09:00' });
        expect(traces.at(-1)).toMatchObject({ outcome: 'recorded', employeeId: 'emp-mid' });
    });

    it('lets an unlabeled employee with an overnight window clock in on the night slot', async () => {
        const night = {
            id: 'emp-4',
            name: 'Nico No Label',
            shift: '',
            shiftStartTime: '22:00',
            shiftEndTime: '06:00',
        } as unknown as ScanEmployee;
        const { deps } = makeDeps({
            employees: [night],
            now: new Date('2026-11-13T22:00:00'),
        });

        await runScanPipeline('emp-4', undefined, deps);

        expect(deps.writePunch).toHaveBeenCalledTimes(1);
        const [dateKey, punch] = vi.mocked(deps.writePunch).mock.calls[0];
        expect(dateKey).toBe('2026-11-13');
        expect(punch).toMatchObject({ shiftKey: 'nightShift' });
    });

    it('blocks an employee who already completed Time In and Time Out for the day', async () => {
        const { deps, traces, history, toasts } = makeDeps({
            now: new Date('2026-11-13T17:15:00'),
            attendanceRecords: {
                '2026-11-13': {
                    'emp-1': {
                        sessions: [{ clockIn: '08:00', clockOut: '17:00' }],
                        dayShift: { clockIn: '08:00', clockOut: '17:00' },
                        status: 'Present',
                    },
                },
            },
        });

        await runScanPipeline('emp-1', undefined, deps);

        expect(deps.writePunch).not.toHaveBeenCalled();
        expect(traces.at(-1)).toMatchObject({ outcome: 'already-complete', employeeId: 'emp-1' });
        expect(deps.playAudio).toHaveBeenCalledWith('warning');
        expect(deps.speak).toHaveBeenCalledWith(expect.stringContaining('already complete'));
        expect(toasts.some((options) => options.title === 'Attendance Already Completed')).toBe(true);
        expect(deps.showResult).toHaveBeenCalledWith(
            expect.objectContaining({
                success: false,
                policyReason: 'already-complete',
                recordedTimeIn: '08:00',
                recordedTimeOut: '17:00',
            })
        );
        expect(history).toHaveLength(1);
    });

    it('blocks an accidental early clock-out when minSessionMinutes is configured', async () => {
        const { deps, traces, toasts } = makeDeps({
            now: new Date('2026-11-13T08:02:00'),
            minSessionMinutes: 5,
            attendanceRecords: {
                '2026-11-13': {
                    'emp-1': {
                        sessions: [{ clockIn: '08:00', clockOut: null }],
                        dayShift: { clockIn: '08:00', clockOut: '' },
                        status: 'Present',
                    },
                },
            },
        });

        await runScanPipeline('emp-1', undefined, deps);

        expect(deps.writePunch).not.toHaveBeenCalled();
        expect(traces.at(-1)).toMatchObject({ outcome: 'duplicate', employeeId: 'emp-1' });
        expect(toasts.some((options) => options.title === 'Too Soon to Time Out')).toBe(true);
        expect(deps.showResult).toHaveBeenCalledWith(
            expect.objectContaining({
                success: false,
                policyReason: 'min-session-guard',
                recordedTimeIn: '08:00',
            })
        );
    });

    it('recognizes Time Out instantly even in the same minute and fires onInstantPreview before writePunch resolves', async () => {
        const previewOrder: string[] = [];
        let resolveWrite!: (value: any) => void;
        const slowWrite = vi.fn(
            () =>
                new Promise<any>((resolve) => {
                    resolveWrite = resolve;
                })
        );

        const { deps, traces } = makeDeps({
            now: new Date('2026-11-13T08:14:32'),
            guard: {
                lastRecordedAt: new Date('2026-11-13T08:14:28').getTime(),
                lastScannedId: 'emp-1',
                lastScanTimestamp: new Date('2026-11-13T08:14:28').getTime(),
                lastPunchByEmployee: {
                    'emp-1': new Date('2026-11-13T08:14:28').getTime(),
                },
            },
            attendanceRecords: {
                '2026-11-13': {
                    'emp-1': {
                        sessions: [{ clockIn: '08:14', clockOut: null }],
                        dayShift: { clockIn: '08:14', clockOut: '' },
                        status: 'Present',
                    },
                },
            },
            writePunch: slowWrite,
            onInstantPreview: (scan) => {
                previewOrder.push(`preview:${scan.type}`);
            },
        });

        const pipelinePromise = runScanPipeline('emp-1', undefined, deps);

        // Instant preview fires synchronously before the Firestore transaction resolves.
        await Promise.resolve();
        expect(previewOrder).toEqual(['preview:out']);
        expect(slowWrite).toHaveBeenCalledTimes(1);

        resolveWrite({
            punch: {
                recorded: true,
                scanType: 'out',
                newStatus: 'Clocked Out (Day Shift)',
                voiceMessage: 'Ana Cruz clocked out.',
                entry: { clockIn: '08:14', clockOut: '08:14', sessions: [{ clockIn: '08:14', clockOut: '08:14' }] },
            },
            skewMs: 0,
        });

        await pipelinePromise;
        expect(traces.at(-1)).toMatchObject({ outcome: 'recorded', employeeId: 'emp-1', detail: 'Clocked Out (Day Shift)' });
    });
});
