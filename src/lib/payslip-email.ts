import { sendEmail } from '@/lib/cloudFunctions';
import type { PayrollRun } from '@/lib/payrollData';
import { buildPayslipPdfBase64, payslipFileName } from '@/lib/payslip-pdf';

/**
 * Emails every employee in a completed payroll run their own payslip PDF.
 *
 * Delivery goes through the existing `sendEmail` Cloud Function, which resolves
 * the `payslip` email template and the SMTP/Resend configuration saved in
 * System Settings. Employees without a valid address on their payslip are
 * skipped and reported, never treated as a hard failure for the whole run.
 */

export interface PayslipEmailInput {
    run: Pick<PayrollRun, 'id' | 'period' | 'runDate' | 'payslips'>;
    companyName?: string;
    currency?: string;
}

export interface PayslipEmailOutcome {
    employeeName: string;
    recipient: string;
    success: boolean;
    message: string;
    provider?: string;
}

export interface PayslipEmailSummary {
    /** Payslips considered: sent + failed + skipped. */
    total: number;
    sent: number;
    failed: number;
    skipped: number;
    outcomes: PayslipEmailOutcome[];
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const money = (value: unknown) =>
    Number(value || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

export async function emailPayrollPayslips({
    run,
    companyName = '',
    currency = 'PHP',
}: PayslipEmailInput): Promise<PayslipEmailSummary> {
    const payslips = (run?.payslips || []) as any[];
    const summary: PayslipEmailSummary = {
        total: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        outcomes: [],
    };

    for (const payslip of payslips) {
        summary.total += 1;

        const recipient = String(payslip?.employeeEmail || '').trim();
        const employeeName = String(payslip?.employeeName || 'Employee');

        if (!EMAIL_PATTERN.test(recipient)) {
            summary.skipped += 1;
            summary.outcomes.push({
                employeeName,
                recipient,
                success: false,
                message: 'No valid email address on the payslip.',
            });
            continue;
        }

        try {
            const pdfBase64 = await buildPayslipPdfBase64(payslip, {
                companyName,
                employeeName,
            });

            const period = run.period || payslip?.runPeriod || '';
            const result = await sendEmail({
                to: recipient,
                subject: `Your ${period} payslip`,
                body: [
                    `Hello ${employeeName},`,
                    '',
                    `Your payslip for ${period} is attached to this email.`,
                    '',
                    `Gross pay: ${currency} ${money(payslip?.grossPay)}`,
                    `Deductions: ${currency} ${money(payslip?.totalDeductions)}`,
                    `Net pay: ${currency} ${money(payslip?.netPay)}`,
                    '',
                    'Please review it and contact HR or Payroll within the next cutoff if anything looks wrong.',
                    '',
                    `Regards,`,
                    companyName || 'Payroll',
                ].join('\n'),
                templateKey: 'payslip',
                templateData: {
                    employeeName,
                    payPeriod: period,
                    payDate: run.runDate || payslip?.runDate || '',
                    grossPay: money(payslip?.grossPay),
                    deductions: money(payslip?.totalDeductions),
                    netPay: money(payslip?.netPay),
                    currency,
                    companyName,
                },
                attachments: [
                    {
                        filename: payslipFileName(run.id, employeeName),
                        content: pdfBase64,
                        contentType: 'application/pdf',
                    },
                ],
            });

            if (result.success) {
                summary.sent += 1;
                summary.outcomes.push({
                    employeeName,
                    recipient,
                    success: true,
                    message: result.message,
                    provider: result.provider,
                });
            } else {
                summary.failed += 1;
                summary.outcomes.push({
                    employeeName,
                    recipient,
                    success: false,
                    message: result.message || 'The email provider rejected the message.',
                    provider: result.provider,
                });
            }
        } catch (error) {
            summary.failed += 1;
            summary.outcomes.push({
                employeeName,
                recipient,
                success: false,
                message: error instanceof Error ? error.message : 'Payslip email failed.',
            });
        }
    }

    return summary;
}
