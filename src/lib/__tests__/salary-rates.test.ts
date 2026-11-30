import { describe, expect, it } from 'vitest';
import {
    calculateSalaryRates,
    resolvePayslipSettings,
    resolveSalaryConfig,
    selectPrimaryDoc,
} from '../salary-rates';

describe('HRM Setup salary-rates engine', () => {
    it('computes all rates using default HRM Setup divisors and premiums', () => {
        const rates = calculateSalaryRates(15000, 'Monthly');

        expect(rates.monthlyBasicSalary).toBe(15000);
        expect(rates.semiMonthlyRate).toBe(7500);
        expect(rates.dailyRate).toBeCloseTo(15000 / 21.67, 4);
        expect(rates.hourlyRate).toBeCloseTo(15000 / 21.67 / 8, 4);
        expect(rates.overtimePay).toBeCloseTo((15000 / 21.67 / 8) * 1.25, 4);
        expect(rates.nightDifferentialRate).toBeCloseTo((15000 / 21.67 / 8) * 0.1, 4);
        expect(rates.regularHolidayDailyRate).toBeCloseTo(15000 / 21.67, 4);
        expect(rates.specialHolidayDailyRate).toBeCloseTo((15000 / 21.67) * 0.3, 4);
        expect(rates.companyHolidayDailyRate).toBeCloseTo((15000 / 21.67) * 0.3, 4);
        expect(rates.latePerMinuteRate).toBeCloseTo(rates.hourlyRate / 60, 6);
    });

    it('immediately reflects customized HRM Setup divisors, premiums, and per-minute deductions', () => {
        const customConfig = resolveSalaryConfig({
            divisors: { Monthly: 26, Weekly: 6 },
            workHoursPerDay: 9,
            premiums: {
                overtime: 30,
                nightShift: 15,
                holiday: 100,
                specialHoliday: 50,
                companyHoliday: 40,
                rgot: 130,
                rdot: 135,
                rdnot: 150,
                hdot: 220,
            },
            lateDeductionPerMinute: 2.5,
            earlyLeavingDeductionPerMinute: 3,
        });

        const rates = calculateSalaryRates(13000, 'Semi-Monthly', customConfig);

        expect(rates.monthlyBasicSalary).toBe(26000);
        expect(rates.dailyRate).toBe(1000);
        expect(rates.hourlyRate).toBeCloseTo(1000 / 9, 4);
        expect(rates.overtimePay).toBeCloseTo((1000 / 9) * 1.3, 4);
        expect(rates.nightDifferentialRate).toBeCloseTo((1000 / 9) * 0.15, 4);
        expect(rates.specialHolidayDailyRate).toBe(500);
        expect(rates.companyHolidayDailyRate).toBe(400);
        expect(rates.latePerMinuteRate).toBe(2.5);
        expect(rates.earlyLeavingPerMinuteRate).toBe(3);
    });

    it('prefers doc id="main" when selecting primary settings document', () => {
        const docs = [
            { id: 'legacy-1', workHoursPerDay: 7 },
            { id: 'main', workHoursPerDay: 8 },
        ];
        expect(selectPrimaryDoc(docs)?.id).toBe('main');
        expect(resolvePayslipSettings(null).showCompanyLogo).toBe(true);
    });
});
