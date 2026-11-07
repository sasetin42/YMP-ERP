/**
 * Idempotent role-permission seeding for the role-aware Firestore rules.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json \
 *   node scripts/rbac-migration.mjs            # dry run
 *
 *   ... node scripts/rbac-migration.mjs --apply
 *
 * Options:
 *   --apply            write changes
 *   --employee-self    also append the employee self-service permissions to
 *                      every role named Employee
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');

const APPLY = process.argv.includes('--apply');
const EMPLOYEE_SELF = process.argv.includes('--employee-self');

const sourcePath = path.resolve(process.cwd(), 'src/lib/data.ts');
const source = fs.readFileSync(sourcePath, 'utf8');

const start = source.indexOf('export const allPermissions');
const end = source.indexOf('export const DEFAULT_EMPLOYEE_PASSWORD');
if (start === -1 || end === -1) {
  throw new Error('Could not locate the permission catalog in src/lib/data.ts');
}

const catalog = Array.from(
  source.slice(start, end).matchAll(/id:\s*'([^']+)'/g),
  (match) => match[1]
);

const employeeSelf = [
  'dashboard:personal:read',
  'profile:read:self',
  'profile:update:self',
  'password:change:self',
  'payslip:read:self',
  'loans:read:self',
  'documents:read:self',
  'attendance:read:self',
  'leave:read:self',
  'leave:write:self',
  'leave:cancel:self',
  'announcements:read',
  'calendar:read',
  'documents:read',
  'notifications:read',
];

admin.initializeApp({
  projectId: process.env.FIREBASE_PROJECT_ID || 'ymp-erp',
  credential: admin.credential.applicationDefault(),
});

const db = admin.firestore();

const rolesSnap = await db.collection('roles').get();
if (rolesSnap.empty) {
  console.log('No roles found. Create roles in the app first.');
  process.exit(0);
}

let changed = 0;

for (const doc of rolesSnap.docs) {
  const role = doc.data();
  const current = new Set(role.permissions || []);
  const roleName = String(role.name || '').toLowerCase();
  const additions = [];

  if (roleName === 'administrator' || roleName === 'admin') {
    catalog.forEach((id) => additions.push(id));
  }

  if (EMPLOYEE_SELF && roleName === 'employee') {
    employeeSelf.forEach((id) => additions.push(id));
  }

  const missing = additions.filter((id) => !current.has(id));
  if (!missing.length) {
    console.log(`= ${role.name || doc.id}: no changes`);
    continue;
  }

  changed += 1;
  console.log(`${APPLY ? '→' : '·'} ${role.name || doc.id}: +${missing.length} permissions`);
  if (!APPLY) continue;

  await doc.ref.set(
    { permissions: admin.firestore.FieldValue.arrayUnion(...missing) },
    { merge: true }
  );
}

console.log(
  APPLY
    ? `Applied updates to ${changed} role(s).`
    : `Dry run complete. ${changed} role(s) would change; re-run with --apply.`
);
