#!/usr/bin/env node
/**
 * Emulator-only QA seed: one active night-shift employee on the default
 * 20:00–05:00 window, so the QR terminal can take a real cross-midnight punch.
 */
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST =
  process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');

admin.initializeApp({ projectId: 'demo-yamashita' });
const db = admin.firestore();

await db.collection('employees').doc('QA-NIGHT').set(
  {
    employeeId: 'QA-NIGHT',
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
    dateHired: '2024-01-15',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  },
  { merge: true }
);

console.log('Seeded employees/QA-NIGHT (Night Shift, 20:00–05:00).');
process.exit(0);
