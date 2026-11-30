import { describe, expect, it } from 'vitest';
import { buildPayslipPdfBase64, payslipFileName } from '@/lib/payslip-pdf';

const payslip = {
    employeeName: 'Maria Santos',
    runId: 'Payroll-2026-011',
    runPeriod: 'Nov 1, 2026 - Nov 15, 2026',
    runDate: '2026-11-16',
    basePay: 12000,
    allowances: [{ name: 'Rice allowance', amount: 1000 }],
    overtimePay: 570.5,
    holidayPay: 0,
    nightDifferential: 0,
    grossPay: 13570.5,
    sssContribution: 675,
    philhealthContribution: 337.5,
    pagibigContribution: 200,
    withholdingTax: 620,
    lateDeductions: 0,
    earlyLeavingDeductions: 0,
    otherDeductions: [{ name: 'Uniform', amount: 137.5 }],
    loanPayments: [{ name: 'SSS loan', amount: 200 }],
    totalDeductions: 2170,
    netPay: 11400.5,
    daysWorked: 10,
    totalWorkHours: 80,
    paidLeaveDays: 0,
};

describe('buildPayslipPdfBase64', () => {
    it('produces a base64 PDF for one payslip', async () => {
        const base64 = await buildPayslipPdfBase64(payslip, {
            companyName: 'Yamashita Mold Philippines Corporation',
        });

        // Base64 of the "%PDF-" magic bytes.
        expect(base64.startsWith('JVBERi0')).toBe(true);
        expect(base64.length).toBeGreaterThan(3000);
        expect(base64).not.toContain('data:');
    });

    it('names the attachment after the run and employee', () => {
        expect(payslipFileName('Payroll-2026-011', 'Maria Santos')).toBe(
            'Payslip-Payroll-2026-011-Maria_Santos.pdf'
        );
        expect(payslipFileName(undefined, undefined)).toBe('Payslip-payslip-employee.pdf');
    });
});
