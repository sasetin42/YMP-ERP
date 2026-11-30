import { describe, expect, it } from 'vitest';
import {
  applyManualEdit,
  calculateBreakHours,
  calculateSessionsMetrics,
  calculateShiftMetrics,
  detectCrossShift,
  employeeShiftWindow,
  formatMinutes,
  recordWorkedMinutes,
  resolveShiftWindow,
  sessionMinutes,
  sessionsFromRecord,
  splitSessionAcrossDates,
  splitShiftDayAcrossDates,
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

describe('shift windows', () => {
  it('defaults to 08:00–17:00 for day shift and 20:00–05:00 for night shift', () => {
    expect(resolveShiftWindow('Day Shift')).toMatchObject({ start: '08:00', end: '17:00', isNight: false });
    expect(resolveShiftWindow('Night Shift')).toMatchObject({ start: '20:00', end: '05:00', isNight: true });
  });

  it('lets a shift template override the default schedule', () => {
    expect(resolveShiftWindow('Day Shift', { startTime: '09:00', endTime: '18:00' })).toMatchObject({
      start: '09:00',
      end: '18:00',
    });
  });

  it('lets the company schedule override the built-in defaults', () => {
    expect(
      resolveShiftWindow('Night Shift', undefined, {
        workHoursPerDay: 8,
        schedules: { night: { startTime: '21:00', endTime: '04:00' } },
      })
    ).toMatchObject({ start: '21:00', end: '04:00', isNight: true });
  });
});

describe('employeeShiftWindow', () => {
  const nightTemplate = [{ name: 'Night Shift', startTime: '20:00', endTime: '05:00' }];

  it('prefers the employee custom window over the template and company defaults', () => {
    expect(
      employeeShiftWindow(
        { shift: 'Night Shift', shiftStartTime: '22:00', shiftEndTime: '06:00' },
        nightTemplate,
        { workHoursPerDay: 8, schedules: { night: { startTime: '21:00', endTime: '04:00' } } }
      )
    ).toMatchObject({ start: '22:00', end: '06:00', isNight: true });
  });

  it('falls back to the assigned shift template', () => {
    expect(
      employeeShiftWindow({ shift: 'Night Shift' }, nightTemplate)
    ).toMatchObject({ start: '20:00', end: '05:00' });
  });

  it('falls back to the company default when nothing else is assigned', () => {
    expect(employeeShiftWindow({ shift: 'Day Shift' }, [])).toMatchObject({
      start: '08:00',
      end: '17:00',
      isNight: false,
    });
  });
});

describe('splitSessionAcrossDates', () => {
  const required = 8 * 60;

  it('keeps a same-day session on one date', () => {
    const portions = splitSessionAcrossDates(
      { clockIn: '08:00', clockOut: '17:00' },
      '2026-11-09',
      required
    );
    expect(portions).toHaveLength(1);
    expect(portions[0]).toMatchObject({
      dateKey: '2026-11-09',
      grossMinutes: 540,
      netMinutes: 480,
      overtimeMinutes: 0,
    });
  });

  it('splits a night shift at midnight without losing or inventing minutes', () => {
    const portions = splitSessionAcrossDates(
      { clockIn: '20:00', clockOut: '05:00' },
      '2026-11-09',
      required
    );
    expect(portions.map((p) => p.dateKey)).toEqual(['2026-11-09', '2026-11-10']);
    expect(portions[0]).toMatchObject({ grossMinutes: 240, netMinutes: 213, overtimeMinutes: 0 });
    expect(portions[1]).toMatchObject({ grossMinutes: 300, netMinutes: 267, overtimeMinutes: 0 });
    expect(portions.reduce((t, p) => t + p.netMinutes, 0)).toBe(480);
  });

  it('spreads overtime across the dates in proportion to rendered minutes', () => {
    const portions = splitSessionAcrossDates(
      { clockIn: '20:00', clockOut: '09:00' },
      '2026-11-09',
      required
    );
    expect(portions.map((p) => p.netMinutes)).toEqual([222, 498]);
    expect(portions.map((p) => p.overtimeMinutes)).toEqual([74, 166]);
    expect(portions.reduce((t, p) => t + p.overtimeMinutes, 0)).toBe(240);
  });

  it('drops the empty next-date portion for an exactly-midnight clock-out', () => {
    const portions = splitSessionAcrossDates(
      { clockIn: '20:00', clockOut: '00:00' },
      '2026-11-09',
      required
    );
    expect(portions).toHaveLength(1);
    expect(portions[0]).toMatchObject({ dateKey: '2026-11-09', netMinutes: 240, overtimeMinutes: 0 });
  });

  it('rolls the split date across month and year boundaries', () => {
    expect(
      splitSessionAcrossDates({ clockIn: '21:00', clockOut: '04:00' }, '2026-01-31', required)[1].dateKey
    ).toBe('2026-02-01');
    expect(
      splitSessionAcrossDates({ clockIn: '21:00', clockOut: '04:00' }, '2026-12-31', required)[1].dateKey
    ).toBe('2027-01-01');
  });

  it('returns nothing for an open or invalid session', () => {
    expect(splitSessionAcrossDates({ clockIn: '20:00', clockOut: null }, '2026-11-09', required)).toEqual([]);
    expect(splitSessionAcrossDates(null, '2026-11-09', required)).toEqual([]);
  });
});

describe('splitShiftDayAcrossDates', () => {
  const required = 8 * 60;

  it('keeps day-level overtime for a same-day session', () => {
    const portions = splitShiftDayAcrossDates(
      [{ clockIn: '08:00', clockOut: '18:00' }],
      '2026-11-09',
      required
    );
    expect(portions).toHaveLength(1);
    expect(portions[0]).toMatchObject({ dateKey: '2026-11-09', grossMinutes: 600, netMinutes: 540, overtimeMinutes: 60 });
  });

  it('allocates day-level OT across both dates of a split night shift', () => {
    const portions = splitShiftDayAcrossDates(
      [
        { clockIn: '20:00', clockOut: '02:00' },
        { clockIn: '03:00', clockOut: '09:00' },
      ],
      '2026-11-09',
      required
    );
    expect(portions.map((p) => p.dateKey)).toEqual(['2026-11-09', '2026-11-10']);
    expect(portions.reduce((t, p) => t + p.netMinutes, 0)).toBe(720);
    expect(portions.reduce((t, p) => t + p.overtimeMinutes, 0)).toBe(240);
    expect(portions.map((p) => p.overtimeMinutes)).toEqual([80, 160]);
  });

  it('owes no OT when a multi-session day stays under the required hours', () => {
    const portions = splitShiftDayAcrossDates(
      [
        { clockIn: '08:00', clockOut: '12:00' },
        { clockIn: '13:00', clockOut: '17:00' },
      ],
      '2026-11-09',
      required
    );
    expect(portions).toHaveLength(1);
    expect(portions[0].netMinutes).toBe(480);
    expect(portions[0].overtimeMinutes).toBe(0);
  });

  it('returns nothing for a day with no sessions', () => {
    expect(splitShiftDayAcrossDates([], '2026-11-09', required)).toEqual([]);
  });
});

describe('validateShiftTime', () => {
  it('accepts a clock-in inside the shift window', () => {
    expect(validateShiftTime('Day Shift', at(8)).isValid).toBe(true);
    expect(validateShiftTime('Day Shift', at(16, 59)).isValid).toBe(true);
  });

  it('rejects a clock-in outside the window and names the hours', () => {
    const early = validateShiftTime('Day Shift', at(3));
    expect(early.isValid).toBe(false);
    expect(early.message).toContain('08:00');
    expect(early.message).toContain('17:00');
    expect(validateShiftTime('Day Shift', at(18)).isValid).toBe(false);
  });

  it('handles a night window that crosses midnight', () => {
    expect(validateShiftTime('Night Shift', at(23)).isValid).toBe(true);
    expect(validateShiftTime('Night Shift', at(3)).isValid).toBe(true);
    expect(validateShiftTime('Night Shift', at(12)).isValid).toBe(false);
  });

  it('never blocks a clock-out', () => {
    expect(validateShiftTime('Day Shift', at(2), true).isValid).toBe(true);
    expect(validateShiftTime('Night Shift', at(9), true).isValid).toBe(true);
  });

  it('widens the window by the configured grace period', () => {
    expect(validateShiftTime('Day Shift', at(7, 45)).isValid).toBe(false);
    expect(
      validateShiftTime('Day Shift', at(7, 45), false, undefined, {
        ...salaryConfig,
        gracePeriodInMinutes: 30,
      }).isValid
    ).toBe(true);
  });

  it('uses an assigned shift template over the default window', () => {
    const template = { startTime: '13:00', endTime: '21:00' };
    expect(validateShiftTime('Day Shift', at(9), false, template).isValid).toBe(false);
    expect(validateShiftTime('Day Shift', at(14), false, template).isValid).toBe(true);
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

describe('sessionMinutes', () => {
  it('counts a cross-midnight night session', () => {
    expect(sessionMinutes({ clockIn: '20:00', clockOut: '05:00' })).toBe(540);
  });

  it('returns zero for an open session', () => {
    expect(sessionMinutes({ clockIn: '08:00', clockOut: null })).toBe(0);
  });

  it('returns zero when clockIn and clockOut are in the same minute', () => {
    expect(sessionMinutes({ clockIn: '08:24', clockOut: '08:24' })).toBe(0);
  });
});

describe('calculateShiftMetrics', () => {
  it('treats a nine-hour presence as a completed eight-hour day (one hour break)', () => {
    const metrics = calculateShiftMetrics('08:00', '17:00', '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    expect(metrics.netWorkMinutes).toBe(480);
    expect(metrics.break).toBe('1h');
    expect(metrics.lateMinutes).toBe(0);
    expect(metrics.earlyLeavingMinutes).toBe(0);
    expect(metrics.overtimeMinutes).toBe(0);
    expect(metrics.isComplete).toBe(true);
  });

  it('never charges lateness, even for a late clock-in', () => {
    const metrics = calculateShiftMetrics('10:20', '19:20', '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    expect(metrics.lateMinutes).toBe(0);
    expect(metrics.late).toBe('—');
    expect(metrics.netWorkMinutes).toBe(480);
  });

  it('pays every minute beyond the required hours as overtime', () => {
    const metrics = calculateShiftMetrics('08:00', '19:00', '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    // 11 hours gross − 1 hour break = 10 hours net → 2 hours overtime.
    expect(metrics.netWorkMinutes).toBe(600);
    expect(metrics.overtimeMinutes).toBe(120);
    expect(metrics.overtime).toBe('2h');
  });

  it('returns a running state while a session is open', () => {
    const metrics = calculateShiftMetrics('08:00', undefined, '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    expect(metrics.totalWork).toBe('Running');
  });

  it('returns an empty record without a clock-in', () => {
    const metrics = calculateShiftMetrics(undefined, undefined, '2026-01-15', dayShift, salaryConfig, 'Day Shift');

    expect(metrics.late).toBe('—');
    expect(metrics.netWorkMinutes).toBe(0);
    expect(metrics.isComplete).toBe(false);
  });
});

describe('multiple sessions per day', () => {
  it('adds a night shift and a follow-on day session, counting the extra as overtime', () => {
    const metrics = calculateSessionsMetrics(
      [
        { clockIn: '20:00', clockOut: '05:00' }, // 9h → 8h net
        { clockIn: '08:00', clockOut: '15:00' }, // 7h net
      ],
      salaryConfig,
      'Night Shift'
    );

    expect(metrics.sessionCount).toBe(2);
    expect(metrics.netWorkMinutes).toBe(900); // 15 hours rendered
    expect(metrics.overtimeMinutes).toBe(420); // 7 hours beyond the 8-hour day
    expect(metrics.overtime).toBe('7h');
    expect(metrics.clockOut).toBe('15:00');
  });

  it('opens a fresh session after a completed day instead of refusing the scan', () => {
    const metrics = calculateSessionsMetrics(
      [
        { clockIn: '08:00', clockOut: '17:00' },
        { clockIn: '18:00', clockOut: null },
      ],
      salaryConfig,
      'Day Shift'
    );

    expect(metrics.totalWork).toBe('Running');
    expect(metrics.runningSince).toBe('18:00');
    expect(metrics.isComplete).toBe(true);
    expect(metrics.overtimeMinutes).toBe(0);
  });

  it('reads legacy day/night slots and keeps them in shift order', () => {
    const sessions = sessionsFromRecord(
      {
        nightShift: { clockIn: '20:00', clockOut: '05:00' },
        dayShift: { clockIn: '08:00', clockOut: '15:00' },
      },
      'Night Shift'
    );

    expect(sessions.map((s) => s.clockIn)).toEqual(['20:00', '08:00']);
  });

  it('prefers the stored sessions array', () => {
    const sessions = sessionsFromRecord({
      sessions: [{ clockIn: '09:00', clockOut: '18:15' }],
      dayShift: { clockIn: '08:00', clockOut: '17:00' },
    });

    expect(sessions).toEqual([{ clockIn: '09:00', clockOut: '18:15' }]);
  });
  it('correctly handles Night Shift 20:00 to 05:00 next day + morning Overtime 08:00 to 12:00', () => {
    // Session 1: Night Shift (20:00 to 05:00) = 9 hours gross - 1h unpaid break = 8 hours net
    // Session 2: Morning Overtime (08:00 to 12:00) = 4 hours gross (no break deducted because < 6h) = 4 hours net
    // Total Net: 12 hours net
    // Required: 8 hours
    // Overtime: 4 hours (240 minutes)
    const metrics = calculateSessionsMetrics(
      [
        { clockIn: '20:00', clockOut: '05:00' },
        { clockIn: '08:00', clockOut: '12:00' },
      ],
      salaryConfig,
      'Night Shift'
    );

    expect(metrics.sessionCount).toBe(2);
    expect(metrics.clockIn).toBe('20:00');
    expect(metrics.clockOut).toBe('12:00');
    expect(metrics.netWorkMinutes).toBe(720); // 12 hours net = 720 minutes
    expect(metrics.overtimeMinutes).toBe(240); // 4 hours OT = 240 minutes
    expect(metrics.overtime).toBe('4h');
    expect(metrics.isComplete).toBe(true);
  });

  it('correctly handles custom shift window (e.g. 19:00 to 04:00) with follow-on overtime', () => {
    const customNightWindow = { startTime: '19:00', endTime: '04:00' };
    const window = resolveShiftWindow('Night Shift', customNightWindow);
    expect(window).toMatchObject({ start: '19:00', end: '04:00', isNight: true });

    const metrics = calculateSessionsMetrics(
      [
        { clockIn: '19:00', clockOut: '04:00' },
        { clockIn: '08:00', clockOut: '12:00' },
      ],
      salaryConfig,
      'Night Shift'
    );

    expect(metrics.sessionCount).toBe(2);
    expect(metrics.netWorkMinutes).toBe(720);
    expect(metrics.overtimeMinutes).toBe(240);
    expect(metrics.overtime).toBe('4h');
  });
});

describe('applyManualEdit', () => {
  // A record written by a QR punch: the sessions array is what every total reads.
  const punched = {
    sessions: [{ clockIn: '08:00', clockOut: '12:00' }],
    dayShift: { clockIn: '08:00', clockOut: '12:00' },
    nightShift: { clockIn: '', clockOut: '' },
    clockIn: '08:00',
    clockOut: '12:00',
    status: 'Present',
    workedMinutes: 240,
    overtimeMinutes: 0,
    remarks: 'Checked with HR',
  };

  it('makes the corrected clock-out change the computed total', () => {
    expect(recordWorkedMinutes(punched)).toBe(240);

    const corrected = applyManualEdit(punched, { dayClockIn: '08:00', dayClockOut: '17:00' });

    expect(sessionsFromRecord(corrected)).toEqual([{ clockIn: '08:00', clockOut: '17:00' }]);
    expect(recordWorkedMinutes(corrected)).toBe(480);
    expect(corrected).toMatchObject({
      status: 'Present',
      workedMinutes: 480,
      overtimeMinutes: 0,
    });
    // The rest of the record survives the correction.
    expect(corrected.remarks).toBe('Checked with HR');
  });

  it('recomputes overtime when the correction extends the day', () => {
    const corrected = applyManualEdit(punched, { dayClockIn: '08:00', dayClockOut: '18:00' });

    expect(recordWorkedMinutes(corrected)).toBe(540);
    expect(corrected.overtimeMinutes).toBe(60);
    expect(corrected.workedMinutes).toBe(540);
  });

  it('keeps a night-only correction on the night shift', () => {
    const corrected = applyManualEdit(punched, { nightClockIn: '20:00', nightClockOut: '05:00' });

    expect(sessionsFromRecord(corrected)).toEqual([{ clockIn: '20:00', clockOut: '05:00' }]);
    expect(recordWorkedMinutes(corrected)).toBe(480);
    expect(corrected).toMatchObject({ status: 'Present', dayShift: { clockIn: '', clockOut: '' } });
  });

  it('clears the sessions and the hours when both shifts are emptied', () => {
    const cleared = applyManualEdit(punched, {});

    expect(sessionsFromRecord(cleared)).toEqual([]);
    expect(recordWorkedMinutes(cleared)).toBe(0);
    expect(cleared).toMatchObject({ status: 'Absent', workedMinutes: 0, overtimeMinutes: 0 });
  });
});
