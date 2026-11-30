/**
 * Payroll computation for the YAMASHITA ERP.
 *
 * Every figure comes from the same attendance the Attendance screen shows:
 * `dailyAttendance/{yyyy-MM-dd}` is a map of employee id → that employee's
 * shift day (a 20:00–05:00 night shift stays on the date it started). Payroll
 * re-reads that collection on every render, so a punch recorded today changes
 * the pending payroll run immediately.
 *
 * Rules applied here:
 *   • Only scheduled work days (Mon–Fri, plus Saturday for a 6-day week) can
 *     become absences. A rest day, a paid leave and a holiday are never one.
 *   • A day is present as soon as any session carries a clock-in.
 *   • A fixed monthly salary is only prorated for real absences, never beyond
 *     the period's own basic pay.
 *   • Night differential uses the minutes actually rendered between 22:00 and
 *     06:00, not a flat per-shift amount.
 */

import { eachDayOfInterval, format, getDay, isValid, parseISO } from 'date-fns';

import {
    calculateSessionsMetrics,
    computeLateAndEarlyMinutes,
    employeeShiftWindow,
    sessionMinutes,
    sessionNetMinutes,
    sessionsFromRecord,
    toMinutes,
    type AttendanceSession,
} from '@/lib/attendance-logic';
import { approvedOvertimeMinutesByDate, creditedOvertimeMinutes, normalizeDateKey } from '@/lib/overtime-requests';
import { roundMoney } from '@/lib/payroll-accounting';
import type { Holiday } from '@/lib/holidayData';

export interface ComputePayslipsParams {
    startDate: Date;
    endDate: Date;
    payrollType: string;
    selectedPeriod: string;
    employees: any[];
    dailyAttendance: any[];
    salaryConfig: any;
    shiftTemplates?: any[];
    leaveRequests: any[];
    overtimeRequests: any[];
    holidays: Holiday[];
    sssContributionTable: any[];
    philhealthContributionConfig: any;
    pagibigContributionConfig: any;
    withholdingTaxTable: any[];
}

export type AttendanceDayStatus = 'Present' | 'Absent' | 'Paid Leave' | 'Holiday';

export interface PayslipDayRecord {
    dateKey: string;
    dayName: string;
    status: AttendanceDayStatus;
    shiftWindow: string;
    holidayName?: string;
    clockIn?: string;
    clockOut?: string;
    workedMinutes: number;
    overtimeMinutes: number;
    lateMinutes: number;
    earlyLeavingMinutes: number;
    nightMinutes: number;
    running?: boolean;
}

/** Keys that hold day-level metadata, never an employee record. */
const RESERVED_DAY_KEYS = new Set([
    'id',
    'date',
    'dateKey',
    'records',
    'lastPunch',
    'createdAt',
    'updatedAt',
    'updatedBy',
    'meta',
    'summary',
    'totalEmployees',
]);

/** Every id an attendance entry may be filed under for this employee. */
export const employeeAttendanceKeys = (employee: any): string[] => {
    const keys = [employee?.id, employee?.employeeId, employee?.empNo, employee?.employeeCode]
        .map((value) => (value === undefined || value === null ? '' : String(value).trim()))
        .filter(Boolean);
    return Array.from(new Set(keys));
};

const lowerKeys = (employee: any) => [{ keys: employeeAttendanceKeys(employee) }]
    .map(({ keys }) => keys.map((key) => key.toLowerCase()));

/**
 * Finds one employee's entry inside a `dailyAttendance/{date}` document.
 * Entries are keyed by the employee's document id, but older imports filed them
 * under the employee number, inside a `records` map/array, or with the id on
 * the record itself — payroll accepts all of them so a shift is never lost.
 */
export const resolveEmployeeDayRecord = (dayDoc: any, employee: any): any | null => {
    if (!dayDoc || typeof dayDoc !== 'object') return null;
    const keys = employeeAttendanceKeys(employee);
    if (!keys.length) return null;
    const lower = new Set(lowerKeys(employee)[0]);

    const matchesRecord = (value: any): boolean => {
        const candidates = [value?.employeeId, value?.empNo, value?.employeeCode, value?.id]
            .map((entry) => (entry === undefined || entry === null ? '' : String(entry).trim().toLowerCase()))
            .filter(Boolean);
        return candidates.some((candidate) => lower.has(candidate));
    };

    const readContainer = (container: any): any | null => {
        if (!container || typeof container !== 'object') return null;
        for (const key of keys) {
            const candidate = container[key];
            if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) return candidate;
        }
        for (const [key, value] of Object.entries(container)) {
            if (RESERVED_DAY_KEYS.has(key)) continue;
            if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
            if (lower.has(key.trim().toLowerCase())) return value;
            if (matchesRecord(value)) return value;
        }
        return null;
    };

    return readContainer(dayDoc) ?? readContainer(dayDoc.records);
};

/** `dailyAttendance` rows indexed by their date key. */
export const indexAttendanceByDate = (dailyAttendance: any[] = []): Map<string, any> => {
    const byDate = new Map<string, any>();
    (dailyAttendance || []).forEach((doc) => {
        if (!doc) return;
        const key = normalizeDateKey(doc.id) || normalizeDateKey(doc.date) || normalizeDateKey(doc.dateKey);
        if (key) byDate.set(key, doc);
    });
    return byDate;
};

/** Minutes of one session that fall inside the 22:00–06:00 night window. */
export const paidNightMinutes = (session: AttendanceSession): number => {
    const gross = sessionMinutes(session);
    if (gross <= 0) return 0;
    const clockIn = toMinutes(session.clockIn);
    if (clockIn === null) return 0;

    const start = clockIn;
    const end = clockIn + gross;
    let overlap = 0;
    for (const [from, to] of [[22 * 60, 24 * 60], [0, 6 * 60]] as const) {
        for (const dayOffset of [0, 24 * 60]) {
            overlap += Math.max(0, Math.min(end, to + dayOffset) - Math.max(start, from + dayOffset));
        }
    }
    // The unpaid break is shared proportionally, so night pay follows paid time.
    return Math.round(overlap * (sessionNetMinutes(session) / gross));
};

const parseDay = (value?: string | null): Date | null => {
    if (!value) return null;
    const parsed = parseISO(String(value));
    return isValid(parsed) ? parsed : null;
};

const isDayCoveredByLeave = (leaves: any[], day: Date): boolean =>
    leaves.some((leave) => {
        const start = parseDay(leave?.startDate);
        const end = parseDay(leave?.endDate) || start;
        return Boolean(start && end && day >= start && day <= end);
    });

const isApprovedStatus = (status: any) => String(status ?? '').trim().toLowerCase() === 'approved';

const leavesForEmployee = (leaveRequests: any[], employee: any): any[] => {
    const ids = employeeAttendanceKeys(employee).map((key) => key.toLowerCase());
    const name = String(employee?.name ?? '').trim().toLowerCase();

    return (leaveRequests || []).filter((request) => {
        if (!request || !isApprovedStatus(request.status)) return false;
        const requestIds = [request.employeeId, request.employeeCode, request.empNo]
            .map((value) => (value === undefined || value === null ? '' : String(value).trim().toLowerCase()))
            .filter(Boolean);
        if (requestIds.length && ids.length && requestIds.some((id) => ids.includes(id))) return true;
        const requestName = String(request.employeeName ?? '').trim().toLowerCase();
        return Boolean(name) && requestName === name;
    });
};

const isRegularHoliday = (holiday: Holiday | undefined) =>
    String(holiday?.type ?? '').trim().toLowerCase().startsWith('regular');

export function computePayslipsForPeriod({
    startDate,
    endDate,
    payrollType,
    selectedPeriod,
    employees,
    dailyAttendance,
    salaryConfig,
    shiftTemplates,
    leaveRequests,
    overtimeRequests,
    holidays,
    sssContributionTable,
    philhealthContributionConfig,
    pagibigContributionConfig,
    withholdingTaxTable,
}: ComputePayslipsParams): any[] {
    const config = salaryConfig || {};
    const periodDays = eachDayOfInterval({ start: startDate, end: endDate });
    const activeEmployees = (employees || []).filter(
        (employee) => employee && (employee.status === 'Active' || employee.status === 'On Leave')
    );

    const attendanceByDate = indexAttendanceByDate(dailyAttendance);

    const holidayByDate = new Map<string, Holiday>();
    (holidays || []).forEach((holiday) => {
        const key = normalizeDateKey(holiday?.date) || (holiday?.date ? format(parseISO(holiday.date), 'yyyy-MM-dd') : '');
        if (key) holidayByDate.set(key, holiday);
    });

    const workHoursPerDay = Number(config.workHoursPerDay) || 8;
    const requiredWorkMinutes = workHoursPerDay * 60;
    const gracePeriod = Number(config.gracePeriodInMinutes ?? 0);
    const workDaysPerWeek = Number(config.workDaysPerWeek) || 5;
    const workDaysPerMonth = Number(config.workDaysPerMonth) || 26;
    const deductionDivisor = payrollType === 'semi-monthly' ? 2 : 1;

    const isScheduledDay = (day: Date) => {
        const weekday = getDay(day);
        if (weekday === 0) return false;
        if (weekday === 6) return workDaysPerWeek >= 6;
        return true;
    };

    return activeEmployees.map((employee) => {
        const monthlyBasicSalary = Number(employee.monthlyBasicSalary) || 0;
        const configuredDailyRate = Number(employee.dailyRate) || 0;
        const configuredHourlyRate = Number(employee.hourlyRate) || 0;
        const configuredOvertimeRate = Number(employee.overtimePay) || 0;

        const effectiveDailyRate = configuredDailyRate > 0
            ? configuredDailyRate
            : monthlyBasicSalary / workDaysPerMonth;
        const effectiveHourlyRate = configuredHourlyRate > 0
            ? configuredHourlyRate
            : effectiveDailyRate / workHoursPerDay;
        const effectiveOvertimeRate = configuredOvertimeRate > 0
            ? configuredOvertimeRate
            : effectiveHourlyRate * ((Number(config.premiums?.overtime) || 125) / 100);

        const employeeShift = employee.shift || employee.schedule || '';
        const shiftWindow = employeeShiftWindow(employee, shiftTemplates || [], config);
        const shiftWindowText = `${shiftWindow.start}–${shiftWindow.end}`;
        const employeeLeaves = leavesForEmployee(leaveRequests || [], employee);
        const approvedOvertimeByDate = approvedOvertimeMinutesByDate(overtimeRequests || [], employee);
        const hireDateKey = normalizeDateKey(employee.dateHired || employee.dateOfJoining || employee.hireDate);

        const attendanceDays: PayslipDayRecord[] = [];
        let scheduledWorkDays = 0;
        let presentDays = 0;
        let presentOnScheduledDays = 0;
        let paidLeaveDays = 0;
        let paidHolidayDays = 0;
        let totalWorkMinutes = 0;
        let totalLateMinutes = 0;
        let totalEarlyLeavingMinutes = 0;
        let totalOvertimeMinutes = 0;
        let totalNightMinutes = 0;
        let holidayPay = 0;

        let totalRgotMinutes = 0;
        let totalRdotMinutes = 0;
        let totalRdnotMinutes = 0;
        let totalHdotMinutes = 0;

        periodDays.forEach((day) => {
            const dateKey = format(day, 'yyyy-MM-dd');
            if (hireDateKey && dateKey < hireDateKey) return;

            const scheduled = isScheduledDay(day);
            if (scheduled) scheduledWorkDays += 1;

            const record = resolveEmployeeDayRecord(attendanceByDate.get(dateKey), employee);
            const sessions = sessionsFromRecord(record, employeeShift, config);
            const hasPunch = sessions.length > 0;

            // A rest day with no punch costs nothing and owes nothing.
            if (!scheduled && !hasPunch) return;

            const holiday = holidayByDate.get(dateKey);
            const onLeave = !hasPunch && isDayCoveredByLeave(employeeLeaves, day);

            let workedMinutes = 0;
            let overtimeMinutes = 0;
            let lateMinutes = 0;
            let earlyLeavingMinutes = 0;
            let nightMinutes = 0;
            let running = false;
            let clockIn: string | undefined;
            let clockOut: string | undefined;

            if (hasPunch) {
                const metrics = calculateSessionsMetrics(sessions, config, employeeShift);
                workedMinutes = metrics.netWorkMinutes;
                clockIn = metrics.clockIn;
                clockOut = metrics.clockOut;
                running = Boolean(metrics.runningSince) && !metrics.clockOut;

                // Hours past the required day only become pay with an approved
                // Overtime Request for that date.
                overtimeMinutes = creditedOvertimeMinutes(
                    metrics.overtimeMinutes,
                    approvedOvertimeByDate.get(dateKey) || 0
                );

                const lateEarly = computeLateAndEarlyMinutes(
                    clockIn,
                    clockOut,
                    shiftWindow,
                    gracePeriod
                );
                lateMinutes = lateEarly.lateMinutes;
                earlyLeavingMinutes = lateEarly.earlyLeavingMinutes;
                nightMinutes = sessions.reduce((sum, session) => sum + paidNightMinutes(session), 0);

                if (holiday) {
                    const premium = isRegularHoliday(holiday)
                        ? (Number(config.premiums?.holiday) || 100) / 100
                        : 0.3;
                    holidayPay += effectiveDailyRate * premium;
                }

                presentDays += 1;
                if (scheduled) presentOnScheduledDays += 1;
                totalWorkMinutes += workedMinutes;
                totalLateMinutes += lateMinutes;
                totalEarlyLeavingMinutes += earlyLeavingMinutes;
                totalOvertimeMinutes += overtimeMinutes;
                totalNightMinutes += nightMinutes;

                totalRgotMinutes += Number(record?.manualRgot) || 0;
                totalRdotMinutes += Number(record?.manualRdot) || 0;
                totalRdnotMinutes += Number(record?.manualRdnot) || 0;
                totalHdotMinutes += Number(record?.manualHdot) || 0;
            } else if (onLeave) {
                paidLeaveDays += 1;
                totalWorkMinutes += requiredWorkMinutes;
            } else if (holiday) {
                // Non-working holidays are paid for a fixed salary and never an absence.
                paidHolidayDays += 1;
                totalWorkMinutes += requiredWorkMinutes;
            }

            const status: AttendanceDayStatus = hasPunch
                ? 'Present'
                : onLeave
                    ? 'Paid Leave'
                    : holiday
                        ? 'Holiday'
                        : 'Absent';

            attendanceDays.push({
                dateKey,
                dayName: format(day, 'EEE'),
                status,
                shiftWindow: shiftWindowText,
                holidayName: holiday?.name,
                clockIn,
                clockOut,
                workedMinutes,
                overtimeMinutes,
                lateMinutes,
                earlyLeavingMinutes,
                nightMinutes,
                running,
            });
        });

        const daysAbsent = Math.max(0, scheduledWorkDays - presentOnScheduledDays - paidLeaveDays - paidHolidayDays);
        const absentHours = daysAbsent * workHoursPerDay;
        const paidDays = presentDays + paidLeaveDays + paidHolidayDays;

        const isFixedSalary = employee.salaryType
            ? employee.salaryType === 'Semi-Monthly' || employee.salaryType === 'Monthly'
            : monthlyBasicSalary > 0;

        let basePayForPeriod = 0;
        if (isFixedSalary) {
            if (payrollType === 'monthly') {
                basePayForPeriod = monthlyBasicSalary;
            } else if (payrollType === 'semi-monthly') {
                basePayForPeriod = monthlyBasicSalary / 2;
            } else {
                // A custom range is paid at the monthly daily rate, never above
                // the full monthly salary.
                basePayForPeriod = Math.min(monthlyBasicSalary, effectiveDailyRate * scheduledWorkDays);
            }
        } else {
            basePayForPeriod = effectiveDailyRate * paidDays;
        }

        // An absence is charged against the period's own basic pay, so a half
        // month of absences costs half a month — not 26ths stacked on a half.
        const periodDailyRate = isFixedSalary && scheduledWorkDays > 0
            ? basePayForPeriod / scheduledWorkDays
            : effectiveDailyRate;
        const absenceDeductions = isFixedSalary && daysAbsent > 0
            ? Math.min(basePayForPeriod, roundMoney(daysAbsent * periodDailyRate))
            : 0;

        const lateDeductionRate = Number(config.lateDeductionPerMinute) || effectiveHourlyRate / 60;
        const earlyLeavingDeductionRate = Number(config.earlyLeavingDeductionPerMinute) || effectiveHourlyRate / 60;
        const lateDeductions = roundMoney(totalLateMinutes * lateDeductionRate);
        const earlyLeavingDeductions = roundMoney(totalEarlyLeavingMinutes * earlyLeavingDeductionRate);
        const overtimePay = roundMoney((totalOvertimeMinutes / 60) * effectiveOvertimeRate);

        const rgotPay = (totalRgotMinutes / 60) * effectiveHourlyRate * 1.25;
        const rdotPay = (totalRdotMinutes / 60) * effectiveHourlyRate * 1.3;
        const rdnotPay = (totalRdnotMinutes / 60) * effectiveHourlyRate * 1.43;
        const hdotPay = (totalHdotMinutes / 60) * effectiveHourlyRate * 2;
        const totalManualAdjustmentPay = rgotPay + rdotPay + rdnotPay + hdotPay;

        const nightDifferential = roundMoney(
            (totalNightMinutes / 60) * effectiveHourlyRate * ((Number(config.premiums?.nightShift) || 10) / 100)
        );

        const allowances = (employee.assignedAllowances || []).map((item: any) => ({
            name: item.name,
            amount: item.type === 'Percentage'
                ? basePayForPeriod * (Number(item.amount) / 100)
                : (Number(item.amount) || 0) / deductionDivisor,
        }));
        const totalAllowances = roundMoney(allowances.reduce((sum: number, item: any) => sum + item.amount, 0));

        const grossPay = roundMoney(
            basePayForPeriod + overtimePay + holidayPay + nightDifferential + totalAllowances + totalManualAdjustmentPay
        );

        // No attendance / earnings in the period means nothing is withheld;
        // partial attendance prorates statutory & tax so a 1-day punch isn't wiped out.
        const earnedAfterAbsences = Math.max(0, grossPay - absenceDeductions);
        const hasEarnings = paidDays > 0 && earnedAfterAbsences > 0;
        const statutoryAttendanceFactor = !hasEarnings
            ? 0
            : isFixedSalary && scheduledWorkDays > 0
                ? Math.min(1, paidDays / scheduledWorkDays)
                : 1;

        const sssBracket = (sssContributionTable || []).find(
            (row) => monthlyBasicSalary >= row.from && monthlyBasicSalary < row.to
        );
        const sssContribution = hasEarnings && sssBracket
            ? roundMoney(((Number(sssBracket.employeeShare) || 0) / deductionDivisor) * statutoryAttendanceFactor)
            : 0;

        let philhealthContribution = 0;
        if (hasEarnings && philhealthContributionConfig?.rate && philhealthContributionConfig?.employeeShareRatio) {
            const minSalary = Number(philhealthContributionConfig.minSalary) || 0;
            const maxSalary = Number(philhealthContributionConfig.maxSalary) || Infinity;
            const philhealthBase = Math.max(minSalary, Math.min(monthlyBasicSalary, maxSalary));
            const totalPremium = philhealthBase * Number(philhealthContributionConfig.rate);
            philhealthContribution = roundMoney(
                ((totalPremium * Number(philhealthContributionConfig.employeeShareRatio)) / deductionDivisor) * statutoryAttendanceFactor
            );
        }

        let pagibigContribution = 0;
        if (hasEarnings && Array.isArray(pagibigContributionConfig?.brackets)) {
            const bracket = pagibigContributionConfig.brackets.find(
                (row: any) => monthlyBasicSalary >= row.from && monthlyBasicSalary <= row.to
            );
            if (bracket) {
                const salaryBase = bracket.cap ? Math.min(monthlyBasicSalary, bracket.cap) : monthlyBasicSalary;
                pagibigContribution = roundMoney(((salaryBase * Number(bracket.employeeRate || 0)) / deductionDivisor) * statutoryAttendanceFactor);
            }
        }

        // The tax table is monthly, so the per-cutoff shares are scaled back up.
        const monthlyStatutory = (sssBracket ? Number(sssBracket.employeeShare) || 0 : 0)
            + philhealthContribution * deductionDivisor
            + pagibigContribution * deductionDivisor;
        const taxableIncomeForMonth = monthlyBasicSalary - monthlyStatutory;
        const taxBracket = (withholdingTaxTable || []).find(
            (row) => taxableIncomeForMonth >= row.from && taxableIncomeForMonth < row.to
        );
        let withholdingTax = 0;
        if (hasEarnings && taxBracket) {
            const taxForMonth = Number(taxBracket.fixed || 0)
                + (taxableIncomeForMonth - Number(taxBracket.excessOver || 0)) * Number(taxBracket.rate || 0);
            withholdingTax = roundMoney((Math.max(0, taxForMonth) / deductionDivisor) * statutoryAttendanceFactor);
        }

        const totalStatutoryDeductions = sssContribution + philhealthContribution + pagibigContribution;

        const otherDeductions = (employee.assignedDeductions || []).map((item: any) => ({
            name: item.name,
            amount: (item.type === 'Percentage'
                ? basePayForPeriod * (Number(item.amount) / 100)
                : Number(item.amount) || 0) / (payrollType === 'monthly' ? 1 : deductionDivisor),
        }));
        const totalOtherDeductions = roundMoney(
            otherDeductions.reduce((sum: number, item: any) => sum + item.amount, 0)
        );

        const loanDeductionDivisor = payrollType === 'semi-monthly' && config.deductLoanEveryCutoff ? 2 : 1;
        const isLoanDeductionPeriod = payrollType !== 'semi-monthly'
            || Boolean(config.deductLoanEveryCutoff)
            || (selectedPeriod === '2' && !config.deductLoanEveryCutoff);

        const loanPayments = isLoanDeductionPeriod
            ? (employee.assignedLoans || [])
                .filter((loan: any) => loan.status === 'Active')
                .map((loan: any) => ({
                    name: loan.name,
                    amount: roundMoney((Number(loan.monthlyAmortization) || 0) / loanDeductionDivisor),
                }))
            : [];
        const totalLoanPayments = roundMoney(loanPayments.reduce((sum: number, item: any) => sum + item.amount, 0));

        // Payroll never collects more than the gross it pays.
        const totalDeductions = roundMoney(Math.min(
            grossPay,
            totalStatutoryDeductions
            + withholdingTax
            + totalOtherDeductions
            + totalLoanPayments
            + lateDeductions
            + earlyLeavingDeductions
            + absenceDeductions
        ));
        const netPay = roundMoney(Math.max(0, grossPay - totalDeductions));

        return {
            numericId: employee.id,
            employeeId: employee.employeeId,
            empNo: employee.empNo || '',
            employeeName: employee.name,
            employeeEmail: employee.email,
            employeeRole: employee.role,
            monthlySalary: monthlyBasicSalary,
            dailyRate: roundMoney(effectiveDailyRate),
            hourlyRate: roundMoney(effectiveHourlyRate),
            basePay: roundMoney(basePayForPeriod),
            allowances,
            totalAllowances,
            overtimePay,
            holidayPay: roundMoney(holidayPay),
            nightDifferential,
            grossPay,
            sssContribution,
            philhealthContribution,
            pagibigContribution,
            withholdingTax,
            lateDeductions,
            earlyLeavingDeductions,
            absenceDeductions,
            otherDeductions,
            totalOtherDeductions,
            loanPayments,
            totalLoanPayments,
            totalDeductions,
            netPay,
            daysWorked: paidDays,
            daysPresent: presentDays,
            scheduledWorkDays,
            totalWorkHours: totalWorkMinutes / 60,
            paidLeaveDays,
            paidHolidayDays,
            totalLateMinutes,
            totalEarlyLeavingMinutes,
            totalOvertimeMinutes,
            totalRgotMinutes,
            totalRdotMinutes,
            totalRdnotMinutes,
            totalHdotMinutes,
            rgotPay: roundMoney(rgotPay),
            rdotPay: roundMoney(rdotPay),
            rdnotPay: roundMoney(rdnotPay),
            hdotPay: roundMoney(hdotPay),
            totalNightMinutes,
            daysAbsent,
            absentHours,
            attendanceDays,
            profilePicture: employee.profilePicture,
        };
    });
}
