import { describe, expect, it } from 'vitest';
import {
    buildTerminalRoster,
    filterTerminalRoster,
    formatShiftDayLabel,
    isNightShiftName,
    summarizeTerminalRoster,
    type TerminalEmployee,
} from '../terminal-roster';
import { resolveShiftDayKey } from '../time-utils';

const salaryConfig = { workHoursPerDay: 8 };

const night: TerminalEmployee = { id: 'n1', employeeId: 'EMP-001', name: 'Nora Night', shift: 'Night Shift' };
const day: TerminalEmployee = { id: 'd1', employeeId: 'EMP-002', name: 'Dino Day', shift: 'Day Shift' };
const dayOff: TerminalEmployee = { id: 'd2', employeeId: 'EMP-003', name: 'Lito Leave', shift: 'Day Shift' };

// 05:30 on Nov 10 — the 20:00 Nov 9 night shift has just closed.
const now = new Date(2026, 10, 10, 5, 30);
const dateKeyFor = (employee: TerminalEmployee) =>
    resolveShiftDayKey(now, employee.shift || employee.schedule || '', now);

const records = {
    // Night shift filed under the date it started.
    '2026-11-09': {
        n1: { sessions: [{ clockIn: '20:00', clockOut: '05:00' }] },
    },
    // Day shift filed on the calendar date.
    '2026-11-10': {
        d1: { sessions: [{ clockIn: '08:00', clockOut: null }] },
    },
};

const build = (employees: TerminalEmployee[], localScans: any[] = []) =>
    buildTerminalRoster(employees, records, dateKeyFor, salaryConfig, [], localScans);

describe('formatShiftDayLabel / isNightShiftName', () => {
    it('renders the shift-day key as a short date', () => {
        expect(formatShiftDayLabel('2026-11-09')).toBe('Nov 9');
        expect(formatShiftDayLabel('2026-01-01')).toBe('Jan 1');
        expect(formatShiftDayLabel('nonsense')).toBe('nonsense');
    });

    it('recognises night shifts by name', () => {
        expect(isNightShiftName('Night Shift')).toBe(true);
        expect(isNightShiftName('NIGHT')).toBe(true);
        expect(isNightShiftName('Day Shift')).toBe(false);
        expect(isNightShiftName(undefined)).toBe(false);
    });
});

describe('buildTerminalRoster across midnight', () => {
    it('reads the night crew from the previous document and keeps the 05:00 out', () => {
        const [row] = build([night]);
        expect(row.shiftDayKey).toBe('2026-11-09');
        expect(row.shiftDay).toBe('Nov 9');
        expect(row.timeIn).toBe('20:00');
        expect(row.timeOut).toBe('05:00');
        expect(row.crossedMidnight).toBe(true);
        expect(row.scanCount).toBe(2);
        expect(row.isOpen).toBe(false);
        expect(row.openSince).toBeNull();
    });

    it('does not report a clock-out while a later session is still open', () => {
        const openOvertime = {
            '2026-11-09': {
                n1: {
                    sessions: [
                        { clockIn: '20:00', clockOut: '05:00' },
                        { clockIn: '06:00', clockOut: null },
                    ],
                },
            },
        };
        const [row] = buildTerminalRoster([night], openOvertime, dateKeyFor, salaryConfig, []);

        // The 05:00 clock-out of the first session must not be shown as this
        // employee's current time out while they are back inside.
        expect(row.timeIn).toBe('20:00');
        expect(row.timeOut).toBeNull();
        expect(row.isOpen).toBe(true);
        expect(row.openSince).toBe('06:00');
        expect(row.sessionCount).toBe(2);
    });

    it('credits eight rendered hours and no overtime for a finished night shift', () => {
        const [row] = build([night]);
        expect(row.workedMinutes).toBe(480);
        expect(row.overtimeMinutes).toBe(0);
    });

    it('does not read the night crew from the new calendar day', () => {
        const [row] = build([night]);
        expect(records['2026-11-10']).not.toHaveProperty('n1');
        expect(row.shiftDayKey).toBe('2026-11-09');
    });

    it('keeps a day shift on today with an open session', () => {
        const [row] = build([day]);
        expect(row.shiftDayKey).toBe('2026-11-10');
        expect(row.timeIn).toBe('08:00');
        expect(row.timeOut).toBeNull();
        expect(row.crossedMidnight).toBe(false);
        expect(row.overtimeMinutes).toBe(0);
    });

    it('stacks a second night session into the same shift day as overtime', () => {
        const overtimeRecords = {
            '2026-11-09': {
                n1: {
                    sessions: [
                        { clockIn: '20:00', clockOut: '05:00' },
                        { clockIn: '06:00', clockOut: '09:00' },
                    ],
                },
            },
        };
        const [row] = buildTerminalRoster(
            [night],
            overtimeRecords,
            dateKeyFor,
            salaryConfig,
            []
        );
        expect(row.shiftDayKey).toBe('2026-11-09');
        expect(row.timeIn).toBe('20:00');
        // Last completed clock-out of the shift day.
        expect(row.timeOut).toBe('09:00');
        expect(row.workedMinutes).toBe(660);
        expect(row.overtimeMinutes).toBe(180);
    });

    it('fills a just-scanned night punch from local history before sync', () => {
        const [row] = buildTerminalRoster([night], {}, dateKeyFor, salaryConfig, [], [
            {
                employeeId: 'n1',
                date: '2026-11-09',
                time: '20:00:00',
                type: 'in',
                success: true,
            },
        ]);
        expect(row.shiftDayKey).toBe('2026-11-09');
        expect(row.timeIn).toBe('20:00:00');
        expect(row.timeOut).toBeNull();
    });

    it('ignores scans that belong to a different shift day', () => {
        const rows = build([night], [
            {
                employeeId: 'n1',
                date: '2026-11-10',
                time: '22:00:00',
                type: 'in',
                success: true,
            },
        ]);
        expect(rows).toHaveLength(1);
        expect(rows[0].shiftDayKey).toBe('2026-11-09');
        expect(rows[0].timeIn).toBe('20:00');
    });

    it('omits employees with no attendance on their shift day', () => {
        expect(build([dayOff])).toHaveLength(0);
    });

    it('sorts rows by the most recent activity, counting a 05:00 out as the next day', () => {
        const rows = build([night, day]);
        expect(rows.map((row) => row.id)).toEqual(['n1', 'd1']);
    });
});

describe('terminal roster with two kiosks on the same shift day', () => {
    // The roster's own record: this terminal already closed the 20:00 session at
    // 05:00, then another kiosk clocked the employee back in at 06:00.
    const twoTerminal = {
        '2026-11-09': {
            n1: {
                sessions: [
                    { clockIn: '20:00', clockOut: '05:00' },
                    { clockIn: '06:00', clockOut: null },
                ],
            },
        },
    };

    it('does not let a stale 05:00 local clock-out override a 06:00 clock-in from another kiosk', () => {
        const [row] = buildTerminalRoster([night], twoTerminal, dateKeyFor, salaryConfig, [], [
            {
                employeeId: 'n1',
                date: '2026-11-09',
                time: '05:00:15',
                type: 'out',
                success: true,
            },
        ]);

        // 05:00 happened before the 06:00 clock-in on this shift day, so it only
        // closed the first session; the employee is still in.
        expect(row.timeIn).toBe('20:00');
        expect(row.timeOut).toBeNull();
        expect(row.isOpen).toBe(true);
        expect(row.openSince).toBe('06:00');
    });

    it('lets a local clock-in reopen a day the snapshot still shows closed', () => {
        const closedDay = {
            '2026-11-09': { n1: { sessions: [{ clockIn: '20:00', clockOut: '05:00' }] } },
        };
        const [row] = buildTerminalRoster([night], closedDay, dateKeyFor, salaryConfig, [], [
            {
                employeeId: 'n1',
                date: '2026-11-09',
                time: '06:00:00',
                type: 'in',
                success: true,
            },
        ]);

        // The 06:00 clock-in comes after the recorded 05:00 clock-out, so the
        // row is back in session instead of showing the old clock-out.
        expect(row.timeIn).toBe('20:00');
        expect(row.timeOut).toBeNull();
        expect(row.isOpen).toBe(true);
        expect(row.openSince).toBe('06:00:00');
    });

    it('still lets a local clock-out after the other kiosk clock-in close the session', () => {
        const [row] = buildTerminalRoster([night], twoTerminal, dateKeyFor, salaryConfig, [], [
            {
                employeeId: 'n1',
                date: '2026-11-09',
                time: '09:00:00',
                type: 'out',
                success: true,
            },
        ]);

        expect(row.timeOut).toBe('09:00:00');
        expect(row.isOpen).toBe(false);
        expect(row.openSince).toBeNull();
    });

    it('keeps the day shift order flat so an earlier local clock-out is ignored', () => {
        const dayRecord = {
            '2026-11-10': { d1: { sessions: [{ clockIn: '08:00', clockOut: null }] } },
        };
        const [row] = buildTerminalRoster([day], dayRecord, dateKeyFor, salaryConfig, [], [
            {
                employeeId: 'd1',
                date: '2026-11-10',
                time: '07:30:00',
                type: 'out',
                success: true,
            },
        ]);

        expect(row.timeOut).toBeNull();
        expect(row.isOpen).toBe(true);
        expect(row.openSince).toBe('08:00');
    });
});

describe('terminal roster shift-day boundaries', () => {
    const keyForAt = (clock: Date) => (employee: TerminalEmployee) =>
        resolveShiftDayKey(clock, employee.shift || employee.schedule || '', clock);

    it('keeps a New Year night shift on Dec 31 with a Jan 1 clock-out', () => {
        const newYear = new Date(2027, 0, 1, 5, 30);
        const [row] = buildTerminalRoster(
            [night],
            { '2026-12-31': { n1: { sessions: [{ clockIn: '20:00', clockOut: '05:00' }] } } },
            keyForAt(newYear),
            salaryConfig,
            []
        );
        expect(row.shiftDayKey).toBe('2026-12-31');
        expect(row.shiftDay).toBe('Dec 31');
        expect(row.crossedMidnight).toBe(true);
        expect(row.workedMinutes).toBe(480);
        expect(row.overtimeMinutes).toBe(0);
    });

    it('reports a leap-day shift day as Feb 29', () => {
        const leapYear = new Date(2028, 2, 1, 5, 30);
        const [row] = buildTerminalRoster(
            [night],
            { '2028-02-29': { n1: { sessions: [{ clockIn: '20:00', clockOut: '05:00' }] } } },
            keyForAt(leapYear),
            salaryConfig,
            []
        );
        expect(row.shiftDayKey).toBe('2028-02-29');
        expect(row.shiftDay).toBe('Feb 29');
    });

    it('treats an exactly-midnight clock-out as crossed and pays only the rendered hours', () => {
        const [row] = buildTerminalRoster(
            [night],
            { '2026-11-09': { n1: { sessions: [{ clockIn: '20:00', clockOut: '00:00' }] } } },
            dateKeyFor,
            salaryConfig,
            []
        );
        expect(row.crossedMidnight).toBe(true);
        // 4h gross — under the 8h30m break threshold, so nothing is deducted.
        expect(row.workedMinutes).toBe(240);
        expect(row.overtimeMinutes).toBe(0);
    });

    it('does not flag a same-evening clock-out as crossing midnight', () => {
        const [row] = buildTerminalRoster(
            [night],
            { '2026-11-09': { n1: { sessions: [{ clockIn: '20:00', clockOut: '23:30' }] } } },
            dateKeyFor,
            salaryConfig,
            []
        );
        expect(row.crossedMidnight).toBe(false);
        expect(row.workedMinutes).toBe(210);
    });

    it('does not treat a same-minute clock-out as crossing midnight or 23h worked', () => {
        const dayKey = '2026-11-10';
        const [row] = buildTerminalRoster(
            [day],
            { [dayKey]: { d1: { sessions: [{ clockIn: '08:24', clockOut: '08:24' }] } } },
            () => dayKey,
            salaryConfig,
            []
        );
        expect(row.crossedMidnight).toBe(false);
        expect(row.workedMinutes).toBe(0);
        expect(row.overtimeMinutes).toBe(0);
    });

    it('detects a clock-out recorded with seconds in local history', () => {
        const [row] = buildTerminalRoster(
            [night],
            { '2026-11-09': { n1: { sessions: [{ clockIn: '20:00', clockOut: null }] } } },
            dateKeyFor,
            salaryConfig,
            [],
            [
                {
                    employeeId: 'n1',
                    date: '2026-11-09',
                    time: '05:00:00',
                    type: 'out',
                    success: true,
                },
            ]
        );
        expect(row.timeOut).toBe('05:00:00');
        expect(row.crossedMidnight).toBe(true);
    });

    it('keeps night KPIs correct when the browsed date is the next calendar year', () => {
        const newYear = new Date(2027, 0, 1, 5, 30);
        const employees = [night];
        const rows = buildTerminalRoster(
            employees,
            { '2026-12-31': { n1: { sessions: [{ clockIn: '20:00', clockOut: '05:00' }] } } },
            keyForAt(newYear),
            salaryConfig,
            []
        );
        const stats = summarizeTerminalRoster(rows, employees, 'night');
        expect(stats.presentCount).toBe(1);
        expect(stats.absentCount).toBe(0);
        expect(stats.coverage.night).toEqual({ present: 1, total: 1 });
    });
});

describe('filterTerminalRoster', () => {
    it('scopes rows to a single shift', () => {
        const rows = build([night, day]);
        expect(filterTerminalRoster(rows, 'all')).toHaveLength(2);
        expect(filterTerminalRoster(rows, 'night').map((row) => row.id)).toEqual(['n1']);
        expect(filterTerminalRoster(rows, 'day').map((row) => row.id)).toEqual(['d1']);
    });
});

describe('summarizeTerminalRoster', () => {
    it('counts both shifts as present on their own shift day', () => {
        const employees = [night, day, dayOff];
        const stats = summarizeTerminalRoster(build(employees), employees, 'all');

        expect(stats.presentCount).toBe(2);
        expect(stats.absentCount).toBe(1);
        expect(stats.totalEmployees).toBe(3);
        expect(stats.totalScans).toBe(3);
        expect(stats.coverage.day).toEqual({ present: 1, total: 2 });
        expect(stats.coverage.night).toEqual({ present: 1, total: 1 });
    });

    it('keeps the night crew present when the scope is Night only', () => {
        const employees = [night, day, dayOff];
        const stats = summarizeTerminalRoster(build(employees), employees, 'night');

        expect(stats.totalEmployees).toBe(1);
        expect(stats.presentCount).toBe(1);
        expect(stats.absentCount).toBe(0);
        expect(stats.presentPercentage).toBe(100);
        // Coverage always describes the whole plant, not just the scope.
        expect(stats.coverage.day.present).toBe(1);
    });

    it('reports the scope as absent when only the other shift has punched', () => {
        const employees = [night, day];
        const stats = summarizeTerminalRoster(build([night]), employees, 'day');

        expect(stats.totalEmployees).toBe(1);
        expect(stats.presentCount).toBe(0);
        expect(stats.absentCount).toBe(1);
        expect(stats.presentPercentage).toBe(0);
    });

    it('returns a zeroed summary for an empty roster', () => {
        const stats = summarizeTerminalRoster([], [], 'all');
        expect(stats.presentCount).toBe(0);
        expect(stats.presentPercentage).toBe(0);
        expect(stats.onTimeRate).toBe(0);
        expect(stats.coverage.night).toEqual({ present: 0, total: 0 });
    });
});
