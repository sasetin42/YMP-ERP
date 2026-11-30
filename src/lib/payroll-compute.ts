/**
 * Payroll computation for the YAMASHITA ERP.
 *
 * Every figure comes from the same attendance the Attendance screen shows:
 * `dailyAttendance/{yyyy-MM-dd}` is a map of employee document id → that
 * employee's shift day (a 20:00–05:00 night shift stays on the date it
 * started). Payroll re-reads that collection on every render, so a punch
 * recorded today changes the pending payroll run immediately.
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

import { differenceInDays, eachDayOfInterval, format, isValid, parse, parseISO } from 'date-fns';

import {
    calculateSessionsMetrics,
    computeLateAndEarlyMinutes,
    employeeShiftWindow,
    resolveEarlyTimeInMinutes,
    sessionMinutes,
    sessionNetMinutes,
    sessionsFromRecord,
    toMinutes,
    type AttendanceSession,
} from '@/lib/attendance-logic';
import { approvedOvertimeMinutesByDate, normalizeDateKey } from '@/lib/overtime-requests';
import { roundMoney } from '@/lib/payroll-accounting';
import { calculateSalaryRates, isScheduledWorkday, resolveSalaryConfig } from '@/lib/salary-rates';
import { resolveHolidayKind, type Holiday, type HolidayKind } from '@/lib/holidayData';
import { getHolidayCalendar } from '@/lib/philippine-holidays';

/**
 * Premiums are stored as the percentage added on top of the base rate, which
 * is also how HRM Setup and the employee form read them: overtime 25 → 1.25×,
 * night differential 10 → 10% of the hourly rate.
 */
export const DEFAULT_OVERTIME_PREMIUM_PERCENT = 25;
export const DEFAULT_NIGHT_PREMIUM_PERCENT = 10;
export const DEFAULT_REGULAR_HOLIDAY_PREMIUM_PERCENT = 100;
export const SPECIAL_HOLIDAY_PREMIUM_PERCENT = 30;
/** HRM Setup default for a company holiday; 0 means a paid day off with no work premium. */
export const DEFAULT_COMPANY_HOLIDAY_PREMIUM_PERCENT = 30;

/** A stored percentage, or the default when the setting is missing/invalid. */
const resolvePremiumPercent = (value: unknown, fallback: number): number => {
    const percent = Number(value);
    return Number.isFinite(percent) && percent >= 0 ? percent : fallback;
};

export interface PayslipHolidayRecord {
    dateKey: string;
    name: string;
    type: Holiday['type'];
    kind: HolidayKind;
    /** True when the employee rendered work on the holiday. */
    worked: boolean;
    /** Extra holiday premium paid on top of the day's basic pay (0 for a paid day off). */
    amount: number;
}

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
}

/** Ids a leave request may use to name this employee. */
const employeeLeaveKeys = (employee: any): string[] => {
    const keys = [employee?.id, employee?.employeeId, employee?.empNo, employee?.employeeCode]
        .map((value) => (value === undefined || value === null ? '' : String(value).trim()))
        .filter(Boolean);
    return Array.from(new Set(keys));
};

/**
 * Finds one employee's entry inside a `dailyAttendance/{date}` document.
 *
 * Every writer files the entry under the employee's document id (see
 * `buildAttendanceDayWrite`), so this is a single key read.
 */
export const resolveEmployeeDayRecord = (dayDoc: any, employee: any): any | null => {
    if (!dayDoc || typeof dayDoc !== 'object') return null;
    const key = employee?.id === undefined || employee?.id === null ? '' : String(employee.id);
    if (!key) return null;

    const record = dayDoc[key];
    return record && typeof record === 'object' && !Array.isArray(record) ? record : null;
};

/** `dailyAttendance` rows indexed by their date key (`2026-11-27`). */
export const indexAttendanceByDate = (dailyAttendance: any[] = []): Map<string, any> => {
    const byDate = new Map<string, any>();
    (dailyAttendance || []).forEach((doc) => {
        const key = doc ? normalizeDateKey(doc.id) : '';
        if (key) byDate.set(key, doc);
    });
    return byDate;
};

const rangeOverlap = (start: number, end: number, from: number, to: number): number =>
    Math.max(0, Math.min(end, to) - Math.max(start, from));

/**
 * Minutes of one session that fall inside the 22:00–06:00 night window.
 *
 * `sessionMinutes` wraps at midnight but does not cap the length, so each
 * night slice is checked on the clock-in's day and again one day later.
 */
export const paidNightMinutes = (session: AttendanceSession): number => {
    const gross = sessionMinutes(session);
    const clockIn = toMinutes(session.clockIn);
    if (gross <= 0 || clockIn === null) return 0;

    const start = clockIn;
    const end = clockIn + gross;
    let overlap = 0;
    for (const [from, to] of [[22 * 60, 24 * 60], [0, 6 * 60]] as const) {
        overlap += rangeOverlap(start, end, from, to);
        overlap += rangeOverlap(start, end, from + 24 * 60, to + 24 * 60);
    }

    // The unpaid break is shared proportionally, so night pay follows paid time.
    const scaled = Math.round(overlap * (sessionNetMinutes(session) / gross));
    return Number.isFinite(scaled) && scaled > 0 ? scaled : 0;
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
    const ids = employeeLeaveKeys(employee).map((key) => key.toLowerCase());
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
    resolveHolidayKind(holiday?.type) === 'regular';

export interface ParsedPayrollPeriod {
    startDate: Date;
    endDate: Date;
    payrollType: string;
    selectedPeriod: string;
}

/** Parses a payroll run's period string (e.g. `"Oct 26, 2026 - Nov 10, 2026"`) into period parameters. */
export function parsePayrollPeriod(run: any): ParsedPayrollPeriod | null {
    if (!run?.period) return null;
    const parts = String(run.period).split(/\s*-\s*/);
    if (parts.length !== 2) return null;

    const parsePart = (raw: string) => {
        const trimmed = raw.trim();
        const fmt = parse(trimmed, 'MMM d, yyyy', new Date());
        if (isValid(fmt)) return fmt;
        const iso = parseISO(trimmed);
        return isValid(iso) ? iso : null;
    };

    const startDate = parsePart(parts[0]);
    const endDate = parsePart(parts[1]);
    if (!startDate || !endDate || startDate > endDate) return null;

    const spanDays = differenceInDays(endDate, startDate) + 1;
    const payrollType = run.cutoff === 'Monthly' || spanDays > 20 ? 'monthly' : 'semi-monthly';
    const selectedPeriod =
        run.cutoff === '2nd Cutoff'
            ? '2'
            : run.cutoff === '1st Cutoff'
                ? '1'
                : endDate.getDate() >= 20
                    ? '2'
                    : '1';

    return { startDate, endDate, payrollType, selectedPeriod };
}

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
    const rawConfig = salaryConfig || {};
    const config = resolveSalaryConfig(salaryConfig);
    const periodDays = eachDayOfInterval({ start: startDate, end: endDate });
    const activeEmployees = (employees || []).filter(
        (employee) => employee && (employee.status === 'Active' || employee.status === 'On Leave')
    );

    const attendanceByDate = indexAttendanceByDate(dailyAttendance);

    // Statutory Philippine presets (including Holy Week and National Heroes Day)
    // with the company's saved holidays layered on top by date.
    const holidayYears: number[] = [];
    for (let year = startDate.getFullYear(); year <= endDate.getFullYear(); year += 1) {
        holidayYears.push(year);
    }
    const holidayByDate = new Map<string, Holiday>(
        getHolidayCalendar(holidays, holidayYears).map((holiday) => [holiday.date, holiday])
    );

    const workHoursPerDay = config.workHoursPerDay;
    const requiredWorkMinutes = workHoursPerDay * 60;
    const gracePeriod = Number(rawConfig.gracePeriodInMinutes ?? config.gracePeriodInMinutes ?? 0);
    const earlyTimeInMinutes = resolveEarlyTimeInMinutes(config);
    const deductionDivisor = payrollType === 'semi-monthly' ? 2 : 1;

    const isScheduledDay = (day: Date) => isScheduledWorkday(day, config);

    return activeEmployees.map((employee) => {
        const configuredDailyRate = Number(employee.dailyRate) || 0;
        const configuredHourlyRate = Number(employee.hourlyRate) || 0;
        const configuredOvertimeRate = Number(employee.overtimePay) || 0;

        // Derive rates live from HRM Setup config using `salary` + `salaryType`
        // (falling back to stored `monthlyBasicSalary` for legacy/test objects),
        // so updating divisors, work hours, or OT/night/holiday premiums in HRM Setup
        // takes effect immediately across Monthly, Semi-Monthly, Weekly, and Daily staff.
        const rawSalaryInput = Number(employee.salary) > 0
            ? Number(employee.salary)
            : Number(employee.monthlyBasicSalary) || 0;
        const rawSalaryType = Number(employee.salary) > 0 && employee.salaryType
            ? employee.salaryType
            : 'Monthly';
        const liveRates = calculateSalaryRates(rawSalaryInput, rawSalaryType, config);

        const monthlyBasicSalary = liveRates.monthlyBasicSalary;
        const effectiveDailyRate = liveRates.dailyRate > 0 ? liveRates.dailyRate : configuredDailyRate;
        const effectiveHourlyRate = effectiveDailyRate > 0
            ? effectiveDailyRate / workHoursPerDay
            : configuredHourlyRate;
        const overtimePremiumPercent = resolvePremiumPercent(
            config.premiums?.overtime,
            DEFAULT_OVERTIME_PREMIUM_PERCENT
        );
        const nightPremiumPercent = resolvePremiumPercent(
            config.premiums?.nightShift,
            DEFAULT_NIGHT_PREMIUM_PERCENT
        );
        const specialHolidayPremiumPercent = resolvePremiumPercent(
            config.premiums?.specialHoliday,
            SPECIAL_HOLIDAY_PREMIUM_PERCENT
        );
        const companyHolidayPremiumPercent = resolvePremiumPercent(
            config.premiums?.companyHoliday,
            DEFAULT_COMPANY_HOLIDAY_PREMIUM_PERCENT
        );
        // Pay time-and-a-quarter, not a quarter of the hourly rate: the stored
        // setting is the premium (25%), so the multiplier is 1 + 25 / 100.
        const effectiveOvertimeRate = effectiveHourlyRate > 0
            ? effectiveHourlyRate * (1 + overtimePremiumPercent / 100)
            : configuredOvertimeRate;

        const employeeShift = employee.shift || employee.schedule || '';
        const shiftWindow = employeeShiftWindow(employee, shiftTemplates || [], config);
        const shiftWindowText = `${shiftWindow.start}–${shiftWindow.end}`;
        const employeeLeaves = leavesForEmployee(leaveRequests || [], employee);
        const approvedOvertimeByDate = approvedOvertimeMinutesByDate(overtimeRequests || [], employee);
        const hireDateKey = normalizeDateKey(employee.dateHired || employee.dateOfJoining);

        const attendanceDays: PayslipDayRecord[] = [];
        let scheduledWorkDays = 0;
        let presentDays = 0;
        let presentOnScheduledDays = 0;
        let paidLeaveDays = 0;
        let paidHolidayDays = 0;
        let workedHolidayDays = 0;
        let totalWorkMinutes = 0;
        let presentWorkMinutes = 0;
        let totalLateMinutes = 0;
        let totalEarlyLeavingMinutes = 0;
        let totalOvertimeMinutes = 0;
        let totalNightMinutes = 0;
        let holidayPay = 0;
        const holidayDays: PayslipHolidayRecord[] = [];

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
            let clockIn: string | undefined;
            let clockOut: string | undefined;

            if (hasPunch) {
                const metrics = calculateSessionsMetrics(sessions, config, employeeShift);
                workedMinutes = metrics.netWorkMinutes;
                clockIn = metrics.clockIn;
                clockOut = metrics.clockOut;

                // Compute rendered overtime live from attendance and still honor any approved OT request.
                const approvedOt = approvedOvertimeByDate.get(dateKey) || 0;
                overtimeMinutes = Math.max(metrics.overtimeMinutes, approvedOt);

                const lateEarly = computeLateAndEarlyMinutes(
                    clockIn,
                    clockOut,
                    shiftWindow,
                    gracePeriod,
                    earlyTimeInMinutes
                );
                lateMinutes = lateEarly.lateMinutes;
                earlyLeavingMinutes = lateEarly.earlyLeavingMinutes;
                nightMinutes = sessions.reduce((sum, session) => sum + paidNightMinutes(session), 0);

                if (holiday) {
                    // Regular holidays pay 200% for work rendered, special
                    // non-working days 130%; a company holiday uses its own
                    // HRM Setup premium (0 = paid day off, no work premium).
                    const holidayPremiumPercent = isRegularHoliday(holiday)
                        ? resolvePremiumPercent(
                            config.premiums?.holiday,
                            DEFAULT_REGULAR_HOLIDAY_PREMIUM_PERCENT
                        )
                        : resolveHolidayKind(holiday.type) === 'company'
                            ? companyHolidayPremiumPercent
                            : specialHolidayPremiumPercent;
                    const holidayAmount = effectiveDailyRate * (holidayPremiumPercent / 100);
                    holidayPay += holidayAmount;
                    workedHolidayDays += 1;
                    holidayDays.push({
                        dateKey,
                        name: holiday.name,
                        type: holiday.type,
                        kind: resolveHolidayKind(holiday.type) ?? 'special',
                        worked: true,
                        amount: holidayAmount,
                    });
                }

                presentDays += 1;
                if (scheduled) presentOnScheduledDays += 1;
                totalWorkMinutes += workedMinutes;
                presentWorkMinutes += workedMinutes;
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
                // A non-working holiday is a paid day, never an absence. The
                // basic pay already covers the day, so no extra premium is added.
                paidHolidayDays += 1;
                totalWorkMinutes += requiredWorkMinutes;
                holidayDays.push({
                    dateKey,
                    name: holiday.name,
                    type: holiday.type,
                    kind: resolveHolidayKind(holiday.type) ?? 'special',
                    worked: false,
                    amount: 0,
                });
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

        const roundedBasePay = roundMoney(basePayForPeriod);

        // An absence is charged against the period's own basic pay, so a half
        // month of absences costs half a month — not 26ths stacked on a half.
        // A daily-rate employee is already paid only for days present.
        // `daysAbsent` never exceeds `scheduledWorkDays`, so the charge cannot
        // exceed the period's basic pay.
        const absenceDeductions = isFixedSalary && daysAbsent > 0 && scheduledWorkDays > 0
            ? roundMoney((roundedBasePay / scheduledWorkDays) * daysAbsent)
            : 0;

        const lateDeductionRate = Number(config.lateDeductionPerMinute) || effectiveHourlyRate / 60;
        const earlyLeavingDeductionRate = Number(config.earlyLeavingDeductionPerMinute) || effectiveHourlyRate / 60;
        const lateDeductions = roundMoney(totalLateMinutes * lateDeductionRate);
        const earlyLeavingDeductions = roundMoney(totalEarlyLeavingMinutes * earlyLeavingDeductionRate);
        const overtimePay = roundMoney((totalOvertimeMinutes / 60) * effectiveOvertimeRate);

        const rgotMultiplier = resolvePremiumPercent(config.premiums?.rgot, 125) / 100;
        const rdotMultiplier = resolvePremiumPercent(config.premiums?.rdot, 130) / 100;
        const rdnotMultiplier = resolvePremiumPercent(config.premiums?.rdnot, 143) / 100;
        const hdotMultiplier = resolvePremiumPercent(config.premiums?.hdot, 200) / 100;

        const rgotPay = roundMoney((totalRgotMinutes / 60) * effectiveHourlyRate * rgotMultiplier);
        const rdotPay = roundMoney((totalRdotMinutes / 60) * effectiveHourlyRate * rdotMultiplier);
        const rdnotPay = roundMoney((totalRdnotMinutes / 60) * effectiveHourlyRate * rdnotMultiplier);
        const hdotPay = roundMoney((totalHdotMinutes / 60) * effectiveHourlyRate * hdotMultiplier);
        const totalManualAdjustmentPay = roundMoney(rgotPay + rdotPay + rdnotPay + hdotPay);

        const nightDifferentialRate = effectiveHourlyRate * (nightPremiumPercent / 100);
        const nightDifferential = roundMoney(
            (totalNightMinutes / 60) * nightDifferentialRate
        );

        const allowances = (employee.assignedAllowances || []).map((item: any) => ({
            name: item.name,
            amount: roundMoney(
                item.type === 'Percentage'
                    ? roundedBasePay * (Number(item.amount) / 100)
                    : (Number(item.amount) || 0) / deductionDivisor
            ),
        }));
        const totalAllowances = roundMoney(allowances.reduce((sum: number, item: any) => sum + item.amount, 0));

        const roundedHolidayPay = roundMoney(holidayPay);
        const grossPay = roundMoney(
            roundedBasePay + overtimePay + roundedHolidayPay + nightDifferential + totalAllowances + totalManualAdjustmentPay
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

        const totalStatutoryDeductions = roundMoney(sssContribution + philhealthContribution + pagibigContribution);

        const otherDeductions = (employee.assignedDeductions || []).map((item: any) => ({
            name: item.name,
            amount: roundMoney(
                item.type === 'Percentage'
                    ? roundedBasePay * (Number(item.amount) / 100)
                    : (Number(item.amount) || 0) / deductionDivisor
            ),
        }));
        const totalOtherDeductions = roundMoney(
            otherDeductions.reduce((sum: number, item: any) => sum + item.amount, 0)
        );

        const loanDeductionDivisor = payrollType === 'semi-monthly' && config.deductLoanEveryCutoff ? 2 : 1;
        // Without the every-cutoff setting, a semi-monthly loan is collected
        // once a month — on the second cutoff.
        const isLoanDeductionPeriod = payrollType !== 'semi-monthly'
            || Boolean(config.deductLoanEveryCutoff)
            || selectedPeriod === '2';

        const loanPayments = isLoanDeductionPeriod
            ? (employee.assignedLoans || [])
                .filter((loan: any) => loan.status === 'Active')
                .map((loan: any) => ({
                    name: loan.name,
                    amount: roundMoney((Number(loan.monthlyAmortization) || 0) / loanDeductionDivisor),
                }))
            : [];
        const totalLoanPayments = roundMoney(loanPayments.reduce((sum: number, item: any) => sum + item.amount, 0));

        const rawTotalDeductions = roundMoney(
            totalStatutoryDeductions
            + withholdingTax
            + totalOtherDeductions
            + totalLoanPayments
            + lateDeductions
            + earlyLeavingDeductions
            + absenceDeductions
        );

        // Payroll never collects more than the gross it pays.
        const totalDeductions = roundMoney(Math.min(grossPay, rawTotalDeductions));
        const isDeductionsCapped = rawTotalDeductions > grossPay;
        const netPay = roundMoney(Math.max(0, grossPay - totalDeductions));

        return {
            numericId: employee.id,
            employeeId: employee.employeeId,
            empNo: employee.empNo || '',
            employeeName: employee.name,
            employeeEmail: employee.email,
            employeeRole: employee.role,
            salaryType: employee.salaryType || 'Monthly',
            shiftWindow: shiftWindowText,
            monthlySalary: monthlyBasicSalary,
            dailyRate: roundMoney(effectiveDailyRate),
            hourlyRate: roundMoney(effectiveHourlyRate),
            basePay: roundedBasePay,
            allowances,
            totalAllowances,
            overtimePay,
            workHoursPerDay,
            overtimeRate: roundMoney(effectiveOvertimeRate),
            overtimePremiumPercent,
            holidayPay: roundedHolidayPay,
            nightDifferential,
            nightDifferentialRate: roundMoney(nightDifferentialRate),
            nightPremiumPercent,
            grossPay,
            sssContribution,
            philhealthContribution,
            pagibigContribution,
            withholdingTax,
            statutoryAttendanceFactor: Number(statutoryAttendanceFactor.toFixed(4)),
            lateDeductions,
            earlyLeavingDeductions,
            absenceDeductions,
            otherDeductions,
            totalOtherDeductions,
            loanPayments,
            totalLoanPayments,
            rawTotalDeductions,
            isDeductionsCapped,
            totalDeductions,
            netPay,
            daysWorked: paidDays,
            daysPresent: presentDays,
            scheduledWorkDays,
            totalWorkHours: totalWorkMinutes / 60,
            presentWorkHours: presentWorkMinutes / 60,
            paidLeaveDays,
            paidHolidayDays,
            workedHolidayDays,
            holidayDays: holidayDays.map((holiday) => ({
                ...holiday,
                amount: roundMoney(holiday.amount),
            })),
            totalLateMinutes,
            totalEarlyLeavingMinutes,
            totalOvertimeMinutes,
            totalRgotMinutes,
            totalRdotMinutes,
            totalRdnotMinutes,
            totalHdotMinutes,
            rgotPay,
            rdotPay,
            rdnotPay,
            hdotPay,
            totalNightMinutes,
            daysAbsent,
            absentHours,
            attendanceDays,
            profilePicture: employee.profilePicture,
        };
    });
}
