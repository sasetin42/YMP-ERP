#!/usr/bin/env node
/**
 * Emulator-only seed for the early night-shift E2E.
 *
 * Everything here is local test data: the company salary config, the QR
 * terminal policy, and one night-shift employee with a numeric employee number
 * (so the touchscreen keypad can submit the badge) plus a salary for payroll.
 */
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST =
  process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');

admin.initializeApp({ projectId: 'demo-yamashita' });
const db = admin.firestore();

const DAY = process.argv[2] || '2026-11-20';

await db.collection('salaryConfig').doc('main').set(
  {
    id: 'main',
    divisors: { Monthly: 21.67, Weekly: 5 },
    premiums: { overtime: 25, nightShift: 10, holiday: 100 },
    workHoursPerDay: 8,
    workDaysPerWeek: 5,
    workDaysPerMonth: 26,
    lateDeductionPerMinute: 0,
    earlyLeavingDeductionPerMinute: 0,
    gracePeriodInMinutes: 15,
    earlyTimeInMinutes: 180,
    schedules: {
      day: { startTime: '08:00', endTime: '17:00' },
      night: { startTime: '20:00', endTime: '05:00' },
    },
    breakTimes: [
      { id: 'day_shift_lunch_main', name: 'Day Shift Lunch', startTime: '12:00', endTime: '13:00' },
      { id: 'night_shift_break_main', name: 'Night Shift Break', startTime: '00:00', endTime: '01:00' },
    ],
    semiMonthlyCutoff: 15,
    deductOnSecondCutoff: true,
    deductLoanEveryCutoff: false,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  },
  { merge: true }
);

await db.collection('settings').doc('qr-scanner').set(
  {
    voice: false,
    antiSpam: false,
    restrictTime: true,
    lockCompletedDay: true,
    earlyTimeoutMinutes: 0,
    barcodeScanner: true,
    quality: 'medium',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  },
  { merge: true }
);

await db.collection('employees').doc('QA-NIGHT').set(
  {
    employeeId: 'QA-NIGHT',
    empNo: '9001',
    name: 'QA Night Operator',
    email: 'qa.night@yamashita.test',
    roleId: 'employee',
    role: 'Employee',
    designation: 'Night Operator',
    department: 'Production',
    status: 'Active',
    shift: 'Night Shift',
    shiftStartTime: '20:00',
    shiftEndTime: '05:00',
    salaryType: 'Monthly',
    monthlyBasicSalary: 26000,
    dailyRate: 1000,
    hourlyRate: 125,
    dateHired: '2024-01-15',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  },
  { merge: true }
);

// Start the punch scenario from a clean shift day.
await db.collection('dailyAttendance').doc(DAY).delete();

console.log(`Seeded salaryConfig/main, settings/qr-scanner, employees/QA-NIGHT (empNo 9001).`);
console.log(`Cleared dailyAttendance/${DAY}.`);
process.exit(0);
