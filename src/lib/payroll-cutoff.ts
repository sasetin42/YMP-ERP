import { addMonths, eachDayOfInterval, setDate, subMonths } from 'date-fns';

export type SemiMonthlyCutoff = '1' | '2';

export interface SemiMonthlyCutoffPeriod {
    startDate: Date;
    endDate: Date;
    cutoffType: '1st Cutoff' | '2nd Cutoff';
    periodDays: Date[];
}

/**
 * Semi-monthly cutoff calculation used globally across Yamashita ERP:
 * - 1st Cutoff: 26th of previous month to 10th of selected month
 * - 2nd Cutoff: 11th of selected month to 25th of selected month
 */
export function getSemiMonthlyCutoffPeriod(
    selectedMonth: Date,
    selectedPeriod: SemiMonthlyCutoff | 1 | 2
): SemiMonthlyCutoffPeriod {
    const monthAnchor = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth(), 1);
    const periodStr = String(selectedPeriod);
    let startDate: Date;
    let endDate: Date;
    let cutoffType: '1st Cutoff' | '2nd Cutoff';

    if (periodStr === '1') {
        startDate = setDate(subMonths(monthAnchor, 1), 26);
        endDate = setDate(monthAnchor, 10);
        cutoffType = '1st Cutoff';
    } else {
        startDate = setDate(monthAnchor, 11);
        endDate = setDate(monthAnchor, 25);
        cutoffType = '2nd Cutoff';
    }

    const periodDays = eachDayOfInterval({ start: startDate, end: endDate });

    return {
        startDate,
        endDate,
        cutoffType,
        periodDays,
    };
}

/**
 * Resolves the active semi-monthly cutoff (year, 0-indexed month, cutoff)
 * that contains the given reference date:
 * - Days 1..10  -> current month's 1st Cutoff (26th prev month – 10th current month)
 * - Days 11..25 -> current month's 2nd Cutoff (11th – 25th current month)
 * - Days 26..31 -> next month's 1st Cutoff (26th current month – 10th next month)
 */
export function getDefaultAttendanceCutoff(referenceDate: Date = new Date()): {
    year: number;
    month: number;
    cutoff: SemiMonthlyCutoff;
} {
    const day = referenceDate.getDate();
    if (day >= 26) {
        const nextMonth = addMonths(
            new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1),
            1
        );
        return {
            year: nextMonth.getFullYear(),
            month: nextMonth.getMonth(),
            cutoff: '1',
        };
    }

    return {
        year: referenceDate.getFullYear(),
        month: referenceDate.getMonth(),
        cutoff: day <= 10 ? '1' : '2',
    };
}
