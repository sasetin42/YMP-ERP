import type { ScanOutcome } from './scanner-trace';

/**
 * Durable audit trail for attendance scans.
 *
 * The on-screen trace lives in localStorage, holds eight entries and is wiped
 * at midnight, so it cannot settle a dispute about a punch from last week. Each
 * scan also appends a row to `securityLogs`, which is create-only for signed-in
 * users and readable by the people who resolve attendance questions.
 */

/** Matches the `event` field the security-log viewers already filter on. */
export const SCAN_AUDIT_EVENT = 'QR scan';

export interface ScanAuditInput {
    outcome: ScanOutcome;
    employeeId?: string | null;
    employeeName?: string | null;
    /** Why the scan produced this outcome, same wording as the trace. */
    detail?: string | null;
}

/** Security-log viewers read `event`, `user`, `status` and `timestamp`. */
function statusFor(outcome: ScanOutcome): string {
    switch (outcome) {
        case 'recorded':
            return 'Success';
        case 'queued':
            return 'Pending';
        case 'duplicate':
            return 'Duplicate';
        default:
            return 'Rejected';
    }
}

/**
 * The row body, without `timestamp`: the writer adds a server timestamp so the
 * stored time is the server's, not the kiosk's drifted clock.
 */
export function buildScanAuditRow(
    input: ScanAuditInput,
    terminalId: string,
    deviceTime: string
): Record<string, unknown> {
    const employeeName = input.employeeName || null;

    return {
        event: SCAN_AUDIT_EVENT,
        user: employeeName || 'Unmatched badge',
        status: statusFor(input.outcome),
        kind: 'attendance-scan',
        outcome: input.outcome,
        duplicate: input.outcome === 'duplicate',
        employeeId: input.employeeId || null,
        employeeName,
        terminalId,
        deviceTime,
        detail: input.detail || null,
    };
}
