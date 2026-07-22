/**
 * Time Utilities for 24-Hour Military Time Format
 * Ensures consistent time display and handling across the application
 */

/**
 * Formats time to 24-hour military format (HH:mm)
 * Ensures consistent display across the application
 * 
 * @param time - Time string in various formats
 * @returns Formatted time in HH:mm format or '--:--' if invalid
 * 
 * @example
 * format24Hour('08:00') // '08:00'
 * format24Hour('20:30') // '20:30'
 * format24Hour(undefined) // '--:--'
 */
export const format24Hour = (time: string | undefined): string => {
    if (!time) return '--:--';

    // If already in HH:mm format, return as-is
    if (/^\d{2}:\d{2}$/.test(time)) return time;

    // Handle any other format and convert to 24-hour
    try {
        const date = new Date(`2000-01-01T${time}`);
        if (isNaN(date.getTime())) return '--:--';

        const hours = date.getHours().toString().padStart(2, '0');
        const minutes = date.getMinutes().toString().padStart(2, '0');
        return `${hours}:${minutes}`;
    } catch {
        return '--:--';
    }
};

/**
 * Validates if time string is in valid 24-hour format
 * 
 * @param time - Time string to validate
 * @returns true if valid 24-hour format (HH:mm)
 * 
 * @example
 * isValid24HourTime('08:00') // true
 * isValid24HourTime('23:59') // true
 * isValid24HourTime('24:00') // false
 * isValid24HourTime('8:00') // false (missing leading zero)
 */
export const isValid24HourTime = (time: string): boolean => {
    if (!/^\d{2}:\d{2}$/.test(time)) return false;
    const [hours, minutes] = time.split(':').map(Number);
    return hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60;
};

/**
 * Determines if a time represents a clock-out for Night Shift
 * Night Shift: 18:00 - 06:00 (spans midnight)
 * Clock-in: 18:00 - 23:59
 * Clock-out: 00:00 - 06:00
 * 
 * @param time - Current time in HH:mm format
 * @param hasClockIn - Whether employee has already clocked in
 * @returns true if this is a valid Night Shift clock-out time
 * 
 * @example
 * isNightShiftClockOut('05:00', true) // true (early morning clock-out)
 * isNightShiftClockOut('20:00', false) // false (this is clock-in time)
 * isNightShiftClockOut('10:00', true) // false (outside Night Shift hours)
 */
export const isNightShiftClockOut = (time: string, hasClockIn: boolean): boolean => {
    if (!time || !hasClockIn) return false;

    const hour = parseInt(time.split(':')[0]);

    // If there's already a clock-in and current time is 00:00-06:00, it's clock-out
    return hour >= 0 && hour < 6;
};

/**
 * Checks if a Night Shift clock-out is valid (cross-midnight scenario)
 * 
 * @param clockInTime - Clock-in time in HH:mm format
 * @param clockOutTime - Clock-out time in HH:mm format
 * @returns true if this is a valid cross-midnight clock-out
 * 
 * @example
 * isValidNightShiftClockOut('20:00', '05:00') // true (cross-midnight)
 * isValidNightShiftClockOut('20:00', '23:00') // true (same day)
 * isValidNightShiftClockOut('20:00', '10:00') // false (invalid)
 */
export const isValidNightShiftClockOut = (clockInTime: string, clockOutTime: string): boolean => {
    if (!clockInTime || !clockOutTime) return false;

    const clockInHour = parseInt(clockInTime.split(':')[0]);
    const clockOutHour = parseInt(clockOutTime.split(':')[0]);

    // If clock-in is PM (18:00-23:59) and clock-out is AM (00:00-06:00), it's valid cross-midnight
    if (clockInHour >= 18 && clockOutHour < 6) {
        return true;
    }

    // If clock-out is after clock-in on the same day (both PM or both AM)
    if (clockOutHour >= clockInHour) {
        return true;
    }

    return false;
};

/**
 * Converts 12-hour time format to 24-hour format
 * 
 * @param time12h - Time in 12-hour format (e.g., "08:00 am", "05:00 pm")
 * @returns Time in 24-hour format (HH:mm)
 * 
 * @example
 * convert12to24Hour('08:00 am') // '08:00'
 * convert12to24Hour('05:00 pm') // '17:00'
 * convert12to24Hour('12:00 am') // '00:00'
 * convert12to24Hour('12:00 pm') // '12:00'
 */
export const convert12to24Hour = (time12h: string): string => {
    if (!time12h) return '--:--';

    const match = time12h.match(/(\d{1,2}):(\d{2})\s*(am|pm)/i);
    if (!match) return time12h; // Return as-is if not in 12-hour format

    let hours = parseInt(match[1]);
    const minutes = match[2];
    const period = match[3].toLowerCase();

    if (period === 'am') {
        if (hours === 12) hours = 0; // 12:00 AM = 00:00
    } else {
        if (hours !== 12) hours += 12; // PM hours except 12:00 PM
    }

    return `${hours.toString().padStart(2, '0')}:${minutes}`;
};

/**
 * Returns the date string (YYYY-MM-DD) for the local time
 */
export const getLocalDateString = (date: Date): string => {
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/**
 * Determines the "Logical Date" for an attendance record.
 * 
 * For Day Shift: Logical Date = Calendar Date (Today)
 * For Night Shift:
 *   - If time is 00:00 - 14:00 (2 PM): Logical Date = Yesterday (Shift started yesterday)
 *   - If time is 14:00 - 23:59: Logical Date = Today (Shift starting today)
 * 
 * @param now Current Date object
 * @param shiftName Name of the shift (e.g., "Night Shift")
 */
import { startOfDay, endOfDay, isWithinInterval, parseISO } from 'date-fns';

/**
 * Checks if a given transaction date string or Date object is within a specific date range.
 * Converts everything to local day start/end boundaries to prevent timezone offsets from shifting transactions.
 */
export const isTransactionInDateRange = (
    transactionDate: string | Date,
    startDateStr: string | Date,
    endDateStr: string | Date
): boolean => {
    try {
        const entryDate = typeof transactionDate === 'string' ? parseISO(transactionDate) : transactionDate;
        const start = typeof startDateStr === 'string' ? startOfDay(parseISO(startDateStr)) : startOfDay(startDateStr);
        const end = typeof endDateStr === 'string' ? endOfDay(parseISO(endDateStr)) : endOfDay(endDateStr);
        return isWithinInterval(entryDate, { start, end });
    } catch {
        return false;
    }
};

/**
 * Checks if a transaction date is before a given start date.
 */
export const isTransactionBeforeDate = (
    transactionDate: string | Date,
    startDateStr: string | Date
): boolean => {
    try {
        const entryDate = typeof transactionDate === 'string' ? parseISO(transactionDate) : transactionDate;
        const start = typeof startDateStr === 'string' ? startOfDay(parseISO(startDateStr)) : startOfDay(startDateStr);
        return entryDate < start;
    } catch {
        return false;
    }
};

export const getLogicalDate = (now: Date, shiftName: string): string => {
    const isNightShift = shiftName.toLowerCase().includes('night');

    if (!isNightShift) {
        return getLocalDateString(now);
    }

    const hour = now.getHours();
    // 14:00 (2 PM) is the cutoff. Scans before 2PM belong to previous night's shift.
    if (hour < 14) {
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        return getLocalDateString(yesterday);
    }

    return getLocalDateString(now);
};

/**
 * Computes the active fiscal year details (April - March) dynamically based on the current date.
 */
export const getActiveFiscalYear = (date: Date = new Date()) => {
    const month = date.getMonth(); // 0-indexed (Jan = 0, Mar = 2, Apr = 3)
    const startYear = month < 3 ? date.getFullYear() - 1 : date.getFullYear();
    const endYear = startYear + 1;
    return {
        value: `${startYear}-${endYear}`,
        start: `${startYear}-04-01`,
        end: `${endYear}-03-31`,
        label: `FY ${startYear}-${endYear} (Apr-Mar)`
    };
};

