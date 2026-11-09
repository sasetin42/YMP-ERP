

export interface User {
    id: string; // Changed to string for Firestore ID
    name: string;
    email: string;
    roleId: string; // Changed to string for Firestore ID
    status: 'active' | 'inactive';
    avatar: string; // The two-letter initials
    profilePicture: string; // URL to the image
    dob: string;
}

export interface Role {
    id: string; // Changed to string for Firestore ID
    name: string;
    permissions: string[];
}

export interface Permission {
    id: string;
    label: string;
    module: 'Dashboard' | 'HRM' | 'Payroll' | 'QR Attendance' | 'Employee Self-Service' | 'Accounting' | 'Sales' | 'Inventory' | 'Procurement' | 'Manufacturing' | 'Fixed Assets' | 'Calendar' | 'General' | 'Notifications' | 'Reports' | 'System';
}

export const allPermissions: Permission[] = [
    // ============================================================================
    // DASHBOARD
    // ============================================================================
    { id: 'dashboard:main:read', label: 'View Main Dashboard', module: 'Dashboard' },
    { id: 'dashboard:personal:read', label: 'View Personal Dashboard', module: 'Dashboard' },

    // ============================================================================
    // HRM (Human Resource Management)
    // ============================================================================
    { id: 'employees:read', label: 'View Employees', module: 'HRM' },
    { id: 'employees:write', label: 'Manage Employees', module: 'HRM' },
    { id: 'employees:create', label: 'Create New Employees', module: 'HRM' },
    { id: 'employees:delete', label: 'Delete Employees', module: 'HRM' },

    // Payroll
    { id: 'payroll:read', label: 'View Payroll', module: 'HRM' },
    { id: 'payroll:run', label: 'Run Payroll', module: 'HRM' },
    { id: 'payroll:approve', label: 'Approve Payroll', module: 'HRM' },
    { id: 'payslip:read:all', label: 'View All Payslips', module: 'HRM' },
    { id: 'payslip:read:self', label: 'View Own Payslip', module: 'HRM' },
    { id: 'payslip:download', label: 'Download Payslips', module: 'HRM' },

    // Attendance (Manual)
    { id: 'attendance:read:all', label: 'View All Attendance', module: 'HRM' },
    { id: 'attendance:manage', label: 'Manage Attendance', module: 'HRM' },
    { id: 'attendance:read:self', label: 'View Own Attendance', module: 'HRM' },
    { id: 'attendance:edit', label: 'Edit Attendance Records', module: 'HRM' },
    { id: 'attendance:export', label: 'Export Attendance Reports', module: 'HRM' },

    // Leave Management
    { id: 'leaves:read:all', label: 'View All Leave Requests', module: 'HRM' },
    { id: 'leaves:manage', label: 'Approve/Reject Leave Requests', module: 'HRM' },
    { id: 'leave:read:self', label: 'View Own Leave Status', module: 'HRM' },
    { id: 'leave:write:self', label: 'Make a Leave Request', module: 'HRM' },
    { id: 'leave:cancel:self', label: 'Cancel Own Leave Request', module: 'HRM' },

    // Overtime Management
    { id: 'overtime:read:all', label: 'View All Overtime Requests', module: 'HRM' },
    { id: 'overtime:manage', label: 'Approve/Reject Overtime Requests', module: 'HRM' },
    { id: 'overtime:read:self', label: 'View Own Overtime Requests', module: 'HRM' },
    { id: 'overtime:write:self', label: 'Request Overtime', module: 'HRM' },

    // HRM Settings
    { id: 'hrm:settings', label: 'Manage HRM Settings', module: 'HRM' },
    { id: 'hrm:salary:config', label: 'Configure Salary Settings', module: 'HRM' },
    { id: 'hrm:shifts:manage', label: 'Manage Work Shifts', module: 'HRM' },
    { id: 'hrm:holidays:manage', label: 'Manage Holidays', module: 'HRM' },

    // ============================================================================
    // QR ATTENDANCE
    // ============================================================================
    { id: 'qr:scan:clockin', label: 'Clock In via QR', module: 'QR Attendance' },
    { id: 'qr:scan:clockout', label: 'Clock Out via QR', module: 'QR Attendance' },
    { id: 'qr:view:livefeed', label: 'View Live Attendance Feed', module: 'QR Attendance' },
    { id: 'qr:view:history', label: 'View QR Attendance History', module: 'QR Attendance' },
    { id: 'qr:manage:codes', label: 'Manage QR Codes', module: 'QR Attendance' },
    { id: 'qr:export:reports', label: 'Export QR Attendance Reports', module: 'QR Attendance' },
    { id: 'qr:settings', label: 'Manage QR Attendance Settings', module: 'QR Attendance' },

    // ============================================================================
    // ACCOUNTING
    // ============================================================================
    // General Accounting
    { id: 'accounting:read', label: 'View Financials', module: 'Accounting' },
    { id: 'accounting:write', label: 'Manage Financials', module: 'Accounting' },

    // Chart of Accounts
    { id: 'accounting:coa:read', label: 'View Chart of Accounts', module: 'Accounting' },
    { id: 'accounting:coa:write', label: 'Manage Chart of Accounts', module: 'Accounting' },
    { id: 'accounting:coa:create', label: 'Create New Accounts', module: 'Accounting' },

    // Journal Entries
    { id: 'accounting:journal:read', label: 'View Journal Entries', module: 'Accounting' },
    { id: 'accounting:journal:write', label: 'Create Journal Entries', module: 'Accounting' },
    { id: 'accounting:journal:approve', label: 'Approve Journal Entries', module: 'Accounting' },

    // Financial Reports
    { id: 'accounting:reports:balancesheet', label: 'View Balance Sheet', module: 'Accounting' },
    { id: 'accounting:reports:incomestatement', label: 'View Income Statement', module: 'Accounting' },
    { id: 'accounting:reports:cashflow', label: 'View Cash Flow Statement', module: 'Accounting' },
    { id: 'accounting:reports:trialbalance', label: 'View Trial Balance', module: 'Accounting' },
    { id: 'accounting:reports:ledger', label: 'View General Ledger', module: 'Accounting' },
    { id: 'accounting:reports:export', label: 'Export Financial Reports', module: 'Accounting' },

    // Tax & Compliance
    { id: 'accounting:tax:bir', label: 'View BIR Reports', module: 'Accounting' },
    { id: 'accounting:tax:alphalist', label: 'View Alphalist', module: 'Accounting' },
    { id: 'accounting:tax:verify', label: 'Verify Tax Calculations', module: 'Accounting' },
    { id: 'tax:verify', label: 'Open Tax Verification Workspace', module: 'Accounting' },

    // ============================================================================
    // PAYROLL
    // ============================================================================
    { id: 'payroll:settings', label: 'Manage Payroll Settings', module: 'Payroll' },
    { id: 'payroll:history', label: 'View Payroll History', module: 'Payroll' },
    { id: 'payroll:13th-month', label: 'Run 13th Month Pay', module: 'Payroll' },
    { id: 'payslip:print', label: 'Print Payslips', module: 'Payroll' },

    // ============================================================================
    // EMPLOYEE SELF-SERVICE
    // ============================================================================
    { id: 'profile:read:self', label: 'View Own Profile', module: 'Employee Self-Service' },
    { id: 'profile:update:self', label: 'Update Own Contact Details', module: 'Employee Self-Service' },
    { id: 'password:change:self', label: 'Change Own Password', module: 'Employee Self-Service' },
    { id: 'payslip:read:self', label: 'View Own Payslips (Account)', module: 'Employee Self-Service' },
    { id: 'loans:read:self', label: 'View Own Loans', module: 'Employee Self-Service' },
    { id: 'documents:read:self', label: 'View Own Documents', module: 'Employee Self-Service' },

    // ============================================================================
    // NOTIFICATIONS
    // ============================================================================
    { id: 'notifications:read', label: 'Receive Notifications', module: 'Notifications' },
    { id: 'notifications:manage', label: 'Manage Notification Rules', module: 'Notifications' },

    // ============================================================================
    // REPORTS
    // ============================================================================
    { id: 'reports:read', label: 'View Cross-Module Reports', module: 'Reports' },
    { id: 'reports:export', label: 'Export Cross-Module Reports', module: 'Reports' },
    { id: 'reports:attendance', label: 'Run Attendance Reports', module: 'Reports' },

    // ============================================================================
    // SALES
    // ============================================================================
    // Sales Orders
    { id: 'sales:orders:read', label: 'View Sales Orders', module: 'Sales' },
    { id: 'sales:orders:write', label: 'Create Sales Orders', module: 'Sales' },
    { id: 'sales:orders:approve', label: 'Approve Sales Orders', module: 'Sales' },
    { id: 'sales:orders:cancel', label: 'Cancel Sales Orders', module: 'Sales' },

    // Invoicing
    { id: 'sales:invoices:read', label: 'View Invoices', module: 'Sales' },
    { id: 'sales:invoices:write', label: 'Create Invoices', module: 'Sales' },
    { id: 'sales:invoices:send', label: 'Send Invoices to Customers', module: 'Sales' },
    { id: 'sales:invoices:cancel', label: 'Cancel Invoices', module: 'Sales' },

    // Collections
    { id: 'sales:collections:read', label: 'View Collections', module: 'Sales' },
    { id: 'sales:collections:record', label: 'Record Payments', module: 'Sales' },
    { id: 'sales:collections:export', label: 'Export Collection Reports', module: 'Sales' },

    // Customers
    { id: 'sales:customers:read', label: 'View Customers', module: 'Sales' },
    { id: 'sales:customers:write', label: 'Manage Customers', module: 'Sales' },

    // Sales Reports
    { id: 'sales:reports:read', label: 'View Sales Reports', module: 'Sales' },
    { id: 'sales:reports:export', label: 'Export Sales Reports', module: 'Sales' },

    // ============================================================================
    // INVENTORY
    // ============================================================================
    { id: 'inventory:read', label: 'View Inventory', module: 'Inventory' },
    { id: 'inventory:write', label: 'Manage Inventory', module: 'Inventory' },
    { id: 'inventory:create', label: 'Create New Items', module: 'Inventory' },
    { id: 'inventory:adjust', label: 'Adjust Stock Levels', module: 'Inventory' },
    { id: 'inventory:transfer', label: 'Transfer Stock Between Warehouses', module: 'Inventory' },
    { id: 'inventory:reports', label: 'View Inventory Reports', module: 'Inventory' },
    { id: 'inventory:valuation', label: 'View Inventory Valuation', module: 'Inventory' },

    // ============================================================================
    // PROCUREMENT (Purchases)
    // ============================================================================
    // Purchase Requests
    { id: 'procurement:requests:read', label: 'View Purchase Requests', module: 'Procurement' },
    { id: 'procurement:requests:write', label: 'Create Purchase Requests', module: 'Procurement' },
    { id: 'procurement:requests:approve', label: 'Approve Purchase Requests', module: 'Procurement' },

    // Purchase Orders
    { id: 'procurement:orders:read', label: 'View Purchase Orders', module: 'Procurement' },
    { id: 'procurement:orders:write', label: 'Create Purchase Orders', module: 'Procurement' },
    { id: 'procurement:orders:approve', label: 'Approve Purchase Orders', module: 'Procurement' },
    { id: 'procurement:orders:send', label: 'Send PO to Suppliers', module: 'Procurement' },

    // Goods Receipt
    { id: 'procurement:receipts:read', label: 'View Goods Receipts', module: 'Procurement' },
    { id: 'procurement:receipts:write', label: 'Record Goods Receipt', module: 'Procurement' },

    // Suppliers
    { id: 'procurement:suppliers:read', label: 'View Suppliers', module: 'Procurement' },
    { id: 'procurement:suppliers:write', label: 'Manage Suppliers', module: 'Procurement' },

    // Procurement Reports
    { id: 'procurement:reports:read', label: 'View Procurement Reports', module: 'Procurement' },
    { id: 'procurement:reports:export', label: 'Export Procurement Reports', module: 'Procurement' },

    // ============================================================================
    // MANUFACTURING
    // ============================================================================
    // Work Orders
    { id: 'manufacturing:workorders:read', label: 'View Work Orders', module: 'Manufacturing' },
    { id: 'manufacturing:workorders:write', label: 'Create Work Orders', module: 'Manufacturing' },
    { id: 'manufacturing:workorders:start', label: 'Start Production', module: 'Manufacturing' },
    { id: 'manufacturing:workorders:complete', label: 'Complete Work Orders', module: 'Manufacturing' },

    // Bill of Materials
    { id: 'manufacturing:bom:read', label: 'View Bill of Materials', module: 'Manufacturing' },
    { id: 'manufacturing:bom:write', label: 'Manage Bill of Materials', module: 'Manufacturing' },

    // Production Reports
    { id: 'manufacturing:reports:read', label: 'View Production Reports', module: 'Manufacturing' },
    { id: 'manufacturing:reports:export', label: 'Export Production Reports', module: 'Manufacturing' },
    { id: 'manufacturing:read', label: 'View Manufacturing Module', module: 'Manufacturing' },
    { id: 'manufacturing:write', label: 'Manage Manufacturing Module', module: 'Manufacturing' },

    // ============================================================================
    // FIXED ASSETS
    // ============================================================================
    { id: 'fixed_assets:read', label: 'View Fixed Assets', module: 'Fixed Assets' },
    { id: 'fixed_assets:write', label: 'Manage Fixed Assets', module: 'Fixed Assets' },
    { id: 'fixed_assets:depreciation', label: 'Calculate Depreciation', module: 'Fixed Assets' },
    { id: 'fixed_assets:dispose', label: 'Dispose Fixed Assets', module: 'Fixed Assets' },

    // ============================================================================
    // CALENDAR
    // ============================================================================
    { id: 'calendar:read', label: 'View Company Calendar', module: 'Calendar' },
    { id: 'calendar:write', label: 'Manage Company Calendar', module: 'Calendar' },
    { id: 'calendar:events:create', label: 'Create Events', module: 'Calendar' },

    // ============================================================================
    // GENERAL
    // ============================================================================
    { id: 'announcements:read', label: 'View Announcements', module: 'General' },
    { id: 'announcements:write', label: 'Manage Announcements', module: 'General' },
    { id: 'documents:read', label: 'View Documents', module: 'General' },
    { id: 'documents:upload', label: 'Upload Documents', module: 'General' },
    { id: 'compliance:read', label: 'View Compliance', module: 'General' },

    // ============================================================================
    // SYSTEM
    // ============================================================================
    { id: 'system:settings', label: 'Manage System Settings', module: 'System' },
    { id: 'system:users', label: 'Manage Users & Roles', module: 'System' },
    { id: 'system:backup', label: 'Manage Backups', module: 'System' },
    { id: 'system:security', label: 'View Security Logs', module: 'System' },
    { id: 'system:audit', label: 'View Audit Logs', module: 'System' },
];

/** Password every newly provisioned employee account starts with. */
export const DEFAULT_EMPLOYEE_PASSWORD = '123456';

export interface PermissionModuleMeta {
    id: Permission['module'];
    label: string;
    description: string;
}

/** Human-friendly metadata for every module in the permission catalog. */
export const permissionModules: PermissionModuleMeta[] = [
    { id: 'Dashboard', label: 'Dashboards', description: 'Main operations dashboard and the personal employee workspace.' },
    { id: 'HRM', label: 'Human Resources', description: 'Employees, attendance, leave requests and HR setup.' },
    { id: 'Payroll', label: 'Payroll & Payslips', description: 'Pay runs, payroll history, 13th month pay and payslip printing.' },
    { id: 'QR Attendance', label: 'QR Attendance', description: 'Kiosk scanning, live attendance feed, QR codes and QR reports.' },
    { id: 'Employee Self-Service', label: 'Employee Self-Service', description: 'What an employee can view and change on their own account.' },
    { id: 'Accounting', label: 'Accounting', description: 'Chart of accounts, journals, financial reports and tax compliance.' },
    { id: 'Sales', label: 'Sales & CRM', description: 'Customers, sales orders, invoicing, collections and sales reports.' },
    { id: 'Inventory', label: 'Inventory', description: 'Products, categories, stock levels, movements and valuation.' },
    { id: 'Procurement', label: 'Procurement', description: 'Suppliers, purchase requests, purchase orders and goods receipts.' },
    { id: 'Manufacturing', label: 'Manufacturing', description: 'Bill of materials, work orders, production and quality control.' },
    { id: 'Fixed Assets', label: 'Fixed Assets', description: 'Asset register, depreciation, transfers and maintenance.' },
    { id: 'Calendar', label: 'Calendar', description: 'Company calendar and shared events.' },
    { id: 'General', label: 'General Workspace', description: 'Announcements, documents and compliance reports.' },
    { id: 'Notifications', label: 'Notifications', description: 'In-app notifications and notification rules.' },
    { id: 'Reports', label: 'Reports', description: 'Cross-module reporting and exports.' },
    { id: 'System', label: 'System Administration', description: 'System settings, users and roles, backups, security and audit logs.' },
];

export interface RoleTemplate {
    id: string;
    name: string;
    description: string;
    permissions: string[];
}

const selfServicePermissions = [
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
    'overtime:read:self',
    'overtime:write:self',
    'announcements:read',
    'calendar:read',
    'documents:read',
    'notifications:read',
];

/** Starter roles that can be applied from the role editor. */
export const roleTemplates: RoleTemplate[] = [
    {
        id: 'administrator',
        name: 'Administrator',
        description: 'Full access to every module, setting and self-service action.',
        permissions: allPermissions.map((permission) => permission.id),
    },
    {
        id: 'hr-manager',
        name: 'HR Manager',
        description: 'Runs HR and payroll: employee records, pay runs, attendance and leave approvals.',
        permissions: [
            'dashboard:main:read', 'employees:read', 'employees:write', 'employees:create', 'employees:delete',
            'payroll:read', 'payroll:run', 'payroll:approve', 'payroll:history', 'payroll:settings',
            'payroll:13th-month', 'payslip:read:all', 'payslip:print', 'payslip:download',
            'attendance:read:all', 'attendance:manage', 'attendance:edit', 'attendance:export',
            'leaves:read:all', 'leaves:manage', 'overtime:read:all', 'overtime:manage',
            'hrm:settings', 'hrm:salary:config', 'hrm:shifts:manage',
            'hrm:holidays:manage', 'qr:view:livefeed', 'qr:view:history', 'qr:export:reports',
            'reports:read', 'reports:export', 'reports:attendance', 'notifications:read',
            'profile:read:self', 'password:change:self', 'payslip:read:self', 'attendance:read:self',
            'leave:read:self', 'leave:write:self', 'leave:cancel:self',
            'overtime:read:self', 'overtime:write:self', 'loans:read:self',
        ],
    },
    {
        id: 'supervisor',
        name: 'Supervisor',
        description: 'Monitors their team: attendance, leave visibility and operational reports.',
        permissions: [
            'dashboard:main:read', 'employees:read', 'attendance:read:all', 'attendance:manage',
            'attendance:export', 'leaves:read:all', 'overtime:read:all', 'overtime:manage',
            'qr:scan:clockin', 'qr:scan:clockout',
            'qr:view:livefeed', 'qr:view:history', 'qr:export:reports', 'qr:settings',
            'reports:read', 'reports:attendance', 'notifications:read', 'announcements:read',
            'calendar:read', 'documents:read',
            'profile:read:self', 'password:change:self', 'payslip:read:self', 'attendance:read:self',
            'leave:read:self', 'leave:write:self', 'leave:cancel:self',
            'overtime:read:self', 'overtime:write:self', 'loans:read:self',
        ],
    },
    {
        id: 'employee',
        name: 'Employee',
        description: 'Self-service account: own profile, payslips, leave, attendance and loans.',
        permissions: selfServicePermissions,
    },
];

export interface Holiday {
    id: string;
    date: string; // YYYY-MM-DD
    name: string;
    type: 'Regular' | 'Special Non-working';
}

export interface InventoryItem {
    id: string;
    code: string;
    name: string;
    description: string;
    category: string;
    uom: string; // Unit of Measurement
    quantity: number;
    unitCost: number;
    sellingPrice: number;
    reorderLevel: number;
    expiryTracking: boolean;
    image?: string;
    partNumber?: string;
    incomeAccountId?: string;
    expenseAccountId?: string;
}

export interface Category {
    id: string;
    name: string;
}

export interface StockMovement {
    id: string;
    itemId: string;
    type: 'In' | 'Out' | 'Transfer' | 'Adjustment';
    quantity: number;
    date: string; // YYYY-MM-DD
    reference: string;
    warehouseName?: string;
    batch?: string;
    expiry?: string;
    notes?: string;
}

export const initialCategories: Category[] = [
    { id: 'cat-1', name: 'Office Supplies' },
    { id: 'cat-2', name: 'Raw Materials' },
    { id: 'cat-3', name: 'Finished Goods' },
    { id: 'cat-4', name: 'Electronics' },
];


export interface PurchaseRequest {
    id: string;
    requestDate: string;
    requestedBy: string;
    department: string;
    items: {
        name: string;
        quantity: number;
        estPrice: number;
        urgency: 'Low' | 'Medium' | 'High';
        notes?: string;
    }[];
    status: 'Pending' | 'Approved' | 'Rejected' | 'Ordered';
    expectedDate?: string;
    totalAmount: number;
}

export const initialPurchaseRequests: PurchaseRequest[] = [
    { id: 'PR-2024-001', requestDate: '2024-06-01', requestedBy: 'Alice Johnson', department: 'Engineering', items: [{ name: 'Laptop', quantity: 1, urgency: 'High', estPrice: 75000, notes: 'For new hire' }], status: 'Approved', expectedDate: '2024-06-15', totalAmount: 75000 },
    { id: 'PR-2024-002', requestDate: '2024-06-05', requestedBy: 'Bob Williams', department: 'Marketing', items: [{ name: 'Software License', quantity: 5, urgency: 'Medium', estPrice: 5000, notes: '' }], status: 'Pending', expectedDate: '2024-07-01', totalAmount: 25000 },
];

export interface PurchaseOrder {
    id: string;
    orderNumber?: string;
    vendorName: string;
    orderDate: string;
    expectedDelivery: string;
    items: {
        id: number,
        name: string;
        quantity: number,
        unitPrice: number,
        vatType: 'Vatable' | 'VAT-Exempt' | 'Zero-Rated';
    }[];
    totalAmount: number;
    status: 'Pending' | 'Received' | 'Cancelled';
    notes?: string;
    vatableSales?: number;
    vatExemptSales?: number;
    zeroRatedSales?: number;
    discountType?: 'Fixed' | 'Percentage';
    discountValue?: number;
    vat?: number;
    discountAmount?: number;
    grandTotal?: number;
}


export interface GoodsReceipt {
    id: string;
    poId: string;
    vendorName: string;
    receiptDate: string;
    itemsReceived: { name: string; quantityOrdered: number, quantityReceived: number }[];
    status: 'Partial' | 'Complete';
}

export const initialGoodsReceipts: GoodsReceipt[] = [
    { id: 'GRN-001', poId: 'PO-002', vendorName: 'Manila Office Supplies Inc.', receiptDate: '2024-06-09', itemsReceived: [{ name: 'Bond Paper Ream', quantityOrdered: 20, quantityReceived: 20 }], status: 'Complete' },
];

export const withholdingTaxTable = [
    { from: 0, to: 20833, excessOver: 0, fixed: 0, rate: 0 },
    { from: 20833, to: 33332, excessOver: 20833, fixed: 0, rate: 0.15 },
    { from: 33333, to: 66666, excessOver: 33333, fixed: 1875, rate: 0.20 },
    { from: 66667, to: 166666, excessOver: 66667, fixed: 8541.67, rate: 0.25 },
    { from: 166667, to: 666666, excessOver: 166667, fixed: 33541.67, rate: 0.30 },
    { from: 666667, to: Infinity, excessOver: 666667, fixed: 183541.67, rate: 0.35 },
];

export interface LineItem {
    id: number;
    productId?: string;
    name?: string;
    description: string;
    quantity: number;
    unitPrice: number;
    vatType: 'Vatable' | 'VAT-Exempt' | 'Zero-Rated';
}

export interface SalesOrder {
    id: string;
    orderNumber: string;
    customerName: string;
    customerPoNumber: string;
    orderDate: string; // YYYY-MM-DD
    deliveryDate: string; // YYYY-MM-DD
    totalAmount: number;
    status: 'Pending' | 'Confirmed' | 'Shipped' | 'Delivered' | 'Cancelled';
    items: LineItem[];
    notes?: string;
    customerPoDetailsUrl?: string;
}

export interface Payment {
    id: number;
    date: string; // YYYY-MM-DD
    amount: number;
    method: 'Cash' | 'Bank Transfer' | 'Check';
    reference?: string;
    proofUrl?: string;
}

export interface Invoice {
    id: string; // INV-YYYY-NNN
    soId: string; // SO-YYYY-NNN
    customerName: string;
    date: string; // YYYY-MM-DD
    dueDate: string; // YYYY-MM-DD
    totalAmount: number;
    vat: number;
    status: 'Draft' | 'Sent' | 'Paid' | 'Overdue' | 'Cancelled' | 'Down Payment' | 'Payment Incomplete';
    items: LineItem[];
    notes?: string;
    vatableSales?: number;
    vatExemptSales?: number;
    zeroRatedSales?: number;
    discountType?: 'Fixed' | 'Percentage';
    discountValue?: number;
    discountAmount?: number;
    grandTotal?: number;
    payments: Payment[];
}
