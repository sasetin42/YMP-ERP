#!/usr/bin/env node
/**
 * Sync every employee and user profile into Firebase Authentication on the
 * live project.
 *
 *   node scripts/sync-employee-auth.mjs
 *   node scripts/sync-employee-auth.mjs --apply --reset-existing-passwords
 *
 * Requires an active `gcloud auth login` session. Dry run by default.
 * Employee accounts get default password 123456 and must change it on first
 * sign-in. Existing non-employee passwords are never reset.
 */
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';

const PROJECT = process.env.FIREBASE_PROJECT_ID || 'ymp-erp';
const API_KEY = process.env.FIREBASE_WEB_API_KEY || 'AIzaSyAnKJiOQP9MhVUxM5fQepPyxCe9PXsL508';
const PASSWORD = '123456';
const APPLY = process.argv.includes('--apply');
const RESET_EXISTING = process.argv.includes('--reset-existing-passwords');
const SKIP_VERIFY = process.argv.includes('--no-verify');
const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.slice('--only='.length) : 'all';
const offsetArg = process.argv.find((arg) => arg.startsWith('--offset='));
const OFFSET = offsetArg ? Number(offsetArg.slice('--offset='.length)) : 0;
const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
const LIMIT = limitArg ? Number(limitArg.slice('--limit='.length)) : Infinity;
const AUTH = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
const headers = { Authorization: `Bearer ${token}`, 'x-goog-user-project': PROJECT };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (email) => String(email || '').trim().toLowerCase();
const randomUid = () => crypto.randomBytes(16).toString('hex');

async function request(url, { method = 'GET', body, label = 'request', retries = 3 } = {}) {
  let networkError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        method,
        headers: { ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch {}
      if (response.ok) return data;
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      const error = new Error(`${label} (${response.status}): ${text.slice(0, 500)}`);
      error.status = response.status;
      error.body = data;
      throw error;
    } catch (error) {
      if (error.status) throw error;
      networkError = error;
      if (attempt >= retries) break;
      await sleep(500 * 2 ** attempt);
    }
  }
  throw networkError;
}

function decodeValue(value) {
  if (!value || typeof value !== 'object') return value;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return null;
  if ('referenceValue' in value) return value.referenceValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in value) {
    return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decodeValue(v)]));
  }
  return value;
}

function decodeDoc(doc) {
  return { id: doc.name.split('/').pop(), ...Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, decodeValue(v)])) };
}

function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === 'object') {
    return { mapValue: { fields: Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encodeValue(v)])) } };
  }
  return { stringValue: String(value) };
}

async function listCollection(name) {
  const docs = [];
  let pageToken = '';
  do {
    const query = new URLSearchParams({ pageSize: '300' });
    if (pageToken) query.set('pageToken', pageToken);
    const data = await request(`${FS}/${encodeURIComponent(name)}?${query}`, { label: `list ${name}` });
    docs.push(...(data?.documents || []).map(decodeDoc));
    pageToken = data?.nextPageToken || '';
  } while (pageToken);
  return [...new Map(docs.map((doc) => [doc.id, doc])).values()];
}

async function patchDoc(collection, id, data, mask) {
  const query = (mask || []).map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`).join('&');
  await request(`${FS}/${encodeURIComponent(collection)}/${encodeURIComponent(id)}${query ? `?${query}` : ''}`, {
    method: 'PATCH',
    body: { fields: Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encodeValue(v)])) },
    label: `write ${collection}/${id}`,
  });
}

function chunk(items, size) {
  const result = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function runWorker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runWorker));
  return results;
}

async function lookupAuth(emails) {
  const found = new Map();
  for (const batch of chunk(emails, 100)) {
    const data = await request(`${AUTH}/accounts:lookup`, { method: 'POST', body: { email: batch }, label: 'Auth lookup' });
    for (const user of data?.users || []) {
      const email = norm(user.email);
      // Firebase can contain duplicate email records. The first account is the
      // one the password sign-in path resolves, so keep it as canonical.
      if (email && !found.has(email)) found.set(email, user);
    }
  }
  return found;
}

async function createAuth(uid, email, displayName) {
  await request(`${AUTH}/accounts?key=${encodeURIComponent(API_KEY)}`, {
    method: 'POST',
    body: { localId: uid, email, password: PASSWORD, displayName: displayName || email, emailVerified: true },
    label: 'Auth create',
  });
}

async function resetAuthPassword(uid, displayName) {
  await request(`${AUTH}/accounts:update`, {
    method: 'POST',
    body: { localId: uid, password: PASSWORD, ...(displayName ? { displayName } : {}) },
    label: 'Auth password reset',
  });
}

async function signIn(email) {
  return request(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(API_KEY)}`, {
    method: 'POST',
    body: { email, password: PASSWORD, returnSecureToken: true },
    label: 'Auth sign-in check',
    retries: 2,
  });
}

const errorText = (error) => String(error?.body?.error?.message || error?.message || error);
const uidConflict = (error) => /DUPLICATE_LOCAL_ID|UID_ALREADY_EXISTS|INVALID_LOCAL_ID|INVALID_UID/i.test(errorText(error));

async function buildPlan(employees, users, authByEmail) {
  const employeeByEmail = new Map();
  for (const employee of employees) {
    const email = norm(employee.email);
    if (!email) continue;
    if (employeeByEmail.has(email)) throw new Error(`Duplicate employee email: ${email}`);
    employeeByEmail.set(email, employee);
  }

  const userDocsByEmail = new Map();
  for (const user of users) {
    const email = norm(user.email);
    if (!email) continue;
    if (!userDocsByEmail.has(email)) userDocsByEmail.set(email, []);
    userDocsByEmail.get(email).push(user);
  }

  const unionEmails = [...new Set([...employeeByEmail.keys(), ...userDocsByEmail.keys()])];
  const invalid = unionEmails.filter((email) => !EMAIL_RE.test(email));
  if (invalid.length) throw new Error(`Invalid email(s): ${invalid.join(', ')}`);

  const makeRecord = (kind, email, docs, auth, employee = null) => {
    const uid = auth?.localId || docs[0]?.id || randomUid();
    const targetDoc = docs.find((doc) => doc.id === uid) || null;
    const sourceDoc = targetDoc || docs[0] || null;
    return {
      kind,
      email,
      employee,
      docs,
      auth,
      uid,
      targetDoc,
      sourceDoc,
      needsCreate: !auth,
      needsReset: Boolean(auth && RESET_EXISTING && kind === 'employee'),
      mustChange: kind === 'employee' ? (!auth || Boolean(auth && RESET_EXISTING)) : !auth,
      employeeUidUpdate: Boolean(employee && employee.uid !== uid),
      name: employee?.name || sourceDoc?.name || email.split('@')[0],
      roleId: employee?.roleId || sourceDoc?.roleId,
      status: sourceDoc?.status || employee?.status?.toLowerCase() || 'active',
    };
  };

  const employeeRecords = [...employeeByEmail.entries()].map(([email, employee]) =>
    makeRecord('employee', email, userDocsByEmail.get(email) || [], authByEmail.get(email) || null, employee)
  );
  const userOnlyRecords = [...userDocsByEmail.entries()]
    .filter(([email]) => !employeeByEmail.has(email))
    .map(([email, docs]) => makeRecord('user', email, docs, authByEmail.get(email) || null));

  return {
    records: [...employeeRecords, ...userOnlyRecords],
    employeeRecords,
    userOnlyRecords,
    unionEmails,
    userEmails: new Set(userDocsByEmail.keys()),
    duplicateUserEmails: [...userDocsByEmail.entries()]
      .filter(([, docs]) => new Set(docs.map((doc) => doc.id)).size > 1)
      .map(([email, docs]) => ({ email, ids: [...new Set(docs.map((doc) => doc.id))] })),
  };
}

async function ensureProfile(record) {
  const target = record.targetDoc;
  const source = record.sourceDoc || record.docs?.[0] || null;
  const requireChange = record.kind === 'employee' ? record.mustChange : record.needsCreate;

  if (target) {
    const patch = { uid: record.uid, email: record.email };
    const mask = ['uid', 'email'];
    if (requireChange) { patch.mustChangePassword = true; mask.push('mustChangePassword'); }
    if (!target.roleId && record.roleId) { patch.roleId = record.roleId; mask.push('roleId'); }
    if (!target.name) { patch.name = record.name; mask.push('name'); }
    await patchDoc('users', record.uid, patch, [...new Set(mask)]);
    return;
  }

  const base = source ? { ...source } : {};
  delete base.id;
  await patchDoc('users', record.uid, {
    ...base,
    name: base.name || record.name,
    email: record.email,
    uid: record.uid,
    ...(base.roleId || record.roleId ? { roleId: base.roleId || record.roleId } : {}),
    status: base.status || record.status || 'active',
    mustChangePassword: requireChange || base.mustChangePassword === true,
  });
}

async function applyPlan(records) {
  const result = { authCreated: 0, authPasswordUpdated: 0, profilesEnsured: 0, employeeUidLinked: 0, failed: [] };
  await mapLimit(records, 5, async (record) => {
    try {
      if (record.needsCreate) {
        let uid = record.uid;
        try {
          await createAuth(uid, record.email, record.name);
        } catch (error) {
          if (!uidConflict(error)) throw error;
          uid = randomUid();
          await createAuth(uid, record.email, record.name);
          record.targetDoc = null;
          record.sourceDoc = record.sourceDoc || record.docs?.[0] || null;
        }
        record.uid = uid;
        result.authCreated += 1;
      } else if (record.needsReset) {
        await resetAuthPassword(record.uid, record.name);
        result.authPasswordUpdated += 1;
      }

      await ensureProfile(record);
      result.profilesEnsured += 1;

      if (record.kind === 'employee' && record.employee.uid !== record.uid) {
        await patchDoc('employees', record.employee.id, { uid: record.uid }, ['uid']);
        result.employeeUidLinked += 1;
      }
    } catch (error) {
      result.failed.push({ email: record.email, employeeId: record.employee?.employeeId || null, error: errorText(error) });
    }
  });
  return result;
}

async function verifyPlan(plan) {
  const authNow = await lookupAuth(plan.unionEmails);
  const [usersNow, employeesNow] = await Promise.all([listCollection('users'), listCollection('employees')]);
  const users = new Map(usersNow.map((doc) => [doc.id, doc]));
  const employees = new Map(employeesNow.map((doc) => [doc.id, doc]));
  const failures = [];
  let signInChecks = 0;

  for (const record of plan.records) {
    const auth = authNow.get(record.email);
    if (!auth) { failures.push({ email: record.email, error: 'Auth account missing' }); continue; }
    if (auth.localId !== record.uid) failures.push({ email: record.email, error: `UID ${auth.localId} != ${record.uid}` });

    const profile = users.get(record.uid);
    if (!profile) failures.push({ email: record.email, error: `users/${record.uid} missing` });
    else if (record.mustChange && profile.mustChangePassword !== true) failures.push({ email: record.email, error: 'mustChangePassword not set' });

    if (record.kind === 'employee') {
      const employee = employees.get(record.employee.id);
      if (!employee || employee.uid !== record.uid) failures.push({ email: record.email, error: `employees/${record.employee.id} uid not linked` });
    }

    const checkSignIn = record.kind === 'employee' ? record.needsCreate || record.needsReset : record.needsCreate;
    if (!checkSignIn) continue;
    signInChecks += 1;
    try {
      const signedIn = await signIn(record.email);
      if (signedIn?.localId !== record.uid) failures.push({ email: record.email, error: `sign-in UID ${signedIn?.localId || 'missing'} != ${record.uid}` });
    } catch (error) {
      failures.push({ email: record.email, error: errorText(error) });
    }
    await sleep(80);
  }

  return { failures, signInChecks };
}

async function main() {
  const [employees, users] = await Promise.all([listCollection('employees'), listCollection('users')]);
  const allEmails = [...new Set([...employees, ...users].map((doc) => norm(doc.email)).filter(Boolean))];
  const authByEmail = await lookupAuth(allEmails);
  const plan = await buildPlan(employees, users, authByEmail);
  let selected = plan.records;
  if (ONLY === 'new') selected = plan.records.filter((record) => record.needsCreate);
  if (ONLY === 'reset') selected = plan.employeeRecords.filter((record) => record.needsReset);
  selected = selected.slice(OFFSET, OFFSET + LIMIT);
  const summary = {
    project: PROJECT,
    mode: APPLY ? 'apply' : 'dry-run',
    only: ONLY,
    offset: OFFSET,
    limit: Number.isFinite(LIMIT) ? LIMIT : null,
    selectedRecords: selected.length,
    resetExistingPasswords: RESET_EXISTING,
    employees: plan.employeeRecords.length,
    userProfiles: users.length,
    uniqueUserEmails: plan.userEmails.size,
    uniqueEmployeeAndUserEmails: plan.unionEmails.length,
    authAccountsFound: authByEmail.size,
    missingEmployeeAuth: plan.employeeRecords.filter((r) => r.needsCreate).length,
    missingUserOnlyAuth: plan.userOnlyRecords.filter((r) => r.needsCreate).length,
    employeePasswordResets: plan.employeeRecords.filter((r) => r.needsReset).length,
    employeeUidLinksToUpdate: plan.employeeRecords.filter((r) => r.employeeUidUpdate).length,
    profileCopies: plan.records.filter((r) => r.sourceDoc && !r.targetDoc).length,
    profilesToCreate: plan.records.filter((r) => !r.sourceDoc).length,
    duplicateUserEmails: plan.duplicateUserEmails,
  };

  console.log(JSON.stringify(summary, null, 2));
  if (!APPLY) {
    console.log('\nDry run only. Re-run with --apply --reset-existing-passwords to write.');
    return;
  }

  const result = await applyPlan(selected);
  console.log(JSON.stringify({ applied: result, verificationSkipped: SKIP_VERIFY }, null, 2));

  if (!SKIP_VERIFY) {
    const verification = await verifyPlan({ ...plan, records: selected });
    console.log(JSON.stringify({
      verification: {
        signInChecks: verification.signInChecks,
        failures: verification.failures.length,
        failureDetails: verification.failures.slice(0, 20),
      },
    }, null, 2));
    if (verification.failures.length) process.exitCode = 1;
  }
  if (result.failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
