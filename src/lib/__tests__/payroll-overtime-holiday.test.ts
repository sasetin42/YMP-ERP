import { describe, expect, it } from 'vitest';
import { computePayslipsForPeriod } from '../payroll-compute';

/**
 * Overtime, night differential and holiday pay come from the Daily Attendance
 * Record, exactly as the Attendance screen shows it. These fixtures mirror the
 * pay period `Oct 26, 2026 - Nov 10, 2026` used by the live payroll run.
 */

const SALARY_CONFIG = {
    workHoursPerDay: 8,
    gracePeriodInMinutes: 15,
    earlyTimeInMinutes: 180,
    premiums: { overtime: 25, nightShift: 10, holiday: 100 },
    workDaysPerWeek: 5,
    workDaysPerMonth: 26,
};

const DAY_EMPLOYEE = {
    id: 'emp-day',
    employeeId: '876',
    empNo: '876',
    name: 'Arnaldo, Ma. Veronica Bobiles',
    status: 'Active',
    shift: 'Day Shift',
    salaryType: 'Monthly',
    monthlyBasicSalary: 15000,
    dateHired: '2024-01-01',
};

const HOURLY_RATE = 15000 / 26 / 8;

const attendanceDoc = (dateKey: string, employeeId: string, clockIn: string, clockOut: string | null) => ({
    id: dateKey,
    [employeeId]: { sessions: [{ clockIn, clockOut }], status: 'Present' },
});

const dayOf = (slip: any, dateKey: string) =>
    (slip.attendanceDays as any[]).find((day) => day.dateKey === dateKey);

const computeFor = (
    dailyAttendance: any[],
    employee: any = DAY_EMPLOYEE,
    startDate = new Date(2026, 9, 26),
    endDate = new Date(2026, 10, 10),
    salaryConfig: any = SALARY_CONFIG,
    holidays: any[] = []
) =>
    computePayslipsForPeriod({
        startDate,
        endDate,
        payrollType: 'semi-monthly',
        selectedPeriod: '1',
        employees: [employee],
        dailyAttendance,
        salaryConfig,
        shiftTemplates: [],
        leaveRequests: [],
        overtimeRequests: [],
        holidays,
        sssContributionTable: [],
        philhealthContributionConfig: {},
        pagibigContributionConfig: {},
        withholdingTaxTable: [],
    })[0];

describe('payroll overtime from the Daily Attendance Record', () => {
    it('pays the 3 hours rendered past an 08:00–20:00 day without needing an approval', () => {
        const slip = computeFor([attendanceDoc('2026-11-03', 'emp-day', '08:00', '20:00')]);

        // 12h rendered − 1h unpaid break = 11h paid → 3h past the 8h day.
        expect(dayOf(slip, '2026-11-03')).toMatchObject({
            dateKey: '2026-11-03',
            workedMinutes: 660,
            overtimeMinutes: 180,
        });
        expect(slip.totalOvertimeMinutes).toBe(180);
        expect(slip.overtimeRate).toBe(90.14);
        expect(slip.overtimePay).toBe(270.43);
    });

    it('applies the configured premium on top of the hourly rate', () => {
        const slip = computeFor([attendanceDoc('2026-11-04', 'emp-day', '08:00', '20:00')]);

        expect(slip.overtimePremiumPercent).toBe(25);
        expect(slip.overtimeRate).toBeCloseTo(HOURLY_RATE * 1.25, 2);
        expect(slip.overtimePay).toBeCloseTo(3 * HOURLY_RATE * 1.25, 2);
    });
});

describe('payroll night differential', () => {
    it('pays the minutes actually rendered between 22:00 and 06:00', () => {
        const nightEmployee = { ...DAY_EMPLOYEE, id: 'emp-night', shift: 'Night Shift' };
        const slip = computeFor(
            [attendanceDoc('2026-11-03', 'emp-night', '20:00', '05:00')],
            nightEmployee
        );

        // 9h on the clock − 1h break = 8h paid; 420 of the 480 paid minutes are
        // inside the 22:00–06:00 window, scaled for the break: 373 minutes.
        expect(slip.totalNightMinutes).toBe(373);
        expect(slip.nightDifferentialRate).toBeCloseTo(HOURLY_RATE * 0.1, 2);
        expect(slip.nightDifferential).toBe(44.83);
    });
});

describe('payroll holiday pay', () => {
    it('pays the special non-working premium for work on All Souls’ Day', () => {
        const slip = computeFor([attendanceDoc('2026-11-02', 'emp-day', '08:00', '17:00')]);

        expect(slip.workedHolidayDays).toBe(1);
        expect(slip.holidayPay).toBe(173.08); // 30% of the 576.92 daily rate
        expect(dayOf(slip, '2026-11-02').holidayName).toBe("All Souls' Day");
    });

    it('pays the full regular-holiday premium on a stored holiday', () => {
        const slip = computeFor(
            [attendanceDoc('2026-11-30', 'emp-day', '08:00', '17:00')],
            DAY_EMPLOYEE,
            new Date(2026, 10, 30),
            new Date(2026, 10, 30)
        );

        expect(slip.workedHolidayDays).toBe(1);
        expect(slip.holidayPay).toBe(576.92);
        expect(slip.grossPay).toBeGreaterThanOrEqual(576.92 * 2);
    });
});

describe('company holidays and preset calendar', () => {
    it('pays a worked company holiday like a special non-working day and lists it', () => {
        const slip = computeFor(
            [attendanceDoc('2026-11-03', 'emp-day', '08:00', '17:00')],
            DAY_EMPLOYEE,
            new Date(2026, 9, 26),
            new Date(2026, 10, 10),
            SALARY_CONFIG,
            [{ id: 'company-1', date: '2026-11-03', name: 'Company Foundation Day', type: 'Company Holiday' }]
        );

        expect(slip.workedHolidayDays).toBe(1);
        expect(slip.holidayPay).toBe(173.08);
        expect((slip as any).holidayDays.find((day: any) => day.dateKey === '2026-11-03')).toMatchObject({
            dateKey: '2026-11-03',
            name: 'Company Foundation Day',
            type: 'Company Holiday',
            kind: 'company',
            worked: true,
            amount: 173.08,
        });
    });

    it('honors HRM Setup when a company holiday pays no work premium', () => {
        const slip = computeFor(
            [attendanceDoc('2026-11-03', 'emp-day', '08:00', '17:00')],
            DAY_EMPLOYEE,
            new Date(2026, 10, 3),
            new Date(2026, 10, 3),
            { ...SALARY_CONFIG, premiums: { ...SALARY_CONFIG.premiums, companyHoliday: 0 } },
            [{ id: 'company-3', date: '2026-11-03', name: 'Company Foundation Day', type: 'Company Holiday' }]
        );

        expect(slip.holidayPay).toBe(0);
        expect(slip.workedHolidayDays).toBe(1);
        expect(
            (slip as any).holidayDays.find((day: any) => day.dateKey === '2026-11-03').amount
        ).toBe(0);
        expect(slip.daysAbsent).toBe(0);
    });

    it('applies National Heroes Day from the Philippine presets', () => {
        const slip = computeFor(
            [attendanceDoc('2026-08-31', 'emp-day', '08:00', '17:00')],
            DAY_EMPLOYEE,
            new Date(2026, 7, 31),
            new Date(2026, 7, 31)
        );

        expect(slip.workedHolidayDays).toBe(1);
        expect(slip.holidayPay).toBe(576.92);
        expect((slip as any).holidayDays[0]).toMatchObject({
            dateKey: '2026-08-31',
            name: 'National Heroes Day',
            worked: true,
        });
    });

    it('lists an unworked regular holiday as a paid day off', () => {
        const slip = computeFor([], DAY_EMPLOYEE, new Date(2026, 10, 30), new Date(2026, 10, 30));

        expect(slip.paidHolidayDays).toBe(1);
        expect((slip as any).holidayDays[0]).toMatchObject({
            dateKey: '2026-11-30',
            worked: false,
            amount: 0,
        });
    });

    it('never pays a holiday that falls on a rest day with no work', () => {
        const slip = computeFor(
            [],
            DAY_EMPLOYEE,
            new Date(2026, 7, 30),
            new Date(2026, 7, 30),
            SALARY_CONFIG,
            [{ id: 'company-2', date: '2026-08-30', name: 'Rest Day Holiday', type: 'Company Holiday' }]
        );

        expect(slip.paidHolidayDays).toBe(0);
        expect(slip.daysAbsent).toBe(0);
        expect((slip as any).holidayDays).toHaveLength(0);
    });
});

describe('overtime premium rate', () => {
    // 3 hours of overtime on the same 08:00–20:00 day.
    const overtimeDay = [attendanceDoc('2026-11-04', 'emp-day', '08:00', '20:00')];
    const slipWithPremium = (premiums: any) =>
        computeFor(
            overtimeDay,
            DAY_EMPLOYEE,
            new Date(2026, 9, 26),
            new Date(2026, 10, 10),
            { ...SALARY_CONFIG, premiums }
        );

    it('pays 1.25x the hourly rate for the stored 25% premium', () => {
        const slip = slipWithPremium({ overtime: 25, nightShift: 10, holiday: 100 });

        expect(slip.overtimePremiumPercent).toBe(25);
        expect(slip.overtimeRate).toBe(90.14); // 72.115… x 1.25
        expect(slip.overtimePay).toBe(270.43); // 3h x 90.14
        // A stored 25 means 25% on top of the hourly rate, never a quarter of it.
        expect(slip.overtimeRate).toBeGreaterThan(HOURLY_RATE);
    });

    it('pays the same 1.25x when the premium is not configured', () => {
        const slip = slipWithPremium({});

        expect(slip.overtimePremiumPercent).toBe(25);
        expect(slip.overtimeRate).toBe(90.14);
    });

    it('pays straight time for a 0% premium and 1.5x for 50%', () => {
        expect(slipWithPremium({ overtime: 0 }).overtimeRate).toBe(72.12);
        expect(slipWithPremium({ overtime: 50 }).overtimeRate).toBe(108.17);
    });
});
