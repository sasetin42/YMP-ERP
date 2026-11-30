import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { PunchContext } from '../attendance-punch';
import type { PunchStamp } from '../attendance-write';
import { createPunchWriter } from '../scan-wiring';

const mocks = vi.hoisted(() => ({ recordAttendancePunch: vi.fn() }));

vi.mock('@/lib/attendance-write', () => ({
    recordAttendancePunch: mocks.recordAttendancePunch,
}));

const db = { name: 'firestore' } as unknown as Parameters<typeof createPunchWriter>[0];

const punch: PunchContext = {
    employeeId: 'emp-1',
    employee: { id: 'emp-1', name: 'Ana Cruz', shift: 'Day Shift' } as PunchContext['employee'],
    time: '08:00',
    empShift: 'Day Shift',
    shiftKey: 'dayShift',
    shiftDisplayName: 'Day',
};

const stamp: PunchStamp = {
    deviceTime: '2026-11-13T00:00:00.000Z',
    terminalId: 'terminal-a',
};

describe('scan wiring', () => {
    it('sends the scan write through recordAttendancePunch with the page arguments', async () => {
        const written = { punch: { recorded: true }, skewMs: 0 };
        mocks.recordAttendancePunch.mockResolvedValue(written);

        const result = await createPunchWriter(db)('2026-11-13', punch, stamp);

        expect(mocks.recordAttendancePunch).toHaveBeenCalledTimes(1);
        expect(mocks.recordAttendancePunch).toHaveBeenCalledWith(db, '2026-11-13', punch, stamp);
        expect(result).toBe(written);
    });

    it('is what the scanner page wires writePunch to, with no whole-day write in the handler', () => {
        const source = readFileSync(
            join(process.cwd(), 'src/app/dashboard/(dashboard)/qr-attendance/page.tsx'),
            'utf8'
        );

        expect(source).toContain('writePunch: createPunchWriter(');

        const handler = source.slice(
            source.indexOf('const handleQrScan'),
            source.indexOf('}, [employees')
        );
        // Guard against a vacuous slice if the page is ever reshaped.
        expect(handler).toContain('runScanPipeline(');
        expect(handler).not.toMatch(/\bsetDoc\(|\bupdateDoc\(|buildAttendanceDayWrite/);
    });
});
