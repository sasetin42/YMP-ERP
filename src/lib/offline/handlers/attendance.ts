/**
 * Attendance Sync Handler
 * Collection-specific logic for attendance records
 */

import { QueuedOperation } from '../types';

export class AttendanceSyncHandler {
    /**
     * Validate attendance operation before queuing
     */
    validate(operation: QueuedOperation): { valid: boolean; error?: string } {
        const data = operation.data;

        // Ensure required fields exist
        if (!data.employeeId) {
            return { valid: false, error: 'Employee ID is required' };
        }

        if (!data.date) {
            return { valid: false, error: 'Date is required' };
        }

        // Validate clock-in/out times
        if (data.dayShift) {
            if (data.dayShift.clockIn && data.dayShift.clockOut) {
                const clockIn = new Date(data.dayShift.clockIn);
                const clockOut = new Date(data.dayShift.clockOut);

                if (clockOut <= clockIn) {
                    return { valid: false, error: 'Clock-out must be after clock-in' };
                }
            }
        }

        return { valid: true };
    }

    /**
     * Deduplicate attendance records
     * Prevents duplicate clock-ins for the same employee/date/shift
     */
    deduplicate(operations: QueuedOperation[]): QueuedOperation[] {
        const seen = new Set<string>();
        const unique: QueuedOperation[] = [];

        for (const op of operations) {
            const key = `${op.data.employeeId}-${op.data.date}-${op.data.shift || 'day'}`;

            if (!seen.has(key)) {
                seen.add(key);
                unique.push(op);
            } else {
                console.log('[AttendanceHandler] Duplicate detected:', key);
            }
        }

        return unique;
    }

    /**
     * Merge attendance data (for conflict resolution)
     */
    merge(local: any, server: any): any {
        // Prefer server data for status and approval fields
        // Prefer local data for clock times if more recent

        return {
            ...server,
            dayShift: this.mergeShift(local.dayShift, server.dayShift),
            nightShift: this.mergeShift(local.nightShift, server.nightShift),
            // Keep local notes if they exist
            notes: local.notes || server.notes,
        };
    }

    /**
     * Merge shift data
     */
    private mergeShift(local: any, server: any): any {
        if (!local && !server) return undefined;
        if (!local) return server;
        if (!server) return local;

        return {
            clockIn: local.clockIn || server.clockIn,
            clockOut: local.clockOut || server.clockOut,
            // Prefer server for calculated fields
            hoursWorked: server.hoursWorked,
            overtime: server.overtime,
        };
    }
}

export const attendanceHandler = new AttendanceSyncHandler();
