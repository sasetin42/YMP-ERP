import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PunchContext } from '../attendance-punch';
import type { PunchWriteResult } from '../attendance-write';

const storage = new Map<string, string>();

vi.stubGlobal('window', {
    localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
            storage.set(key, value);
        },
        removeItem: (key: string) => {
            storage.delete(key);
        },
    },
    dispatchEvent: () => true,
});
vi.stubGlobal('navigator', { onLine: true });

import {
    flushQueuedAttendance,
    getQueuedScans,
    queueAttendanceScan,
} from '../offline/attendance-queue';

const punchFor = (employeeId: string): PunchContext => ({
    employeeId,
    employee: { id: employeeId, name: `Employee ${employeeId}`, shift: 'Day Shift' } as PunchContext['employee'],
    time: '08:00',
    empShift: 'Day Shift',
    shiftKey: 'dayShift',
    shiftDisplayName: 'Day',
});

const queue = (employeeId: string, punchId: string) =>
    queueAttendanceScan({
        dateKey: '2026-11-13',
        employeeId,
        employeeName: `Employee ${employeeId}`,
        shiftKey: 'dayShift',
        time: '08:00',
        type: 'in',
        punchId,
        deviceTime: '2026-11-13T00:00:00.000Z',
        terminalId: 'terminal-a',
        punch: punchFor(employeeId),
    });

const recorded = (): PunchWriteResult => ({
    punch: {
        recorded: true,
        entry: {},
        scanType: 'in',
        newStatus: 'Clocked In',
        voiceMessage: 'Clocked in',
    },
    skewMs: null,
});

const alreadyApplied = (): PunchWriteResult => ({
    punch: { recorded: false, reason: 'already-complete' },
    skewMs: null,
    alreadyApplied: true,
});

describe('flushQueuedAttendance', () => {
    beforeEach(() => {
        storage.clear();
    });

    it('replays each scan through the transaction with its original punch id', async () => {
        queue('emp-1', 'punch-1');
        queue('emp-2', 'punch-2');

        const write = vi
            .fn()
            .mockResolvedValueOnce(recorded())
            .mockResolvedValueOnce(alreadyApplied());

        const synced = await flushQueuedAttendance(write);

        expect(write).toHaveBeenCalledTimes(2);
        expect(write.mock.calls[0][2]).toMatchObject({
            punchId: 'punch-1',
            terminalId: 'terminal-a',
            deviceTime: '2026-11-13T00:00:00.000Z',
        });
        expect(write.mock.calls[1][2].punchId).toBe('punch-2');
        // A punch already committed by the lost-acknowledgement attempt counts
        // as settled, so it leaves the queue without being written again.
        expect(synced).toBe(2);
        expect(getQueuedScans()).toHaveLength(0);
    });

    it('keeps the scan queued when the write fails', async () => {
        queue('emp-1', 'punch-1');

        const write = vi.fn().mockRejectedValueOnce(new Error('offline'));

        expect(await flushQueuedAttendance(write)).toBe(0);
        expect(getQueuedScans()).toHaveLength(1);
    });

    it('drops a scan the transaction can never record', async () => {
        queue('emp-1', 'punch-1');

        const write = vi.fn().mockResolvedValueOnce({
            punch: { recorded: false, reason: 'already-complete' },
            skewMs: null,
        } satisfies PunchWriteResult);

        expect(await flushQueuedAttendance(write)).toBe(0);
        expect(getQueuedScans()).toHaveLength(0);
    });
});
