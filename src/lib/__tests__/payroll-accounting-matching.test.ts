import { describe, expect, it } from 'vitest';
import type { Account } from '../chartOfAccountsData';
import {
  ensureDefaultPayrollAccounts,
  getMissingPayrollAccounts,
  getPayrollAccountingAccounts,
} from '../payroll-accounting';

const makeAccount = (
  id: string,
  code: string,
  name: string,
  type: Account['type'] = 'General & Admin Expenses'
): Account => ({
  id,
  code,
  name,
  type,
  parentId: null,
  balance: 0,
  description: '',
  status: 'active',
});

describe('Intelligent Payroll Accounting Matching', () => {
  it('Case 1: matches realistic account names correctly', () => {
    const realisticAccounts: Account[] = [
      makeAccount('acc-1', '1010', 'Cash in Bank', 'Asset'),
      makeAccount('acc-2', '1050', 'Advances to Employees', 'Asset'),
      makeAccount('acc-3', '2010', 'Accrued Salaries', 'Liability'),
      makeAccount('acc-4', '2020', 'Social Security Contributions (SSS)', 'Liability'),
      makeAccount('acc-5', '2030', 'PhilHealth Premiums', 'Liability'),
      makeAccount('acc-6', '2040', 'Pag-IBIG Fund', 'Liability'),
      makeAccount('acc-7', '2050', 'Withholding Tax on Compensation', 'Liability'),
      makeAccount('acc-8', '6010', 'Salaries and Wages', 'General & Admin Expenses'),
    ];

    const matched = getPayrollAccountingAccounts(realisticAccounts);

    expect(matched.cash?.id).toBe('acc-1');
    expect(matched.advances?.id).toBe('acc-2');
    expect(matched.accruedExpenses?.id).toBe('acc-3');
    expect(matched.sssPayable?.id).toBe('acc-4');
    expect(matched.philhealthPayable?.id).toBe('acc-5');
    expect(matched.pagibigPayable?.id).toBe('acc-6');
    expect(matched.taxPayable?.id).toBe('acc-7');
    expect(matched.salariesExpense?.id).toBe('acc-8');
  });

  it('Case 2: Code 8100 named "Pag-ibig - Admin" should NOT be mapped to salariesExpense', () => {
    // A corrupted/unusual chart where 8100 was reassigned to Pag-ibig - Admin,
    // while actual salaries is on another account code.
    const trickyAccounts: Account[] = [
      makeAccount('pagibig-8100', '8100', 'Pag-ibig - Admin', 'General & Admin Expenses'),
      makeAccount('sal-8200', '8200', 'Salaries & Staff Compensation', 'General & Admin Expenses'),
      makeAccount('cash-1110', '1110', 'Cash and Cash Equivalents', 'Asset'),
      makeAccount('accrued-4120', '4120', 'Accrued Expenses', 'Liability'),
    ];

    const matched = getPayrollAccountingAccounts(trickyAccounts);

    expect(matched.salariesExpense?.id).toBe('sal-8200');
    expect(matched.salariesExpense?.name).toBe('Salaries & Staff Compensation');
    expect(matched.salariesExpense?.id).not.toBe('pagibig-8100');
    // And 8100 named Pag-ibig can still match pagibigPayable if no other exists
    expect(matched.pagibigPayable?.id).toBe('pagibig-8100');
  });

  it('Case 3: detects partial or missing accounts via getMissingPayrollAccounts', () => {
    const partialAccounts: Account[] = [
      makeAccount('sal-1', '8100', 'Salaries and Wages', 'General & Admin Expenses'),
      makeAccount('acc-1', '4120', 'Accrued Expenses', 'Liability'),
    ];

    const matched = getPayrollAccountingAccounts(partialAccounts);

    // Totals requiring SSS, PhilHealth, Pag-IBIG, Tax, and Loan advances
    const totals = {
      sss: 450,
      philhealth: 200,
      pagibig: 100,
      tax: 500,
      loanPayments: 1000,
    };

    const missing = getMissingPayrollAccounts(matched, totals);

    expect(missing).toContain('SSS Payable');
    expect(missing).toContain('PhilHealth Payable');
    expect(missing).toContain('Pag-IBIG Payable');
    expect(missing).toContain('Withholding Tax Payable');
    expect(missing).toContain('Advances');
    expect(missing).not.toContain('Salaries and Wages');
    expect(missing).not.toContain('Accrued Expenses');
  });

  it('Case 4: ensureDefaultPayrollAccounts produces required accounts when none exist', () => {
    const emptyAccounts: Account[] = [];

    const defaultAccounts = ensureDefaultPayrollAccounts(emptyAccounts);

    expect(defaultAccounts).toHaveLength(8);

    const codes = defaultAccounts.map((a) => a.code);
    expect(codes).toContain('8100'); // Salaries
    expect(codes).toContain('4120'); // Accrued Expenses
    expect(codes).toContain('1110'); // Cash
    expect(codes).toContain('4150'); // SSS
    expect(codes).toContain('4160'); // PhilHealth
    expect(codes).toContain('4170'); // Pag-IBIG
    expect(codes).toContain('4140'); // Tax
    expect(codes).toContain('1125'); // Advances

    // If existing accounts already satisfy some, ensureDefaultPayrollAccounts only returns missing ones
    const partiallyPopulated: Account[] = [
      makeAccount('cash-1', '1110', 'Cash and Cash Equivalents', 'Asset'),
      makeAccount('sal-1', '8100', 'Salaries and Wages', 'General & Admin Expenses'),
    ];

    const neededMissing = ensureDefaultPayrollAccounts(partiallyPopulated);
    expect(neededMissing).toHaveLength(6);
    expect(neededMissing.find((a) => a.code === '1110')).toBeUndefined();
    expect(neededMissing.find((a) => a.code === '8100')).toBeUndefined();
    expect(neededMissing.find((a) => a.code === '4120')).toBeDefined();
  });
});
