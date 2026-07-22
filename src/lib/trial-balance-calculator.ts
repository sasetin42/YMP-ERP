import { getDb } from '@/lib/firebase/config';
import { collection, getDocs } from 'firebase/firestore';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry } from '@/lib/journalData';
import { getNormalBalanceDirection } from '@/utils/seeding/trialBalanceSeeder';

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  accountType: Account['type'];
  normalBalance: 'debit' | 'credit';
  
  // All balance values in cents (integers)
  initialDebit: number;
  initialCredit: number;
  
  // Net balance for initial period
  initialNetDebit: number;
  initialNetCredit: number;

  // For final comparison period
  finalDebit: number;
  finalCredit: number;
  
  // Net balance for final period
  finalNetDebit: number;
  finalNetCredit: number;

  // Comparison/variance (Final Net - Initial Net, preserving direction)
  // Positive means balance increased in its normal direction, negative means decreased.
  varianceAmount: number;
  variancePercentage: number;
  
  // Flag indicating if the ending balance is abnormal (e.g. Credit balance on an Asset)
  isAbnormal: boolean;
}

export interface TrialBalanceReport {
  fiscalYearInitial: string; // e.g. "FY 2024-2025"
  fiscalYearFinal: string;   // e.g. "FY 2025-2026"
  rows: TrialBalanceRow[];
  totals: {
    initialDebitSum: number;
    initialCreditSum: number;
    initialNetDebitSum: number;
    initialNetCreditSum: number;
    finalDebitSum: number;
    finalCreditSum: number;
    finalNetDebitSum: number;
    finalNetCreditSum: number;
    varianceSum: number;
  };
}

/**
 * Checks if a date falls under a specific Fiscal Year.
 * Note: standard PH/ERP FY can run April 1 to March 31 or Jan 1 to Dec 31.
 * Let's implement standard April 1 to March 31 definition:
 * FY 2024-2025: 2024-04-01 to 2025-03-31
 * FY 2025-2026: 2025-04-01 to 2026-03-31
 */
export function isDateInFiscalYear(dateStr: string, fiscalYear: string): boolean {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return false;

  let startYear = 0;
  let endYear = 0;

  const match = fiscalYear.match(/FY\s*(\d{4})-(\d{4})/i);
  if (match) {
    startYear = parseInt(match[1], 10);
    endYear = parseInt(match[2], 10);
  } else {
    // Fallback: if single year e.g. "2024"
    const singleYear = parseInt(fiscalYear, 10);
    if (!isNaN(singleYear)) {
      startYear = singleYear;
      endYear = singleYear + 1;
    } else {
      return false;
    }
  }

  const startDate = new Date(`${startYear}-04-01T00:00:00`);
  const endDate = new Date(`${endYear}-03-31T23:59:59`);

  return date >= startDate && date <= endDate;
}

/**
 * Loads accounting data from Firestore and calculates a comparative Trial Balance report
 * between two fiscal years.
 */
export async function calculateTrialBalance(
  fiscalYearInitial: string = 'FY 2024-2025',
  fiscalYearFinal: string = 'FY 2025-2026'
): Promise<TrialBalanceReport> {
  const db = getDb();

  // 1. Fetch all accounts and journal entries
  const accountsSnapshot = await getDocs(collection(db, 'accounts'));
  const entriesSnapshot = await getDocs(collection(db, 'journalEntries'));

  const accounts: Account[] = [];
  accountsSnapshot.forEach(doc => {
    accounts.push({ id: doc.id, ...doc.data() } as Account);
  });

  const journalEntries: JournalEntry[] = [];
  entriesSnapshot.forEach(doc => {
    journalEntries.push({ id: doc.id, ...doc.data() } as JournalEntry);
  });

  // Sort accounts by code for logical financial reporting presentation
  accounts.sort((a, b) => a.code.localeCompare(b.code));

  // Initialize accumulators for each account
  const accountPeriods = new Map<string, {
    initDb: number;
    initCr: number;
    finalDb: number;
    finalCr: number;
  }>();

  accounts.forEach(acc => {
    accountPeriods.set(acc.id, { initDb: 0, initCr: 0, finalDb: 0, finalCr: 0 });
  });

  // Aggregate debits and credits from journal splits
  journalEntries.forEach(entry => {
    const isInitial = isDateInFiscalYear(entry.date, fiscalYearInitial);
    const isFinal = isDateInFiscalYear(entry.date, fiscalYearFinal);

    if (!isInitial && !isFinal) return; // Skip if outside comparison window

    entry.splits.forEach(split => {
      if (!split.accountId) return;
      const accum = accountPeriods.get(split.accountId);
      if (!accum) return; // Unknown account reference

      if (isInitial) {
        accum.initDb += Math.round(split.debit || 0);
        accum.initCr += Math.round(split.credit || 0);
      }
      if (isFinal) {
        accum.finalDb += Math.round(split.debit || 0);
        accum.finalCr += Math.round(split.credit || 0);
      }
      accountPeriods.set(split.accountId, accum);
    });
  });

  // Build the individual report rows
  const rows: TrialBalanceRow[] = [];
  
  let initialDebitSum = 0;
  let initialCreditSum = 0;
  let initialNetDebitSum = 0;
  let initialNetCreditSum = 0;
  
  let finalDebitSum = 0;
  let finalCreditSum = 0;
  let finalNetDebitSum = 0;
  let finalNetCreditSum = 0;
  
  let varianceSum = 0;

  accounts.forEach(acc => {
    const accum = accountPeriods.get(acc.id) || { initDb: 0, initCr: 0, finalDb: 0, finalCr: 0 };
    const normalDir = getNormalBalanceDirection(acc.type);

    // Calculate Initial Net Balance
    let initialNetDebit = 0;
    let initialNetCredit = 0;
    const initialRawNet = accum.initDb - accum.initCr; // Positive = Debit Net, Negative = Credit Net
    
    if (initialRawNet > 0) {
      initialNetDebit = initialRawNet;
    } else if (initialRawNet < 0) {
      initialNetCredit = Math.abs(initialRawNet);
    }

    // Calculate Final Net Balance
    let finalNetDebit = 0;
    let finalNetCredit = 0;
    const finalRawNet = accum.finalDb - accum.finalCr;
    
    if (finalRawNet > 0) {
      finalNetDebit = finalRawNet;
    } else if (finalRawNet < 0) {
      finalNetCredit = Math.abs(finalRawNet);
    }

    // Determine if final balance direction is abnormal
    // Assets, Cost of Sales, and Expenses are normally debits, abnormal if they have a net credit balance.
    // Liabilities, Capital, and Revenue are normally credits, abnormal if they have a net debit balance.
    let isAbnormal = false;
    if (normalDir === 'debit') {
      isAbnormal = finalNetCredit > 0;
    } else {
      isAbnormal = finalNetDebit > 0;
    }

    // Calculate normal-balance based variance: final normal balance - initial normal balance
    let initialNormalVal = 0;
    let finalNormalVal = 0;
    
    if (normalDir === 'debit') {
      initialNormalVal = accum.initDb - accum.initCr;
      finalNormalVal = accum.finalDb - accum.finalCr;
    } else {
      initialNormalVal = accum.initCr - accum.initDb;
      finalNormalVal = accum.finalCr - accum.finalDb;
    }

    const varianceAmount = finalNormalVal - initialNormalVal;
    
    // Variance percentage
    let variancePercentage = 0;
    if (initialNormalVal !== 0) {
      variancePercentage = (varianceAmount / Math.abs(initialNormalVal)) * 100;
    } else if (varianceAmount !== 0) {
      variancePercentage = 100; // 0 to non-zero is represented as a 100% change
    }

    rows.push({
      accountCode: acc.code,
      accountName: acc.name,
      accountType: acc.type,
      normalBalance: normalDir,
      initialDebit: accum.initDb,
      initialCredit: accum.initCr,
      initialNetDebit,
      initialNetCredit,
      finalDebit: accum.finalDb,
      finalCredit: accum.finalCr,
      finalNetDebit,
      finalNetCredit,
      varianceAmount,
      variancePercentage: parseFloat(variancePercentage.toFixed(2)),
      isAbnormal
    });

    // Sum totals
    initialDebitSum += accum.initDb;
    initialCreditSum += accum.initCr;
    initialNetDebitSum += initialNetDebit;
    initialNetCreditSum += initialNetCredit;

    finalDebitSum += accum.finalDb;
    finalCreditSum += accum.finalCr;
    finalNetDebitSum += finalNetDebit;
    finalNetCreditSum += finalNetCredit;
    
    varianceSum += varianceAmount;
  });

  return {
    fiscalYearInitial,
    fiscalYearFinal,
    rows,
    totals: {
      initialDebitSum,
      initialCreditSum,
      initialNetDebitSum,
      initialNetCreditSum,
      finalDebitSum,
      finalCreditSum,
      finalNetDebitSum,
      finalNetCreditSum,
      varianceSum
    }
  };
}
