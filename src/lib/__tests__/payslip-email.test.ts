import { describe, expect, it, vi } from 'vitest';

const { sendEmailMock } = vi.hoisted(() => ({ sendEmailMock: vi.fn() }));

vi.mock('@/lib/cloudFunctions', () => ({ sendEmail: sendEmailMock }));
vi.mock('@/lib/payslip-pdf', () => ({
    buildPayslipPdfBase64: vi.fn(async () => 'JVBERi0xLjQK'),
    payslipFileName: (runId: string, name: string) =>
        `Payslip-${runId}-${String(name).replace(/\s+/g, '_')}.pdf`,
}));

import { emailPayrollPayslips } from '@/lib/payslip-email';

// Partial fixtures: the emailer only reads the fields asserted below.
const run: any = {
    id: 'Payroll-2026-011',
    period: 'Nov 1, 2026 - Nov 15, 2026',
    runDate: '2026-11-16',
    payslips: [
        {
            employeeName: 'Maria Santos',
            employeeEmail: 'maria@example.com',
            basePay: 12000,
            totalDeductions: 1970,
            netPay: 11600.5,
            grossPay: 13570.5,
            allowances: [{ name: 'Rice allowance', amount: 1000 }],
        },
        {
            employeeName: 'Juan Dela Cruz',
            employeeEmail: 'juan@example.com',
            basePay: 10000,
            totalDeductions: 1500,
            netPay: 8500,
            grossPay: 10000,
        },
        {
            // No address on file: must be skipped, not failed.
            employeeName: 'No Email',
            employeeEmail: '',
            netPay: 0,
        },
    ],
};

describe('emailPayrollPayslips', () => {
    it('emails each employee their own payslip PDF and skips missing addresses', async () => {
        sendEmailMock.mockReset();
        sendEmailMock.mockResolvedValue({ success: true, message: 'sent', provider: 'smtp' });

        const summary = await emailPayrollPayslips({
            run,
            companyName: 'Yamashita Mold Philippines Corporation',
        });

        expect(summary).toMatchObject({ total: 3, sent: 2, failed: 0, skipped: 1 });
        expect(sendEmailMock).toHaveBeenCalledTimes(2);

        const [firstCall, secondCall] = sendEmailMock.mock.calls;
        expect(firstCall[0].to).toBe('maria@example.com');
        expect(secondCall[0].to).toBe('juan@example.com');

        const attachment = firstCall[0].attachments[0];
        expect(attachment.contentType).toBe('application/pdf');
        expect(attachment.filename).toContain('Payroll-2026-011');
        expect(attachment.content).toBe('JVBERi0xLjQK');

        expect(firstCall[0].templateKey).toBe('payslip');
        expect(firstCall[0].templateData).toMatchObject({
            employeeName: 'Maria Santos',
            payPeriod: 'Nov 1, 2026 - Nov 15, 2026',
            netPay: '11,600.50',
            currency: 'PHP',
        });
    });

    it('counts provider refusals as failures without throwing', async () => {
        sendEmailMock.mockReset();
        sendEmailMock.mockResolvedValue({
            success: false,
            message: 'Email provider is not configured.',
        });

        const summary = await emailPayrollPayslips({ run });

        expect(summary).toMatchObject({ total: 3, sent: 0, failed: 2, skipped: 1 });
        expect(summary.outcomes[0].message).toContain('not configured');
    });

    it('survives a callable error for one employee and keeps going', async () => {
        sendEmailMock.mockReset();
        sendEmailMock
            .mockRejectedValueOnce(new Error('network down'))
            .mockResolvedValueOnce({ success: true, message: 'sent', provider: 'resend' });

        const summary = await emailPayrollPayslips({ run });

        expect(summary).toMatchObject({ total: 3, sent: 1, failed: 1, skipped: 1 });
        expect(summary.outcomes[0].message).toContain('network down');
    });
});
