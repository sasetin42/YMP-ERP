import { describe, expect, it } from 'vitest';
import { format } from 'date-fns';
import {
  getSemiMonthlyCutoffPeriod,
  getDefaultAttendanceCutoff,
} from '../payroll-cutoff';

describe('Semi-monthly Payroll Cutoff Calculations', () => {
  it('correctly calculates 1st Cutoff for November 2026 (Oct 26, 2026 to Nov 10, 2026)', () => {
    // Month in JS: 0-indexed, so 10 is November
    const november2026 = new Date(2026, 10, 1);
    const result = getSemiMonthlyCutoffPeriod(november2026, '1');

    expect(result.cutoffType).toBe('1st Cutoff');
    expect(format(result.startDate, 'yyyy-MM-dd')).toBe('2026-10-26');
    expect(format(result.endDate, 'yyyy-MM-dd')).toBe('2026-11-10');

    // October has 31 days: Oct 26, 27, 28, 29, 30, 31 (6 days) + Nov 1..10 (10 days) = 16 days
    expect(result.periodDays.length).toBe(16);
    expect(format(result.periodDays[0], 'yyyy-MM-dd')).toBe('2026-10-26');
    expect(format(result.periodDays[result.periodDays.length - 1], 'yyyy-MM-dd')).toBe('2026-11-10');
  });

  it('correctly calculates 2nd Cutoff for November 2026 (Nov 11, 2026 to Nov 25, 2026)', () => {
    const november2026 = new Date(2026, 10, 1);
    const result = getSemiMonthlyCutoffPeriod(november2026, '2');

    expect(result.cutoffType).toBe('2nd Cutoff');
    expect(format(result.startDate, 'yyyy-MM-dd')).toBe('2026-11-11');
    expect(format(result.endDate, 'yyyy-MM-dd')).toBe('2026-11-25');

    // Nov 11 to Nov 25 inclusive = 15 days
    expect(result.periodDays.length).toBe(15);
    expect(format(result.periodDays[0], 'yyyy-MM-dd')).toBe('2026-11-11');
    expect(format(result.periodDays[result.periodDays.length - 1], 'yyyy-MM-dd')).toBe('2026-11-25');
  });

  it('correctly handles year crossover edge case: 1st Cutoff for January 2027 (Dec 26, 2026 to Jan 10, 2027)', () => {
    // Month in JS: 0 is January
    const january2027 = new Date(2027, 0, 1);
    const result = getSemiMonthlyCutoffPeriod(january2027, '1');

    expect(result.cutoffType).toBe('1st Cutoff');
    expect(format(result.startDate, 'yyyy-MM-dd')).toBe('2026-12-26');
    expect(format(result.endDate, 'yyyy-MM-dd')).toBe('2027-01-10');

    // December has 31 days: Dec 26, 27, 28, 29, 30, 31 (6 days) + Jan 1..10 (10 days) = 16 days
    expect(result.periodDays.length).toBe(16);
    expect(format(result.periodDays[0], 'yyyy-MM-dd')).toBe('2026-12-26');
    expect(format(result.periodDays[result.periodDays.length - 1], 'yyyy-MM-dd')).toBe('2027-01-10');
  });

  it('correctly calculates 1st Cutoff for March (spanning February leap / non-leap days)', () => {
    // March 2026 (non-leap year, Feb has 28 days)
    const march2026 = new Date(2026, 2, 1);
    const result2026 = getSemiMonthlyCutoffPeriod(march2026, '1');

    expect(format(result2026.startDate, 'yyyy-MM-dd')).toBe('2026-02-26');
    expect(format(result2026.endDate, 'yyyy-MM-dd')).toBe('2026-03-10');
    // Feb 26, 27, 28 (3 days) + March 1..10 (10 days) = 13 days
    expect(result2026.periodDays.length).toBe(13);

    // March 2028 (leap year, Feb has 29 days)
    const march2028 = new Date(2028, 2, 1);
    const result2028 = getSemiMonthlyCutoffPeriod(march2028, '1');

    expect(format(result2028.startDate, 'yyyy-MM-dd')).toBe('2028-02-26');
    expect(format(result2028.endDate, 'yyyy-MM-dd')).toBe('2028-03-10');
    // Feb 26, 27, 28, 29 (4 days) + March 1..10 (10 days) = 14 days
    expect(result2028.periodDays.length).toBe(14);
  });

  it('correctly supports numeric period indicators (1 and 2)', () => {
    const june2026 = new Date(2026, 5, 1);
    const p1 = getSemiMonthlyCutoffPeriod(june2026, 1);
    const p2 = getSemiMonthlyCutoffPeriod(june2026, 2);

    expect(p1.cutoffType).toBe('1st Cutoff');
    expect(format(p1.startDate, 'yyyy-MM-dd')).toBe('2026-05-26');
    expect(format(p1.endDate, 'yyyy-MM-dd')).toBe('2026-06-10');

    expect(p2.cutoffType).toBe('2nd Cutoff');
    expect(format(p2.startDate, 'yyyy-MM-dd')).toBe('2026-06-11');
    expect(format(p2.endDate, 'yyyy-MM-dd')).toBe('2026-06-25');
  });

  it('resolves the default active cutoff for any day of the month including year rollover', () => {
    // Nov 5 -> Nov 2026 1st Cutoff (Oct 26 - Nov 10)
    expect(getDefaultAttendanceCutoff(new Date(2026, 10, 5))).toEqual({
      year: 2026,
      month: 10,
      cutoff: '1',
    });

    // Nov 18 -> Nov 2026 2nd Cutoff (Nov 11 - Nov 25)
    expect(getDefaultAttendanceCutoff(new Date(2026, 10, 18))).toEqual({
      year: 2026,
      month: 10,
      cutoff: '2',
    });

    // Nov 30 -> Dec 2026 1st Cutoff (Nov 26 - Dec 10)
    expect(getDefaultAttendanceCutoff(new Date(2026, 10, 30))).toEqual({
      year: 2026,
      month: 11,
      cutoff: '1',
    });

    // Dec 28, 2026 -> Jan 2027 1st Cutoff (Dec 26, 2026 - Jan 10, 2027)
    expect(getDefaultAttendanceCutoff(new Date(2026, 11, 28))).toEqual({
      year: 2027,
      month: 0,
      cutoff: '1',
    });
  });
});
