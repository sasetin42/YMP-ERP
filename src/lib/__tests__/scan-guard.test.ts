import { describe, expect, it } from 'vitest';
import {
    SAME_BADGE_BURST_MS,
    SAME_BADGE_COOLDOWN_MS,
    evaluateScanGuard,
    resolveAntiSpamSetting,
    type ScanGuardState,
} from '../scan-guard';

/** The moment a badge punched, used as the reference for every later scan. */
const T0 = new Date('2026-11-13T08:00:00').getTime();

/** A terminal that has not seen anything yet. */
const idle = (overrides: Partial<ScanGuardState> = {}): ScanGuardState => ({
    lastRecordedAt: 0,
    lastScannedId: null,
    lastScanTimestamp: 0,
    ...overrides,
});

/** The state left behind by a punch at T0. */
const afterPunch = (): ScanGuardState =>
    idle({ lastRecordedAt: T0, lastScannedId: 'emp-1', lastScanTimestamp: T0 });

describe('evaluateScanGuard', () => {
    it('records the first scan of a badge', () => {
        expect(
            evaluateScanGuard({
                employeeId: 'emp-1',
                now: T0,
                time: '08:00',
                sessions: [],
                state: idle(),
            })
        ).toEqual({ allowed: true });
    });

    it('rejects a camera re-reading the badge 300 ms after the punch', () => {
        const decision = evaluateScanGuard({
            employeeId: 'emp-1',
            now: T0 + 300,
            time: '08:00',
            sessions: [{ clockIn: '08:00', clockOut: null }],
            state: afterPunch(),
        });

        expect(decision).toMatchObject({
            allowed: false,
            reason: 'repeat-burst',
        });
    });

    it('rejects a gun double-fire of the same badge after the burst window ends', () => {
        const secondBurst = T0 + SAME_BADGE_BURST_MS + 500;

        expect(secondBurst).toBeLessThan(T0 + SAME_BADGE_COOLDOWN_MS);

        const decision = evaluateScanGuard({
            employeeId: 'emp-1',
            employeeName: 'Juan Dela Cruz',
            now: secondBurst,
            time: '08:00',
            sessions: [{ clockIn: '08:00', clockOut: null }],
            state: afterPunch(),
        });

        expect(decision).toMatchObject({
            allowed: false,
            reason: 'same-badge-cooldown',
            toast: { title: 'Already scanned' },
        });
    });

    it('accepts the same badge once the cooldown has elapsed', () => {
        expect(
            evaluateScanGuard({
                employeeId: 'emp-1',
                now: T0 + SAME_BADGE_COOLDOWN_MS + 1,
                time: '17:00',
                sessions: [{ clockIn: '08:00', clockOut: null }],
                state: afterPunch(),
            })
        ).toEqual({ allowed: true });
    });

    it('accepts another badge immediately, even while the first badge cools down', () => {
        // A queue at the terminal: the next employee must never be dropped
        // because somebody else scanned a second earlier.
        expect(
            evaluateScanGuard({
                employeeId: 'emp-2',
                now: T0 + 200,
                time: '08:00',
                sessions: [],
                state: afterPunch(),
            })
        ).toEqual({ allowed: true });
    });

    it('rejects a punch that lands in the same minute as the clock-in it would close', () => {
        const decision = evaluateScanGuard({
            employeeId: 'emp-1',
            now: T0,
            time: '08:00',
            sessions: [{ clockIn: '08:00', clockOut: null }],
            state: idle(),
        });

        expect(decision).toMatchObject({ allowed: false, reason: 'same-minute' });
    });

    it('keeps the badge cooldown off when anti-spam is disabled', () => {
        expect(
            evaluateScanGuard({
                employeeId: 'emp-1',
                now: T0 + SAME_BADGE_BURST_MS + 500,
                time: '08:05',
                sessions: [{ clockIn: '08:00', clockOut: null }],
                state: afterPunch(),
                antiSpam: false,
            })
        ).toEqual({ allowed: true });
    });

    it('keeps the badge cooldown when the stored setting is missing or malformed', () => {
        // A legacy or partial settings document must never disable duplicate
        // protection: only an explicit `false` turns the cooldown off.
        for (const stored of [undefined, null, 'false', 0]) {
            expect(
                evaluateScanGuard({
                    employeeId: 'emp-1',
                    now: T0 + SAME_BADGE_BURST_MS + 500,
                    time: '08:00',
                    sessions: [{ clockIn: '08:00', clockOut: null }],
                    state: afterPunch(),
                    antiSpam: stored as unknown as boolean,
                })
            ).toMatchObject({ allowed: false, reason: 'same-badge-cooldown' });
        }
    });

    it('reads only an explicit false as anti-spam off', () => {
        expect(resolveAntiSpamSetting(false)).toBe(false);
        expect(resolveAntiSpamSetting(true)).toBe(true);
        expect(resolveAntiSpamSetting(undefined)).toBe(true);
        expect(resolveAntiSpamSetting(null)).toBe(true);
        expect(resolveAntiSpamSetting('false')).toBe(true);
    });

    it('blocks a scan when the employee already completed Time In and Time Out today', () => {
        const decision = evaluateScanGuard({
            employeeId: 'emp-1',
            employeeName: 'Ana Cruz',
            now: T0 + 10 * 60_000,
            time: '17:30',
            sessions: [{ clockIn: '08:00', clockOut: '17:00' }],
            state: idle(),
        });

        expect(decision).toMatchObject({
            allowed: false,
            reason: 'already-complete',
            clockIn: '08:00',
            clockOut: '17:00',
            toast: { title: 'Attendance Already Completed' },
        });
    });

    it('blocks an accidental early clock-out within minSessionMinutes', () => {
        const decision = evaluateScanGuard({
            employeeId: 'emp-1',
            employeeName: 'Ana Cruz',
            now: T0 + 2 * 60_000,
            time: '08:02',
            sessions: [{ clockIn: '08:00', clockOut: null }],
            state: idle(),
            minSessionMinutes: 5,
        });

        expect(decision).toMatchObject({
            allowed: false,
            reason: 'min-session-guard',
            clockIn: '08:00',
            remainingMinutes: 3,
            toast: { title: 'Too Soon to Time Out' },
        });
    });

    it('allows same-minute Time Out immediately when allowSameMinuteOut is true', () => {
        const decision = evaluateScanGuard({
            employeeId: 'emp-1',
            employeeName: 'Ana Cruz',
            now: T0 + SAME_BADGE_COOLDOWN_MS + 500,
            time: '08:00',
            sessions: [{ clockIn: '08:00', clockOut: null }],
            state: afterPunch(),
            allowSameMinuteOut: true,
        });

        expect(decision).toEqual({ allowed: true });
    });
});
