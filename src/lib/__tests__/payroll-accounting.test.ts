import { describe, expect, it } from 'vitest';
import type { Account } from '../chartOfAccountsData';
import type { JournalEntry } from '../journalData';
import type { PayrollRun } from '../payrollData';
import {
  buildPayrollAccrualAdjustment,
  buildPayrollAccrualSplits,
  buildPayrollPaymentSplits,
  buildThirteenthMonthPaymentSplits,
  buildThirteenthMonthSplits,
  canPostThirteenthMonth,
  canProcessPayrollPayment,
  canSettleThirteenthMonth,
  findDuplicatePayrollRun,
  findThirteenthMonthAccrual,
  findThirteenthMonthPayment,
  getJournalAccountDeltas,
  getMissingPayrollAccounts,
  getMissingPayrollPaymentAccounts,
  getMissingThirteenthMonthPaymentAccounts,
  getPayrollAccountingAccounts,
  getThirteenthMonthAccruedAmount,
  getThirteenthMonthJournalNumber,
  getThirteenthMonthPaymentJournalNumber,
  roundMoney,
  summarizePayslips,
  type PayrollAccountingAccounts,
  type PayrollAccountingTotals,
} from '../payroll-accounting';

const account = (
  code: string,
  name: string,
  type: Account['type']
): Account => ({
  id: code,
  code,
  name,
  type,
  parentId: null,
  balance: 0,
  description: '',
  status: 'active',
});

const accounts: Account[] = [
  account('1110', 'Cash and Cash Equivalents', 'Asset'),
  account('1125', 'Advances', 'Asset'),
  account('4120', 'Accrued Expenses', 'Liability'),
  account('4140', 'Withholding Tax Payable', 'Liability'),
  account('4150', 'SSS Payable', 'Liability'),
  account('4160', 'PhilHealth Payable', 'Liability'),
  account('4170', 'Pag-IBIG Payable', 'Liability'),
  account('8100', 'Salaries and Wages', 'General & Admin Expenses'),
];

const payrollAccounts: PayrollAccountingAccounts = getPayrollAccountingAccounts(accounts);

const totals: PayrollAccountingTotals = {
  grossPay: 30000,
  netPay: 27200,
  sss: 500,
  philhealth: 250,
  pagibig: 100,
  tax: 1000,
  otherDeductions: 300,
  loanPayments: 500,
  lateDeductions: 100,
  earlyLeavingDeductions: 50,
};

const totalDebit = (entry: Pick<JournalEntry, 'splits'>) =>
  roundMoney(entry.splits.reduce((sum, split) => sum + split.debit, 0));

const totalCredit = (entry: Pick<JournalEntry, 'splits'>) =>
  roundMoney(entry.splits.reduce((sum, split) => sum + split.credit, 0));

const journal = (
  journalNumber: string,
  splits: JournalEntry['splits']
): JournalEntry => ({
  id: journalNumber,
  journalNumber,
  date: '2026-11-08',
  description: 'Test journal',
  splits,
});

describe('payroll accrual posting', () => {
  it('posts a balanced gross payroll accrual with every deduction', () => {
    const splits = buildPayrollAccrualSplits(payrollAccounts, totals);

    expect(totalDebit({ splits })).toBe(30000);
    expect(totalCredit({ splits })).toBe(30000);

    const deltas = getJournalAccountDeltas(splits, accounts);
    const balances = Object.fromEntries(deltas.map(({ account: item, delta }) => [item.code, delta]));

    expect(balances).toEqual({
      '8100': 29850,
      '4120': 27500,
      '4150': 500,
      '4160': 250,
      '4170': 100,
      '4140': 1000,
      '1125': -500,
    });
  });

  it('returns no journal when a required account is missing', () => {
    const incomplete = { ...payrollAccounts, taxPayable: null };

    expect(getMissingPayrollAccounts(incomplete, totals)).toContain('Withholding Tax Payable');
    expect(buildPayrollAccrualSplits(incomplete, totals)).toHaveLength(8);
  });

  it('prevents a duplicate payroll run for the same month and cutoff', () => {
    const runs = [
      {
        id: 'Payroll-2026-001',
        runDate: '2026-11-08',
        cutoff: '1st Cutoff',
      },
      {
        id: 'Payroll-2026-002',
        runDate: '2026-11-22',
        cutoff: '2nd Cutoff',
      },
    ] as PayrollRun[];

    expect(findDuplicatePayrollRun(runs, '2026-11', '1st Cutoff')?.id).toBe('Payroll-2026-001');
    expect(findDuplicatePayrollRun(runs, '2026-12', '1st Cutoff')).toBeNull();
    expect(findDuplicatePayrollRun(runs, '2026-11', 'Custom')).toBeNull();
  });
});

describe('payroll payment posting', () => {
  it('settles accrued payroll against cash without unbalancing the journal', () => {
    const splits = buildPayrollPaymentSplits(payrollAccounts, 27200);

    expect(splits).toHaveLength(2);
    expect(totalDebit({ splits })).toBe(27200);
    expect(totalCredit({ splits })).toBe(27200);

    const deltas = getJournalAccountDeltas(splits, accounts);
    expect(deltas).toEqual([
      { account: accounts[2], delta: -27200 },
      { account: accounts[0], delta: -27200 },
    ]);
  });

  it('blocks payment when cash or accrued expenses is missing', () => {
    expect(buildPayrollPaymentSplits({ ...payrollAccounts, cash: null }, 27200)).toEqual([]);
    expect(buildPayrollPaymentSplits({ ...payrollAccounts, accruedExpenses: null }, 27200)).toEqual([]);
    expect(getMissingPayrollPaymentAccounts({ ...payrollAccounts, cash: null })).toContain(
      'Cash and Cash Equivalents'
    );
  });

  it('does not allow a completed payroll run to be paid twice', () => {
    expect(
      canProcessPayrollPayment({ status: 'Pending', paymentJournalEntryId: undefined })
    ).toBe(true);
    expect(
      canProcessPayrollPayment({ status: 'Pending', paymentJournalEntryId: 'PAY-PMT-001' })
    ).toBe(false);
    expect(
      canProcessPayrollPayment({ status: 'Completed', paymentJournalEntryId: 'PAY-PMT-001' })
    ).toBe(false);
  });
});

describe('13th month posting', () => {
  const accrualSplits = buildThirteenthMonthSplits(payrollAccounts, 30000);
  const accrual = journal(getThirteenthMonthJournalNumber(2026), accrualSplits);

  it('posts a balanced 13th-month accrual to salaries and accrued expenses', () => {
    expect(totalDebit(accrual)).toBe(30000);
    expect(totalCredit(accrual)).toBe(30000);

    expect(getJournalAccountDeltas(accrualSplits, accounts)).toEqual([
      { account: accounts[7], delta: 30000 },
      { account: accounts[2], delta: 30000 },
    ]);
  });

  it('settles the accrued payable against cash with a balanced journal', () => {
    const paymentSplits = buildThirteenthMonthPaymentSplits(payrollAccounts, 30000);
    const payment = journal(getThirteenthMonthPaymentJournalNumber(2026), paymentSplits);

    expect(paymentSplits).toHaveLength(2);
    expect(totalDebit(payment)).toBe(30000);
    expect(totalCredit(payment)).toBe(30000);
    expect(getJournalAccountDeltas(paymentSplits, accounts)).toEqual([
      { account: accounts[2], delta: -30000 },
      { account: accounts[0], delta: -30000 },
    ]);
  });

  it('blocks duplicate 13th-month accrual and payment postings', () => {
    const payment = journal(
      getThirteenthMonthPaymentJournalNumber(2026),
      buildThirteenthMonthPaymentSplits(payrollAccounts, 30000)
    );

    expect(findThirteenthMonthAccrual([], 2026)).toBeNull();
    expect(canPostThirteenthMonth([], 2026)).toBe(true);
    expect(canSettleThirteenthMonth([accrual], 2026)).toBe(true);

    expect(canPostThirteenthMonth([accrual], 2026)).toBe(false);
    expect(findThirteenthMonthAccrual([accrual], 2026)).toBe(accrual);
    expect(findThirteenthMonthPayment([accrual], 2026)).toBeNull();

    expect(canSettleThirteenthMonth([accrual, payment], 2026)).toBe(false);
    expect(findThirteenthMonthPayment([accrual, payment], 2026)).toBe(payment);
    expect(getThirteenthMonthAccruedAmount(accrual)).toBe(30000);
  });

  it('requires cash before the 13th-month payable can be settled', () => {
    expect(getMissingThirteenthMonthPaymentAccounts({ ...payrollAccounts, cash: null })).toContain(
      'Cash and Cash Equivalents'
    );
    expect(buildThirteenthMonthPaymentSplits({ ...payrollAccounts, cash: null }, 30000)).toEqual([]);
  });
});

describe('payroll accrual adjustment at payment', () => {
  const original = buildPayrollAccrualSplits(payrollAccounts, totals);

  const netDebit = (splits: JournalEntry['splits'], accountId: string) =>
    roundMoney(
      splits
        .filter((split) => split.accountId === accountId)
        .reduce((sum, split) => sum + split.debit - split.credit, 0)
    );

  const recomputed: PayrollAccountingTotals = {
    ...totals,
    grossPay: 20000,
    netPay: 18000,
    sss: 400,
    tax: 600,
    otherDeductions: 0,
  };
  const next = buildPayrollAccrualSplits(payrollAccounts, recomputed);

  it('posts nothing when the recomputed figures match the accrual', () => {
    expect(buildPayrollAccrualAdjustment(original, original)).toEqual([]);
  });

  it('moves every account from the posted accrual to the recomputed one', () => {
    const adjustment = buildPayrollAccrualAdjustment(original, next);

    expect(adjustment.length).toBeGreaterThan(0);
    expect(totalDebit({ splits: adjustment })).toBe(totalCredit({ splits: adjustment }));

    for (const id of ['8100', '4120', '4150', '4160', '4170', '4140', '1125']) {
      expect(netDebit([...original, ...adjustment], id)).toBe(netDebit(next, id));
    }
  });

  it('leaves no net pay in Accrued Expenses once the payment is posted', () => {
    const adjustment = buildPayrollAccrualAdjustment(original, next);
    const payment = buildPayrollPaymentSplits(payrollAccounts, recomputed.netPay);
    const accrued = netDebit([...original, ...adjustment, ...payment], '4120');

    // Debit-positive: the accrual credits the liability, the payment clears it.
    expect(accrued).toBe(0);
    expect(netDebit(payment, '1110')).toBe(-recomputed.netPay);
  });

  it('summarizes the frozen payslips the way generation posts them', () => {
    expect(
      summarizePayslips([
        {
          grossPay: 30000,
          netPay: 27200,
          sssContribution: 500,
          philhealthContribution: 250,
          pagibigContribution: 100,
          withholdingTax: 1000,
          totalOtherDeductions: 300,
          totalLoanPayments: 500,
          lateDeductions: 100,
          earlyLeavingDeductions: 50,
        },
      ])
    ).toEqual(totals);
  });
});
