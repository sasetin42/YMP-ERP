import { addDays, format } from 'date-fns';

import type { Holiday, HolidayType } from './holidayData';

/**
 * Default Philippine holiday calendar.
 *
 * Only holidays with a fixed date or a date derived from Easter are generated
 * here, because those are the ones the app can compute without guessing:
 *
 *  - fixed-date regular holidays and special non-working days, and
 *  - Holy Week (Maundy Thursday, Good Friday, Black Saturday), which moves with
 *    Easter Sunday every year.
 *
 * Holidays announced per proclamation (Eid'l Fitr, Eid'l Adha, Chinese New Year,
 * EDSA anniversary and the like) are intentionally NOT guessed. The calendar
 * UI explains this and lets an admin add them the moment Malacañang publishes
 * the proclamation.
 */

export interface PhilippineHolidayPreset {
  /** YYYY-MM-DD */
  date: string;
  name: string;
  type: HolidayType;
  description: string;
}

export const PH_HOLIDAY_PAY_NOTE: Record<HolidayType, string> = {
  Regular: 'Regular holiday — work rendered is paid 200% of the daily rate (Labor Code, Art. 94).',
  'Special Non-working': 'Special non-working day — work rendered is paid 130% of the daily rate.',
  'Company Holiday': 'Company holiday — a paid day off declared by the company. Any premium for work rendered follows the Company Holiday % in HRM Setup.',
};

/** Easter Sunday for a Gregorian year (anonymous Gregorian algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/** Last Monday of a month (month is 0-based), used for National Heroes Day. */
export function lastMondayOf(year: number, month: number): Date {
  const lastDay = new Date(year, month + 1, 0);
  const offset = (lastDay.getDay() + 6) % 7; // Monday = 0 … Sunday = 6
  return new Date(year, month, lastDay.getDate() - offset);
}

const key = (date: Date) => format(date, 'yyyy-MM-dd');

/**
 * Philippine holidays for one year: the statutory fixed-date holidays plus the
 * Holy Week days derived from Easter Sunday.
 */
export function getPhilippineHolidays(year: number): PhilippineHolidayPreset[] {
  const easter = easterSunday(year);
  const heroesDay = lastMondayOf(year, 7); // August

  const presets: PhilippineHolidayPreset[] = [
    {
      date: `${year}-01-01`,
      name: "New Year's Day",
      type: 'Regular',
      description: 'First day of the year.',
    },
    {
      date: key(addDays(easter, -3)),
      name: 'Maundy Thursday',
      type: 'Regular',
      description: 'Huwebes Santo — part of Holy Week.',
    },
    {
      date: key(addDays(easter, -2)),
      name: 'Good Friday',
      type: 'Regular',
      description: 'Biyernes Santo — part of Holy Week.',
    },
    {
      date: key(addDays(easter, -1)),
      name: 'Black Saturday',
      type: 'Special Non-working',
      description: 'Sabado de Gloria — the day before Easter Sunday.',
    },
    {
      date: `${year}-04-09`,
      name: 'Araw ng Kagitingan',
      type: 'Regular',
      description: 'Day of Valor — fall of Bataan.',
    },
    {
      date: `${year}-05-01`,
      name: 'Labor Day',
      type: 'Regular',
      description: 'Araw ng Paggawa.',
    },
    {
      date: `${year}-06-12`,
      name: 'Independence Day',
      type: 'Regular',
      description: 'Araw ng Kalayaan.',
    },
    {
      date: key(heroesDay),
      name: 'National Heroes Day',
      type: 'Regular',
      description: 'Last Monday of August.',
    },
    {
      date: `${year}-08-21`,
      name: 'Ninoy Aquino Day',
      type: 'Special Non-working',
      description: 'Commemoration of the assassination of Benigno Aquino Jr.',
    },
    {
      date: `${year}-11-01`,
      name: "All Saints' Day",
      type: 'Special Non-working',
      description: 'Undas — feast of all saints.',
    },
    {
      date: `${year}-11-02`,
      name: "All Souls' Day",
      type: 'Special Non-working',
      description: 'Commemoration of the faithful departed.',
    },
    {
      date: `${year}-11-30`,
      name: 'Bonifacio Day',
      type: 'Regular',
      description: 'Birth anniversary of Andres Bonifacio.',
    },
    {
      date: `${year}-12-08`,
      name: 'Feast of the Immaculate Conception',
      type: 'Special Non-working',
      description: 'Patronal feast of the Philippines.',
    },
    {
      date: `${year}-12-24`,
      name: 'Christmas Eve',
      type: 'Special Non-working',
      description: 'Noche Buena.',
    },
    {
      date: `${year}-12-25`,
      name: 'Christmas Day',
      type: 'Regular',
      description: 'Pasko.',
    },
    {
      date: `${year}-12-30`,
      name: 'Rizal Day',
      type: 'Regular',
      description: 'Death anniversary of Jose Rizal.',
    },
    {
      date: `${year}-12-31`,
      name: "New Year's Eve",
      type: 'Special Non-working',
      description: 'Last day of the year.',
    },
  ];

  return presets.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Stored holidays layered on top of the Philippine presets.
 *
 * The presets provide the statutory calendar (including Holy Week and National
 * Heroes Day); a saved row with the same date replaces the preset, so an admin
 * can rename or re-type a date. Used by payroll and by every calendar view so
 * they all agree on which days are holidays.
 */
export function getHolidayCalendar(
  stored: Holiday[] | null | undefined,
  years: number[]
): Holiday[] {
  const byDate = new Map<string, Holiday>();

  Array.from(new Set(years)).forEach((year) => {
    getPhilippineHolidays(year).forEach((preset) => {
      byDate.set(preset.date, {
        id: `ph-preset-${preset.date}`,
        date: preset.date,
        name: preset.name,
        type: preset.type,
        description: preset.description,
      });
    });
  });

  (stored || []).forEach((holiday) => {
    const key = String(holiday?.date || '').trim().slice(0, 10);
    if (key) byDate.set(key, holiday);
  });

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}
