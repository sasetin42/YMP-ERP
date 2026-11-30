
export interface Payslip {
    numericId: number;
    employeeId: string;
    employeeName: string;
    employeeEmail: string;
    employeeRole: string;
    monthlySalary: number;
    basePay: number;
    allowances: { name: string; amount: number }[];
    totalAllowances: number;
    overtimePay: number;
    holidayPay: number;
    paidHolidayDays?: number;
    workedHolidayDays?: number;
    /** Every holiday in the period that was paid or worked, for the payslip breakdown. */
    holidayDays?: {
        dateKey: string;
        name: string;
        type: string;
        kind: 'regular' | 'special' | 'company';
        worked: boolean;
        amount: number;
    }[];
    nightDifferential: number;
    grossPay: number;
    sssContribution: number;
    philhealthContribution: number;
    pagibigContribution: number;
    withholdingTax: number;
    lateDeductions: number;
    earlyLeavingDeductions: number;
    absenceDeductions?: number;
    otherDeductions: { name: string; amount: number }[];
    totalOtherDeductions: number;
    loanPayments: { name: string; amount: number }[];
    totalLoanPayments: number;
    totalDeductions: number;
    netPay: number;
    daysWorked: number;
    totalWorkHours: number;
    paidLeaveDays: number;
    totalLateMinutes: number;
    totalEarlyLeavingMinutes: number;
    totalOvertimeMinutes: number;
    totalRgotMinutes?: number;
    totalRdotMinutes?: number;
    totalRdnotMinutes?: number;
    totalHdotMinutes?: number;
    rgotPay?: number;
    rdotPay?: number;
    rdnotPay?: number;
    hdotPay?: number;
    daysAbsent: number;
    absentHours: number;
    paymentStatus?: 'Paid' | 'Pending'; // New field for individual payslip status
}

export interface PayrollRun {
    id: string; // The Firestore document ID
    period: string; // e.g., "Jun 26, 2025 - Jul 10, 2025"
    runDate: string; // YYYY-MM-DD
    totalPayout: number;
    status: "Completed" | "Pending";
    payslips: Payslip[];
    cutoff?: '1st Cutoff' | '2nd Cutoff' | 'Monthly' | 'Custom';
    journalEntryId?: string;
    paymentJournalEntryId?: string;
    accountingStatus?: 'Posted' | 'Paid';
    paidAt?: string;
}
