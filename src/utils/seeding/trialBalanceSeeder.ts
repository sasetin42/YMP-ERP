import { getDb } from '@/lib/firebase/config';
import { collection, writeBatch, doc } from 'firebase/firestore';
import { SYSTEM_ACCOUNTS } from '@/lib/constants';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry } from '@/lib/journalData';

// Reusable interface for predefined seed account definitions
export interface SeedAccountDefinition {
  code: string;
  name: string;
  type: Account['type'];
  parentId: string | null;
  description: string;
  isSystemAccount?: boolean;
}

// Chart of accounts configuration mapped to types and codes
// 1000 - Assets (Normal: Debit)
// 4000 - Liabilities (Normal: Credit)
// 5000 - Equity/Capital (Normal: Credit)
// 6000 - Revenue (Normal: Credit)
// 7000 - Cost of Sales (Normal: Debit)
// 8000 - General & Admin Expenses (Normal: Debit)
export const seedAccounts: SeedAccountDefinition[] = [
  // Assets (Debit Normal Balance)
  { code: '1100', name: 'Current Assets', type: 'Asset', parentId: null, description: 'Assets expected to be converted to cash within one year.' },
  { code: SYSTEM_ACCOUNTS.CASH, name: 'Cash and Cash Equivalents', type: 'Asset', parentId: '1100', description: 'Cash on hand and in banks.', isSystemAccount: true },
  { code: '1120', name: 'Accounts Receivable', type: 'Asset', parentId: '1100', description: 'Money owed to the company by its customers.' },
  { code: '1124', name: 'Cash in Bank', type: 'Asset', parentId: '1100', description: 'Cash held in bank accounts.' },
  { code: '1130', name: 'Inventories', type: 'Asset', parentId: '1100', description: 'Goods available for sale.' },
  { code: '1140', name: 'Prepaid Expenses', type: 'Asset', parentId: '1100', description: 'Expenses paid in advance.' },
  { code: '1200', name: 'Non-Current Assets', type: 'Asset', parentId: null, description: 'Long-term assets.' },
  { code: '1210', name: 'Property, Plant, and Equipment', type: 'Asset', parentId: '1200', description: 'Tangible long-term assets.' },
  { code: '1220', name: 'Accumulated Depreciation', type: 'Asset', parentId: '1200', description: 'Contra-asset (accumulated depreciation).' },

  // Liabilities (Credit Normal Balance)
  { code: '4100', name: 'Current Liabilities', type: 'Liability', parentId: null, description: 'Obligations due within one year.' },
  { code: '4110', name: 'Accounts Payable', type: 'Liability', parentId: '4100', description: 'Money owed by the company to its suppliers.' },
  { code: '4120', name: 'Accrued Expenses', type: 'Liability', parentId: '4100', description: 'Expenses incurred but not yet paid.' },
  { code: SYSTEM_ACCOUNTS.TAX_PAYABLE, name: 'Withholding Tax Payable', type: 'Liability', parentId: '4100', description: 'Withholding taxes due to the government.', isSystemAccount: true },
  { code: SYSTEM_ACCOUNTS.SSS_PAYABLE, name: 'SSS Payable', type: 'Liability', parentId: '4100', description: 'SSS contributions due.', isSystemAccount: true },
  { code: SYSTEM_ACCOUNTS.PHILHEALTH_PAYABLE, name: 'PhilHealth Payable', type: 'Liability', parentId: '4100', description: 'PhilHealth contributions due.', isSystemAccount: true },
  { code: SYSTEM_ACCOUNTS.PAGIBIG_PAYABLE, name: 'Pag-IBIG Payable', type: 'Liability', parentId: '4100', description: 'Pag-IBIG contributions due.', isSystemAccount: true },

  // Equity/Capital (Credit Normal Balance)
  { code: '5100', name: "Owner's Capital", type: 'Capital', parentId: null, description: 'Capital invested by the owners.' },
  { code: '5200', name: 'Retained Earnings', type: 'Capital', parentId: null, description: 'Cumulative net earnings or profits.' },

  // Revenue (Credit Normal Balance)
  { code: '6100', name: 'Export Sales', type: 'Revenue', parentId: null, description: 'Income from export sales.' },
  { code: '6200', name: 'Local Sales', type: 'Revenue', parentId: null, description: 'Income from domestic sales.' },
  { code: '6300', name: 'Other Income', type: 'Revenue', parentId: null, description: 'Miscellaneous income.' },

  // Cost of Sales (Debit Normal Balance)
  { code: '7100', name: 'Raw Materials', type: 'Cost of Sales', parentId: null, description: 'Cost of raw materials used in production.' },
  { code: '7200', name: 'Freight / Brokerage', type: 'Cost of Sales', parentId: null, description: 'Freight and brokerage costs for raw materials.' },

  // Expenses (Debit Normal Balance)
  { code: SYSTEM_ACCOUNTS.SALARIES_EXPENSE, name: 'Salaries and Wages', type: 'General & Admin Expenses', parentId: null, description: 'Employee compensation.', isSystemAccount: true },
  { code: '8200', name: 'Rent Expense', type: 'General & Admin Expenses', parentId: null, description: 'Cost of renting facilities.' },
  { code: '8300', name: 'Utilities Expense', type: 'General & Admin Expenses', parentId: null, description: 'Cost of electricity, water, etc.' },
];

/**
 * Returns normal balance type for an account type.
 * Asset, Cost of Sales, and Expenses are normally DR.
 * Liabilities, Capital, and Revenue are normally CR.
 */
export function getNormalBalanceDirection(type: Account['type']): 'debit' | 'credit' {
  if (['Asset', 'Cost of Sales', 'General & Admin Expenses'].includes(type)) {
    return 'debit';
  }
  return 'credit';
}

/**
 * Interface representing the details of the journal entry lines to be seeded.
 * Debit and credit are cent-based integers.
 */
export interface SeedJournalLine {
  accountCode: string;
  debit: number;
  credit: number;
  description: string;
}

export interface SeedJournalEntry {
  journalNumber: string;
  date: string;
  reference?: string;
  description: string;
  lines: SeedJournalLine[];
}

// Rich set of journal entries for FY 2024-2025 and FY 2025-2026.
// Values are in CENTS (Php 1.00 = 100 cents). All entries balance (sum of Debits === sum of Credits).
export const seedJournalEntries: SeedJournalEntry[] = [
  // ==========================================
  // FY 2024-2025 entries (April 2024 - March 2025)
  // ==========================================
  {
    journalNumber: 'JV-2024-001',
    date: '2024-04-01',
    reference: 'Capital Contribution',
    description: 'Initial capital investment by owner in Cash in Bank',
    lines: [
      { accountCode: '1124', debit: 500000000, credit: 0, description: 'Cash in Bank investment' }, // Php 5,000,000.00
      { accountCode: '5100', debit: 0, credit: 500000000, description: 'Owner initial contribution' },
    ]
  },
  {
    journalNumber: 'JV-2024-002',
    date: '2024-04-15',
    reference: 'Office Lease Deposit',
    description: 'Payment of office rent and advance deposit',
    lines: [
      { accountCode: '8200', debit: 12000000, credit: 0, description: 'April 2024 Office Rent' }, // Php 120,000.00
      { accountCode: '1140', debit: 24000000, credit: 0, description: '2 Months Security Deposit' }, // Php 240,000.00
      { accountCode: SYSTEM_ACCOUNTS.CASH, debit: 0, credit: 36000000, description: 'Lease payment from petty cash/cash equivalents' },
    ]
  },
  {
    journalNumber: 'JV-2024-003',
    date: '2024-05-10',
    reference: 'Inventory Purchase',
    description: 'Purchase of raw materials locally on credit',
    lines: [
      { accountCode: '7100', debit: 150000000, credit: 0, description: 'Local steel plate materials' }, // Php 1,500,000.00
      { accountCode: '4110', debit: 0, credit: 150000000, description: 'Steel Trading Corp payable' },
    ]
  },
  {
    journalNumber: 'JV-2024-004',
    date: '2024-06-20',
    reference: 'Export Sale',
    description: 'Completed export shipment shipment to US distributor',
    lines: [
      { accountCode: '1120', debit: 350000000, credit: 0, description: 'Due from US Distributor' }, // Php 3,500,000.00
      { accountCode: '6100', debit: 0, credit: 350000000, description: 'Export sales revenue' },
    ]
  },
  {
    journalNumber: 'JV-2024-005',
    date: '2024-07-25',
    reference: 'Payroll July 2024',
    description: 'July payroll disbursement and tax/gov accruals',
    lines: [
      { accountCode: SYSTEM_ACCOUNTS.SALARIES_EXPENSE, debit: 80000000, credit: 0, description: 'Gross Salaries July 2024' }, // Php 800,000.00
      { accountCode: SYSTEM_ACCOUNTS.TAX_PAYABLE, debit: 0, credit: 12000000, description: 'Withholding Tax' }, // Php 120,000.00
      { accountCode: SYSTEM_ACCOUNTS.SSS_PAYABLE, debit: 0, credit: 4000000, description: 'SSS Contributions' },
      { accountCode: SYSTEM_ACCOUNTS.PHILHEALTH_PAYABLE, debit: 0, credit: 2000000, description: 'PhilHealth Contributions' },
      { accountCode: SYSTEM_ACCOUNTS.PAGIBIG_PAYABLE, debit: 0, credit: 1500000, description: 'Pag-IBIG Contributions' },
      { accountCode: SYSTEM_ACCOUNTS.CASH, debit: 0, credit: 60500000, description: 'Net Payroll Paid' }, // Php 605,000.00
    ]
  },
  {
    journalNumber: 'JV-2024-006',
    date: '2024-09-30',
    reference: 'Asset Purchase',
    description: 'Acquisition of production machinery partially paid in bank',
    lines: [
      { accountCode: '1210', debit: 200000000, credit: 0, description: 'CNC Milling Machine' }, // Php 2,000,000.00
      { accountCode: '1124', debit: 0, credit: 100000000, description: 'Bank downpayment' }, // Php 1,000,000.00
      { accountCode: '4110', debit: 0, credit: 100000000, description: 'Equipment dealer payable' },
    ]
  },
  {
    journalNumber: 'JV-2024-007',
    date: '2024-12-15',
    reference: 'Supplier payment',
    description: 'Settlement of Steel Trading Corp liability via bank transfer',
    lines: [
      { accountCode: '4110', debit: 150000000, credit: 0, description: 'Clear payable to Steel Trading' },
      { accountCode: '1124', debit: 0, credit: 150000000, description: 'Payment via cash in bank' },
    ]
  },
  {
    journalNumber: 'JV-2025-001',
    date: '2025-02-18',
    reference: 'Local Sale',
    description: 'Local project delivery for Manila logistics hub',
    lines: [
      { accountCode: '1120', debit: 180000000, credit: 0, description: 'Manila hub accounts receivable' }, // Php 1,800,000.00
      { accountCode: '6200', debit: 0, credit: 180000000, description: 'Local sales revenue' },
    ]
  },
  {
    journalNumber: 'JV-2025-002',
    date: '2025-03-25',
    reference: 'Depreciation FY24',
    description: 'Year-end depreciation charge for CNC Machinery',
    lines: [
      { accountCode: '8300', debit: 10000000, credit: 0, description: 'Depreciation Expense' }, // Php 100,000.00
      { accountCode: '1220', debit: 0, credit: 10000000, description: 'Accumulated Depreciation charge' },
    ]
  },

  // ==========================================
  // FY 2025-2026 entries (April 2025 - March 2026)
  // ==========================================
  {
    journalNumber: 'JV-2025-003',
    date: '2025-04-10',
    reference: 'Local Service Revenue',
    description: 'Local services rendered for logistics hub maintenance',
    lines: [
      { accountCode: '1120', debit: 220000000, credit: 0, description: 'Service contracts receivable' }, // Php 2,200,000.00
      { accountCode: '6200', debit: 0, credit: 220000000, description: 'Local service revenue' },
    ]
  },
  {
    journalNumber: 'JV-2025-004',
    date: '2025-06-12',
    reference: 'Utilities Payment',
    description: 'Water and electrical utility bill payment',
    lines: [
      { accountCode: '8300', debit: 4500000, credit: 0, description: 'Meralco & Maynilad utilities' }, // Php 45,000.00
      { accountCode: SYSTEM_ACCOUNTS.CASH, debit: 0, credit: 4500000, description: 'Cash payment' },
    ]
  },
  {
    journalNumber: 'JV-2025-005',
    date: '2025-08-15',
    reference: 'Prepaid renewal',
    description: 'Annual commercial insurance policy renewal prepay',
    lines: [
      { accountCode: '1140', debit: 6000000, credit: 0, description: 'Prepaid commercial liability insurance' }, // Php 60,000.00
      { accountCode: '1124', debit: 0, credit: 6000000, description: 'Bank payment' },
    ]
  },
  {
    journalNumber: 'JV-2025-006',
    date: '2025-10-05',
    reference: 'Export Sale',
    description: 'Direct shipment of components to Japan customer',
    lines: [
      { accountCode: '1120', debit: 450000000, credit: 0, description: 'Tokyo imports receivable' }, // Php 4,500,000.00
      { accountCode: '6100', debit: 0, credit: 450000000, description: 'Export sales revenue' },
    ]
  },
  {
    journalNumber: 'JV-2025-007',
    date: '2025-11-20',
    reference: 'AR Collection',
    description: 'Collection of accounts receivable from US Distributor',
    lines: [
      { accountCode: '1124', debit: 350000000, credit: 0, description: 'Receipt of foreign wire' },
      { accountCode: '1120', debit: 0, credit: 350000000, description: 'Settlement of US distributor account' },
    ]
  },
  {
    journalNumber: 'JV-2025-008',
    date: '2025-12-15',
    reference: 'Tax Payment BIR',
    description: 'Settlement of accrued withholding tax payable for Q3',
    lines: [
      { accountCode: SYSTEM_ACCOUNTS.TAX_PAYABLE, debit: 12000000, credit: 0, description: 'BIR withholding payment' },
      { accountCode: '1124', debit: 0, credit: 12000000, description: 'Bank debit' },
    ]
  },
  {
    journalNumber: 'JV-2026-001',
    date: '2026-01-20',
    reference: 'Raw Material Imports',
    description: 'Imported specialized sensors and cables on credit',
    lines: [
      { accountCode: '7100', debit: 190000000, credit: 0, description: 'Imported parts inventory' }, // Php 1,900,000.00
      { accountCode: '4110', debit: 0, credit: 190000000, description: 'Global Parts Inc payable' },
    ]
  },
  {
    journalNumber: 'JV-2026-002',
    date: '2026-03-20',
    reference: 'Payroll March 2026',
    description: 'March 2026 payroll disbursement and government obligations',
    lines: [
      { accountCode: SYSTEM_ACCOUNTS.SALARIES_EXPENSE, debit: 95000000, credit: 0, description: 'March Salaries' }, // Php 950,000.00
      { accountCode: SYSTEM_ACCOUNTS.TAX_PAYABLE, debit: 0, credit: 14000000, description: 'BIR tax withheld' },
      { accountCode: SYSTEM_ACCOUNTS.SSS_PAYABLE, debit: 0, credit: 4500000, description: 'SSS employee share withheld' },
      { accountCode: SYSTEM_ACCOUNTS.PHILHEALTH_PAYABLE, debit: 0, credit: 2200000, description: 'PhilHealth share withheld' },
      { accountCode: SYSTEM_ACCOUNTS.PAGIBIG_PAYABLE, debit: 0, credit: 1800000, description: 'Pag-IBIG share withheld' },
      { accountCode: SYSTEM_ACCOUNTS.CASH, debit: 0, credit: 72500000, description: 'Net cash disbursed to bank' },
    ]
  },
  {
    journalNumber: 'JV-2026-003',
    date: '2026-03-31',
    reference: 'Year end adjustments',
    description: 'Depreciation charge CNC machinery FY25',
    lines: [
      { accountCode: '8300', debit: 12000000, credit: 0, description: 'Machinery Depreciation expense' }, // Php 120,000.00
      { accountCode: '1220', debit: 0, credit: 12000000, description: 'Accumulated Depreciation' },
    ]
  }
];

/**
 * Truncates 'accounts' and 'journalEntries' collections, then seeds them with brand new fresh documents,
 * computing cumulative account balances in cents.
 */
export async function seedTrialBalanceData(): Promise<{ accountsSeeded: number, entriesSeeded: number }> {
  const db = getDb();

  // 1. First, compute initial balances for all accounts based on all seeded journal entries.
  // We compute total debit and credit amounts for each account.
  const accountBalances = new Map<string, { debit: number, credit: number }>();
  
  // Initialize map for all accounts
  seedAccounts.forEach(acc => {
    accountBalances.set(acc.code, { debit: 0, credit: 0 });
  });

  // Accumulate transaction splits
  seedJournalEntries.forEach(entry => {
    entry.lines.forEach(line => {
      const balance = accountBalances.get(line.accountCode) || { debit: 0, credit: 0 };
      balance.debit += line.debit;
      balance.credit += line.credit;
      accountBalances.set(line.accountCode, balance);
    });
  });

  // 2. Perform seeds using Firestore write batches. We generate IDs based on the codes or random Firestore IDs.
  // We will map account code directly to Firestore ID to keep relations clean and consistent.
  const accountsRef = collection(db, 'accounts');
  const journalsRef = collection(db, 'journalEntries');

  // Seed Accounts
  const batch1 = writeBatch(db);
  seedAccounts.forEach(seedAcc => {
    const balInfo = accountBalances.get(seedAcc.code) || { debit: 0, credit: 0 };
    const direction = getNormalBalanceDirection(seedAcc.type);
    
    // Calculate net balance in cents based on normal direction
    let netBalance = 0;
    if (direction === 'debit') {
      netBalance = balInfo.debit - balInfo.credit;
    } else {
      netBalance = balInfo.credit - balInfo.debit;
    }

    const accountDoc: Account = {
      id: seedAcc.code, // Unique ID matches account code
      code: seedAcc.code,
      name: seedAcc.name,
      type: seedAcc.type,
      parentId: seedAcc.parentId,
      balance: netBalance, // Cent-based balance (integer)
      description: seedAcc.description,
      isSystemAccount: seedAcc.isSystemAccount || false,
      status: 'active'
    };

    const docRef = doc(accountsRef, seedAcc.code);
    batch1.set(docRef, accountDoc);
  });
  await batch1.commit();

  // Seed Journal Entries (since we have multiple entries, we write in batches)
  const batch2 = writeBatch(db);
  seedJournalEntries.forEach((seedEntry) => {
    const entryId = `je_${seedEntry.journalNumber}`;
    
    const journalDoc: JournalEntry = {
      id: entryId,
      journalNumber: seedEntry.journalNumber,
      date: seedEntry.date,
      reference: seedEntry.reference,
      description: seedEntry.description,
      splits: seedEntry.lines.map((line, idx) => ({
        id: idx + 1,
        accountId: line.accountCode, // Links to our seeded account ID
        debit: line.debit,
        credit: line.credit,
        description: line.description
      }))
    };

    const docRef = doc(journalsRef, entryId);
    batch2.set(docRef, journalDoc);
  });
  await batch2.commit();

  return {
    accountsSeeded: seedAccounts.length,
    entriesSeeded: seedJournalEntries.length
  };
}
