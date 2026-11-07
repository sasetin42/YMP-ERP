#!/usr/bin/env node
/**
 * Seeds the local Firebase emulator suite only.
 *
 * Start emulators first (`npm run emulators`), then run this script.
 * Every account signs in with its email address and the provisioned default
 * password. These credentials only exist inside the emulators.
 */
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || 'demo-yamashita';

const admin = require('firebase-admin');
const jiti = require('jiti')(__filename, { interopDefault: true });
const { DEFAULT_EMPLOYEE_PASSWORD, roleTemplates } = jiti('../src/lib/data.ts');

const PROJECT_ID = 'demo-yamashita';

const accounts = [
  {
    email: 'qa.admin@yamashita.test',
    name: 'QA Administrator',
    roleId: 'administrator',
    employeeId: 'QA-ADMIN',
    designation: 'System Administrator',
    department: 'Administration',
  },
  {
    email: 'qa.hr@yamashita.test',
    name: 'QA HR Manager',
    roleId: 'hr-manager',
    employeeId: 'QA-HR',
    designation: 'HR Manager',
    department: 'Human Resources',
  },
  {
    email: 'qa.supervisor@yamashita.test',
    name: 'QA Supervisor',
    roleId: 'supervisor',
    employeeId: 'QA-SUP',
    designation: 'Production Supervisor',
    department: 'Production',
  },
  {
    email: 'qa.employee@yamashita.test',
    name: 'QA Employee',
    roleId: 'employee',
    employeeId: 'QA-EMP',
    designation: 'Production Staff',
    department: 'Production',
  },
];

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

async function upsertAuthUser(account) {
  try {
    const existing = await admin.auth().getUserByEmail(account.email);
    return admin.auth().updateUser(existing.uid, {
      displayName: account.name,
      password: DEFAULT_EMPLOYEE_PASSWORD,
      disabled: false,
    });
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
    return admin.auth().createUser({
      email: account.email,
      password: DEFAULT_EMPLOYEE_PASSWORD,
      displayName: account.name,
      emailVerified: true,
    });
  }
}

async function seed() {
  admin.initializeApp({ projectId: PROJECT_ID });
  const db = admin.firestore();

  for (const template of roleTemplates) {
    await db.collection('roles').doc(template.id).set({
      name: template.name,
      description: template.description,
      permissions: template.permissions,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  for (const account of accounts) {
    const role = roleTemplates.find((template) => template.id === account.roleId);
    if (!role) throw new Error(`Unknown role template: ${account.roleId}`);

    const userRecord = await upsertAuthUser(account);

    await db.collection('users').doc(userRecord.uid).set({
      uid: userRecord.uid,
      name: account.name,
      email: account.email,
      roleId: role.id,
      role: role.name,
      employeeId: account.employeeId,
      status: 'active',
      avatar: initials(account.name),
      profilePicture: '',
      dob: '1990-01-01',
      mustChangePassword: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    await db.collection('employees').doc(account.employeeId).set({
      employeeId: account.employeeId,
      uid: userRecord.uid,
      name: account.name,
      email: account.email,
      roleId: role.id,
      role: role.name,
      designation: account.designation,
      department: account.department,
      status: 'Active',
      avatar: initials(account.name),
      profilePicture: '',
      dob: '1990-01-01',
      dateHired: '2024-01-15',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  await db.collection('settings').doc('main').set({
    companyName: 'Yamashita Mold Philippines',
    kioskIdleSeconds: 60,
    kioskSummarySeconds: 20,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });

  console.log('\nEmulator seed complete. Sign in with any account below:\n');
  accounts.forEach((account) => {
    console.log(`  ${account.email.padEnd(34)} ${DEFAULT_EMPLOYEE_PASSWORD}   (${account.roleId})`);
  });
  console.log('\nEmulator UI: http://127.0.0.1:4000\n');
}

seed()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Emulator seed failed:', error);
    process.exit(1);
  });
