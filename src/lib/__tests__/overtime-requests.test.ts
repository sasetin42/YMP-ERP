import { describe, expect, it } from 'vitest';
import {
    approvedOvertimeMinutesByDate,
    buildOvertimeRequestDoc,
    creditedOvertimeMinutes,
    formatOvertimeDuration,
    matchesEmployee,
    normalizeTime,
    overtimeMinutesBetween,
    overtimeRequestMinutes,
    summarizeOvertimeRequests,
    validateOvertimeRequest,
} from '@/lib/overtime-requests';

const employee = { id: 'emp-1', employeeId: 'EMP-001', name: 'Maria Santos', email: 'maria@example.com' };

describe('overtime request windows', () => {
    it('measures a same-day window', () => {
        expect(overtimeMinutesBetween('18:00', '20:30')).toBe(150);
    });

    it('treats an end time before the start as the next day', () => {
        expect(overtimeMinutesBetween('22:00', '01:00')).toBe(180);
        expect(overtimeMinutesBetween('23:30', '00:15')).toBe(45);
    });

    it('rejects malformed times', () => {
        expect(overtimeMinutesBetween('', '20:00')).toBe(0);
        expect(overtimeMinutesBetween('25:00', '26:00')).toBe(0);
        expect(normalizeTime('9:05')).toBe('09:05');
        expect(normalizeTime('nope')).toBe('');
    });

    it('caps a request at 16 hours of duration', () => {
        expect(overtimeMinutesBetween('06:00', '22:00')).toBe(960);
        expect(validateOvertimeRequest({ date: '2026-11-09', startTime: '06:00', endTime: '22:00' })).toBeNull();
    });

    it('validates the request fields', () => {
        expect(validateOvertimeRequest({ date: '', startTime: '18:00', endTime: '20:00' }))
            .toMatch(/date/i);
        expect(validateOvertimeRequest({ date: '2026-11-09', startTime: 'bad', endTime: '20:00' }))
            .toMatch(/start time/i);
        expect(validateOvertimeRequest({ date: '2026-11-09', startTime: '18:00', endTime: '18:00' }))
            .toMatch(/after the start/i);
    });
});

describe('overtime request documents', () => {
    it('stores the employee identity, window and pending status', () => {
        const doc = buildOvertimeRequestDoc({
            employee,
            date: '2026-11-09',
            startTime: '18:00',
            endTime: '20:30',
            reason: '  Mold assembly  ',
            dateApplied: '2026-11-08',
        });

        expect(doc).toMatchObject({
            employeeId: 'emp-1',
            employeeCode: 'EMP-001',
            employeeName: 'Maria Santos',
            date: '2026-11-09',
            startTime: '18:00',
            endTime: '20:30',
            minutes: 150,
            hours: 2.5,
            reason: 'Mold assembly',
            status: 'Pending',
            dateApplied: '2026-11-08',
        });
    });

    it('matches an employee by id or by name', () => {
        expect(matchesEmployee({ employeeId: 'EMP-001', employeeName: 'M. Santos' }, employee)).toBe(true);
        expect(matchesEmployee({ employeeName: 'maria santos' }, employee)).toBe(true);
        expect(matchesEmployee({ employeeName: 'Juan Cruz' }, employee)).toBe(false);
    });

    it('falls back to stored hours when times are missing', () => {
        expect(overtimeRequestMinutes({ hours: 1.5 })).toBe(90);
        expect(overtimeRequestMinutes({ minutes: 45 })).toBe(45);
        expect(overtimeRequestMinutes({})).toBe(0);
    });

    it('formats durations for the UI', () => {
        expect(formatOvertimeDuration(150)).toBe('2h 30m');
        expect(formatOvertimeDuration(120)).toBe('2h');
        expect(formatOvertimeDuration(45)).toBe('45m');
    });
});

describe('approved overtime lookup', () => {
    const requests = [
        { id: 'a', employeeId: 'emp-1', employeeName: 'Maria Santos', date: '2026-11-09', startTime: '18:00', endTime: '20:00', status: 'Approved' },
        { id: 'b', employeeId: 'emp-1', employeeName: 'Maria Santos', date: '2026-11-09', startTime: '20:00', endTime: '21:00', status: 'approved' },
        { id: 'c', employeeId: 'emp-1', employeeName: 'Maria Santos', date: '2026-11-10', startTime: '18:00', endTime: '22:00', status: 'Pending' },
        { id: 'd', employeeId: 'emp-1', employeeName: 'Maria Santos', date: '2026-11-11', startTime: '18:00', endTime: '22:00', status: 'Denied' },
        { id: 'e', employeeId: 'emp-2', employeeName: 'Juan Cruz', date: '2026-11-09', startTime: '18:00', endTime: '22:00', status: 'Approved' },
    ];

    it('sums only approved minutes for the employee, per date', () => {
        const byDate = approvedOvertimeMinutesByDate(requests, employee);
        expect(byDate.get('2026-11-09')).toBe(180);
        expect(byDate.has('2026-11-10')).toBe(false);
        expect(byDate.has('2026-11-11')).toBe(false);
        expect(byDate.size).toBe(1);
    });

    it('returns nothing for a request with no approval', () => {
        expect(approvedOvertimeMinutesByDate(requests, { id: 'emp-9', name: 'Nobody' }).size).toBe(0);
        expect(approvedOvertimeMinutesByDate(undefined, employee).size).toBe(0);
    });

    it('credits rendered overtime only up to the approved amount', () => {
        expect(creditedOvertimeMinutes(180, 180)).toBe(180);
        expect(creditedOvertimeMinutes(240, 120)).toBe(120);
        expect(creditedOvertimeMinutes(60, 120)).toBe(60);
    });

    it('pays nothing when the overtime was never approved', () => {
        expect(creditedOvertimeMinutes(240, 0)).toBe(0);
        expect(creditedOvertimeMinutes(0, 240)).toBe(0);
        expect(creditedOvertimeMinutes(Number.NaN, 120)).toBe(0);
    });

    it('summarizes the queue for the approval page', () => {
        expect(summarizeOvertimeRequests(requests)).toEqual({
            total: 5,
            pending: 1,
            approved: 3,
            denied: 1,
            approvedMinutes: 180 + 240,
        });
    });
});
