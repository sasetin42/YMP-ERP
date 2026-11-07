#!/usr/bin/env node
/**
 * Remove duplicate Firebase Auth accounts and duplicate Firestore user profile
 * documents for the same email address, keeping the canonical login account.
 *
 *   node scripts/cleanup-duplicate-auth.mjs
 *   node scripts/cleanup-duplicate-auth.mjs --apply
 *
 * Dry run by default. Requires gcloud auth login. A local Auth export and
 * duplicate-profile backup are written before any deletion.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PROJECT = process.env.FIREBASE_PROJECT_ID || 'ymp-erp';
const API_KEY = process.env.FIREBASE_WEB_API_KEY || 'AIzaSyAnKJiOQP9MhVUxM5fQepPyxCe9PXsL508';
const APPLY = process.argv.includes('--apply');
const AUTH = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
let cachedToken = null;
function authHeaders() {
  if (!cachedToken) cachedToken = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
  return { Authorization: `Bearer ${cachedToken}`, 'x-goog-user-project': PROJECT };
}
const backupDir = path.resolve('.temp_ag_kit');
const authBackup = path.join(backupDir, 'auth-before-dedupe.json');
const profileBackup = path.join(backupDir, 'profiles-before-dedupe.json');
const norm = (email) => String(email || '').trim().toLowerCase();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(url, { method = 'GET', body, label = 'request', retries = 3 } = {}) {
  let networkError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        method,
        headers: { ...authHeaders(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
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
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in value) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decodeValue(v)]));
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
  if (typeof value === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encodeValue(v)])) } };
  return { stringValue: String(value) };
}

export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function defaultListPage({ name, pageSize, pageToken, cacheBuster }) {
  const query = new URLSearchParams({ pageSize: String(pageSize), _: cacheBuster });
  if (pageToken) query.set('pageToken', pageToken);
  return request(`${FS}/${encodeURIComponent(name)}?${query}`, { label: `list ${name}` });
}

function defaultQueryPage({ name, limit }) {
  return request(`${FS}:runQuery`, {
    method: 'POST',
    body: { structuredQuery: { from: [{ collectionId: name }], limit } },
    label: `query ${name}`,
  });
}

/**
 * Firestore REST can serve different replica snapshots for the same query.
 * Collect candidate IDs from several differently-shaped reads so no live
 * document is missed, while leaving existence checks to a direct GET.
 */
export async function collectCandidateIds(name, { listPage = defaultListPage, queryPage = defaultQueryPage } = {}) {
  const ids = new Set();
  for (let round = 0; round < 3; round += 1) {
    let pageToken = '';
    do {
      const data = await listPage({
        name,
        pageSize: 100 + round,
        pageToken,
        cacheBuster: `${Date.now()}-${Math.random()}`,
      });
      for (const doc of data?.documents || []) {
        const id = doc.name?.split('/').pop();
        if (id) ids.add(id);
      }
      pageToken = data?.nextPageToken || '';
    } while (pageToken);

    const data = await queryPage({ name, limit: 1000 - round });
    for (const row of data || []) {
      const id = row?.document?.name?.split('/').pop();
      if (id) ids.add(id);
    }
  }
  return ids;
}

/** Resolve every candidate with a direct GET. A 404 means the candidate was a
 * stale replica entry, not a live document. */
export async function resolveDocuments(ids, getDocument, concurrency = 8) {
  const uniqueIds = [...new Set(ids)];
  const docs = await mapLimit(uniqueIds, concurrency, async (id) => {
    try {
      return await getDocument(id);
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  });
  return docs.filter(Boolean);
}

async function listCollection(name) {
  const ids = await collectCandidateIds(name);
  return resolveDocuments(ids, async (id) => {
    const data = await request(`${FS}/${encodeURIComponent(name)}/${encodeURIComponent(id)}`, { label: `read ${name}/${id}` });
    return data ? decodeDoc(data) : null;
  }, 8);
}

async function patchDoc(collection, id, data, mask) {
  const query = (mask || []).map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`).join('&');
  await request(`${FS}/${encodeURIComponent(collection)}/${encodeURIComponent(id)}${query ? `?${query}` : ''}`, {
    method: 'PATCH',
    body: { fields: Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encodeValue(v)])) },
    label: `write ${collection}/${id}`,
  });
}

async function deleteDoc(collection, id) {
  await request(`${FS}/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    label: `delete ${collection}/${id}`,
  });
}

function chunk(items, size) {
  const result = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

async function lookupAllAuth(emails) {
  const byEmail = new Map();
  for (const batch of chunk(emails, 100)) {
    const data = await request(`${AUTH}/accounts:lookup`, {
      method: 'POST',
      body: { email: batch },
      label: 'Auth lookup',
    });
    for (const user of data?.users || []) {
      const email = norm(user.email);
      if (!email) continue;
      if (!byEmail.has(email)) byEmail.set(email, []);
      if (!byEmail.get(email).some((existing) => existing.localId === user.localId)) {
        byEmail.get(email).push(user);
      }
    }
  }
  return byEmail;
}

async function signIn(email) {
  return request(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(API_KEY)}`, {
    method: 'POST',
    body: { email, password: '123456', returnSecureToken: true },
    label: 'Auth sign-in check',
    retries: 2,
  });
}

export function buildPlan(employees, users, authByEmail) {
  const employeeByEmail = new Map(employees.map((employee) => [norm(employee.email), employee]));
  const userDocsByEmail = new Map();
  for (const user of users) {
    const email = norm(user.email);
    if (!email) continue;
    if (!userDocsByEmail.has(email)) userDocsByEmail.set(email, []);
    userDocsByEmail.get(email).push(user);
  }

  const groups = [];
  for (const [email, docs] of userDocsByEmail) {
    const authUsers = authByEmail.get(email) || [];
    if (authUsers.length <= 1 && new Set(docs.map((doc) => doc.id)).size <= 1) continue;

    const employee = employeeByEmail.get(email) || null;
    const linkedAuthUid = employee?.uid && authUsers.some((user) => user.localId === employee.uid) ? employee.uid : null;
    const canonicalUid = linkedAuthUid || authUsers[0]?.localId || docs[0]?.id;
    const canonicalProfile = docs.find((doc) => doc.id === canonicalUid) || null;
    const profileScore = (doc) => ['name', 'roleId', 'role', 'status', 'employeeId']
      .filter((field) => doc?.[field] !== undefined && doc[field] !== null && doc[field] !== '').length;
    const richestProfile = [...docs].sort((a, b) => profileScore(b) - profileScore(a))[0] || null;
    const needsProfileCopy = Boolean(richestProfile && richestProfile.id !== canonicalUid && profileScore(richestProfile) > profileScore(canonicalProfile));
    const sourceProfile = needsProfileCopy ? richestProfile : canonicalProfile || docs[0] || null;
    const extraProfiles = docs.filter((doc) => doc.id !== canonicalUid);
    const extraAuth = authUsers.filter((user) => user.localId !== canonicalUid);

    groups.push({
      email,
      employeeId: employee?.employeeId || null,
      canonicalUid,
      canonicalProfileId: canonicalProfile?.id || null,
      sourceProfileId: sourceProfile?.id || null,
      extraAuthUids: extraAuth.map((user) => user.localId),
      extraProfileIds: extraProfiles.map((doc) => doc.id),
      employeeUidUpdate: Boolean(employee && employee.uid !== canonicalUid),
      needsProfileCopy,
    });
  }
  return groups;
}

async function applyPlan(groups) {
  fs.mkdirSync(backupDir, { recursive: true });
  execSync(`firebase auth:export "${authBackup}" --format=json --project ${PROJECT}`, { stdio: 'ignore' });
  const [employees, users] = await Promise.all([listCollection('employees'), listCollection('users')]);
  const userMap = new Map(users.map((doc) => [doc.id, doc]));
  const employeeMap = new Map(employees.map((doc) => [doc.id, doc]));
  fs.writeFileSync(profileBackup, JSON.stringify({ createdAt: new Date().toISOString(), groups }, null, 2), 'utf8');

  const result = { groups: groups.length, authDeleted: 0, profilesDeleted: 0, profilesCopied: 0, employeeUidLinked: 0, failed: [] };

  for (const group of groups) {
    try {
      const employee = group.employeeId ? employees.find((doc) => doc.employeeId === group.employeeId) : null;
      const source = group.sourceProfileId ? userMap.get(group.sourceProfileId) : null;

      if (group.needsProfileCopy && source) {
        const base = { ...source };
        delete base.id;
        await patchDoc('users', group.canonicalUid, {
          ...base,
          uid: group.canonicalUid,
          email: group.email,
        });
        result.profilesCopied += 1;
      } else if (group.canonicalProfileId) {
        await patchDoc('users', group.canonicalUid, { uid: group.canonicalUid, email: group.email }, ['uid', 'email']);
      }

      if (employee && employee.uid !== group.canonicalUid) {
        await patchDoc('employees', employee.id, { uid: group.canonicalUid }, ['uid']);
        result.employeeUidLinked += 1;
      }

      for (const profileId of group.extraProfileIds) {
        await deleteDoc('users', profileId);
        result.profilesDeleted += 1;
      }

      for (const uid of group.extraAuthUids) {
        await request(`${AUTH}/accounts:delete`, {
          method: 'POST',
          body: { localId: uid },
          label: `delete Auth ${uid}`,
        });
        result.authDeleted += 1;
      }
    } catch (error) {
      result.failed.push({ email: group.email, error: String(error?.body?.error?.message || error.message) });
    }
  }

  return result;
}

async function verifyPlan(groups) {
  const emails = groups.map((group) => group.email);
  const authByEmail = await lookupAllAuth(emails);
  const [employees, users] = await Promise.all([listCollection('employees'), listCollection('users')]);
  const userByEmail = new Map();
  for (const user of users) {
    const email = norm(user.email);
    if (!userByEmail.has(email)) userByEmail.set(email, []);
    userByEmail.get(email).push(user);
  }
  const employeeByEmail = new Map(employees.map((employee) => [norm(employee.email), employee]));
  const failures = [];
  let signInChecks = 0;

  for (const group of groups) {
    const authUsers = authByEmail.get(group.email) || [];
    const profiles = userByEmail.get(group.email) || [];
    const employee = employeeByEmail.get(group.email);
    if (authUsers.length !== 1 || authUsers[0].localId !== group.canonicalUid) {
      failures.push({ email: group.email, error: `Expected one Auth account ${group.canonicalUid}, found ${authUsers.map((u) => u.localId).join(', ')}` });
    }
    if (profiles.length !== 1 || profiles[0].id !== group.canonicalUid) {
      failures.push({ email: group.email, error: `Expected one users/${group.canonicalUid}, found ${profiles.map((p) => p.id).join(', ')}` });
    }
    if (employee && employee.uid !== group.canonicalUid) {
      failures.push({ email: group.email, error: `employees/${employee.id} uid is ${employee.uid || 'missing'}` });
    }
    if (employee) {
      signInChecks += 1;
      try {
        const signedIn = await signIn(group.email);
        if (signedIn?.localId !== group.canonicalUid) {
          failures.push({ email: group.email, error: `Sign-in returned ${signedIn?.localId || 'no uid'}` });
        }
      } catch (error) {
        failures.push({ email: group.email, error: String(error?.body?.error?.message || error.message) });
      }
      await sleep(80);
    }
  }

  return { failures, signInChecks };
}

async function main() {
  const [employees, users] = await Promise.all([listCollection('employees'), listCollection('users')]);
  const allEmails = [...new Set([...employees, ...users].map((record) => norm(record.email)).filter(Boolean))];
  const authByEmail = await lookupAllAuth(allEmails);
  const groups = buildPlan(employees, users, authByEmail);
  const profilesByEmail = new Map();
  for (const user of users) {
    const email = norm(user.email);
    if (!email) continue;
    if (!profilesByEmail.has(email)) profilesByEmail.set(email, []);
    profilesByEmail.get(email).push(user);
  }
  const audit = {
    employees: employees.length,
    profiles: users.length,
    uniqueEmails: allEmails.length,
    duplicateProfileEmails: [...profilesByEmail.entries()].filter(([, docs]) => docs.length > 1).map(([email]) => email),
    duplicateAuthEmails: [...authByEmail.entries()].filter(([, accounts]) => accounts.length > 1).map(([email]) => email),
    profilesWithoutAuth: users.filter((user) => {
      const email = norm(user.email);
      return email && !(authByEmail.get(email) || []).length;
    }).map((user) => norm(user.email)),
    employeesWithoutAuth: employees.filter((employee) => {
      const email = norm(employee.email);
      return email && !(authByEmail.get(email) || []).length;
    }).map((employee) => norm(employee.email)),
    employeesWithoutProfile: employees.filter((employee) => {
      const email = norm(employee.email);
      return email && !users.some((user) => user.id === employee.uid);
    }).map((employee) => norm(employee.email)),
    profileUidMismatches: users.filter((user) => user.uid && user.uid !== user.id).map((user) => user.id),
  };
  console.log(JSON.stringify({
    project: PROJECT,
    mode: APPLY ? 'apply' : 'dry-run',
    audit,
    groups: groups.length,
    authAccountsToDelete: groups.reduce((sum, group) => sum + group.extraAuthUids.length, 0),
    profilesToDelete: groups.reduce((sum, group) => sum + group.extraProfileIds.length, 0),
    profilesToCopy: groups.filter((group) => group.needsProfileCopy).length,
    employeeUidLinksToUpdate: groups.filter((group) => group.employeeUidUpdate).length,
    plan: groups.map((group) => ({
      email: group.email,
      employeeId: group.employeeId,
      canonicalUid: group.canonicalUid,
      extraAuthUids: group.extraAuthUids,
      extraProfileIds: group.extraProfileIds,
      needsProfileCopy: group.needsProfileCopy,
    })),
  }, null, 2));

  if (!APPLY) {
    console.log('\nDry run only. Re-run with --apply to delete the duplicate records.');
    return;
  }

  const result = await applyPlan(groups);
  console.log(JSON.stringify({ applied: result }, null, 2));
  if (result.failed.length) {
    process.exitCode = 1;
    return;
  }

  const verification = await verifyPlan(groups);
  console.log(JSON.stringify({
    verification: {
      signInChecks: verification.signInChecks,
      failures: verification.failures.length,
      failureDetails: verification.failures.slice(0, 20),
    },
  }, null, 2));
  if (verification.failures.length) process.exitCode = 1;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.stack || error.message);
    process.exit(1);
  });
}
