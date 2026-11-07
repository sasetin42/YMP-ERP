# RBAC, Cloud Functions and rules rollout

This project previously allowed any signed-in account to read and write every
Firestore document, and its callables had no authorization checks. The new
`firestore.rules`, `functions/rbac.js`, `functions/mailer.js` and
`functions/attendance-report.js` close those holes. Roll them out in this order.

## 1. Prerequisites

- Confirm a Firestore backup/PITR exists (Firebase console → Firestore → Backups).
- Keep the previous `firestore.rules` from git so you can roll back with one deploy.
- `npm ci` and `npm run build` must pass locally before deploying anything.

## 2. Seed permissions first

Rules read `users/{uid}.roleId` and `roles/{roleId}.permissions`. A role without
the new permission ids will lose write access to its modules.

```bash
# Dry run (prints changes)
GOOGLE_APPLICATION_CREDENTIALS=/path/service-account.json \
FIREBASE_PROJECT_ID=ymp-erp \
node scripts/rbac-migration.mjs

# Apply
GOOGLE_APPLICATION_CREDENTIALS=/path/service-account.json \
FIREBASE_PROJECT_ID=ymp-erp \
node scripts/rbac-migration.mjs --apply
```

The script gives the Administrator/Admin role every catalog permission and can
append the employee self-service set with `--employee-self`. It never removes a
permission. Re-run it after adding new permission ids to `src/lib/data.ts`.

Then open **Settings → Roles & Permissions** and verify:

- Administrator: every module shows a complete count.
- HR Manager / Supervisor: the modules they operate show complete counts.
- Employee: Personal Dashboard, My Attendance, My Leaves, My Payslips, Loans and
  Account are all granted.

## 3. Configure email delivery

The nightly report and the `sendEmail` callable use Resend.

1. Create a Resend API key and verify the sending domain.
2. In the Firebase console (or CLI) set function secrets/env:
   - `RESEND_API_KEY`
   - `MAIL_FROM` (e.g. `Yamashita ERP <erp@yamashita.ph>`)
3. Deploy from the repo root: `firebase deploy --only functions`.
4. Enable **System Settings → Nightly Attendance Report**, choose a time and
   recipients (leave recipients blank to email every manager role).

The report now runs through Cloud Scheduler (Asia/Manila). The scheduler checks
every 15 minutes and sends one report per day at the time configured in System
Settings. The old in-app runner is no longer mounted; the **Run report now**
button still works from System Settings for manual generation.

## 4. App Check (optional but recommended)

Callables accept an `enforceAppCheck` flag controlled by `APP_CHECK_ENFORCEMENT`.

1. Register the web app in Firebase App Check with reCAPTCHA v3.
2. Add `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` to the hosting environment and
   redeploy the site; the client initializes App Check automatically when present.
3. Once requests carry tokens, redeploy functions with
   `APP_CHECK_ENFORCEMENT=true`.

Do **not** turn this on before the site key is live, or admin actions will fail.

## 5. Deploy the rules

```bash
firebase deploy --only firestore:rules
```

### What changed

- `users`: self read; list/create/delete admin only; self update limited to
  profile fields and clearing `mustChangePassword`.
- `roles`: read for signed-in users (needed for permission resolution); writes
  admin only.
- `employees`, `dailyAttendance`, `leaveRequests`, `payrollHistory`: reads stay
  available to signed-in users for now; writes are permission-gated (HR,
  attendance/QR, leave approval, payroll run).
- `settings`: read for signed-in (kiosk/company branding); write admin only.
- `securityLogs`: append for signed-in, read only for security/audit/admin.
- Business collections: writes require the matching module permission; unknown
  collections are denied.

### Known stage-1 trade-offs

- **Reads are still broad.** Employees can read all `payrollHistory` and
  `employees` documents because the UI subscribes to whole collections. Closing
  this needs per-document payslips (e.g. `payrollHistory/{run}/payslips/{employeeId}`)
  and employee-scoped queries, then tightening `read` rules.
- A kiosk account with QR scan permission can write the shared
  `dailyAttendance/{date}` document. Moving entries into a subcollection will
  let rules scope a scan to one employee.

## 6. Verify

1. Sign in as Administrator: every page should load and save.
2. Sign in as HR Manager: payroll, employees and attendance writes succeed;
   accounting saves are denied.
3. Sign in as an employee: only self-service navigation appears; the Account tab
   changes a password; no admin collections are writable.
4. Force a default-password account: the dashboard shows only the password gate.
5. Run **System Settings → Run report now** and confirm `attendanceReports`
   gains a document and the email status is `sent` (or a clear configuration
   error).

## 7. Rollback

```bash
git checkout <previous-commit> -- firestore.rules
firebase deploy --only firestore:rules
```

Cloud Functions roll back via the Firebase console (each function keeps its
previous versions). Secrets can be removed under Functions → Environment.
