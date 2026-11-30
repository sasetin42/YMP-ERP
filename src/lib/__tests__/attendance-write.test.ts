import { describe, expect, it, vi } from 'vitest';
import { buildAttendanceDayWrite, recordAttendancePunch } from '../attendance-write';
import type { PunchContext } from '../attendance-punch';

const firestoreMocks = vi.hoisted(() => ({
    doc: vi.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
    getDoc: vi.fn(),
    runTransaction: vi.fn(),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
    const actual = await importOriginal<typeof import('firebase/firestore')>();
    return {
        ...actual,
        doc: firestoreMocks.doc,
        getDoc: firestoreMocks.getDoc,
        runTransaction: firestoreMocks.runTransaction,
    };
});

describe('buildAttendanceDayWrite', () => {
    it('carries the day id and only the employee who scanned', () => {
        const payload = buildAttendanceDayWrite('2026-11-13', 'emp-2', {
            clockIn: '09:15',
            clockOut: undefined,
            sessions: [{ clockIn: '09:15', clockOut: null }],
        });

        // Exactly two keys: a colleague's entry can never ride along.
        expect(Object.keys(payload).sort()).toEqual(['emp-2', 'id']);
        expect(payload.id).toBe('2026-11-13');
        // Undefined values are stripped: Firestore rejects them.
        expect(payload['emp-2']).toEqual({
            clockIn: '09:15',
            sessions: [{ clockIn: '09:15', clockOut: null }],
        });
        // No stamp, no server-time metadata.
        expect(payload['emp-2'].lastPunch).toBeUndefined();
    });

    it('stamps the device clock beside the server timestamp', () => {
        const deviceTime = '2026-11-13T08:00:00.000Z';
        const payload = buildAttendanceDayWrite(
            '2026-11-13',
            'emp-1',
            { clockIn: '08:00' },
            { deviceTime, terminalId: 'terminal-a' }
        );

        const lastPunch = payload['emp-1'].lastPunch;
        expect(lastPunch.deviceTime).toBe(deviceTime);
        expect(lastPunch.terminalId).toBe('terminal-a');
        // serverTimestamp() is a sentinel: sanitising would have flattened it.
        expect(lastPunch.serverTime).toBeTruthy();
        expect(typeof lastPunch.serverTime).toBe('object');
    });
});

describe('recordAttendancePunch', () => {
    const punch: PunchContext = {
        employeeId: 'emp-1',
        employee: { id: 'emp-1', name: 'Ana Cruz', shift: 'Day Shift' } as PunchContext['employee'],
        time: '08:00',
        empShift: 'Day Shift',
        shiftKey: 'dayShift',
        shiftDisplayName: 'Day',
    };

    it('writes nothing when this punch id is already on the stored entry', async () => {
        const set = vi.fn();
        firestoreMocks.runTransaction.mockImplementationOnce(async (_db: unknown, cb: (tx: any) => Promise<any>) => {
            const tx = {
                get: vi.fn(async () => ({
                    data: () => ({
                        'emp-1': {
                            appliedPunchIds: ['punch-1'],
                            sessions: [{ clockIn: '08:00', clockOut: '17:00' }],
                        },
                    }),
                })),
                set,
            };
            return cb(tx);
        });

        const result = await recordAttendancePunch({ name: 'db' } as any, '2026-11-27', punch, {
            deviceTime: '2026-11-27T00:00:00.000Z',
            terminalId: 'term-1',
            punchId: 'punch-1',
        });

        // A committed punch whose acknowledgement was lost must not be counted twice.
        expect(set).not.toHaveBeenCalled();
        expect(result.alreadyApplied).toBe(true);
    });

    it('stores the punch id beside the punch it applied', async () => {
        const set = vi.fn();
        firestoreMocks.runTransaction.mockImplementationOnce(async (_db: unknown, cb: (tx: any) => Promise<any>) => {
            const tx = { get: vi.fn(async () => ({ data: () => ({}) })), set };
            return cb(tx);
        });

        await recordAttendancePunch({ name: 'db' } as any, '2026-11-27', punch, {
            deviceTime: '2026-11-27T00:00:00.000Z',
            terminalId: 'term-1',
            punchId: 'punch-2',
        });

        const payload = set.mock.calls[0][1];
        expect(payload['emp-1'].appliedPunchIds).toEqual(['punch-2']);
        expect(payload['emp-1'].lastPunch.punchId).toBe('punch-2');
    });

    it('returns recorded punch with skewMs: null when post-commit getDoc fails', async () => {
        firestoreMocks.runTransaction.mockImplementationOnce(async (_db: unknown, cb: (tx: any) => Promise<any>) => {
            const tx = {
                get: vi.fn(async () => ({ data: () => ({}) })),
                set: vi.fn(),
            };
            return cb(tx);
        });
        firestoreMocks.getDoc.mockRejectedValueOnce(new Error('transient-read-failure'));

        const result = await recordAttendancePunch(
            { name: 'db' } as any,
            '2026-11-27',
            punch,
            { deviceTime: '2026-11-27T00:00:00.000Z', terminalId: 'term-1' }
        );

        expect(result.punch.recorded).toBe(true);
        expect(result.skewMs).toBeNull();
    });
});
