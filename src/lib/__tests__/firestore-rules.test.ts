import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment,
    type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    query,
    setDoc,
    updateDoc,
} from 'firebase/firestore';

/**
 * Rules coverage for the collections the app actually writes: the attendance
 * and payroll modules (`dailyAttendance`, `payrollHistory`, `attendanceReports`),
 * saved report views (`reportPresets`), identity (`users`, `roles`) and the
 * audit trail (`securityLogs`).
 *
 * Runs only when a Firestore emulator is available — `npm run test:rules`
 * starts one. `npx vitest run` skips this file so the default suite never
 * needs Java or a running emulator.
 */
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const describeWithEmulator = emulatorHost ? describe : describe.skip;

describeWithEmulator('Firestore security rules', () => {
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

        // Seed the role lookups the rules resolve via caller()/roleData().
        await env.withSecurityRulesDisabled(async (context) => {
            const db = context.firestore();
            const roles: Record<string, { name: string; permissions: string[] }> = {
                'hr-role': { name: 'HR', permissions: ['reports:attendance'] },
                'staff-role': { name: 'Staff', permissions: [] },
                'attendance-role': { name: 'Attendance Clerk', permissions: ['attendance:manage'] },
                'scanner-role': { name: 'Terminal', permissions: ['qr:scan:clockin'] },
                'payroll-role': { name: 'Payroll Officer', permissions: ['payroll:run'] },
                'security-role': { name: 'Auditor', permissions: ['system:audit'] },
            };
            for (const [roleId, data] of Object.entries(roles)) {
                await setDoc(doc(db, 'roles', roleId), data);
            }

            const users: Record<string, Record<string, unknown>> = {
                'hr-user': { role: 'HR', roleId: 'hr-role', mustChangePassword: false },
                'staff-user': {
                    role: 'Staff',
                    roleId: 'staff-role',
                    name: 'Staff One',
                    mustChangePassword: false,
                },
                'attendance-user': { role: 'Attendance Clerk', roleId: 'attendance-role' },
                'scanner-user': { role: 'Terminal', roleId: 'scanner-role' },
                'payroll-user': { role: 'Payroll Officer', roleId: 'payroll-role' },
                'auditor-user': { role: 'Auditor', roleId: 'security-role' },
            };
            for (const [uid, data] of Object.entries(users)) {
                await setDoc(doc(db, 'users', uid), data);
            }
        });
    });

    afterAll(async () => {
        await env?.cleanup();
    });

    describe('reportPresets security rules', () => {
        it('lets HR create a preset and lets another signed-in user read it', async () => {
            const hr = env.authenticatedContext('hr-user', { email: 'hr@test.local' }).firestore();
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertSucceeds(
                setDoc(doc(hr, 'reportPresets/preset-1'), {
                    name: '1st cutoff night',
                    reportPeriod: 'payroll',
                    shiftScope: 'night',
                    employeeId: null,
                    createdAt: new Date().toISOString(),
                })
            );

            const snapshot = await assertSucceeds(getDoc(doc(staff, 'reportPresets/preset-1')));
            expect(snapshot.data()?.name).toBe('1st cutoff night');
            expect(snapshot.data()?.shiftScope).toBe('night');

            await assertSucceeds(deleteDoc(doc(hr, 'reportPresets/preset-1')));
        });

        it('blocks a signed-in user without report permissions from writing', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertFails(
                setDoc(doc(staff, 'reportPresets/preset-2'), {
                    name: 'should not exist',
                    createdAt: new Date().toISOString(),
                })
            );
            await assertFails(deleteDoc(doc(staff, 'reportPresets/preset-1')));
        });

        it('blocks unauthenticated reads and writes', async () => {
            const anon = env.unauthenticatedContext().firestore();

            await assertFails(getDoc(doc(anon, 'reportPresets/preset-1')));
            await assertFails(setDoc(doc(anon, 'reportPresets/preset-3'), { name: 'anon' }));
        });
    });

    describe('dailyAttendance security rules', () => {
        it('lets an HR clerk with attendance:manage write a shift day, readable by any signed-in user', async () => {
            const clerk = env.authenticatedContext('attendance-user', { email: 'clerk@test.local' }).firestore();
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertSucceeds(
                setDoc(doc(clerk, 'dailyAttendance/2026-11-09'), {
                    date: '2026-11-09',
                    records: { 'emp-1': { timeIn: '22:00', timeOut: '06:30', status: 'Present' } },
                })
            );

            const snapshot = await assertSucceeds(getDoc(doc(staff, 'dailyAttendance/2026-11-09')));
            expect(snapshot.data()?.records['emp-1'].timeOut).toBe('06:30');

            // Night-shift corrections rewrite the same shift-day document.
            await assertSucceeds(
                setDoc(doc(clerk, 'dailyAttendance/2026-11-09'), {
                    date: '2026-11-09',
                    records: { 'emp-1': { timeIn: '22:05', timeOut: '06:30', status: 'Late' } },
                })
            );
        });

        it('lets a QR terminal with only qr:scan:clockin punch an entry', async () => {
            const scanner = env.authenticatedContext('scanner-user', { email: 'terminal@test.local' }).firestore();

            await assertSucceeds(
                setDoc(doc(scanner, 'dailyAttendance/2026-11-10'), {
                    date: '2026-11-10',
                    records: { 'emp-2': { timeIn: '08:01', status: 'Present' } },
                })
            );
        });

        it('blocks a signed-in user without attendance permissions from writing or deleting', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertFails(
                setDoc(doc(staff, 'dailyAttendance/2026-11-11'), {
                    date: '2026-11-11',
                    records: { 'emp-1': { timeIn: '07:00' } },
                })
            );
            await assertFails(deleteDoc(doc(staff, 'dailyAttendance/2026-11-09')));
        });

        it('blocks unauthenticated reads and writes', async () => {
            const anon = env.unauthenticatedContext().firestore();

            await assertFails(getDoc(doc(anon, 'dailyAttendance/2026-11-09')));
            await assertFails(
                setDoc(doc(anon, 'dailyAttendance/2026-11-12'), { date: '2026-11-12', records: {} })
            );
        });
    });

    describe('payrollHistory security rules', () => {
        it('lets a payroll:run user save a run that staff can read', async () => {
            const payroll = env.authenticatedContext('payroll-user', { email: 'payroll@test.local' }).firestore();
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertSucceeds(
                setDoc(doc(payroll, 'payrollHistory/2026-11-P1'), {
                    period: '1st cutoff',
                    runDate: '2026-11-09',
                    status: 'Processed',
                    total: 125000,
                    payslips: [{ employeeId: 'emp-1', netPay: 14250 }],
                })
            );

            const snapshot = await assertSucceeds(getDoc(doc(staff, 'payrollHistory/2026-11-P1')));
            expect(snapshot.data()?.total).toBe(125000);
        });

        it('blocks staff from creating, updating or deleting payroll runs', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertFails(
                setDoc(doc(staff, 'payrollHistory/2026-11-P2'), {
                    period: '2nd cutoff',
                    runDate: '2026-11-24',
                    total: 98000,
                })
            );
            await assertFails(
                setDoc(doc(staff, 'payrollHistory/2026-11-P1'), {
                    period: '1st cutoff',
                    runDate: '2026-11-09',
                    status: 'Cancelled',
                    total: 0,
                })
            );
            await assertFails(deleteDoc(doc(staff, 'payrollHistory/2026-11-P1')));
        });

        it('blocks unauthenticated payroll reads', async () => {
            const anon = env.unauthenticatedContext().firestore();

            await assertFails(getDoc(doc(anon, 'payrollHistory/2026-11-P1')));
        });
    });

    describe('attendanceReports security rules', () => {
        it('lets report readers read an archived report but only admins write one', async () => {
            const hr = env.authenticatedContext('hr-user', { email: 'hr@test.local' }).firestore();
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();
            const admin = env.authenticatedContext('admin-user', { email: 'admin@gmail.com' }).firestore();

            await assertSucceeds(
                setDoc(doc(admin, 'attendanceReports/2026-11-09'), {
                    dateKey: '2026-11-09',
                    shiftScope: 'night',
                    rows: [{ employeeId: 'emp-1', hours: 8 }],
                })
            );

            await assertSucceeds(getDoc(doc(hr, 'attendanceReports/2026-11-09')));
            await assertFails(getDoc(doc(staff, 'attendanceReports/2026-11-09')));

            // Report readers cannot archive or overwrite snapshots themselves.
            await assertFails(
                setDoc(doc(hr, 'attendanceReports/2026-11-10'), {
                    dateKey: '2026-11-10',
                    rows: [],
                })
            );
        });
    });

    describe('users security rules', () => {
        it('lets a user read their own profile but not a colleague profile', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();
            const anon = env.unauthenticatedContext().firestore();

            await assertSucceeds(getDoc(doc(staff, 'users/staff-user')));
            await assertFails(getDoc(doc(staff, 'users/hr-user')));
            await assertFails(getDoc(doc(anon, 'users/staff-user')));
        });

        it('lets a user update their own name and picture, but not their role', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertSucceeds(
                updateDoc(doc(staff, 'users/staff-user'), {
                    name: 'Staff Two',
                    profilePicture: 'https://cdn.local/me.png',
                })
            );

            // Self-service must not grant permissions.
            await assertFails(updateDoc(doc(staff, 'users/staff-user'), { role: 'HR' }));
            await assertFails(updateDoc(doc(staff, 'users/staff-user'), { roleId: 'hr-role' }));
            // Nor edit somebody else's profile.
            await assertFails(updateDoc(doc(staff, 'users/hr-user'), { name: 'Impersonated' }));
        });

        it('requires mustChangePassword to be false on a self-update', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertSucceeds(
                updateDoc(doc(staff, 'users/staff-user'), { name: 'Staff Two', mustChangePassword: false })
            );
            await assertFails(
                updateDoc(doc(staff, 'users/staff-user'), { name: 'Staff Two', mustChangePassword: true })
            );
        });

        it('blocks non-admins from creating, listing or deleting profiles', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertFails(
                setDoc(doc(staff, 'users/new-user'), { role: 'Staff', roleId: 'staff-role' })
            );
            await assertFails(getDocs(query(collection(staff, 'users'))));
            await assertFails(deleteDoc(doc(staff, 'users/hr-user')));
        });

        it('lets an admin list, create and delete users', async () => {
            const admin = env.authenticatedContext('admin-user', { email: 'admin@gmail.com' }).firestore();

            const snapshot = await assertSucceeds(getDocs(query(collection(admin, 'users'))));
            expect(snapshot.docs.map((userDoc) => userDoc.id)).toContain('staff-user');

            await assertSucceeds(
                setDoc(doc(admin, 'users/temp-user'), { role: 'Staff', roleId: 'staff-role' })
            );
            await assertSucceeds(deleteDoc(doc(admin, 'users/temp-user')));
        });
    });

    describe('roles security rules', () => {
        it('lets any signed-in user read roles but only an admin write them', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();
            const admin = env.authenticatedContext('admin-user', { email: 'admin@gmail.com' }).firestore();

            await assertSucceeds(getDoc(doc(staff, 'roles/hr-role')));

            // A staff member must not be able to grant themselves permissions.
            await assertFails(
                setDoc(doc(staff, 'roles/staff-role'), { name: 'Staff', permissions: ['payroll:run'] })
            );

            await assertSucceeds(setDoc(doc(admin, 'roles/new-role'), { name: 'New', permissions: [] }));
        });
    });

    describe('securityLogs security rules', () => {
        it('lets any signed-in user append an audit entry but only privileged roles read it', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();
            const auditor = env.authenticatedContext('auditor-user', { email: 'auditor@test.local' }).firestore();
            const anon = env.unauthenticatedContext().firestore();

            await assertSucceeds(
                setDoc(doc(staff, 'securityLogs/log-1'), { action: 'login', userId: 'staff-user' })
            );

            await assertFails(getDoc(doc(staff, 'securityLogs/log-1')));
            await assertSucceeds(getDoc(doc(auditor, 'securityLogs/log-1')));

            await assertFails(getDoc(doc(anon, 'securityLogs/log-1')));
            await assertFails(setDoc(doc(anon, 'securityLogs/log-2'), { action: 'anon' }));
        });

        it('lets HR with attendance reporting read the scan audit', async () => {
            const hr = env.authenticatedContext('hr-user', { email: 'hr@test.local' }).firestore();
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();

            await assertSucceeds(getDoc(doc(hr, 'securityLogs/log-1')));
            await assertFails(getDoc(doc(staff, 'securityLogs/log-1')));
        });

        it('blocks non-admins from rewriting or deleting audit entries', async () => {
            const staff = env.authenticatedContext('staff-user', { email: 'staff@test.local' }).firestore();
            const admin = env.authenticatedContext('admin-user', { email: 'admin@gmail.com' }).firestore();

            await assertFails(updateDoc(doc(staff, 'securityLogs/log-1'), { action: 'tampered' }));
            await assertFails(deleteDoc(doc(staff, 'securityLogs/log-1')));

            await assertSucceeds(deleteDoc(doc(admin, 'securityLogs/log-1')));
        });
    });
});
