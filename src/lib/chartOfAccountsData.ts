
import { SYSTEM_ACCOUNTS } from "./constants";

export interface Account {
  id: string;
  code: string;
  name: string;
  type: 'Asset' | 'Liability' | 'Capital' | 'Revenue' | 'Cost of Sales' | 'General & Admin Expenses';
  parentId: string | null;
  balance: number;
  description: string;
  isSystemAccount?: boolean;
  status: 'active' | 'inactive';
}

export interface AccountType {
  id: string;
  name: 'Asset' | 'Liability' | 'Capital' | 'Revenue' | 'Cost of Sales' | 'General & Admin Expenses';
  code: string;
  isSystem: boolean;
}

// This data will now only be used for the initial seeding of an empty database.
export const initialAccountTypes: Omit<AccountType, 'id'>[] = [
  { name: 'Asset', code: '1000', isSystem: true },
  { name: 'Liability', code: '4000', isSystem: true },
  { name: 'Capital', code: '5000', isSystem: true },
  { name: 'Revenue', code: '6000', isSystem: true },
  { name: 'Cost of Sales', code: '7000', isSystem: true },
  { name: 'General & Admin Expenses', code: '8000', isSystem: true },
];

// This data will now only be used for the initial seeding of an empty database.
export const initialChartOfAccounts: Omit<Account, 'id'>[] = [
  // Assets (1000 Series)
  { code: '1100', name: 'Current Assets', type: 'Asset', parentId: null, balance: 0, description: 'Assets expected to be converted to cash within one year.', status: 'active' },
  // Original balance was 1500000
  { code: SYSTEM_ACCOUNTS.CASH, name: 'Cash and Cash Equivalents', type: 'Asset', parentId: '1100', balance: 0, description: 'Cash on hand and in banks.', status: 'active', isSystemAccount: true },
  // Original balance was 750000
  { code: '1120', name: 'Accounts Receivable', type: 'Asset', parentId: '1100', balance: 0, description: 'Money owed to the company by its customers.', status: 'active' },
  { code: '1124', name: 'Cash in Bank', type: 'Asset', parentId: '1100', balance: 0, description: 'Cash held in bank accounts.', status: 'active' },
  { code: '1125', name: 'Advances', type: 'Asset', parentId: '1100', balance: 0, description: 'Prepayments or advances made.', status: 'active' },
  // Original balance was 500000
  { code: '1130', name: 'Inventories', type: 'Asset', parentId: '1100', balance: 0, description: 'Goods available for sale.', status: 'active' },
  // Original balance was 50000
  { code: '1140', name: 'Prepaid Expenses', type: 'Asset', parentId: '1100', balance: 0, description: 'Expenses paid in advance.', status: 'active' },
  { code: '1150', name: 'Deposits', type: 'Asset', parentId: '1100', balance: 0, description: 'Security or other deposits made.', status: 'active' },
  { code: '1200', name: 'Non-Current Assets', type: 'Asset', parentId: null, balance: 0, description: 'Long-term assets not expected to be converted to cash within one year.', status: 'active' },
  // Original balance was 2000000
  { code: '1210', name: 'Property, Plant, and Equipment', type: 'Asset', parentId: '1200', balance: 0, description: 'Tangible long-term assets.', status: 'active' },
  // Original balance was -300000
  { code: '1220', name: 'Accumulated Depreciation', type: 'Asset', parentId: '1200', balance: 0, description: 'Total depreciation of assets.', status: 'active' },
  { code: '1230', name: 'Other Fixed Assets', type: 'Asset', parentId: '1200', balance: 0, description: 'Other fixed assets not classified elsewhere.', status: 'active' },

  // Liabilities (4000 Series)
  { code: '4100', name: 'Current Liabilities', type: 'Liability', parentId: null, balance: 0, description: 'Obligations due within one year.', status: 'active' },
  // Original balance was 450000
  { code: '4110', name: 'Accounts Payable', type: 'Liability', parentId: '4100', balance: 0, description: 'Money owed by the company to its suppliers.', status: 'active' },
  // Original balance was 120000
  { code: '4120', name: 'Accrued Expenses', type: 'Liability', parentId: '4100', balance: 0, description: 'Expenses incurred but not yet paid.', status: 'active' },
  // Original balance was 200000
  { code: '4130', name: 'Short-term Loans', type: 'Liability', parentId: '4100', balance: 0, description: 'Loans due within one year.', status: 'active' },
  { code: SYSTEM_ACCOUNTS.TAX_PAYABLE, name: 'Withholding Tax Payable', type: 'Liability', parentId: '4100', balance: 0, description: 'Withholding taxes due to the government.', status: 'active', isSystemAccount: true },
  { code: SYSTEM_ACCOUNTS.SSS_PAYABLE, name: 'SSS Payable', type: 'Liability', parentId: '4100', balance: 0, description: 'SSS contributions due.', status: 'active', isSystemAccount: true },
  { code: SYSTEM_ACCOUNTS.PHILHEALTH_PAYABLE, name: 'PhilHealth Payable', type: 'Liability', parentId: '4100', balance: 0, description: 'PhilHealth contributions due.', status: 'active', isSystemAccount: true },
  { code: SYSTEM_ACCOUNTS.PAGIBIG_PAYABLE, name: 'Pag-IBIG Payable', type: 'Liability', parentId: '4100', balance: 0, description: 'Pag-IBIG contributions due.', status: 'active', isSystemAccount: true },

  // Capital (Equity) (5000 Series)
  // Original balance was 3000000
  { code: '5100', name: 'Owner\'s Capital', type: 'Capital', parentId: null, balance: 0, description: 'Capital invested by the owners.', status: 'active' },
  // Original balance was 730000
  { code: '5200', name: 'Retained Earnings', type: 'Capital', parentId: null, balance: 0, description: 'Cumulative net earnings or profits.', status: 'active' },

  // Revenue (6000 Series)
  { code: '6100', name: 'Export Sales', type: 'Revenue', parentId: null, balance: 0, description: 'Income from export sales.', status: 'active' },
  { code: '6200', name: 'Local Sales', type: 'Revenue', parentId: null, balance: 0, description: 'Income from domestic sales.', status: 'active' },
  { code: '6300', name: 'Other Income', type: 'Revenue', parentId: null, balance: 0, description: 'Miscellaneous income.', status: 'active' },
  { code: '6400', name: 'Proceeds from Scrap', type: 'Revenue', parentId: null, balance: 0, description: 'Income from selling scrap materials.', status: 'active' },
  { code: '6500', name: 'Realized Foreign Exchange Gain', type: 'Revenue', parentId: null, balance: 0, description: 'Gains from foreign currency transactions.', status: 'active' },
  { code: '6600', name: 'Unrealized Foreign Exchange Gain', type: 'Revenue', parentId: null, balance: 0, description: 'Unrealized gains from foreign currency holdings.', status: 'active' },
  { code: '6700', name: 'Interest Income', type: 'Revenue', parentId: null, balance: 0, description: 'Income earned from interest.', status: 'active' },

  // Cost of Sales (7000 Series)
  { code: '7100', name: 'Raw Materials', type: 'Cost of Sales', parentId: null, balance: 0, description: 'Cost of raw materials used in production.', status: 'active' },
  { code: '7110', name: 'Raw Materials (Local)', type: 'Cost of Sales', parentId: '7100', balance: 0, description: 'Cost of locally sourced raw materials.', status: 'active' },
  { code: '7120', name: 'Raw Materials (Imported)', type: 'Cost of Sales', parentId: '7100', balance: 0, description: 'Cost of imported raw materials.', status: 'active' },
  { code: '7200', name: 'Freight / Brokerage', type: 'Cost of Sales', parentId: null, balance: 0, description: 'Freight and brokerage costs for raw materials.', status: 'active' },

  // General & Admin Expenses (8000 Series)
  { code: SYSTEM_ACCOUNTS.SALARIES_EXPENSE, name: 'Salaries and Wages', type: 'General & Admin Expenses', parentId: null, balance: 0, description: 'Employee compensation.', status: 'active', isSystemAccount: true },
  { code: '8200', name: 'Rent Expense', type: 'General & Admin Expenses', parentId: null, balance: 0, description: 'Cost of renting facilities.', status: 'active' },
  { code: '8300', name: 'Utilities Expense', type: 'General & Admin Expenses', parentId: null, balance: 0, description: 'Cost of electricity, water, etc.', status: 'active' },
  { code: '8400', name: 'Marketing Expense', type: 'General & Admin Expenses', parentId: null, balance: 0, description: 'Costs for marketing and advertising.', status: 'active' },
];
