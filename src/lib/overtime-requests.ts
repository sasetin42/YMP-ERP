/**
 * Overtime request rules for the YAMASHITA ERP.
 *
 * Policy: hours rendered past an employee's designated schedule are only
 * credited as overtime when an approved Overtime Request covers that date.
 * Payroll reads the approved minutes from this module, so a late clock-out by
 * itself never turns into overtime pay.
 */

export type OvertimeRequestStatus = 'Pending' | 'Approved' | 'Denied';

export const OVERTIME_STATUS: Record<string, OvertimeRequestStatus> = {
    pending: 'Pending',
    approved: 'Approved',
    denied: 'Denied',
};

/** A single overtime request can never exceed this many hours. */
export const MAX_OVERTIME_MINUTES = 16 * 60;

const TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface OvertimeEmployeeRef {
    id?: string;
    employeeId?: string;
    name?: string;
    email?: string;
}

export interface OvertimeRequestDoc {
    id?: string;
    employeeId?: string;
    employeeCode?: string;
    employeeName: string;
    employeeEmail?: string;
    /** Work date the overtime belongs to (yyyy-MM-dd). */
    date: string;
    startTime: string;
    endTime: string;
    hours: number;
    minutes: number;
    reason: string;
    status: OvertimeRequestStatus;
    dateApplied: string;
    approvedBy?: string;
    approvedAt?: string;
}

/** Minutes since midnight for an "HH:mm" string, or null when invalid. */
export function parseTimeToMinutes(value?: string | null): number | null {
    if (typeof value !== 'string') return null;
    const match = value.trim().match(TIME_PATTERN);
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
}

/** "9:05" -> "09:05" so stored times sort and compare consistently. */
export function normalizeTime(value?: string | null): string {
    const minutes = parseTimeToMinutes(value);
    if (minutes === null) return '';
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/**
 * Length of an overtime window in minutes. An end time at or before the start
 * time is treated as the next day, so 22:00 → 01:00 is three hours.
 */
export function overtimeMinutesBetween(startTime?: string | null, endTime?: string | null): number {
    const start = parseTimeToMinutes(startTime);
    const end = parseTimeToMinutes(endTime);
    if (start === null || end === null) return 0;
    const raw = end - start;
    if (raw === 0) return 0; // same time is not a window
    return raw > 0 ? raw : raw + 24 * 60;
}

export function roundHours(minutes: number): number {
    if (!Number.isFinite(minutes) || minutes <= 0) return 0;
    return Math.round((minutes / 60) * 100) / 100;
}

export function isValidDateKey(value?: string | null): boolean {
    return typeof value === 'string' && DATE_KEY_PATTERN.test(value.trim());
}

/** Accepts a yyyy-MM-dd key or an ISO timestamp and returns the date key. */
export function normalizeDateKey(value?: string | null): string {
    if (typeof value !== 'string') return '';
    const key = value.trim().slice(0, 10);
    return isValidDateKey(key) ? key : '';
}

export function formatOvertimeDuration(minutes: number): string {
    const safe = Math.max(0, Math.round(Number(minutes) || 0));
    const hours = Math.floor(safe / 60);
    const rest = safe % 60;
    if (hours && rest) return `${hours}h ${rest}m`;
    if (hours) return `${hours}h`;
    return `${rest}m`;
}

export function isApprovedOvertime(request: any): boolean {
    return String(request?.status ?? '').trim().toLowerCase() === 'approved';
}

/** Minutes recorded on a request, preferring the requested time window. */
export function overtimeRequestMinutes(request: any): number {
    if (!request) return 0;
    const fromWindow = overtimeMinutesBetween(request.startTime, request.endTime);
    if (fromWindow > 0) return fromWindow;
    const hours = Number(request.hours);
    if (Number.isFinite(hours) && hours > 0) return Math.round(hours * 60);
    const minutes = Number(request.minutes);
    return Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0;
}

/** True when a request belongs to the given employee. */
export function matchesEmployee(request: any, employee?: OvertimeEmployeeRef | null): boolean {
    if (!request || !employee) return false;
    const ids = [employee.id, employee.employeeId].filter(Boolean).map(String);
    const requestIds = [request.employeeId, request.employeeCode].filter(Boolean).map(String);
    if (ids.length && requestIds.length) {
        return requestIds.some((value) => ids.includes(value));
    }
    const name = typeof employee.name === 'string' ? employee.name.trim().toLowerCase() : '';
    const requestName = typeof request.employeeName === 'string' ? request.employeeName.trim().toLowerCase() : '';
    return Boolean(name) && name === requestName;
}

/** Returns a validation message, or null when the request is valid. */
export function validateOvertimeRequest(input: {
    date?: string | null;
    startTime?: string | null;
    endTime?: string | null;
}): string | null {
    if (!isValidDateKey(input?.date)) return 'Choose the date you rendered the overtime.';
    if (parseTimeToMinutes(input?.startTime) === null) return 'Enter a valid start time (HH:mm).';
    if (parseTimeToMinutes(input?.endTime) === null) return 'Enter a valid end time (HH:mm).';
    const minutes = overtimeMinutesBetween(input?.startTime, input?.endTime);
    if (minutes <= 0) return 'The end time must be after the start time.';
    if (minutes > MAX_OVERTIME_MINUTES) return 'A single overtime request cannot exceed 16 hours.';
    return null;
}

/** Builds the Firestore document for a new overtime request. */
export function buildOvertimeRequestDoc(input: {
    employee: OvertimeEmployeeRef;
    date: string;
    startTime: string;
    endTime: string;
    reason?: string;
    dateApplied?: string;
}): OvertimeRequestDoc {
    const minutes = overtimeMinutesBetween(input.startTime, input.endTime);
    const today = new Date();
    const applied = input.dateApplied
        || `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    return {
        employeeId: input.employee.id || input.employee.employeeId || '',
        employeeCode: input.employee.employeeId || '',
        employeeName: input.employee.name || '',
        employeeEmail: input.employee.email || '',
        date: normalizeDateKey(input.date),
        startTime: normalizeTime(input.startTime),
        endTime: normalizeTime(input.endTime),
        hours: roundHours(minutes),
        minutes,
        reason: (input.reason || '').trim(),
        status: 'Pending',
        dateApplied: applied,
    };
}

/**
 * Approved overtime minutes per work date for one employee — the lookup payroll
 * uses to decide which rendered minutes may be paid as overtime.
 */
export function approvedOvertimeMinutesByDate(
    requests: any[] | null | undefined,
    employee?: OvertimeEmployeeRef | null
): Map<string, number> {
    const byDate = new Map<string, number>();
    if (!requests || !employee) return byDate;

    for (const request of requests) {
        if (!isApprovedOvertime(request)) continue;
        if (!matchesEmployee(request, employee)) continue;

        const dateKey = normalizeDateKey(request.date);
        if (!dateKey) continue;

        const minutes = overtimeRequestMinutes(request);
        if (minutes <= 0) continue;

        byDate.set(dateKey, (byDate.get(dateKey) || 0) + minutes);
    }

    return byDate;
}

/**
 * Overtime that may be paid for one date: hours actually rendered, capped by
 * what was approved. No approved request means no overtime pay at all.
 */
export function creditedOvertimeMinutes(renderedMinutes: number, approvedMinutes: number): number {
    const rendered = Number.isFinite(renderedMinutes) ? Math.max(0, Math.round(renderedMinutes)) : 0;
    const approved = Number.isFinite(approvedMinutes) ? Math.max(0, Math.round(approvedMinutes)) : 0;
    if (rendered <= 0 || approved <= 0) return 0;
    return Math.min(rendered, approved);
}

export function summarizeOvertimeRequests(requests: any[] | null | undefined) {
    const list = requests || [];
    let pending = 0;
    let approved = 0;
    let denied = 0;
    let approvedMinutes = 0;

    for (const request of list) {
        const status = String(request?.status ?? '').trim().toLowerCase();
        if (status === 'approved') {
            approved += 1;
            approvedMinutes += overtimeRequestMinutes(request);
        } else if (status === 'denied') {
            denied += 1;
        } else if (status === 'pending') {
            pending += 1;
        }
    }

    return { total: list.length, pending, approved, denied, approvedMinutes };
}
