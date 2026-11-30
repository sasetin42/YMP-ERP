import { describe, expect, it } from 'vitest';
import { buildScanAuditRow } from '../scan-audit';

const DEVICE_TIME = '2026-11-13T08:00:00.000Z';

describe('buildScanAuditRow', () => {
    it('records a successful punch against the employee', () => {
        const row = buildScanAuditRow(
            {
                outcome: 'recorded',
                employeeId: 'emp-1',
                employeeName: 'Ana Cruz',
                detail: 'Clocked In (Day Shift)',
            },
            'terminal-a',
            DEVICE_TIME
        );

        expect(row).toEqual({
            event: 'QR scan',
            user: 'Ana Cruz',
            status: 'Success',
            kind: 'attendance-scan',
            outcome: 'recorded',
            duplicate: false,
            employeeId: 'emp-1',
            employeeName: 'Ana Cruz',
            terminalId: 'terminal-a',
            deviceTime: DEVICE_TIME,
            detail: 'Clocked In (Day Shift)',
        });
        // The writer adds the server timestamp, not the kiosk.
        expect(row).not.toHaveProperty('timestamp');
    });

    it('marks a repeated badge as a duplicate', () => {
        const row = buildScanAuditRow(
            {
                outcome: 'duplicate',
                employeeId: 'emp-1',
                employeeName: 'Ana Cruz',
                detail: 'Same badge inside the cooldown',
            },
            'terminal-a',
            DEVICE_TIME
        );

        expect(row.duplicate).toBe(true);
        expect(row.status).toBe('Duplicate');
        expect(row.outcome).toBe('duplicate');
    });

    it('still records an unmatched badge, without inventing an employee', () => {
        const row = buildScanAuditRow(
            { outcome: 'unknown', detail: 'No employee matches this badge' },
            'terminal-b',
            DEVICE_TIME
        );

        expect(row.user).toBe('Unmatched badge');
        expect(row.status).toBe('Rejected');
        expect(row.duplicate).toBe(false);
        expect(row.employeeId).toBeNull();
        expect(row.employeeName).toBeNull();
        expect(row.terminalId).toBe('terminal-b');
    });

    it('reports queued and blocked scans as their own outcomes', () => {
        expect(
            buildScanAuditRow({ outcome: 'queued', employeeName: 'Ana Cruz' }, 't', DEVICE_TIME)
                .status
        ).toBe('Pending');
        expect(
            buildScanAuditRow(
                { outcome: 'shift-blocked', employeeName: 'Ana Cruz', detail: 'Invalid Shift Time' },
                't',
                DEVICE_TIME
            ).status
        ).toBe('Rejected');
    });
});
