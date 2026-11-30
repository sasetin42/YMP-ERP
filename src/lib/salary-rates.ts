import { DEFAULT_EARLY_TIME_IN_MINUTES } from '@/lib/attendance-logic';

export interface BreakTimeConfig {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
}

export interface SalaryPremiumsConfig {
    /** Regular overtime premium % added on top of base hourly rate (25 => 1.25x). */
    overtime: number;
    /** Night differential % of base hourly rate for hours rendered 22:00-06:00 (10 => 0.10x). */
    nightShift: number;
    /** Regular holiday premium % of daily rate (100 => +100%). */
    holiday: number;
    /** Special non-working holiday premium % of daily rate (30 => +30%). */
    specialHoliday: number;
    /** Company holiday premium % of daily rate when work is rendered (30 => +30%, 0 => paid day off only). */
    companyHoliday: number;
    /** Manual RGOT multiplier % of hourly rate (125 => 1.25x). */
    rgot: number;
    /** Manual RDOT multiplier % of hourly rate (130 => 1.30x). */
    rdot: number;
    /** Manual RDNOT multiplier % of hourly rate (143 => 1.43x). */
    rdnot: number;
    /** Manual HDOT multiplier % of hourly rate (200 => 2.00x). */
    hdot: number;
}

export interface SalaryConfig {
    id: string;
    divisors: {
        Monthly: number;
        Weekly: number;
    };
    workDaysPerMonth: number;
    workDaysPerWeek: number;
    premiums: SalaryPremiumsConfig;
    workHoursPerDay: number;
    lateDeductionPerMinute: number;
    earlyLeavingDeductionPerMinute: number;
    gracePeriodInMinutes: number;
    earlyTimeInMinutes: number;
    schedules: {
        day: { startTime: string; endTime: string };
        night: { startTime: string; endTime: string };
    };
    breakTimes: BreakTimeConfig[];
    semiMonthlyCutoff: number;
    deductOnSecondCutoff: boolean;
    deductLoanEveryCutoff: boolean;
}

export interface PayslipSettings {
    id: string;
    accentColor: string;
    showCompanyLogo: boolean;
    showPayRates: boolean;
    showAttendanceSummary: boolean;
    showGovIds: boolean;
    showBankDetails: boolean;
    showYtdTotals: boolean;
    showLeaveBalances: boolean;
    showSignatories: boolean;
    showNotes: boolean;
    footerMessage: string;
    preparedByLabel: string;
    preparedByName: string;
    preparedBySignature?: string;
    receivedByLabel: string;
    receivedByName: string;
    verifiedByLabel: string;
    verifiedByName: string;
}

export const DEFAULT_SALARY_CONFIG: SalaryConfig = {
    id: 'main',
    divisors: { Monthly: 21.67, Weekly: 5 },
    workDaysPerMonth: 21.67,
    workDaysPerWeek: 5,
    premiums: {
        overtime: 25,
        nightShift: 10,
        holiday: 100,
        specialHoliday: 30,
        companyHoliday: 30,
        rgot: 125,
        rdot: 130,
        rdnot: 143,
        hdot: 200,
    },
    workHoursPerDay: 8,
    lateDeductionPerMinute: 0,
    earlyLeavingDeductionPerMinute: 0,
    gracePeriodInMinutes: 15,
    earlyTimeInMinutes: DEFAULT_EARLY_TIME_IN_MINUTES,
    schedules: {
        day: { startTime: '08:00', endTime: '17:00' },
        night: { startTime: '20:00', endTime: '05:00' },
    },
    breakTimes: [
        { id: 'day_shift_lunch_main', name: 'Day Shift Lunch', startTime: '12:00', endTime: '13:00' },
        { id: 'night_shift_break_main', name: 'Night Shift Break', startTime: '00:00', endTime: '01:00' },
    ],
    semiMonthlyCutoff: 10,
    deductOnSecondCutoff: true,
    deductLoanEveryCutoff: false,
};

export const DEFAULT_PAYSLIP_SETTINGS: PayslipSettings = {
    id: 'main',
    accentColor: '#0b44a8',
    showCompanyLogo: true,
    showPayRates: true,
    showAttendanceSummary: true,
    showGovIds: true,
    showBankDetails: true,
    showYtdTotals: true,
    showLeaveBalances: true,
    showSignatories: true,
    showNotes: true,
    footerMessage: 'Thank you for your hard work! Please verify all details and report any discrepancies to HR within 5 working days.',
    preparedByLabel: 'Prepared By',
    preparedByName: '',
    preparedBySignature: '',
    receivedByLabel: 'Received By',
    receivedByName: '',
    verifiedByLabel: 'Verified By',
    verifiedByName: '',
};

const safeNumber = (value: unknown, fallback: number, min = 0): number => {
    const num = Number(value);
    return Number.isFinite(num) && num >= min ? num : fallback;
};

const safePositive = (value: unknown, fallback: number): number => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : fallback;
};

/** Merges a partial Firestore `salaryConfig` document with complete defaults. */
export function resolveSalaryConfig(raw?: Partial<SalaryConfig> | null): SalaryConfig {
    if (!raw || typeof raw !== 'object') {
        return {
            ...DEFAULT_SALARY_CONFIG,
            divisors: { ...DEFAULT_SALARY_CONFIG.divisors },
            premiums: { ...DEFAULT_SALARY_CONFIG.premiums },
            schedules: {
                day: { ...DEFAULT_SALARY_CONFIG.schedules.day },
                night: { ...DEFAULT_SALARY_CONFIG.schedules.night },
            },
            breakTimes: [...DEFAULT_SALARY_CONFIG.breakTimes],
        };
    }

    const monthlyDivisor = safePositive(
        raw.divisors?.Monthly ?? raw.workDaysPerMonth,
        DEFAULT_SALARY_CONFIG.divisors.Monthly
    );
    const weeklyDivisor = safePositive(
        raw.divisors?.Weekly ?? raw.workDaysPerWeek,
        DEFAULT_SALARY_CONFIG.divisors.Weekly
    );

    return {
        ...DEFAULT_SALARY_CONFIG,
        ...raw,
        id: raw.id || 'main',
        divisors: {
            Monthly: monthlyDivisor,
            Weekly: weeklyDivisor,
        },
        workDaysPerMonth: safePositive(raw.workDaysPerMonth ?? monthlyDivisor, monthlyDivisor),
        workDaysPerWeek: safePositive(raw.workDaysPerWeek ?? weeklyDivisor, weeklyDivisor),
        workHoursPerDay: safePositive(raw.workHoursPerDay, DEFAULT_SALARY_CONFIG.workHoursPerDay),
        lateDeductionPerMinute: safeNumber(raw.lateDeductionPerMinute, DEFAULT_SALARY_CONFIG.lateDeductionPerMinute),
        earlyLeavingDeductionPerMinute: safeNumber(
            raw.earlyLeavingDeductionPerMinute,
            DEFAULT_SALARY_CONFIG.earlyLeavingDeductionPerMinute
        ),
        gracePeriodInMinutes: safeNumber(raw.gracePeriodInMinutes, DEFAULT_SALARY_CONFIG.gracePeriodInMinutes),
        earlyTimeInMinutes: safeNumber(raw.earlyTimeInMinutes, DEFAULT_SALARY_CONFIG.earlyTimeInMinutes),
        semiMonthlyCutoff: safePositive(raw.semiMonthlyCutoff, DEFAULT_SALARY_CONFIG.semiMonthlyCutoff),
        deductOnSecondCutoff: raw.deductOnSecondCutoff ?? DEFAULT_SALARY_CONFIG.deductOnSecondCutoff,
        deductLoanEveryCutoff: raw.deductLoanEveryCutoff ?? DEFAULT_SALARY_CONFIG.deductLoanEveryCutoff,
        premiums: {
            overtime: safeNumber(raw.premiums?.overtime, DEFAULT_SALARY_CONFIG.premiums.overtime),
            nightShift: safeNumber(raw.premiums?.nightShift, DEFAULT_SALARY_CONFIG.premiums.nightShift),
            holiday: safeNumber(raw.premiums?.holiday, DEFAULT_SALARY_CONFIG.premiums.holiday),
            specialHoliday: safeNumber(raw.premiums?.specialHoliday, DEFAULT_SALARY_CONFIG.premiums.specialHoliday),
            companyHoliday: safeNumber(raw.premiums?.companyHoliday, DEFAULT_SALARY_CONFIG.premiums.companyHoliday),
            rgot: safeNumber(raw.premiums?.rgot, DEFAULT_SALARY_CONFIG.premiums.rgot),
            rdot: safeNumber(raw.premiums?.rdot, DEFAULT_SALARY_CONFIG.premiums.rdot),
            rdnot: safeNumber(raw.premiums?.rdnot, DEFAULT_SALARY_CONFIG.premiums.rdnot),
            hdot: safeNumber(raw.premiums?.hdot, DEFAULT_SALARY_CONFIG.premiums.hdot),
        },
        schedules: {
            day: {
                startTime: raw.schedules?.day?.startTime || DEFAULT_SALARY_CONFIG.schedules.day.startTime,
                endTime: raw.schedules?.day?.endTime || DEFAULT_SALARY_CONFIG.schedules.day.endTime,
            },
            night: {
                startTime: raw.schedules?.night?.startTime || DEFAULT_SALARY_CONFIG.schedules.night.startTime,
                endTime: raw.schedules?.night?.endTime || DEFAULT_SALARY_CONFIG.schedules.night.endTime,
            },
        },
        breakTimes: Array.isArray(raw.breakTimes) ? raw.breakTimes : [...DEFAULT_SALARY_CONFIG.breakTimes],
    };
}

/** Picks the primary (`id === 'main'`) config doc from a Firestore collection array. */
export function selectPrimaryDoc<T extends { id?: string }>(docs?: T[] | null): T | null {
    if (!Array.isArray(docs) || docs.length === 0) return null;
    return docs.find((d) => d?.id === 'main') || docs[0] || null;
}

/** Merges a partial Firestore `payslipSettings` document with defaults. */
export function resolvePayslipSettings(raw?: Partial<PayslipSettings> | null): PayslipSettings {
    if (!raw || typeof raw !== 'object') {
        return { ...DEFAULT_PAYSLIP_SETTINGS };
    }
    return {
        ...DEFAULT_PAYSLIP_SETTINGS,
        ...raw,
        id: raw.id || 'main',
    };
}

export interface CalculatedSalaryRates {
    monthlyBasicSalary: number;
    semiMonthlyRate: number;
    dailyRate: number;
    hourlyRate: number;
    perMinuteRate: number;
    overtimePay: number;
    nightDifferentialRate: number;
    regularHolidayDailyRate: number;
    specialHolidayDailyRate: number;
    /** Premium for work on a company holiday; 0 when it is only a paid day off. */
    companyHolidayDailyRate: number;
    latePerMinuteRate: number;
    earlyLeavingPerMinuteRate: number;
    monthlyDivisor: number;
    weeklyDivisor: number;
    workHoursPerDay: number;
    overtimePercent: number;
    nightShiftPercent: number;
    holidayPercent: number;
    specialHolidayPercent: number;
    companyHolidayPercent: number;
}

/**
 * Computes all derived employee salary & payslip preview rates directly from
 * the active HRM Setup `salaryConfig`.
 */
export function calculateSalaryRates(
    salaryAmount: number | undefined | null,
    salaryType: string | undefined | null,
    rawConfig?: Partial<SalaryConfig> | null
): CalculatedSalaryRates {
    const config = resolveSalaryConfig(rawConfig);
    const salary = Number(salaryAmount) || 0;
    const monthlyDivisor = config.divisors.Monthly;
    const weeklyDivisor = config.divisors.Weekly;
    const workHoursPerDay = config.workHoursPerDay;

    let monthlyBasicSalary = 0;
    if (salary > 0) {
        switch (salaryType) {
            case 'Monthly':
                monthlyBasicSalary = salary;
                break;
            case 'Semi-Monthly':
                monthlyBasicSalary = salary * 2;
                break;
            case 'Weekly':
                monthlyBasicSalary = (salary / weeklyDivisor) * monthlyDivisor;
                break;
            case 'Daily':
                monthlyBasicSalary = salary * monthlyDivisor;
                break;
            default:
                monthlyBasicSalary = salary;
                break;
        }
    }

    const semiMonthlyRate = monthlyBasicSalary / 2;
    const dailyRate = monthlyBasicSalary / monthlyDivisor;
    const hourlyRate = dailyRate / workHoursPerDay;
    const perMinuteRate = hourlyRate / 60;
    const overtimePay = hourlyRate * (1 + config.premiums.overtime / 100);
    const nightDifferentialRate = hourlyRate * (config.premiums.nightShift / 100);
    const regularHolidayDailyRate = dailyRate * (config.premiums.holiday / 100);
    const specialHolidayDailyRate = dailyRate * (config.premiums.specialHoliday / 100);
    const companyHolidayDailyRate = dailyRate * (config.premiums.companyHoliday / 100);
    const latePerMinuteRate =
        config.lateDeductionPerMinute > 0 ? config.lateDeductionPerMinute : perMinuteRate;
    const earlyLeavingPerMinuteRate =
        config.earlyLeavingDeductionPerMinute > 0 ? config.earlyLeavingDeductionPerMinute : perMinuteRate;

    return {
        monthlyBasicSalary,
        semiMonthlyRate,
        dailyRate,
        hourlyRate,
        perMinuteRate,
        overtimePay,
        nightDifferentialRate,
        regularHolidayDailyRate,
        specialHolidayDailyRate,
        companyHolidayDailyRate,
        latePerMinuteRate,
        earlyLeavingPerMinuteRate,
        monthlyDivisor,
        weeklyDivisor,
        workHoursPerDay,
        overtimePercent: config.premiums.overtime,
        nightShiftPercent: config.premiums.nightShift,
        holidayPercent: config.premiums.holiday,
        specialHolidayPercent: config.premiums.specialHoliday,
        companyHolidayPercent: config.premiums.companyHoliday,
    };
}

/**
 * Returns whether a calendar date is a scheduled workday based on
 * `workDaysPerWeek` (5 = Mon-Fri, 6 = Mon-Sat, 7 = daily).
 */
export function isScheduledWorkday(
    date: Date,
    rawConfig?: Partial<SalaryConfig> | null
): boolean {
    const workDaysPerWeek = resolveSalaryConfig(rawConfig).workDaysPerWeek;
    const weekday = date.getDay();
    if (weekday === 0) return workDaysPerWeek >= 7;
    if (weekday === 6) return workDaysPerWeek >= 6;
    return true;
}
