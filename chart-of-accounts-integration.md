# Technical Implementation Plan: Chart of Accounts & Financial Documents Integration

This implementation plan outlines the steps required to verify, align, and completely sync the **Chart of Accounts (COA)**, **Journal Entries (JE)**, **Check Vouchers (CV)**, **Official Receipts (OR)**, **Trial Balance**, and **Financial Reports** to ensure 100% data integrity, real-time consistency, and robust offline sync behavior.

---

## 1. System Map & Data Flow

Below is the visualization of the data flow and synchronization loops between the financial entities.

```mermaid
graph TD
    CV[Check Vouchers] -->|Creates/Updates| JE[Journal Entries]
    OR[Official Receipts] -->|Creates/Updates| JE
    MJE[Manual Journal Entries] -->|Directly Creates/Updates| JE
    
    JE -->|Batch Operation Updates| COA[(Chart of Accounts: Account Balances)]
    
    COA -->|Reads balances for| BS[Balance Sheet]
    COA -->|Reads balances for| AR[Assets/Liabilities Reports]
    
    JE -->|Aggregates splits for| TB[Trial Balance]
    JE -->|Aggregates splits for| IS[Income Statement]
    JE -->|Aggregates splits for| GAE[General & Admin Expenses]
    JE -->|Aggregates splits for| COS[Cost of Sales]
    
    subgraph Services & Recalculation
        AS[accountingService]
        VRS[voucherReceiptService]
        HCS[Health Check & Balance Rebuilder]
    end
    
    VRS -->|Uses| AS
    HCS -->|Validates & Fixes| COA
    HCS -.->|Reads| JE
```

---

## 2. Integration Objectives & Requirements

1. **Transactional Balance Integrity (Atomic Batch Writes)**:
   - Every creation, modification, or deletion of a transaction (CV, OR, JE) must be executed within a Firestore atomic batch.
   - Any transaction must strictly satisfy the Accounting Equation ($\text{Assets} = \text{Liabilities} + \text{Equity}$) before writing: $\sum \text{Debits} = \sum \text{Credits}$.
2. **Referential Integrity**:
   - **Check Vouchers / Official Receipts & Journal Entries**: There must be a strict 1-to-1 relationship. Deleting a CV or OR must delete the associated JE and reverse all balance changes in the COA.
   - **Chart of Accounts & Transactions**: An account cannot be deleted if there is at least one transaction referencing its ID in any `splits` array.
3. **Data Sync & Reconciliation (The "Single Source of Truth")**:
   - Accounts store a pre-calculated `balance` field in Firestore for fast reads.
   - Journal Entries contain the audit trail (`splits`).
   - A reconciliation utility is required to verify that the `balance` of each account exactly matches the sum of all its related `debit` and `credit` splits from the JEs.
4. **Report Consistency**:
   - Standardize date filtering across all reports (Trial Balance, Income Statement, Balance Sheet, Ledger) using consistent UTC/local date boundary conversion.
   - Ensure "This Month" and "Year to Date" definitions are identical across all reports.

---

## 3. Detailed Phase-by-Phase Plan

### Phase 1: Code Review & Validation
- [ ] **Audit Transaction Services**:
  - Verify that `accountingService.recordJournalEntry` and `voucherReceiptService.saveCheckVoucher` / `saveOfficialReceipt` correctly reverse previous balances during edits.
  - Inspect split modifications. Ensure that when accounts are reassigned in a split, the balance of the old account is reversed and the new account is updated.
- [ ] **Add Transactional Balance Checks**:
  - Implement a validator that throws an error if $\sum \text{Debits} \neq \sum \text{Credits}$ before committing the Firestore batch.

### Phase 2: Reconciliation & Rebuild Tool
- [ ] **Create a Balance Rebuilder Utility**:
  - Build a background script or admin utility (`reconcileBalances.ts`) that:
    1. Fetches all `accounts` and `journalEntries`.
    2. Recalculates the net balance of each account based on its type and all matching `splits.accountId`.
    3. Identifies accounts where the Firestore `balance` differs from the calculated ledger sum.
    4. Provides a fix function to update incorrect Firestore balances to match the ledger audit trail.
- [ ] **Integrate the Health Check UI**:
  - Add a "Reconcile Balances" button in the Chart of Accounts setup page to trigger this check and show any discrepancies.

### Phase 3: Referential Integrity Enforcement
- [ ] **Account Deletion Safety**:
  - Optimize `validateAccountDeletion` in `accountingService.ts`. Add a denormalized query index or handle verification efficiently to prevent deleting accounts used in check vouchers or official receipts.
- [ ] **CV/OR Cleanup Verification**:
  - Verify that deleting a Check Voucher or Official Receipt triggers a cascaded deletion of the linked `journalEntry` and correctly reverts COA balances.

### Phase 4: Report Standardization
- [ ] **Unify Date Boundary Logic**:
  - Establish a standard date helper (e.g., in `src/lib/time-utils.ts`) that standardizes how dates are parsed (ISO strings vs. Date objects) and compared (e.g., using `startOfDay` and `endOfDay`).
- [ ] **Audit Report Calculations**:
  - Update `Trial Balance`, `Income Statement`, `Balance Sheet`, and breakdown reports to use the unified date helper.
  - Verify that the Trial Balance variance accounts for normal balance directions correctly.

### Phase 5: Verification & Testing
- [ ] **Unit Tests**:
  - Write tests for `trial-balance-calculator.ts` with mock journal entries to verify calculation accuracy.
- [ ] **Manual End-to-End Test Plan**:
  - Create a test journal entry, verify COA balance update.
  - Create a check voucher, verify CV entry, linked JE entry, and COA balance updates.
  - Edit the check voucher (change amounts and accounts), verify linked JE and COA balances update correctly.
  - Delete the check voucher, verify CV, JE, and COA balances revert completely.

---

## 4. Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **Offline Sync Out-of-Order Execution** | Ensure the offline write queue resolves transactions sequentially. When offline, batch operations should be queued as a single entity to preserve execution order. |
| **Large volume of JEs slows down Trial Balance** | Implement database indexes and query filters. In the future, cache monthly totals per account to avoid reading the entire transaction history. |
| **Data Discrepancies during live updates** | The "Balance Rebuilder Utility" serves as a fail-safe. Running this automatically or on demand resolves any transient mismatch. |
