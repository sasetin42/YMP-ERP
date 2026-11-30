import { describe, expect, it } from 'vitest';
import {
  convert12to24Hour,
  format24Hour,
  getLocalDateString,
  getLogicalDate,
  getWindowShiftDayKey,
  isNightShiftClockOut,
  isValid24HourTime,
  isValidNightShiftClockOut,
  resolveShiftDay,
  resolveShiftDayKey,
} from '../time-utils';

describe('format24Hour', () => {
  it('keeps valid 24-hour values and rejects empty input', () => {
    expect(format24Hour('08:30')).toBe('08:30');
    expect(format24Hour('17:05')).toBe('17:05');
    expect(format24Hour(undefined)).toBe('--:--');
  });
});

describe('isValid24HourTime', () => {
  it('accepts only zero-padded 24-hour times', () => {
    expect(isValid24HourTime('08:00')).toBe(true);
    expect(isValid24HourTime('23:59')).toBe(true);
    expect(isValid24HourTime('24:00')).toBe(false);
    expect(isValid24HourTime('8:00')).toBe(false);
  });
});

describe('isNightShiftClockOut', () => {
  it('treats early-morning times as clock-out only after a clock-in', () => {
    expect(isNightShiftClockOut('05:00', true)).toBe(true);
    expect(isNightShiftClockOut('05:00', false)).toBe(false);
    expect(isNightShiftClockOut('20:00', true)).toBe(false);
  });
});

describe('isValidNightShiftClockOut', () => {
  it('supports cross-midnight and same-evening clock-outs', () => {
    expect(isValidNightShiftClockOut('20:00', '05:00')).toBe(true);
    expect(isValidNightShiftClockOut('20:00', '23:00')).toBe(true);
    expect(isValidNightShiftClockOut('20:00', '10:00')).toBe(false);
  });
});

describe('convert12to24Hour', () => {
  it('converts am/pm correctly', () => {
    expect(convert12to24Hour('08:00 am')).toBe('08:00');
    expect(convert12to24Hour('05:00 pm')).toBe('17:00');
    expect(convert12to24Hour('12:00 am')).toBe('00:00');
    expect(convert12to24Hour('12:00 pm')).toBe('12:00');
  });
});

describe('getLogicalDate', () => {
  it('keeps day-shift records on the calendar date', () => {
    expect(getLogicalDate(new Date(2026, 0, 15, 10), 'Day Shift')).toBe('2026-01-15');
  });

  it('moves early-morning night-shift records to the previous day', () => {
    expect(getLogicalDate(new Date(2026, 0, 15, 3), 'Night Shift')).toBe('2026-01-14');
  });

  it('keeps evening night-shift records on the current day', () => {
    expect(getLogicalDate(new Date(2026, 0, 15, 20), 'Night Shift')).toBe('2026-01-15');
  });
});

describe('resolveShiftDayKey', () => {
  // Nov 9 2026, 22:00 → Nov 10 2026, 05:00 is one 20:00–05:00 night shift.
  const nov9At = (hours: number, minutes = 0) => new Date(2026, 10, 9, hours, minutes);
  const nov10At = (hours: number, minutes = 0) => new Date(2026, 10, 10, hours, minutes);

  it('keeps a night shift filed on the date it started while it is still open', () => {
    expect(resolveShiftDayKey(nov9At(22), 'Night Shift')).toBe('2026-11-09');
  });

  it('keeps the same shift day when the 05:00 clock-out lands on the next calendar date', () => {
    expect(resolveShiftDayKey(nov10At(5), 'Night Shift')).toBe('2026-11-09');
  });

  it('keeps the previous shift day through the early-morning window', () => {
    expect(resolveShiftDayKey(nov10At(9, 30), 'Night Shift')).toBe('2026-11-09');
    expect(resolveShiftDayKey(nov10At(13, 59), 'Night Shift')).toBe('2026-11-09');
  });

  it('starts a fresh shift day once the 14:00 cutoff passes', () => {
    expect(resolveShiftDayKey(nov10At(14), 'Night Shift')).toBe('2026-11-10');
    expect(resolveShiftDayKey(nov10At(20), 'Night Shift')).toBe('2026-11-10');
  });

  it('never moves day-shift or custom-named shifts off the calendar date', () => {
    expect(resolveShiftDayKey(nov10At(5), 'Day Shift')).toBe('2026-11-10');
    expect(resolveShiftDayKey(nov10At(5), 'Graveyard')).toBe('2026-11-10');
  });

  it('uses the browsed date as the shift day, ignoring the current time', () => {
    expect(
      resolveShiftDayKey(nov10At(9, 30), 'Night Shift', new Date(2026, 10, 1))
    ).toBe('2026-11-01');
    expect(
      resolveShiftDayKey(nov10At(9, 30), 'Day Shift', new Date(2026, 9, 30))
    ).toBe('2026-10-30');
  });

  it('falls back to the live shift day when the browsed date is today', () => {
    expect(
      resolveShiftDayKey(nov10At(5), 'Night Shift', nov10At(1))
    ).toBe('2026-11-09');
  });
});

describe('window-aware shift day', () => {
  // A custom overnight schedule that is not named "Night Shift".
  const nightWindow = { start: '22:00', end: '06:00', isNight: true };

  it('files a custom overnight window on the date the shift started', () => {
    expect(getWindowShiftDayKey(new Date(2026, 10, 9, 23, 30), nightWindow)).toBe('2026-11-09');
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 5), nightWindow)).toBe('2026-11-09');
    // A late-morning overtime scan is still the same night shift day.
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 6, 30), nightWindow)).toBe('2026-11-09');
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 13, 59), nightWindow)).toBe('2026-11-09');
  });

  it('starts the next shift day once tonight\'s window opens', () => {
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 14), nightWindow)).toBe('2026-11-10');
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 22), nightWindow)).toBe('2026-11-10');
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 23, 59), nightWindow)).toBe('2026-11-10');
  });

  it('respects the grace period after the window closes', () => {
    const shortNight = { start: '20:00', end: '05:00', isNight: true };
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 5, 10), shortNight, 15)).toBe('2026-11-09');
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 5, 30), { start: '20:00', end: '02:00' })).toBe('2026-11-09');
  });

  it('never moves a same-day window off the calendar date', () => {
    const dayWindow = { start: '08:00', end: '17:00' };
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 5), dayWindow)).toBe('2026-11-10');
    expect(getWindowShiftDayKey(new Date(2026, 10, 10, 23), dayWindow)).toBe('2026-11-10');
  });

  it('lets a custom overnight window drive resolveShiftDay', () => {
    // No "night" in the name: the window is what decides.
    expect(resolveShiftDay(new Date(2026, 10, 10, 5), 'Graveyard', nightWindow)).toBe('2026-11-09');
    expect(resolveShiftDay(new Date(2026, 10, 10, 20), 'Graveyard', nightWindow)).toBe('2026-11-10');
  });
});

describe('resolveShiftDayKey date boundaries', () => {
  it('keeps a night shift on its start date across a month boundary', () => {
    expect(resolveShiftDayKey(new Date(2026, 1, 1, 5), 'Night Shift')).toBe('2026-01-31');
    expect(resolveShiftDayKey(new Date(2026, 2, 1, 5), 'Night Shift')).toBe('2026-02-28');
  });

  it('keeps a night shift on its start date across a year boundary', () => {
    expect(resolveShiftDayKey(new Date(2027, 0, 1, 5), 'Night Shift')).toBe('2026-12-31');
    expect(resolveShiftDayKey(new Date(2027, 0, 1, 13, 59), 'Night Shift')).toBe('2026-12-31');
    expect(resolveShiftDayKey(new Date(2027, 0, 1, 14), 'Night Shift')).toBe('2027-01-01');
  });

  it('handles leap days', () => {
    expect(resolveShiftDayKey(new Date(2028, 1, 29, 20), 'Night Shift')).toBe('2028-02-29');
    expect(resolveShiftDayKey(new Date(2028, 2, 1, 5), 'Night Shift')).toBe('2028-02-29');
    // 2027 is not a leap year: Mar 1 belongs to Feb 28.
    expect(resolveShiftDayKey(new Date(2027, 2, 1, 5), 'Night Shift')).toBe('2027-02-28');
  });

  it('treats midnight as a new calendar day for day shifts', () => {
    expect(resolveShiftDayKey(new Date(2026, 10, 9, 23, 59), 'Day Shift')).toBe('2026-11-09');
    expect(resolveShiftDayKey(new Date(2026, 10, 10, 0, 0), 'Day Shift')).toBe('2026-11-10');
  });

  it('compares the browsed date by calendar day, not by timestamp', () => {
    // 23:59 Nov 9 and 00:01 Nov 10 are two minutes apart but different days.
    expect(
      resolveShiftDayKey(
        new Date(2026, 10, 10, 0, 1),
        'Night Shift',
        new Date(2026, 10, 9, 23, 59)
      )
    ).toBe('2026-11-09');
  });

  it('uses local calendar parts rather than UTC around midnight', () => {
    const justAfterMidnight = new Date(2026, 10, 10, 0, 0, 30);
    expect(getLocalDateString(justAfterMidnight)).toBe('2026-11-10');
    expect(resolveShiftDayKey(justAfterMidnight, 'Day Shift')).toBe('2026-11-10');
    expect(resolveShiftDayKey(justAfterMidnight, 'Night Shift')).toBe('2026-11-09');
  });
});
