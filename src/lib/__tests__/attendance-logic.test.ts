import { describe, expect, it } from 'vitest';
import {
  calculateBreakHours,
  calculateShiftMetrics,
  detectCrossShift,
  formatMinutes,
  validateShiftTime,
} from '../attendance-logic';

const at = (hours: number, minutes = 0) => new Date(2026, 0, 15, hours, minutes, 0, 0);

const salaryConfig = { workHoursPerDay: 8, gracePeriodInMinutes: 0 };
const dayShift = { startTime: '08:00', endTime: '17:00' };

describe('formatMinutes', () => {
  it('renders empty, minute-only and hour+minute durations', () => {
    expect(formatMinutes(0)).toBe('—');
    expect(formatMinutes(-10)).toBe('—');
    expect(formatMinutes(45)).toBe('45m');
    expect(formatMinutes(90)).toBe('1h 30m');
    expect(formatMinutes(120)).toBe('2h');
  });
});

describe('calculateBreakHours', () => {
  it('deducts one break hour only for shifts longer than six hours', () => {
    const start = at(8);
    expect(calculateBreakHours(start, at(12))).toBe(0);
    expect(calculateBreakHours(start, at(16))).toBe(1);
  });

  it('handles invalid dates', () => {
    expect(calculateBreakHours(new Date('invalid'), at(17))).toBe(0);
  });
});

describe('validateShiftTime', () => {
  it('rejects employees without a shift', () => {
    expect(validateShiftTime('', at(10)).isValid).toBe(false);
  });

  it('allows a day-shift clock-in inside the window', () => {
    expect(validateShiftTime('Day Shift', at(10)).isValid).toBe(true);
  });

  it('blocks a day-shift clock-in at night', () => {
    expect(validateShiftTime('Day Shift', at(22)).isValid).toBe(false);
  });

  it('allows a night-shift clock-in in the evening', () => {
    expect(validateShiftTime('Night Shift', at(21)).isValid).toBe(true);
  });

  it('always allows the clock-out once clocked in', () => {
    expect(validateShiftTime('Day Shift', at(2), true).isValid).toBe(true);
  });
});

describe('detectCrossShift', () => {
  it('flags a day-shift employee clocking in at night', () => {
    expect(detectCrossShift('20:00', undefined, 'Day Shift', '2026-01-15')).toBe(true);
  });

  it('accepts a matching shift', () => {
    expect(detectCrossShift('08:00', '17:00', 'Day Shift', '2026-01-15')).toBe(false);
  });

  it('ignores records without a clock-in', () => {
    expect(detectCrossShift('', undefined, 'Day Shift', '2026-01-15')).toBe(false);
  });
});

describe('calculateShiftMetrics', () => {
  it('computes net work, break, late and overtime for a full day', () => {
    const metrics = calculateShiftMetrics('08:00', '17:00', '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    expect(metrics.netWorkMinutes).toBe(480);
    expect(metrics.break).toBe('1h');
    expect(metrics.lateMinutes).toBe(0);
    expect(metrics.overtimeMinutes).toBe(0);
  });

  it('attributes late minutes inside the grace period correctly', () => {
    const metrics = calculateShiftMetrics('08:20', '17:20', '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    expect(metrics.lateMinutes).toBe(20);
    expect(metrics.late).toBe('20m');
  });

  it('respects the configured grace period', () => {
    const metrics = calculateShiftMetrics(
      '08:20',
      '17:20',
      '2026-01-15',
      dayShift,
      { workHoursPerDay: 8, gracePeriodInMinutes: 30 },
      'Day Shift'
    );

    expect(metrics.lateMinutes).toBe(0);
  });

  it('returns a running state when there is no clock-out', () => {
    const metrics = calculateShiftMetrics('08:00', undefined, '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    expect(metrics.totalWork).toBe('Running');
  });

  it('returns an empty record without a clock-in', () => {
    const metrics = calculateShiftMetrics(undefined, undefined, '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    expect(metrics.late).toBe('—');
    expect(metrics.netWorkMinutes).toBe(0);
  });
});
