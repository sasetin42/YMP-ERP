# Account Management and Canonical Identity

This document defines the canonical account model for Firebase Auth and the
`users` Firestore collection, and records the review of non-employee accounts.

## Canonical account policy

Every sign-in email must resolve to exactly one identity:

1. **One Firebase Auth account** for the email.
2. **One `users/{uid}` profile**, where the document ID, `uid` field, and Auth
   `localId` all match.
3. **One employee link** when the person is an employee. `employees/{id}.uid`
   and `users/{uid}.employeeId` must point at the same identity.

When duplicate records are found, the canonical UID is selected in this order:

1. The UID already linked from the employee record, if that Auth account exists.
2. The existing Auth account for the email, if there is exactly one.
3. The existing profile UID, if there is no Auth account.
4. If more than one Auth account or employee link remains ambiguous, stop and
   review manually; never guess and never delete automatically.

Richer profile fields (`name`, `roleId`, `status`, `employeeId`, and other
business fields) must be copied onto the canonical profile before a duplicate
profile is removed. `uid` and the normalized email always come from the
canonical identity.

## Account classes

- **Employee account** — has an employee record and links to it by UID.
- **System/service account** — intentionally has no employee record (for
  example, a finance or administrative mailbox). It still needs an owner, a
  role, and a current password.
- **Vendor account** — external support access, kept only while the vendor
  relationship is active.
- **Personal account without an employee record** — a personal email using an
  employee role but not linked to an employee. It must either be linked to the
  correct employee record or deactivated; it must not remain an unowned active
  account indefinitely.

The `roleId` field is authoritative. Denormalized `role`, `status`, and name
fields should be kept consistent with the referenced role and employee record.

## Password and lifecycle rules

- Newly provisioned accounts use the default password and
  `mustChangePassword: true`. The user must pass the forced-password-change gate
  before the workspace is reachable.
- Resetting a password is an explicit administrative action. Do not reset
  unrelated accounts while testing a single employee.
- To deactivate an account, disable the Auth account and set the profile
  `status` to inactive. Do not delete the profile or Auth account until
  ownership, payroll, and audit-retention questions are resolved.
- Never reuse a deleted employee's UID or email for a different person.

## Non-employee review — 2026-11-07

At review time there were **135 profiles and 128 employees**, leaving **seven
non-employee profiles**. All seven were active, all had exactly one enabled Auth
account, and all had recent sign-in activity. There were **no inactive
non-employee profiles** and no disabled non-employee Auth accounts.

The seven accounts break down as:

| Category | Count | Review note |
| --- | ---: | --- |
| Administrative / system | 3 | Keep only with a named owner and current password. |
| Finance / owner administration | 2 | Keep as controlled service/owner accounts; force a private password. |
| Personal email with employee role, no employee record | 2 | Link to an employee record or deactivate after owner confirmation. |

Two profiles also had a stale display `role` field that disagreed with their
`roleId` (the role reference itself was valid). The canonical rule is to trust
`roleId` and repair the display field during the next profile edit.

No account was deleted or disabled as part of this review. The two personal
employee-role accounts and the vendor account need an owner decision before
their lifecycle is changed.

## Duplicate cleanup workflow

The cleanup tool is dry-run by default:

```bash
node scripts/cleanup-duplicate-auth.mjs
```

Review the reported groups before applying:

```bash
node scripts/cleanup-duplicate-auth.mjs --apply
```

The reader deliberately unions several Firestore snapshot shapes and then
direct-reads every candidate document. A candidate that returns `404` is a stale
replica entry and is discarded; it is not treated as a live duplicate. The
cleanup writes Auth/profile backups under `.temp_ag_kit/` before mutation. Those
files contain PII and must be removed after verification. The dry-run output
also audits duplicate emails, missing Auth accounts, employee/profile links,
and UID mismatches.

Automated coverage for the replica union and direct-read behavior lives in
`scripts/__tests__/cleanup-duplicate-auth.test.mjs` and runs with:

```bash
npm test
```

## Production login smoke test

`scripts/smoke-production-login.mjs` drives Chrome through the real login,
forced-password-change gate, workspace, logout, and post-reset gate. It requires
an account that is already on the default password with
`mustChangePassword: true`.

```bash
SMOKE_EMAIL=employee@example.com npm run smoke:production
```

Prerequisites:

- `gcloud auth print-access-token` must work for the Firebase project.
- Chrome must be installed, or `CHROME_PATH` must point to it.
- The selected account is restored to the default password and
  `mustChangePassword: true` in the script's `finally` block.

The script prints a JSON result with each step and exits non-zero if any step
fails. It never writes credentials to the repository.
