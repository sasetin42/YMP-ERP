import { describe, expect, it } from 'vitest';
import { computePayslipsForPeriod } from '../payroll-compute';

/**
 * A night-shift employee who clocks in early (17:00 for a 20:00–05:00 shift)
 * must reach payroll with the same hours, overtime and early-leaving the
 * Attendance screen shows.
 */

const SALARY_CONFIG = {
  workHoursPerDay: 8,
  gracePeriodInMinutes: 15,
  earlyTimeInMinutes: 180,
  premiums: { overtime: 25, nightShift: 10 },
  workDaysPerWeek: 5,
  workDaysPerMonth: 26,
};

const EMPLOYEE = {
  id: 'emp-night',
  name: 'Nico Santos',
  status: 'Active',
  shift: 'Night Shift',
  salaryType: 'Monthly',
  monthlyBasicSalary: 26000,
  dateHired: '2020-01-01',
};

const computeFor = (sessions: Array<{ clockIn: string; clockOut: string }>) =>
  computePayslipsForPeriod({
    startDate: new Date(2026, 10, 9),
    endDate: new Date(2026, 10, 9),
    payrollType: 'custom',
    selectedPeriod: '1',
    employees: [EMPLOYEE],
    dailyAttendance: [{ id: '2026-11-09', 'emp-night': { sessions, status: 'Present' } }],
    salaryConfig: SALARY_CONFIG,
    shiftTemplates: [],
    leaveRequests: [],
    overtimeRequests: [],
    holidays: [],
    sssContributionTable: [],
    philhealthContributionConfig: {},
    pagibigContributionConfig: {},
    withholdingTaxTable: [],
  })[0];

describe('payroll for an early night-shift arrival', () => {
  it('pays the early hours and does not charge lateness', () => {
    const slip = computeFor([{ clockIn: '17:00', clockOut: '00:00' }]);

    expect(slip.attendanceDays[0]).toMatchObject({
      dateKey: '2026-11-09',
      clockIn: '17:00',
      clockOut: '00:00',
      workedMinutes: 360,
      lateMinutes: 0,
      earlyLeavingMinutes: 120,
    });
    expect(slip.totalWorkHours).toBe(6);
    expect(slip.totalOvertimeMinutes).toBe(0);
  });

  it('pays early time beyond the required day as overtime', () => {
    const slip = computeFor([{ clockIn: '17:00', clockOut: '05:00' }]);

    expect(slip.attendanceDays[0]).toMatchObject({
      workedMinutes: 660,
      lateMinutes: 0,
      earlyLeavingMinutes: 0,
    });
    expect(slip.totalOvertimeMinutes).toBe(180);
    // ₱26,000 / 26 days / 8h = ₱125/h; a 25% premium pays ₱156.25/h.
    expect(slip.overtimeRate).toBe(156.25);
    expect(slip.overtimePay).toBe(468.75);
  });
});
