import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry, JournalSplit } from '@/lib/journalData';
import type { PayrollRun } from '@/lib/payrollData';
import { SYSTEM_ACCOUNTS } from '@/lib/constants';

export interface PayrollAccountingAccounts {
  salariesExpense: Account | null;
  accruedExpenses: Account | null;
  cash: Account | null;
  sssPayable: Account | null;
  philhealthPayable: Account | null;
  pagibigPayable: Account | null;
  taxPayable: Account | null;
  advances: Account | null;
}

export interface PayrollAccountingTotals {
  grossPay: number;
  netPay: number;
  sss: number;
  philhealth: number;
  pagibig: number;
  tax: number;
  otherDeductions: number;
  loanPayments: number;
  lateDeductions: number;
  earlyLeavingDeductions: number;
}

export interface JournalAccountDelta {
  account: Account;
  delta: number;
}

export const roundMoney = (value: number) =>
  Math.round((Number(value) || 0) * 100) / 100;

export const getPayrollAccountingAccounts = (accounts: Account[] = []): PayrollAccountingAccounts => {
  const normalize = (val: string = '') =>
    val.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();

  // Helper matching functions
  const findAccount = (
    predicate: (acc: Account, normName: string, normDesc: string) => boolean
  ): Account | null => {
    for (const acc of accounts) {
      if (!acc) continue;
      const normName = normalize(acc.name || '');
      const normDesc = normalize(acc.description || '');
      if (predicate(acc, normName, normDesc)) {
        return acc;
      }
    }
    return null;
  };

  // 1. Salaries & Wages / Payroll Expense
  // Priority 1: Match by name keywords in General & Admin Expenses or 8xxx series
  let salariesExpense = findAccount((acc, normName) => {
    const isExpense = acc.type === 'General & Admin Expenses' || acc.code?.startsWith('8');
    const hasSalaryKeyword =
      normName.includes('salaries') ||
      normName.includes('salary') ||
      normName.includes('wages') ||
      normName.includes('basic pay') ||
      normName.includes('payroll expense') ||
      normName.includes('salaries and wages');
    const isNotGovContribution =
      !normName.includes('pag ibig') &&
      !normName.includes('sss') &&
      !normName.includes('philhealth') &&
      !normName.includes('tax');
    return isExpense && hasSalaryKeyword && isNotGovContribution;
  });

  // Priority 2: Any account with salary keywords (not gov contribution)
  if (!salariesExpense) {
    salariesExpense = findAccount((_, normName) => {
      const hasSalaryKeyword =
        normName.includes('salaries') ||
        normName.includes('salary') ||
        normName.includes('wages') ||
        normName.includes('basic pay') ||
        normName.includes('payroll expense');
      const isNotGovContribution =
        !normName.includes('pag ibig') &&
        !normName.includes('sss') &&
        !normName.includes('philhealth') &&
        !normName.includes('tax');
      return hasSalaryKeyword && isNotGovContribution;
    });
  }

  // Priority 3: Check SYSTEM_ACCOUNTS.SALARIES_EXPENSE (8100), but strictly avoid Pag-IBIG / SSS / PhilHealth / Tax
  if (!salariesExpense) {
    salariesExpense = findAccount((acc, normName) => {
      const isExactCode = acc.code === SYSTEM_ACCOUNTS.SALARIES_EXPENSE;
      const isNotGovContribution =
        !normName.includes('pag ibig') &&
        !normName.includes('sss') &&
        !normName.includes('philhealth') &&
        !normName.includes('tax');
      return isExactCode && isNotGovContribution;
    });
  }

  // 2. Accrued Expenses / Payroll Payable
  const accruedExpenses =
    findAccount((acc, normName) => {
      return (
        acc.code === SYSTEM_ACCOUNTS.ACCRUED_EXPENSES ||
        normName.includes('accrued expenses') ||
        normName.includes('payroll payable') ||
        normName.includes('salaries payable') ||
        normName.includes('accrued salaries') ||
        normName.includes('accrued payroll')
      );
    });

  // 3. Cash & Cash Equivalents
  const cash =
    findAccount((acc, normName) => {
      return (
        acc.code === SYSTEM_ACCOUNTS.CASH ||
        normName.includes('cash and cash equivalents') ||
        normName.includes('cash on hand') ||
        normName.includes('cash in bank') ||
        normName.includes('petty cash')
      );
    });

  // 4. SSS Payable
  const sssPayable =
    findAccount((acc, normName) => {
      return (
        acc.code === SYSTEM_ACCOUNTS.SSS_PAYABLE ||
        normName.includes('sss payable') ||
        normName.includes('sss premium') ||
        normName.includes('sss contribution') ||
        normName.includes('social security')
      );
    });

  // 5. PhilHealth Payable
  const philhealthPayable =
    findAccount((acc, normName) => {
      return (
        acc.code === SYSTEM_ACCOUNTS.PHILHEALTH_PAYABLE ||
        normName.includes('philhealth payable') ||
        normName.includes('philhealth') ||
        normName.includes('phic')
      );
    });

  // 6. Pag-IBIG Payable
  const pagibigPayable =
    findAccount((acc, normName) => {
      // Must be liability or contain payable / contribution / pagibig keywords
      const isPagibig =
        normName.includes('pag ibig') ||
        normName.includes('pagibig') ||
        normName.includes('hdmf');
      return acc.code === SYSTEM_ACCOUNTS.PAGIBIG_PAYABLE || isPagibig;
    });

  // 7. Withholding Tax Payable
  const taxPayable =
    findAccount((acc, normName) => {
      return (
        acc.code === SYSTEM_ACCOUNTS.TAX_PAYABLE ||
        normName.includes('withholding tax') ||
        normName.includes('tax payable') ||
        normName.includes('withholding tax payable') ||
        normName.includes('bir payable')
      );
    });

  // 8. Employee Advances
  const advances =
    findAccount((acc, normName) => {
      return (
        acc.code === SYSTEM_ACCOUNTS.ADVANCES ||
        normName.includes('advances to employees') ||
        normName.includes('employee advances') ||
        normName.includes('receivable from employees') ||
        normName === 'advances' ||
        normName.startsWith('advances')
      );
    });

  return {
    salariesExpense,
    accruedExpenses,
    cash,
    sssPayable,
    philhealthPayable,
    pagibigPayable,
    taxPayable,
    advances,
  };
};

/**
 * Returns a list of standard system accounts that are needed for payroll operations
 * but currently missing from the chart of accounts.
 */
export const ensureDefaultPayrollAccounts = (accounts: Account[] = []): Omit<Account, 'id'>[] => {
  const resolved = getPayrollAccountingAccounts(accounts);
  const missingDefinitions: Omit<Account, 'id'>[] = [];

  if (!resolved.salariesExpense) {
    missingDefinitions.push({
      code: SYSTEM_ACCOUNTS.SALARIES_EXPENSE,
      name: 'Salaries and Wages',
      type: 'General & Admin Expenses',
      parentId: null,
      balance: 0,
      description: 'Employee compensation and payroll expense.',
      status: 'active',
      isSystemAccount: true,
    });
  }

  if (!resolved.accruedExpenses) {
    missingDefinitions.push({
      code: SYSTEM_ACCOUNTS.ACCRUED_EXPENSES,
      name: 'Accrued Expenses',
      type: 'Liability',
      parentId: '4100',
      balance: 0,
      description: 'Expenses incurred but not yet paid (including net payroll payable).',
      status: 'active',
      isSystemAccount: true,
    });
  }

  if (!resolved.cash) {
    missingDefinitions.push({
      code: SYSTEM_ACCOUNTS.CASH,
      name: 'Cash and Cash Equivalents',
      type: 'Asset',
      parentId: '1100',
      balance: 0,
      description: 'Cash on hand and in banks.',
      status: 'active',
      isSystemAccount: true,
    });
  }

  if (!resolved.sssPayable) {
    missingDefinitions.push({
      code: SYSTEM_ACCOUNTS.SSS_PAYABLE,
      name: 'SSS Payable',
      type: 'Liability',
      parentId: '4100',
      balance: 0,
      description: 'SSS contributions due.',
      status: 'active',
      isSystemAccount: true,
    });
  }

  if (!resolved.philhealthPayable) {
    missingDefinitions.push({
      code: SYSTEM_ACCOUNTS.PHILHEALTH_PAYABLE,
      name: 'PhilHealth Payable',
      type: 'Liability',
      parentId: '4100',
      balance: 0,
      description: 'PhilHealth contributions due.',
      status: 'active',
      isSystemAccount: true,
    });
  }

  if (!resolved.pagibigPayable) {
    missingDefinitions.push({
      code: SYSTEM_ACCOUNTS.PAGIBIG_PAYABLE,
      name: 'Pag-IBIG Payable',
      type: 'Liability',
      parentId: '4100',
      balance: 0,
      description: 'Pag-IBIG contributions due.',
      status: 'active',
      isSystemAccount: true,
    });
  }

  if (!resolved.taxPayable) {
    missingDefinitions.push({
      code: SYSTEM_ACCOUNTS.TAX_PAYABLE,
      name: 'Withholding Tax Payable',
      type: 'Liability',
      parentId: '4100',
      balance: 0,
      description: 'Withholding taxes due to the government.',
      status: 'active',
      isSystemAccount: true,
    });
  }

  if (!resolved.advances) {
    missingDefinitions.push({
      code: SYSTEM_ACCOUNTS.ADVANCES,
      name: 'Advances',
      type: 'Asset',
      parentId: '1100',
      balance: 0,
      description: 'Prepayments or advances made to employees.',
      status: 'active',
      isSystemAccount: true,
    });
  }

  return missingDefinitions;
};

const debitNormalTypes = new Set<Account['type']>(['Asset', 'Cost of Sales', 'General & Admin Expenses']);

export const getJournalBalanceDelta = (account: Account, debit: number, credit: number) => {
  const normalDelta = roundMoney((Number(debit) || 0) - (Number(credit) || 0));
  return debitNormalTypes.has(account.type) ? normalDelta : roundMoney(-normalDelta);
};

export const getJournalAccountDeltas = (
  splits: JournalSplit[],
  accounts: Account[]
): JournalAccountDelta[] => {
  const accountMap = new Map(accounts.map((account) => [account.id, account]));
  const deltas = new Map<string, number>();

  for (const split of splits) {
    const account = accountMap.get(split.accountId);
    if (!account) continue;
    const delta = getJournalBalanceDelta(account, split.debit, split.credit);
    deltas.set(account.id, roundMoney((deltas.get(account.id) || 0) + delta));
  }

  return Array.from(deltas.entries())
    .map(([accountId, delta]) => ({ account: accountMap.get(accountId)!, delta }))
    .filter((entry) => Math.abs(entry.delta) > 0.004);
};

export const getMissingPayrollAccounts = (
  accounts: PayrollAccountingAccounts,
  totals: Pick<PayrollAccountingTotals, 'sss' | 'philhealth' | 'pagibig' | 'tax' | 'loanPayments'>
): string[] => {
  const required: Array<[string, Account | null]> = [
    ['Salaries and Wages', accounts.salariesExpense],
    ['Accrued Expenses', accounts.accruedExpenses],
  ];

  if (totals.sss > 0) required.push(['SSS Payable', accounts.sssPayable]);
  if (totals.philhealth > 0) required.push(['PhilHealth Payable', accounts.philhealthPayable]);
  if (totals.pagibig > 0) required.push(['Pag-IBIG Payable', accounts.pagibigPayable]);
  if (totals.tax > 0) required.push(['Withholding Tax Payable', accounts.taxPayable]);
  if (totals.loanPayments > 0) required.push(['Advances', accounts.advances]);

  return required.filter(([, account]) => !account).map(([label]) => label);
};

export const getMissingPayrollPaymentAccounts = (accounts: PayrollAccountingAccounts): string[] => {
  return [
    ['Accrued Expenses', accounts.accruedExpenses],
    ['Cash and Cash Equivalents', accounts.cash],
  ].filter(([, account]) => !account).map(([label]) => label as string);
};

export const getMissingThirteenthMonthAccounts = (accounts: PayrollAccountingAccounts): string[] => {
  return [
    ['Salaries and Wages', accounts.salariesExpense],
    ['Accrued Expenses', accounts.accruedExpenses],
  ].filter(([, account]) => !account).map(([label]) => label as string);
};

export const getMissingThirteenthMonthPaymentAccounts = (accounts: PayrollAccountingAccounts): string[] => {
  return [
    ['Accrued Expenses', accounts.accruedExpenses],
    ['Cash and Cash Equivalents', accounts.cash],
  ].filter(([, account]) => !account).map(([label]) => label as string);
};

export const getThirteenthMonthJournalNumber = (year: string | number) => `13M-${year}`;

export const getThirteenthMonthPaymentJournalNumber = (year: string | number) => `13M-PMT-${year}`;

export const getThirteenthMonthJournalId = (year: string | number) => `13TH-MONTH-${year}`;

export const getThirteenthMonthPaymentJournalId = (year: string | number) => `13TH-MONTH-${year}-PAYMENT`;

export const findThirteenthMonthAccrual = (
  entries: JournalEntry[] = [],
  year: string | number
): JournalEntry | null =>
  entries.find((entry) => entry.journalNumber === getThirteenthMonthJournalNumber(year)) || null;

export const findThirteenthMonthPayment = (
  entries: JournalEntry[] = [],
  year: string | number
): JournalEntry | null =>
  entries.find((entry) => entry.journalNumber === getThirteenthMonthPaymentJournalNumber(year)) || null;

export const canPostThirteenthMonth = (
  entries: JournalEntry[] = [],
  year: string | number
) => !findThirteenthMonthAccrual(entries, year);

export const canSettleThirteenthMonth = (
  entries: JournalEntry[] = [],
  year: string | number
) => Boolean(findThirteenthMonthAccrual(entries, year)) && !findThirteenthMonthPayment(entries, year);

export const getThirteenthMonthAccruedAmount = (entry: JournalEntry | null | undefined) => {
  if (!entry) return 0;
  return roundMoney(entry.splits.reduce((sum, split) => sum + (Number(split.debit) || 0), 0));
};

export const getPayrollRunMonthKey = (runDate: string) =>
  /^\d{4}-\d{2}/.test(runDate || '') ? runDate.slice(0, 7) : '';

export const findDuplicatePayrollRun = (
  runs: PayrollRun[] = [],
  monthKey: string,
  cutoff: PayrollRun['cutoff']
): PayrollRun | null => {
  if (!cutoff || cutoff === 'Custom') return null;
  return runs.find(
    (run) => run.cutoff === cutoff && getPayrollRunMonthKey(run.runDate) === monthKey
  ) || null;
};

export const canProcessPayrollPayment = (
  run: Pick<PayrollRun, 'status' | 'paymentJournalEntryId'>
) => run.status !== 'Completed' && !run.paymentJournalEntryId;

export const buildPayrollAccrualSplits = (
  accounts: PayrollAccountingAccounts,
  totals: PayrollAccountingTotals
): JournalSplit[] => {
  const splits: JournalSplit[] = [];
  let nextId = 1;

  const add = (account: Account | null, debit: number, credit: number, description: string) => {
    const debitAmount = roundMoney(debit);
    const creditAmount = roundMoney(credit);
    if (!account || (debitAmount <= 0 && creditAmount <= 0)) return;
    splits.push({
      id: nextId++,
      accountId: account.id,
      debit: debitAmount,
      credit: creditAmount,
      description,
    });
  };

  const grossPay = roundMoney(totals.grossPay);
  const sss = roundMoney(totals.sss);
  const philhealth = roundMoney(totals.philhealth);
  const pagibig = roundMoney(totals.pagibig);
  const tax = roundMoney(totals.tax);
  const otherDeductions = roundMoney(totals.otherDeductions);
  const loanPayments = roundMoney(totals.loanPayments);
  const netPay = roundMoney(totals.netPay);

  add(accounts.salariesExpense, grossPay, 0, 'Gross payroll expense');
  add(accounts.accruedExpenses, 0, netPay, 'Net pay payable');
  add(accounts.sssPayable, 0, sss, 'SSS employee share payable');
  add(accounts.philhealthPayable, 0, philhealth, 'PhilHealth employee share payable');
  add(accounts.pagibigPayable, 0, pagibig, 'Pag-IBIG employee share payable');
  add(accounts.taxPayable, 0, tax, 'Withholding tax payable');
  add(accounts.accruedExpenses, 0, otherDeductions, 'Other payroll deductions payable');
  add(accounts.advances, 0, loanPayments, 'Employee loan recovery');

  // Whatever the net pay does not carry — tardiness, early leaving, absences,
  // and the zero floor on net pay — is salary expense the payroll never pays,
  // so the accrual always balances against the gross.
  const salaryOffset = roundMoney(grossPay - netPay - sss - philhealth - pagibig - tax - otherDeductions - loanPayments);
  add(accounts.salariesExpense, 0, salaryOffset, 'Attendance deduction offset');

  return splits;
};

// A run is accrued when it is generated and paid later, so the figures can move
// in between. Whatever the recomputation changes has to move in the ledger too,
// or Accrued Expenses keeps a balance the payment can never clear.
export const buildPayrollAccrualAdjustment = (
  previous: JournalSplit[] = [],
  next: JournalSplit[] = []
): JournalSplit[] => {
  const net = new Map<string, number>();

  const accumulate = (splits: JournalSplit[], sign: number) => {
    for (const split of splits) {
      const amount =
        ((Number(split.debit) || 0) - (Number(split.credit) || 0)) * sign;
      net.set(split.accountId, roundMoney((net.get(split.accountId) || 0) + amount));
    }
  };

  accumulate(previous, -1);
  accumulate(next, 1);

  const splits: JournalSplit[] = [];
  let nextId = 1;

  for (const [accountId, amount] of net) {
    if (Math.abs(amount) < 0.005) continue;
    splits.push({
      id: nextId++,
      accountId,
      debit: amount > 0 ? amount : 0,
      credit: amount < 0 ? roundMoney(-amount) : 0,
      description: 'Payroll accrual adjustment',
    });
  }

  return splits;
};

// The same aggregation payroll generation posts, applied to the payslips that
// are about to be frozen, so the accrual and the payment share one snapshot.
export const summarizePayslips = (
  payslips: Array<Record<string, any>> = []
): PayrollAccountingTotals => {
  const sum = (key: string) =>
    payslips.reduce((total, slip) => total + (Number(slip?.[key]) || 0), 0);

  return {
    grossPay: roundMoney(sum('grossPay')),
    netPay: roundMoney(sum('netPay')),
    sss: roundMoney(sum('sssContribution')),
    philhealth: roundMoney(sum('philhealthContribution')),
    pagibig: roundMoney(sum('pagibigContribution')),
    tax: roundMoney(sum('withholdingTax')),
    otherDeductions: roundMoney(sum('totalOtherDeductions')),
    loanPayments: roundMoney(sum('totalLoanPayments')),
    lateDeductions: roundMoney(sum('lateDeductions')),
    earlyLeavingDeductions: roundMoney(sum('earlyLeavingDeductions')),
  };
};

export const buildPayrollPaymentSplits = (
  accounts: PayrollAccountingAccounts,
  amount: number
): JournalSplit[] => {
  const payment = roundMoney(amount);
  if (!accounts.accruedExpenses || !accounts.cash || payment <= 0) return [];

  return [
    {
      id: 1,
      accountId: accounts.accruedExpenses.id,
      debit: payment,
      credit: 0,
      description: 'Settle net payroll payable',
    },
    {
      id: 2,
      accountId: accounts.cash.id,
      debit: 0,
      credit: payment,
      description: 'Payroll cash disbursement',
    },
  ];
};

export const buildThirteenthMonthSplits = (
  accounts: PayrollAccountingAccounts,
  amount: number
): JournalSplit[] => {
  const total = roundMoney(amount);
  if (!accounts.salariesExpense || !accounts.accruedExpenses || total <= 0) return [];

  return [
    {
      id: 1,
      accountId: accounts.salariesExpense.id,
      debit: total,
      credit: 0,
      description: '13th month pay expense',
    },
    {
      id: 2,
      accountId: accounts.accruedExpenses.id,
      debit: 0,
      credit: total,
      description: '13th month pay payable',
    },
  ];
};

export const buildThirteenthMonthPaymentSplits = (
  accounts: PayrollAccountingAccounts,
  amount: number
): JournalSplit[] => {
  const payment = roundMoney(amount);
  if (!accounts.accruedExpenses || !accounts.cash || payment <= 0) return [];

  return [
    {
      id: 1,
      accountId: accounts.accruedExpenses.id,
      debit: payment,
      credit: 0,
      description: 'Settle 13th month payable',
    },
    {
      id: 2,
      accountId: accounts.cash.id,
      debit: 0,
      credit: payment,
      description: '13th month cash disbursement',
    },
  ];
};
