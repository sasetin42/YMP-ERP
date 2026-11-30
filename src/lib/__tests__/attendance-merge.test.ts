import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    assertSucceeds,
    initializeTestEnvironment,
    type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';
import { recordAttendancePunch } from '../attendance-write';
import type { PunchContext } from '../attendance-punch';

/**
 * The attendance document is shared by every terminal. Two guarantees are
 * checked here: a punch never rewrites a colleague's entry, and two punches for
 * the same employee serialise instead of overwriting each other.
 *
 * Runs only against a Firestore emulator — `npm run test:rules` starts one and
 * runs this file with the rules suite. `npx vitest run` skips it.
 */
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const describeWithEmulator = emulatorHost ? describe : describe.skip;

const DATE = '2026-11-13';
const CONCURRENT_DATE = '2026-11-14';
const CLOCK_DATE = '2026-11-15';

const punchAt = (employeeId: string, time: string): PunchContext => ({
    employeeId,
    employee: { id: employeeId, name: `Employee ${employeeId}`, shift: 'Day Shift' },
    time,
    empShift: 'Day Shift',
    shiftKey: 'dayShift',
    shiftDisplayName: 'Day',
    shiftTemplates: [],
});

describeWithEmulator('attendance write guarantees', () => {
    let env: RulesTestEnvironment;

    beforeAll(async () => {
        env = await initializeTestEnvironment({
            projectId: 'ymp-erp',
            firestore: {
                rules: readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
                host: '127.0.0.1',
                port: Number((emulatorHost as string).split(':')[1] || 8080),
            },
        });

        // The rules resolve role permissions for the signed-in caller.
        await env.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            await setDoc(doc(db, 'roles', 'terminal-role'), {
                name: 'Terminal',
                permissions: ['qr:scan:clockin'],
            });
            for (const uid of ['terminal-a', 'terminal-b']) {
                await setDoc(doc(db, 'users', uid), { role: 'Terminal', roleId: 'terminal-role' });
            }
        });
    });

    afterAll(async () => {
        await env?.cleanup();
    });

    // rules-unit-testing hands out its own Firestore flavour; the write helper
    // takes the modular one. Same client underneath, so the cast is only typing.
    const terminal = (uid: string) =>
        env.authenticatedContext(uid).firestore() as unknown as Firestore;

    it('keeps both punches when two terminals write the same day', async () => {
        const a = terminal('terminal-a');
        const b = terminal('terminal-b');

        // Terminal B looks at the day before either punch exists, so its view is
        // stale by the time it writes — the exact situation that used to clobber.
        const staleSnapshot = await assertSucceeds(getDoc(doc(b, 'dailyAttendance', DATE)));
        expect(staleSnapshot.exists()).toBe(false);

        await assertSucceeds(recordAttendancePunch(a, DATE, punchAt('emp-1', '08:00')));
        await assertSucceeds(recordAttendancePunch(b, DATE, punchAt('emp-2', '08:01')));

        const snapshot = await assertSucceeds(getDoc(doc(a, 'dailyAttendance', DATE)));
        const day = snapshot.data() ?? {};

        expect(Object.keys(day).sort()).toEqual(['emp-1', 'emp-2', 'id']);
        expect(day['emp-1']).toMatchObject({ clockIn: '08:00', status: 'Present' });
        expect(day['emp-2']).toMatchObject({ clockIn: '08:01', status: 'Present' });
    });

    it('closes only the employee who scanned again', async () => {
        const a = terminal('terminal-a');
        const b = terminal('terminal-b');

        await assertSucceeds(recordAttendancePunch(b, DATE, punchAt('emp-3', '17:00')));
        await assertSucceeds(recordAttendancePunch(a, DATE, punchAt('emp-1', '17:30')));

        const snapshot = await assertSucceeds(getDoc(doc(a, 'dailyAttendance', DATE)));
        const day = snapshot.data() ?? {};

        expect(day['emp-1']).toMatchObject({ clockIn: '08:00', clockOut: '17:30' });
        expect(day['emp-2']).toMatchObject({ clockIn: '08:01' });
        expect(day['emp-3']).toMatchObject({ clockIn: '17:00' });
    });

    it('serialises two terminals punching the same employee at once', async () => {
        const a = terminal('terminal-a');
        const b = terminal('terminal-b');

        const [first, second] = await Promise.all([
            recordAttendancePunch(a, CONCURRENT_DATE, punchAt('emp-9', '08:00')),
            recordAttendancePunch(b, CONCURRENT_DATE, punchAt('emp-9', '17:00')),
        ]);

        expect(first.punch.recorded).toBe(true);
        expect(second.punch.recorded).toBe(true);

        const snapshot = await assertSucceeds(getDoc(doc(a, 'dailyAttendance', CONCURRENT_DATE)));
        const entry = snapshot.data()?.['emp-9'];

        // Whichever transaction committed first, the other retried and saw it, so
        // both times survive. Last-write-wins would have left a single clock-in.
        expect([entry.clockIn, entry.clockOut].sort()).toEqual(['08:00', '17:00']);
        expect(entry.sessions).toHaveLength(1);
    });

    it('records the server time beside the device time and reports the drift', async () => {
        const a = terminal('terminal-a');
        const deviceTime = new Date().toISOString();

        const result = await assertSucceeds(
            recordAttendancePunch(a, CLOCK_DATE, punchAt('emp-clock', '09:00'), {
                deviceTime,
                terminalId: 'terminal-test',
            })
        );

        expect(result.punch.recorded).toBe(true);
        expect(result.skewMs).not.toBeNull();
        // Only write latency: this machine and the emulator share a clock.
        expect(Math.abs(result.skewMs as number)).toBeLessThan(60_000);

        const snapshot = await assertSucceeds(getDoc(doc(a, 'dailyAttendance', CLOCK_DATE)));
        const lastPunch = snapshot.data()?.['emp-clock'].lastPunch;

        expect(lastPunch.deviceTime).toBe(deviceTime);
        expect(lastPunch.terminalId).toBe('terminal-test');
        // Resolved by the server on commit, not the terminal's clock.
        expect(typeof lastPunch.serverTime.toMillis).toBe('function');
    });
});
