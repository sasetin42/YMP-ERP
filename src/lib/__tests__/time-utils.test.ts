import { describe, expect, it } from 'vitest';
import {
  convert12to24Hour,
  format24Hour,
  getLogicalDate,
  isNightShiftClockOut,
  isValid24HourTime,
  isValidNightShiftClockOut,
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
