import { describe, expect, it } from 'vitest';
import { computePayslipsForPeriod } from '../payroll-compute';
import { roundMoney } from '../payroll-accounting';

const BASE_CONFIG = {
    workHoursPerDay: 8,
    gracePeriodInMinutes: 15,
    earlyTimeInMinutes: 180,
    premiums: { overtime: 25, nightShift: 10, holiday: 100 },
    workDaysPerWeek: 5,
    workDaysPerMonth: 26,
    deductLoanEveryCutoff: true,
};

const EMPLOYEE = {
    id: 'emp-recon',
    employeeId: 'YMP-EMP-876',
    empNo: '876',
    name: 'Arnaldo, Ma. Veronica Bobiles',
    email: 'veronica@example.com',
    status: 'Active',
    shift: 'Day Shift',
    salaryType: 'Semi-Monthly',
    monthlyBasicSalary: 15000,
    dateHired: '2025-04-21',
    assignedAllowances: [
        { name: 'Rice Subsidy', type: 'Fixed', amount: 1500 },
        { name: 'Performance Bonus', type: 'Percentage', amount: 3.33 },
    ],
    assignedDeductions: [
        { name: 'Union Dues', type: 'Percentage', amount: 2 },
        { name: 'Uniform', type: 'Fixed', amount: 300 },
    ],
    assignedLoans: [
        { name: 'Company Loan', status: 'Active', monthlyAmortization: 1000 },
    ],
};

describe('payroll computation reconciliation', () => {
    it('reconciles every displayed earning and deduction line to the exact centavo', () => {
        const slip = computePayslipsForPeriod({
            startDate: new Date(2026, 9, 26),
            endDate: new Date(2026, 10, 10),
            payrollType: 'semi-monthly',
            selectedPeriod: '1',
            employees: [EMPLOYEE],
            dailyAttendance: [
                { id: '2026-10-26', 'emp-recon': { sessions: [{ clockIn: '08:00', clockOut: '19:00' }], status: 'Present' } },
                { id: '2026-10-27', 'emp-recon': { sessions: [{ clockIn: '08:30', clockOut: '17:00' }], status: 'Present' } },
                { id: '2026-10-28', 'emp-recon': { sessions: [{ clockIn: '08:00', clockOut: '16:30' }], status: 'Present' } },
            ],
            salaryConfig: BASE_CONFIG,
            shiftTemplates: [],
            leaveRequests: [],
            overtimeRequests: [],
            holidays: [],
            sssContributionTable: [{ from: 0, to: 20000, employeeShare: 675 }],
            philhealthContributionConfig: { rate: 0.05, employeeShareRatio: 0.5, minSalary: 10000, maxSalary: 100000 },
            pagibigContributionConfig: { brackets: [{ from: 0, to: 100000, employeeRate: 0.02, cap: 10000 }] },
            withholdingTaxTable: [],
        })[0];

        // Daily and hourly rates exposed cleanly
        expect(slip.dailyRate).toBe(roundMoney(15000 / 26));
        expect(slip.hourlyRate).toBe(roundMoney(15000 / 26 / 8));

        // Percentage deduction is 2% of semi-monthly basic pay (7500) = 150.00 (not double-divided)
        expect(slip.otherDeductions).toEqual([
            { name: 'Union Dues', amount: 150 },
            { name: 'Uniform', amount: 150 },
        ]);

        // Visible earnings sum equals grossPay to the exact centavo
        const earningsSum = roundMoney(
            slip.basePay +
            slip.overtimePay +
            slip.holidayPay +
            slip.nightDifferential +
            slip.rgotPay +
            slip.rdotPay +
            slip.rdnotPay +
            slip.hdotPay +
            slip.allowances.reduce((s: number, a: any) => s + a.amount, 0)
        );
        expect(earningsSum).toBe(slip.grossPay);

        // Visible deductions sum equals rawTotalDeductions to the exact centavo
        const deductionsSum = roundMoney(
            slip.withholdingTax +
            slip.sssContribution +
            slip.philhealthContribution +
            slip.pagibigContribution +
            slip.lateDeductions +
            slip.earlyLeavingDeductions +
            slip.absenceDeductions +
            slip.otherDeductions.reduce((s: number, d: any) => s + d.amount, 0) +
            slip.loanPayments.reduce((s: number, l: any) => s + l.amount, 0)
        );
        expect(deductionsSum).toBe(slip.rawTotalDeductions);
        expect(slip.totalDeductions).toBe(Math.min(slip.grossPay, slip.rawTotalDeductions));
        expect(slip.netPay).toBe(roundMoney(slip.grossPay - slip.totalDeductions));
    });

    it('flags isDeductionsCapped when raw deductions exceed gross pay', () => {
        const heavyDeductionEmployee = {
            ...EMPLOYEE,
            assignedAllowances: [],
            assignedLoans: [
                { name: 'Company Loan', status: 'Active', monthlyAmortization: 6000 },
            ],
        };
        const slip = computePayslipsForPeriod({
            startDate: new Date(2026, 9, 26),
            endDate: new Date(2026, 10, 10),
            payrollType: 'semi-monthly',
            selectedPeriod: '1',
            employees: [heavyDeductionEmployee],
            dailyAttendance: [],
            salaryConfig: BASE_CONFIG,
            shiftTemplates: [],
            leaveRequests: [],
            overtimeRequests: [],
            holidays: [],
            sssContributionTable: [],
            philhealthContributionConfig: {},
            pagibigContributionConfig: {},
            withholdingTaxTable: [],
        })[0];

        // Absence deductions + loan amortization + other deductions exceed gross pay
        expect(slip.isDeductionsCapped).toBe(true);
        expect(slip.rawTotalDeductions).toBeGreaterThan(slip.grossPay);
        expect(slip.totalDeductions).toBe(slip.grossPay);
        expect(slip.netPay).toBe(0);
    });
});
