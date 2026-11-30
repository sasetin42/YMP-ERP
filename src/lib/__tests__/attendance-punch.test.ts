import { describe, expect, it } from 'vitest';
import { decidePunch, type PunchContext } from '../attendance-punch';

const punchAt = (time: string): PunchContext => ({
    employeeId: 'emp-1',
    employee: { id: 'emp-1', name: 'Ana Cruz', shift: 'Day Shift' },
    time,
    empShift: 'Day Shift',
    shiftKey: 'dayShift',
    shiftDisplayName: 'Day',
    shiftTemplates: [],
});

const expectRecorded = (result: ReturnType<typeof decidePunch>) => {
    if (!result.recorded) throw new Error(`expected a punch, got ${result.reason}`);
    return result;
};

describe('decidePunch', () => {
    it('opens a session on the first scan', () => {
        const result = expectRecorded(decidePunch(undefined, punchAt('08:00')));

        expect(result.scanType).toBe('in');
        expect(result.entry).toMatchObject({ clockIn: '08:00', status: 'Present' });
        expect(result.entry.sessions).toEqual([{ clockIn: '08:00', clockOut: null }]);
        expect(result.newStatus).toBe('Clocked In (Day Shift)');
    });

    it('closes the open session on the next scan', () => {
        const clockIn = expectRecorded(decidePunch(undefined, punchAt('08:00')));
        const clockOut = expectRecorded(decidePunch(clockIn.entry, punchAt('17:00')));

        expect(clockOut.scanType).toBe('out');
        expect(clockOut.entry.sessions).toEqual([{ clockIn: '08:00', clockOut: '17:00' }]);
        expect(clockOut.entry.clockOut).toBe('17:00');
        expect(clockOut.entry.workedMinutes).toBeGreaterThan(0);
        expect(clockOut.newStatus).toBe('Clocked Out (Day Shift)');
    });

    it('refuses a second punch in the same minute', () => {
        const clockIn = expectRecorded(decidePunch(undefined, punchAt('08:00')));

        expect(decidePunch(clockIn.entry, punchAt('08:00'))).toEqual({
            recorded: false,
            reason: 'same-minute',
        });
    });

    it('blocks a third punch after both Time In and Time Out are completed by default', () => {
        const clockIn = expectRecorded(decidePunch(undefined, punchAt('08:00')));
        const clockOut = expectRecorded(decidePunch(clockIn.entry, punchAt('17:00')));

        expect(decidePunch(clockOut.entry, punchAt('18:00'))).toEqual({
            recorded: false,
            reason: 'already-complete',
            clockIn: '08:00',
            clockOut: '17:00',
        });
    });

    it('opens a new session after completion only when lockCompletedDay is disabled', () => {
        const clockIn = expectRecorded(decidePunch(undefined, punchAt('08:00')));
        const clockOut = expectRecorded(decidePunch(clockIn.entry, punchAt('17:00')));
        const overtime = expectRecorded(
            decidePunch(clockOut.entry, { ...punchAt('18:00'), lockCompletedDay: false })
        );

        expect(overtime.scanType).toBe('in');
        expect(overtime.entry.sessions).toEqual([
            { clockIn: '08:00', clockOut: '17:00' },
            { clockIn: '18:00', clockOut: null },
        ]);
    });

    it('blocks an accidental early clock-out within minSessionMinutes', () => {
        const clockIn = expectRecorded(decidePunch(undefined, punchAt('08:00')));

        expect(
            decidePunch(clockIn.entry, { ...punchAt('08:03'), minSessionMinutes: 5 })
        ).toEqual({
            recorded: false,
            reason: 'min-session-guard',
            clockIn: '08:00',
            remainingMinutes: 2,
        });
    });
});
