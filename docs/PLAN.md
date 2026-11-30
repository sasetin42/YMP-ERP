# Plan: Fix Accounting Integration to Chart of Accounts & Payroll Generate Button

## Root Cause Analysis
From the user's uploaded screenshot:
1. **Toast Error**:
   *"Chart of Accounts Incomplete: Link these accounts before generating payroll: Accrued Expenses, SSS Payable, PhilHealth Payable, Pag-IBIG Payable, Withholding Tax Payable."*
2. **Accounting Integration Card**:
   - `Payroll Expense` is bound to `8100 · Pag-ibig - Admin` (which is WRONG! It should be `Salaries and Wages`).
   - `Cash Settlement` is bound to `1110 · Cash on Hand`.
   - `Payroll Payable`: **Not linked** (missing Accrued Expenses / Payroll Payable).
   - `SSS Payable`: **Not linked**.
   - `PhilHealth Payable`: **Not linked**.
   - `Pag-IBIG Payable`: **Not linked**.
   - `Withholding Tax`: **Not linked**.
   - `Employee Advances`: **Not linked**.
3. **Underlying Cause**:
   - In `src/lib/payroll-accounting.ts`, `getPayrollAccountingAccounts` was strictly matching by code:
     `byCode.get(SYSTEM_ACCOUNTS.SALARIES_EXPENSE)`
     `byCode.get(SYSTEM_ACCOUNTS.ACCRUED_EXPENSES)`
     `byCode.get(SYSTEM_ACCOUNTS.SSS_PAYABLE)`
     `byCode.get(SYSTEM_ACCOUNTS.PHILHEALTH_PAYABLE)`
     `byCode.get(SYSTEM_ACCOUNTS.PAGIBIG_PAYABLE)`
     `byCode.get(SYSTEM_ACCOUNTS.TAX_PAYABLE)`
     `byCode.get(SYSTEM_ACCOUNTS.ADVANCES)`
   - In the user's actual database / Chart of Accounts:
     - The account codes may differ (e.g. user or previous setup named or numbered them differently, or code `8100` was named `Pag-ibig - Admin`, while `Salaries and Wages` has another code or name, and SSS/PhilHealth/Pag-IBIG/Tax/Accrued Expenses have codes different from hardcoded `4120`, `4140`, `4150`, `4160`, `4170`, `1125`).
     - Because `getMissingPayrollAccounts` blocks the payroll generation button when required accounts are not found, clicking **"Generate for November (26th - 10th)"** triggers the destructive toast and halts execution.

---

## 1. Multi-Strategy Intelligent Matching in `src/lib/payroll-accounting.ts`
Enhance `getPayrollAccountingAccounts` so that it doesn't only check exact hardcoded codes, but uses robust priority matching:
1. **Salaries / Payroll Expense**:
   - Search by code (`SYSTEM_ACCOUNTS.SALARIES_EXPENSE` = `8100` if name matches salaries/payroll/compensation).
   - Search by name / keywords: `Salaries`, `Salaries and Wages`, `Payroll Expense`, `Basic Pay`, `Wages`.
   - Ensure it **never** mistakenly picks up `Pag-ibig` or other unrelated expense accounts even if code 8100 was reassigned.
2. **Accrued Expenses / Payroll Payable**:
   - Search by code `4120` or names containing: `Accrued Expenses`, `Payroll Payable`, `Salaries Payable`, `Accrued Payroll`.
3. **Cash**:
   - Search by code `1110` or names containing: `Cash and Cash Equivalents`, `Cash on Hand`, `Cash in Bank`, `Petty Cash`.
4. **SSS Payable**:
   - Search by code `4150` or names containing: `SSS Payable`, `Social Security`, `SSS Premiums`, `SSS Contributions`.
5. **PhilHealth Payable**:
   - Search by code `4160` or names containing: `PhilHealth Payable`, `PhilHealth`, `PHIC`.
6. **Pag-IBIG Payable**:
   - Search by code `4170` or names containing: `Pag-IBIG Payable`, `Pag-IBIG`, `HDMF`.
7. **Withholding Tax Payable**:
   - Search by code `4140` or names containing: `Withholding Tax`, `Tax Payable`, `Withholding Tax Payable`, `BIR Payable`.
8. **Advances**:
   - Search by code `1125` or names containing: `Advances`, `Employee Advances`, `Advances to Employees`, `Receivable from Employees`.

---

## 2. Auto-Provision / Sync Missing Standard Accounts in Chart of Accounts
If standard payroll accounts (`Accrued Expenses`, `SSS Payable`, `PhilHealth Payable`, `Pag-IBIG Payable`, `Withholding Tax Payable`, `Salaries and Wages`, `Advances`) do not exist at all in the user's `accounts` collection:
- Provide an automatic or one-click initialization/sync in `payroll/page.tsx` and `chart-of-accounts/page.tsx` so that any missing essential system accounts are created cleanly in Firestore under the correct parent categories (`Current Liabilities`, `Current Assets`, `General & Admin Expenses`).
- In `src/app/dashboard/(dashboard)/payroll/page.tsx`:
  - Show a convenient `"Fix / Auto-Link Required Accounts"` action if any are missing, or auto-provision them so the user is never blocked from clicking **Generate Payroll**.

---

## 3. Fix Payroll Generate Button & Validation
- In `src/app/dashboard/(dashboard)/payroll/page.tsx`:
  - When `handleGeneratePayroll` is triggered, ensure the account mapping resolution gracefully verifies and provides actionable guidance or auto-links the accounts before failing.
  - Fix button state, loading spinners, and ensure generation completes and posts journal entries properly.

---

## 4. Verification & Testing
- Unit test account matcher with varied names and codes.
- Test `generatePayrollRun` with the new matching logic.
- Verify with `npx tsc --noEmit` and security scans.
