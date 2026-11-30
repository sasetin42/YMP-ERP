import type { Payslip } from '@/lib/payrollData';

/**
 * Builds a single-payslip PDF and returns it as base64 (no data-URI prefix), so
 * the payroll email flow can attach it and the browser can download it.
 *
 * jsPDF and its table plugin are imported on demand: this module is pulled into
 * the payroll page, which must not ship the PDF engine in its first-load JS.
 */

export interface PayslipPdfContext {
    companyName?: string;
    employeeName?: string;
}

const money = (value: unknown) =>
    Number(value || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

export function payslipFileName(runId: string | undefined, employeeName: string | undefined): string {
    const safeName = String(employeeName || 'employee').replace(/[^\w.-]+/g, '_').slice(0, 40);
    const safeRun = String(runId || 'payslip').replace(/[^\w.-]+/g, '_').slice(0, 40);
    return `Payslip-${safeRun}-${safeName}.pdf`;
}

export async function buildPayslipPdfBase64(
    payslip: Payslip | Record<string, unknown>,
    context: PayslipPdfContext = {}
): Promise<string> {
    const jspdfModule: any = await import('jspdf');
    // The ESM build defaults to the constructor; the CJS build exposes `jsPDF`.
    const JsPDF = jspdfModule.jsPDF ?? jspdfModule.default?.jsPDF ?? jspdfModule.default;
    await import('jspdf-autotable');

    const slip: any = payslip || {};
    const companyName = context.companyName || 'Yamashita Mold Philippines Corporation';
    const employeeName = slip.employeeName || context.employeeName || 'Employee';

    const doc = new JsPDF('p', 'mm', 'a4');

    doc.setFontSize(14);
    doc.text(companyName, 14, 18);
    doc.setFontSize(11);
    doc.text('Payslip', 14, 26);
    doc.setFontSize(9);
    doc.text(`Employee: ${employeeName}`, 14, 33);
    doc.text(`Period: ${slip.runPeriod || slip.period || 'N/A'}`, 14, 39);
    doc.text(`Run date: ${slip.runDate || 'N/A'}   Run: ${slip.runId || 'N/A'}`, 14, 45);

    (doc as any).autoTable({
        startY: 51,
        head: [['Earnings', 'Amount']],
        body: [
            ['Basic pay', money(slip.basePay)],
            ...((slip.allowances || []) as any[]).map((item) => [item.name, money(item.amount)]),
            ['Overtime', money(slip.overtimePay)],
            ['Holiday pay', money(slip.holidayPay)],
            ...((Array.isArray(slip.holidayDays) ? slip.holidayDays : []) as any[]).map((holiday) => [
                `Holiday - ${holiday.dateKey} ${holiday.name} (${holiday.type})`,
                holiday.worked ? money(holiday.amount) : 'paid day off',
            ]),
            ['Night differential', money(slip.nightDifferential)],
        ],
        foot: [['Gross pay', money(slip.grossPay)]],
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: [37, 99, 235] },
        footStyles: { fillColor: [226, 232, 240], textColor: 20, fontStyle: 'bold' },
    });

    let deductionsStartY = ((doc as any).lastAutoTable?.finalY || 70) + 6;
    if (deductionsStartY > 220) {
        doc.addPage();
        deductionsStartY = 20;
    }

    (doc as any).autoTable({
        startY: deductionsStartY,
        head: [['Deductions', 'Amount']],
        body: [
            ['SSS', money(slip.sssContribution)],
            ['PhilHealth', money(slip.philhealthContribution)],
            ['Pag-IBIG', money(slip.pagibigContribution)],
            ['Withholding tax', money(slip.withholdingTax)],
            ['Late', money(slip.lateDeductions)],
            ['Early leaving', money(slip.earlyLeavingDeductions)],
            ...((slip.otherDeductions || []) as any[]).map((item) => [item.name, money(item.amount)]),
            ...((slip.loanPayments || []) as any[]).map((item) => [`Loan - ${item.name}`, money(item.amount)]),
        ],
        foot: [['Total deductions', money(slip.totalDeductions)]],
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: [220, 38, 38] },
        footStyles: { fillColor: [254, 226, 226], textColor: 20, fontStyle: 'bold' },
    });

    let netPayY = ((doc as any).lastAutoTable?.finalY || 150) + 10;
    if (netPayY > 270) {
        doc.addPage();
        netPayY = 20;
    }

    doc.setFontSize(12);
    doc.text(`Net pay: PHP ${money(slip.netPay)}`, 14, netPayY);
    doc.setFontSize(8);
    doc.text(
        `Days worked: ${slip.daysWorked ?? 0}   Hours: ${Number(slip.totalWorkHours || 0).toFixed(2)}   Paid leave: ${slip.paidLeaveDays ?? 0}   Holidays: ${(slip.paidHolidayDays ?? 0) + (slip.workedHolidayDays ?? 0)}`,
        14,
        netPayY + 6
    );

    const dataUri = String(doc.output('datauristring'));
    return dataUri.slice(dataUri.indexOf(',') + 1);
}
