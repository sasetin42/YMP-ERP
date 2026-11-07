# 📋 Plan: Complete Live Real-time Firestore Architecture & Super Admin Seeding

## 🎯 Objectives
1. **Eliminate All Remaining Mock / Hardcoded Data**:
   - Inspect and clean any remaining mock trends, mock currency rates, or dummy fallbacks across the system.
   - Guarantee 100% of data is retrieved dynamically via Firestore `onSnapshot` subscriptions using the real-time `useCollection` hook.
2. **Complete Cloud Firestore Database Schema & Realtime Contract**:
   - Provide the complete, structured collection & document schema for all modules (Authentication, HRM & Attendance, Finance & Accounting, Sales & Invoicing, Procurement & Vendors, Inventory & Warehouse, Manufacturing, System Settings & Audit Logs).
   - Document real-time triggers, indexes, and constraints.
3. **Comprehensive Security Rules (`firestore.rules`)**:
   - Ensure the rules are role-aware, production-ready, fully functional for real-time reads & writes across all 25+ collections, and strictly authorize the `Super Admin` role with unhindered master administration.
4. **Super Admin Setup Script**:
   - Create an automated, idempotent setup script to provision/update the Super Admin user in Firebase Authentication (`admin@gmail.com` / `123456#`), link their Firestore user document in `/users/`, and grant the `Super Admin` master role with full privileges.
5. **Firebase Config Verification**:
   - Ensure `src/lib/firebase/config.ts` connects seamlessly to the live project (`ymp-erp`), real-time database, and Cloud Storage.

---

## 🏗️ Execution Breakdown

### Phase 1: Database Architecture & Schema Specification
- Document every collection, document ID scheme, field types, relational IDs, and indexes.
- Ensure Firestore collection names match the real application usage:
  - `users`, `roles`, `employees`, `dailyAttendance`, `attendanceReports`, `leaveRequests`
  - `accounts`, `accountTypes`, `journalEntries`, `checkVouchers`, `officialReceipts`
  - `invoices`, `salesOrders`, `customers`, `clients`
  - `purchaseOrders`, `purchaseRequests`, `goodsReceipts`, `suppliers`
  - `inventory`, `categories`, `stockMovements`
  - `workOrders`, `billOfMaterials`, `productionOrders`, `qualityControl`
  - `fixedAssets`, `assetTransfers`, `maintenanceRecords`
  - `payrollHistory`, `payrollSettings`, `payslipSettings`, `sssContributions`, `philhealthContributions`, `pagibigContributions`, `withholdingTaxBrackets`
  - `notifications`, `securityLogs`, `settings`, `systemSettings`

### Phase 2: Super Admin Provisioning Script
- Create `scripts/seed-super-admin.mjs` using the Firebase Admin SDK to:
  - Create or fetch Firebase Auth user `admin@gmail.com` with password `123456#`.
  - Create the `super-admin` role in `/roles/super-admin` containing all system permissions.
  - Create or update the `/users/{uid}` document with `role: "Super Admin"`, `roleId: "super-admin"`, `email: "admin@gmail.com"`, and active status.

### Phase 3: Firestore Rules Hardening
- Expand `firestore.rules` to support Super Admin override (`roleData().name == 'Super Admin'` or `caller().role == 'Super Admin'`), as well as real-time queries for all active ERP modules.

### Phase 4: Mock Data Removal & Dynamic Fallbacks
- Remove `MOCK_RATES` and `MOCK_MONTHLY_TREND` in `financial-reports/page.tsx` and bind them to real-time sales/currency collections.
- Ensure all dashboards display live data directly from Firestore.

### Phase 5: Verification & Quality Check
- Run tests (`npm test`), typecheck (`npm run typecheck`), build (`npm run build`).

---

Do you approve this plan to proceed with execution? (Y/N)
