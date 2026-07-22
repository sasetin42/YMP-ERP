
import { differenceInMilliseconds, differenceInMinutes, format, isAfter, isValid, parse, getHours } from "date-fns";

export const formatMinutes = (minutes: number): string => {
    if (minutes <= 0) return '—';
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = Math.round(minutes % 60);
    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (remainingMinutes > 0) parts.push(`${remainingMinutes}m`);
    return parts.join(' ') || '—';
};

export const calculateBreakHours = (clockInDate: Date, clockOutDate: Date): number => {
    if (!clockInDate || !clockOutDate || isNaN(clockInDate.getTime()) || isNaN(clockOutDate.getTime())) {
        return 0;
    }
    const shiftDurationHours = differenceInMilliseconds(clockOutDate, clockInDate) / (1000 * 60 * 60);
    if (shiftDurationHours > 6) return 1;
    return 0;
};

/**
 * Validates if the current time is within the employee's designated shift
 * Day Shift: 06:00 - 18:00
 * Night Shift: 18:00 - 06:00
 * @param employeeShift - Employee's designated shift (e.g., "Day Shift", "Night Shift")
 * @param currentHour - Current hour (0-23)
 * @param hasClockIn - Optional: Whether employee has already clocked in (for Night Shift cross-midnight)
 * @returns Validation result with isValid flag and error message
 */
export const validateShiftTime = (
    employeeShift: string,
    currentTime: Date,
    hasClockIn: boolean = false,
    shiftTemplate?: any
): { isValid: boolean; message: string } => {
    if (!employeeShift) {
        return {
            isValid: false,
            message: 'No shift assigned. Please contact HR to set your work schedule.'
        };
    }

    const currentHour = getHours(currentTime);
    const normalizedShift = employeeShift.toLowerCase();

    // Default Fallbacks
    let shiftStartHour = 6;
    let shiftEndHour = 18;

    // If template is provided, use it
    if (shiftTemplate && shiftTemplate.startTime && shiftTemplate.endTime) {
        // Parse "HH:mm"
        shiftStartHour = parseInt(shiftTemplate.startTime.split(':')[0]);
        shiftEndHour = parseInt(shiftTemplate.endTime.split(':')[0]);
    } else {
        // Fallback Logic based on name
        if (normalizedShift.includes('night')) {
            shiftStartHour = 20; // Default Night Shift Start
            shiftEndHour = 5;    // Default Night Shift End
        }
    }

    const ALLOWED_EARLY_MINUTES = 120; // Allow clock-in up to 2 hours early

    // Check for "Clock Out" scenario first (if hasClockIn is true)
    // If employee is already clocked in, we are more lenient for clock OUT
    if (hasClockIn) {
        return { isValid: true, message: '' };
    }

    // --- CLOCK IN VALIDATION ---

    // Calculate Shift Start Date for today
    const shiftStartDate = new Date(currentTime);
    shiftStartDate.setHours(shiftStartHour, 0, 0, 0);

    // Calculate Early Window Start
    const earlyWindowStart = new Date(shiftStartDate);
    earlyWindowStart.setMinutes(earlyWindowStart.getMinutes() - ALLOWED_EARLY_MINUTES);

    // Specific handling for Night Shift (crossing midnight)
    if (normalizedShift.includes('night') || shiftStartHour > shiftEndHour) {
        // Logic:
        // If current time is between [Shift Start - Buffer] AND [Shift End] (handled cyclically)

        // For Night Shift (e.g., 20:00 - 05:00)
        // Valid Clock In Window: 18:00 (20-2) ... -> Midnight ... -> 05:00 (?) 
        // Usually clock IN happens around start time. Clock OUT happens around end time.
        // We only strictly validate CLOCK IN time here to prevent "too early" or "wrong shift".

        const isAfterEarlyWindow = isAfter(currentTime, earlyWindowStart) || currentTime.getTime() === earlyWindowStart.getTime();

        // Simple check: Are we roughly in the "Evening" block?
        // If Start is 20:00, Early is 18:00.
        // If currentHour is >= 18 OR currentHour < 5 (next day, but technically late clock in)

        const bufferStartHour = (shiftStartHour - (ALLOWED_EARLY_MINUTES / 60) + 24) % 24;

        // Assuming night shift starts in PM and ends in AM
        if (currentHour >= bufferStartHour || currentHour < shiftEndHour) {
            return { isValid: true, message: '' };
        }

        return {
            isValid: false,
            message: `You can only clock in between ${formatMinutes(ALLOWED_EARLY_MINUTES).replace('h', ' hours').replace('m', ' minutes')} before shift start (${shiftStartHour}:00).`
        };
    }

    // Day Shift Logic (Standard)
    const isDayShiftTime = currentHour >= (shiftStartHour - (ALLOWED_EARLY_MINUTES / 60)) && currentHour < shiftEndHour;

    if (normalizedShift.includes('day')) {
        if (!isDayShiftTime) {
            return {
                isValid: false,
                message: `You can only clock in for Day Shift between ${shiftStartHour - (ALLOWED_EARLY_MINUTES / 60)}:00 and ${shiftEndHour}:00.`
            };
        }
        return { isValid: true, message: '' };
    }

    // Unknown shift type but passed name check
    return {
        isValid: true,
        message: ''
    };
};

/**
 * Detects if the work time falls outside the employee's designated shift
 * Day Shift: 06:00 - 18:00
 * Night Shift: 18:00 - 06:00
 */
export const detectCrossShift = (
    clockInStr: string,
    clockOutStr: string | undefined,
    employeeShift: string,
    dateKey: string
): boolean => {
    if (!clockInStr || !employeeShift) return false;

    const clockInDate = parse(`${dateKey} ${clockInStr}`, 'yyyy-MM-dd HH:mm', new Date());
    if (!isValid(clockInDate)) return false;

    const clockInHour = getHours(clockInDate);

    // Define shift boundaries
    const DAY_SHIFT_START = 6;   // 06:00
    const DAY_SHIFT_END = 18;    // 18:00

    const isDayShiftTime = clockInHour >= DAY_SHIFT_START && clockInHour < DAY_SHIFT_END;
    const isNightShiftTime = !isDayShiftTime;

    // Cross-shift detection
    if (employeeShift === 'Day Shift' && isNightShiftTime) {
        return true; // Day shift employee working night hours
    }
    if (employeeShift === 'Night Shift' && isDayShiftTime) {
        return true; // Night shift employee working day hours
    }

    return false;
};

/**
 * Calculate shift metrics with cross-shift overtime support
 * Maximum overtime limit: 8 hours per day
 */
export const calculateShiftMetrics = (
    clockInStr: string | undefined,
    clockOutStr: string | undefined,
    dateKey: string,
    shiftTemplate: any,
    salaryConfig: any,
    employeeShift?: string
) => {
    const empty = {
        late: '—',
        earlyLeaving: '—',
        overtime: '—',
        totalWork: '—',
        break: '—',
        lateMinutes: 0,
        earlyLeavingMinutes: 0,
        overtimeMinutes: 0,
        clockIn: clockInStr,
        clockOut: clockOutStr,
        netWorkMinutes: 0,
        isCrossShift: false,
        crossShiftOvertimeMinutes: 0
    };

    if (!clockInStr) return empty;
    if (clockInStr && !clockOutStr) return { ...empty, totalWork: 'Running' };

    const clockInDate = parse(`${dateKey} ${clockInStr}`, 'yyyy-MM-dd HH:mm', new Date());
    let clockOutDate = parse(`${dateKey} ${clockOutStr}`, 'yyyy-MM-dd HH:mm', new Date());

    if (!isValid(clockInDate) || !isValid(clockOutDate)) return empty;
    if (clockOutDate < clockInDate) {
        clockOutDate.setDate(clockOutDate.getDate() + 1);
    }



    // --- SNAP TO SCHEDULE LOGIC ---
    // If employee clocked in EARLY (before shift start), we calculate "paid work" starting from Shift Start.
    // Unless we want to pay them for early arrival (usually not, unless OT is approved).
    // Requirement: "System will apply and read base on the Shifting Schedule"

    let effectiveClockInDate = clockInDate;

    if (shiftTemplate && shiftTemplate.startTime) {
        const shiftStart = parse(`${dateKey} ${shiftTemplate.startTime}`, 'yyyy-MM-dd HH:mm', new Date());

        // If Clock In is BEFORE Shift Start (e.g., 19:30 vs 20:00)
        // And it's within a reasonable window (e.g. < 4 hours early, not a previous shift)
        if (isAfter(shiftStart, clockInDate) && differenceInMinutes(shiftStart, clockInDate) < 240) {
            effectiveClockInDate = shiftStart;
        }
    } else if (employeeShift?.toLowerCase().includes('night')) {
        // Default Night Shift Snap (20:00) if no template
        const defaultNightStart = parse(`${dateKey} 20:00`, 'yyyy-MM-dd HH:mm', new Date());
        if (isAfter(defaultNightStart, clockInDate) && differenceInMinutes(defaultNightStart, clockInDate) < 240) {
            effectiveClockInDate = defaultNightStart;
        }
    }

    // Recalculate duration based on Effective Clock In
    const effectiveGrossMinutes = differenceInMinutes(clockOutDate, effectiveClockInDate);

    // Break is usually deducted from the GROSS duration. 
    // If I arrive early, do I get a break earlier? Usually break is fixed or relative to shift.
    // We'll stick to simple logic: Break deduction based on shift duration.

    const breakHours = calculateBreakHours(effectiveClockInDate, clockOutDate);
    const breakMinutes = breakHours * 60;

    const netWorkMinutes = Math.max(0, effectiveGrossMinutes - breakMinutes);

    const workHoursPerDay = salaryConfig.workHoursPerDay || 8;
    const requiredWorkMinutes = workHoursPerDay * 60;
    const gracePeriodInMinutes = salaryConfig.gracePeriodInMinutes || 0;
    const MAX_OVERTIME_MINUTES = 8 * 60; // 8 hours daily limit

    // Since shift validation now blocks cross-shift attendance,
    // we only need to calculate standard overtime within shift
    let lateMinutes = 0;
    let earlyLeavingMinutes = 0;
    let overtimeMinutes = 0;

    // Calculate late if shift template exists
    if (shiftTemplate && shiftTemplate.startTime) {
        const shiftStart = parse(`${dateKey} ${shiftTemplate.startTime}`, 'yyyy-MM-dd HH:mm', new Date());
        if (isAfter(clockInDate, shiftStart)) {
            const potentialLate = differenceInMinutes(clockInDate, shiftStart);
            if (potentialLate > gracePeriodInMinutes) lateMinutes = potentialLate;
        }
    }

    const totalDeficit = Math.max(0, requiredWorkMinutes - netWorkMinutes);
    const chargeableLate = Math.min(lateMinutes, totalDeficit);
    earlyLeavingMinutes = Math.max(0, totalDeficit - chargeableLate);

    // Calculate overtime with 8-hour daily limit
    const rawOvertime = Math.max(0, netWorkMinutes - requiredWorkMinutes);

    // Apply 30-minute block logic:
    // - Less than 30 minutes = 0
    // - 30 to 59 minutes = 30
    // - 60 to 89 minutes = 60
    // - etc.
    const blockedOvertime = rawOvertime < 30 ? 0 : Math.floor(rawOvertime / 30) * 30;

    overtimeMinutes = Math.min(blockedOvertime, MAX_OVERTIME_MINUTES);

    return {
        clockIn: clockInStr,
        clockOut: clockOutStr,
        late: formatMinutes(lateMinutes),
        lateMinutes,
        earlyLeaving: formatMinutes(earlyLeavingMinutes),
        earlyLeavingMinutes,
        overtime: formatMinutes(overtimeMinutes),
        overtimeMinutes,
        totalWork: formatMinutes(netWorkMinutes),
        break: formatMinutes(breakMinutes),
        netWorkMinutes,
        isCrossShift: false, // Always false now since validation blocks cross-shift
        crossShiftOvertimeMinutes: 0
    };
};
