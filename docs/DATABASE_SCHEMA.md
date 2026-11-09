# Yamashita ERP - Cloud Firestore Database Schema Architecture

This document defines the complete real-time database schema for Yamashita ERP on Cloud Firestore.
All data is stored with document IDs and timestamps (`createdAt`, `updatedAt`), supporting real-time reactive sync across all clients via `onSnapshot`.

---

## 1. Core Identity & RBAC Collections

### `/users/{uid}`
Represents system user accounts authenticated via Firebase Authentication.
```typescript
interface UserDoc {
  id: string; // matches Firebase Auth UID
  name: string;
  email: string; // e.g. "admin@gmail.com"
  role: string; // e.g. "Super Admin" | "Admin" | "HR Manager" | "Employee"
  roleId: string; // references /roles/{roleId} (e.g. "super-admin")
  status: 'Active' | 'Inactive';
  employeeId?: string; // references /employees/{employeeId}
  profilePicture?: string;
  mustChangePassword?: boolean;
  passwordChangedAt?: string;
  lastLoginAt?: string;
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

### `/roles/{roleId}`
Defines roles and fine-grained permissions.
```typescript
interface RoleDoc {
  id: string; // e.g. "super-admin", "admin", "employee"
  name: string; // "Super Admin", "Employee"
  description: string;
  isSystem?: boolean;
  permissions: string[]; // catalog of permission strings (e.g. "system:users", "accounting:write")
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

---

## 2. Human Resources & Attendance Collections

### `/employees/{employeeId}`
Master employee profiles.
```typescript
interface EmployeeDoc {
  id: string; // auto-generated or EMP-XXXX
  employeeId: string; // human-readable ID: "EMP-0001"
  firstName: string;
  lastName: string;
  middleName?: string;
  email: string;
  phone?: string;
  department: string;
  designation: string;
  employmentType: 'Regular' | 'Probationary' | 'Contractual';
  status: 'Active' | 'Inactive' | 'On Leave' | 'Terminated';
  hireDate: string; // YYYY-MM-DD
  basicSalary: number;
  salaryType: 'Monthly' | 'Daily' | 'Hourly';
  bankDetails?: {
    bankName: string;
    accountNumber: string;
  };
  taxInfo?: {
    tin: string;
    sss: string;
    philhealth: string;
    pagibig: string;
  };
  qrCode?: string; // QR token for kiosk scanner
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

### `/dailyAttendance/{dateKey}`
Daily attendance log organized by day (`dateKey` format: `YYYY-MM-DD`).
Each document contains maps of employee attendance entries.
```typescript
interface DailyAttendanceDoc {
  id: string; // "YYYY-MM-DD"
  [employeeId: string]: {
    employeeName: string;
    clockIn: string; // ISO string
    clockOut?: string; // ISO string
    method: 'QR_SCAN' | 'BIOMETRIC' | 'MANUAL';
    status: 'Present' | 'Late' | 'Half-day' | 'Overtime';
    overtimeHours?: number;
    notes?: string;
  } | any;
}
```

### `/leaveRequests/{requestId}`
Employee leave applications.
```typescript
interface LeaveRequestDoc {
  id: string;
  employeeId: string;
  employeeName: string;
  leaveType: string; // "Vacation", "Sick", "Emergency", "Maternity"
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  daysCount: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Denied' | 'Cancelled';
  approvedBy?: string;
  approvalDate?: string;
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

---

### `/overtimeRequests/{requestId}`
Per-date overtime requests filed by employees and decided by an Admin, HR or Supervisor.
Payroll credits minutes rendered past an employee's schedule only up to the minutes
approved for that work date; without an approval the rendered hours are not overtime.
```typescript
interface OvertimeRequestDoc {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName: string;
  employeeEmail?: string;
  date: string; // YYYY-MM-DD work date the overtime belongs to
  startTime: string; // HH:mm
  endTime: string; // HH:mm, next day when earlier than startTime
  minutes: number;
  hours: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Denied';
  dateApplied: string; // YYYY-MM-DD
  approvedBy?: string;
  approvedAt?: string; // ISO timestamp
}
```

---

## 3. Financial & Accounting Collections

### `/accounts/{accountId}` (Chart of Accounts)
```typescript
interface AccountDoc {
  id: string;
  code: string; // e.g. "1010", "4110", "5010"
  name: string; // e.g. "Cash on Hand", "Accounts Payable"
  type: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
  subType?: string;
  balance: number;
  currency: 'PHP' | 'USD' | 'JPY';
  isActive: boolean;
  description?: string;
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

### `/journalEntries/{entryId}`
General ledger transactions.
```typescript
interface JournalEntryDoc {
  id: string;
  entryNumber: string; // "JE-2026-0001"
  date: string; // YYYY-MM-DD
  description: string;
  reference?: string;
  lines: Array<{
    accountId: string;
    accountCode: string;
    accountName: string;
    debit: number;
    credit: number;
  }>;
  totalDebit: number;
  totalCredit: number;
  postedBy: string;
  status: 'Draft' | 'Posted' | 'Void';
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

### `/checkVouchers/{voucherId}` & `/officialReceipts/{receiptId}`
Disbursement check vouchers and collection official receipts.
```typescript
interface CheckVoucherDoc {
  id: string;
  voucherNumber: string;
  date: string;
  payee: string;
  bankAccountId: string;
  checkNumber: string;
  amount: number;
  particulars: string;
  status: 'Pending' | 'Approved' | 'Released' | 'Cancelled';
  createdAt: string | Timestamp;
}
```

---

## 4. Sales & Invoicing Collections

### `/salesOrders/{orderId}`
```typescript
interface SalesOrderDoc {
  id: string;
  orderNumber: string; // "SO-2026-001"
  customerName: string;
  customerId?: string;
  orderDate: string; // YYYY-MM-DD
  deliveryDate?: string;
  status: 'Pending' | 'In Progress' | 'Delivered' | 'Cancelled';
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid';
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalAmount: number;
  }>;
  subtotal: number;
  vat: number;
  totalAmount: number;
  notes?: string;
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

### `/invoices/{invoiceId}`
```typescript
interface InvoiceDoc {
  id: string;
  invoiceNumber: string; // "INV-2026-001"
  salesOrderId?: string;
  customerName: string;
  issueDate: string;
  dueDate: string;
  totalAmount: number;
  vat: number;
  status: 'Draft' | 'Sent' | 'Partially Paid' | 'Paid' | 'Overdue';
  payments: Array<{
    id: string;
    date: string;
    amount: number;
    method: 'Cash' | 'Check' | 'Bank Transfer';
    reference: string;
  }>;
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

---

## 5. Procurement & Inventory Collections

### `/purchaseOrders/{orderId}` & `/purchaseRequests/{requestId}`
```typescript
interface PurchaseOrderDoc {
  id: string;
  orderNumber: string; // "PO-2026-001"
  supplierName: string;
  supplierId?: string;
  orderDate: string;
  expectedDate?: string;
  status: 'Pending' | 'Approved' | 'Received' | 'Cancelled';
  items: Array<{
    itemId: string;
    itemName: string;
    quantity: number;
    unitPrice: number;
    totalAmount: number;
  }>;
  totalAmount: number;
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}
```

### `/inventory/{itemId}` & `/stockMovements/{movementId}`
```typescript
interface InventoryItemDoc {
  id: string;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  reorderLevel: number;
  unitCost: number;
  sellingPrice: number;
  location?: string;
  unit: 'pcs' | 'kg' | 'boxes' | 'sets';
  createdAt: string | Timestamp;
  updatedAt: string | Timestamp;
}

interface StockMovementDoc {
  id: string;
  itemId: string;
  itemName: string;
  type: 'IN' | 'OUT' | 'TRANSFER' | 'ADJUSTMENT';
  quantity: number;
  previousStock: number;
  newStock: number;
  reference?: string;
  performedBy: string;
  date: string;
  createdAt: string | Timestamp;
}
```

---

## 6. Manufacturing Collections

### `/workOrders/{orderId}`, `/billOfMaterials/{bomId}`, `/qualityControl/{qcId}`
Tracks production scheduling, Bill of Materials, and QA inspections.

---

## 7. System Settings & Audit Logs

### `/settings/{docId}` & `/systemSettings/{docId}`
Company profile, operational hours, statutory rates, and system configurations.

### `/securityLogs/{logId}`
Append-only tamper-evident security audit trail for user logins, permission updates, and transactional events.
```typescript
interface SecurityLogDoc {
  id: string;
  timestamp: Timestamp | string;
  event: string;
  user: string;
  ip?: string;
  details?: any;
}
```
