'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { DataFreshnessIndicator } from '@/components/data-freshness-indicator';
import { Award, Banknote, Calculator, CheckCircle2, Landmark, Loader2, Wallet } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry } from '@/lib/journalData';
import {
  buildThirteenthMonthPaymentSplits,
  buildThirteenthMonthSplits,
  canPostThirteenthMonth,
  canSettleThirteenthMonth,
  findThirteenthMonthAccrual,
  findThirteenthMonthPayment,
  getJournalAccountDeltas,
  getMissingThirteenthMonthAccounts,
  getMissingThirteenthMonthPaymentAccounts,
  getPayrollAccountingAccounts,
  getThirteenthMonthAccruedAmount,
  getThirteenthMonthJournalId,
  getThirteenthMonthJournalNumber,
  getThirteenthMonthPaymentJournalId,
  getThirteenthMonthPaymentJournalNumber,
  roundMoney,
} from '@/lib/payroll-accounting';
import { useCollection, useCollectionsFreshness, setDocument, updateDocument, writeBatchOperation } from '@/lib/firestore';

interface Employee {
  id: string;
  name: string;
  salary?: number;
  monthlyBasicSalary?: number;
  dailyRate?: number;
  salaryType?: 'Monthly' | 'Semi-Monthly' | 'Weekly' | 'Daily';
  dateOfJoining?: string;
  dateHired?: string;
  status: 'Active' | 'Inactive' | 'On Leave';
}

interface ThirteenthMonthResult {
  employeeId: string;
  employeeName: string;
  totalBasicSalary: number;
  monthsOfService: number;
  proRatedPay: number;
}

const formatCurrency = (value: number) =>
  `₱${roundMoney(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const getMonthlySalary = (employee: Employee) => {
  if (Number(employee.monthlyBasicSalary) > 0) return Number(employee.monthlyBasicSalary);

  const salary = Number(employee.salary) || 0;
  switch (employee.salaryType) {
    case 'Semi-Monthly':
      return salary * 2;
    case 'Weekly':
      return (salary * 52) / 12;
    case 'Daily':
      return (Number(employee.dailyRate) || salary) * 26;
    default:
      return salary;
  }
};

const getMonthsOfService = (employee: Employee, year: number) => {
  const rawDate = employee.dateOfJoining || employee.dateHired;
  if (!rawDate) return 12;

  const joiningDate = new Date(rawDate);
  if (Number.isNaN(joiningDate.getTime())) return 12;

  const joiningYear = joiningDate.getFullYear();
  if (joiningYear > year) return 0;
  if (joiningYear < year) return 12;

  return Math.max(0, 12 - joiningDate.getMonth());
};

const THIRTEENTH_MONTH_DATA_COLLECTIONS = ['employees', 'accounts', 'journalEntries'];

export default function ThirteenthMonthPage() {
  const { data: employees } = useCollection<Employee>('employees');
  const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');
  const { data: journalEntries, loading: loadingJournals } = useCollection<JournalEntry>('journalEntries');
  const dataFreshness = useCollectionsFreshness(THIRTEENTH_MONTH_DATA_COLLECTIONS);
  const [calculationResult, setCalculationResult] = useState<ThirteenthMonthResult[]>([]);
  const [targetYear, setTargetYear] = useState<string>(new Date().getFullYear().toString());
  const [isPosting, setIsPosting] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const { toast } = useToast();

  const payrollAccounting = useMemo(
    () => getPayrollAccountingAccounts(accounts || []),
    [accounts]
  );

  const totalPayout = useMemo(
    () => roundMoney(calculationResult.reduce((sum, result) => sum + result.proRatedPay, 0)),
    [calculationResult]
  );

  const accrualEntry = useMemo(
    () => findThirteenthMonthAccrual(journalEntries || [], targetYear),
    [journalEntries, targetYear]
  );

  const paymentEntry = useMemo(
    () => findThirteenthMonthPayment(journalEntries || [], targetYear),
    [journalEntries, targetYear]
  );

  const accruedAmount = useMemo(
    () => getThirteenthMonthAccruedAmount(accrualEntry),
    [accrualEntry]
  );

  const accountsReady = Boolean(payrollAccounting.salariesExpense && payrollAccounting.accruedExpenses);
  const settlementAccountsReady = Boolean(payrollAccounting.accruedExpenses && payrollAccounting.cash);
  const canPost = canPostThirteenthMonth(journalEntries || [], targetYear);
  const canSettle = canSettleThirteenthMonth(journalEntries || [], targetYear);

  useEffect(() => {
    setCalculationResult([]);
  }, [targetYear]);

  const handleCalculate = () => {
    if (!employees) return;

    const year = parseInt(targetYear, 10);
    const activeEmployees = employees.filter((employee) => employee.status === 'Active');
    const results: ThirteenthMonthResult[] = activeEmployees
      .map((employee) => {
        const monthlySalary = getMonthlySalary(employee);
        const monthsOfService = getMonthsOfService(employee, year);
        const totalBasicSalary = roundMoney(monthlySalary * monthsOfService);
        const proRatedPay = roundMoney(totalBasicSalary / 12);

        return {
          employeeId: employee.id,
          employeeName: employee.name,
          totalBasicSalary,
          monthsOfService,
          proRatedPay,
        };
      })
      .filter((result) => result.proRatedPay > 0);

    setCalculationResult(results);
    toast({
      title: "Calculation Complete",
      description: `13th month pay for ${year} has been calculated for ${results.length} active employees.`,
    });
  };

  const handlePostToAccounting = async () => {
    if (isPosting || isSettling || calculationResult.length === 0) return;

    if (!canPost || accrualEntry) {
      toast({
        variant: 'destructive',
        title: 'Already Posted',
        description: `The 13th month accrual for ${targetYear} is already in the journal.`,
      });
      return;
    }

    const missingAccounts = getMissingThirteenthMonthAccounts(payrollAccounting);
    if (missingAccounts.length > 0) {
      toast({
        variant: 'destructive',
        title: 'Chart of Accounts Incomplete',
        description: `Add or restore these accounts first: ${missingAccounts.join(', ')}.`,
      });
      return;
    }

    const splits = buildThirteenthMonthSplits(payrollAccounting, totalPayout);
    const totalDebit = roundMoney(splits.reduce((sum, split) => sum + split.debit, 0));
    const totalCredit = roundMoney(splits.reduce((sum, split) => sum + split.credit, 0));

    if (splits.length !== 2 || Math.abs(totalDebit - totalCredit) > 0.009) {
      toast({
        variant: 'destructive',
        title: 'Posting Failed',
        description: 'The 13th month journal could not be balanced. Please review the linked accounts.',
      });
      return;
    }

    const journalEntryId = getThirteenthMonthJournalId(targetYear);
    const journalEntry: Omit<JournalEntry, 'id'> = {
      journalNumber: getThirteenthMonthJournalNumber(targetYear),
      date: format(new Date(), 'yyyy-MM-dd'),
      reference: journalEntryId,
      description: `13th month pay accrual for ${targetYear} (${calculationResult.length} employees)`,
      splits,
    };
    const accountDeltas = getJournalAccountDeltas(splits, accounts || []);

    setIsPosting(true);
    try {
      await writeBatchOperation(async (batch) => {
        setDocument('journalEntries', journalEntryId, journalEntry, batch);
        for (const { account, delta } of accountDeltas) {
          updateDocument(
            'accounts',
            account.id,
            { balance: roundMoney((account.balance || 0) + delta) },
            batch
          );
        }
      });

      toast({
        title: '13th Month Posted',
        description: `Debited ${payrollAccounting.salariesExpense?.code} and credited ${payrollAccounting.accruedExpenses?.code} for ${formatCurrency(totalPayout)}.`,
      });
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Unable to Post',
        description: error instanceof Error
          ? error.message
          : 'The accounting entry could not be saved. Check your accounting permissions.',
      });
    } finally {
      setIsPosting(false);
    }
  };

  const handleSettle = async () => {
    if (isPosting || isSettling || !accrualEntry || paymentEntry || !canSettle) return;

    if (accruedAmount <= 0) {
      toast({
        variant: 'destructive',
        title: 'Settlement Failed',
        description: 'The posted 13th month accrual has no amount to settle.',
      });
      return;
    }

    const missingAccounts = getMissingThirteenthMonthPaymentAccounts(payrollAccounting);
    if (missingAccounts.length > 0) {
      toast({
        variant: 'destructive',
        title: 'Chart of Accounts Incomplete',
        description: `Add or restore these accounts first: ${missingAccounts.join(', ')}.`,
      });
      return;
    }

    const splits = buildThirteenthMonthPaymentSplits(payrollAccounting, accruedAmount);
    const totalDebit = roundMoney(splits.reduce((sum, split) => sum + split.debit, 0));
    const totalCredit = roundMoney(splits.reduce((sum, split) => sum + split.credit, 0));

    if (splits.length !== 2 || Math.abs(totalDebit - totalCredit) > 0.009) {
      toast({
        variant: 'destructive',
        title: 'Settlement Failed',
        description: 'The 13th month settlement journal could not be balanced. Please review the linked accounts.',
      });
      return;
    }

    const paymentJournalEntryId = getThirteenthMonthPaymentJournalId(targetYear);
    const paymentJournalEntry: Omit<JournalEntry, 'id'> = {
      journalNumber: getThirteenthMonthPaymentJournalNumber(targetYear),
      date: format(new Date(), 'yyyy-MM-dd'),
      reference: getThirteenthMonthJournalNumber(targetYear),
      description: `13th month pay cash settlement for ${targetYear}`,
      splits,
    };
    const accountDeltas = getJournalAccountDeltas(splits, accounts || []);

    setIsSettling(true);
    try {
      await writeBatchOperation(async (batch) => {
        setDocument('journalEntries', paymentJournalEntryId, paymentJournalEntry, batch);
        for (const { account, delta } of accountDeltas) {
          updateDocument(
            'accounts',
            account.id,
            { balance: roundMoney((account.balance || 0) + delta) },
            batch
          );
        }
      });

      toast({
        title: '13th Month Paid',
        description: `Settled ${formatCurrency(accruedAmount)} from ${payrollAccounting.accruedExpenses?.code} against ${payrollAccounting.cash?.code}.`,
      });
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Unable to Settle',
        description: error instanceof Error
          ? error.message
          : 'The cash settlement could not be saved. Check your accounting permissions.',
      });
    } finally {
      setIsSettling(false);
    }
  };

  const availableYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = [];
    for (let i = currentYear; i >= currentYear - 5; i--) {
      years.push(i.toString());
    }
    return years;
  }, []);

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Award className="h-8 w-8 text-primary" />
              <div>
                <CardTitle>13th Month Pay Computation</CardTitle>
                <CardDescription>
                  Calculate the pro-rated 13th month pay for all active employees for a selected year.
                </CardDescription>
              </div>
            </div>
            <DataFreshnessIndicator sources={dataFreshness} />
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 mb-6 border rounded-lg bg-muted/20">
            <div className='flex-1'>
              <h3 className='font-semibold'>Select Calculation Year</h3>
              <p className='text-sm text-muted-foreground'>Choose the year for which you want to compute the 13th month pay.</p>
            </div>
            <Select value={targetYear} onValueChange={setTargetYear}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Select Year" />
              </SelectTrigger>
              <SelectContent>
                {availableYears.map(year => (
                  <SelectItem key={year} value={year}>{year}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={handleCalculate}>
              <Calculator className="mr-2 h-4 w-4" />
              Calculate Pay
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-6">
            <Link
              href={payrollAccounting.salariesExpense
                ? `/dashboard/accounting/ledger-summary?accountId=${payrollAccounting.salariesExpense.id}`
                : '/dashboard/accounting/chart-of-accounts'}
              className="group rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-primary/[0.035]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Wallet className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">13th Month Expense</p>
                    <p className="text-xs text-muted-foreground">Debited when posted</p>
                  </div>
                </div>
                {payrollAccounting.salariesExpense ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Badge variant="outline" className="border-amber-200 text-amber-700">Missing</Badge>
                )}
              </div>
              <p className="mt-3 truncate text-xs font-medium text-muted-foreground group-hover:text-foreground">
                {payrollAccounting.salariesExpense
                  ? `${payrollAccounting.salariesExpense.code} · ${payrollAccounting.salariesExpense.name}`
                  : 'Salaries and Wages account is not linked'}
              </p>
            </Link>

            <Link
              href={payrollAccounting.accruedExpenses
                ? `/dashboard/accounting/ledger-summary?accountId=${payrollAccounting.accruedExpenses.id}`
                : '/dashboard/accounting/chart-of-accounts'}
              className="group rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-primary/[0.035]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Landmark className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">13th Month Payable</p>
                    <p className="text-xs text-muted-foreground">Credited when posted</p>
                  </div>
                </div>
                {payrollAccounting.accruedExpenses ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Badge variant="outline" className="border-amber-200 text-amber-700">Missing</Badge>
                )}
              </div>
              <p className="mt-3 truncate text-xs font-medium text-muted-foreground group-hover:text-foreground">
                {payrollAccounting.accruedExpenses
                  ? `${payrollAccounting.accruedExpenses.code} · ${payrollAccounting.accruedExpenses.name}`
                  : 'Accrued Expenses account is not linked'}
              </p>
            </Link>

            <Link
              href={payrollAccounting.cash
                ? `/dashboard/accounting/ledger-summary?accountId=${payrollAccounting.cash.id}`
                : '/dashboard/accounting/chart-of-accounts'}
              className="group rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-primary/[0.035]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Banknote className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">Cash Settlement</p>
                    <p className="text-xs text-muted-foreground">Credited when paid</p>
                  </div>
                </div>
                {payrollAccounting.cash ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Badge variant="outline" className="border-amber-200 text-amber-700">Missing</Badge>
                )}
              </div>
              <p className="mt-3 truncate text-xs font-medium text-muted-foreground group-hover:text-foreground">
                {payrollAccounting.cash
                  ? `${payrollAccounting.cash.code} · ${payrollAccounting.cash.name}`
                  : 'Cash and Cash Equivalents account is not linked'}
              </p>
            </Link>
          </div>

          {!loadingAccounts && !accountsReady && (
            <p className="mb-4 text-xs font-medium text-amber-700">
              Link both accounts in the Chart of Accounts before posting.
            </p>
          )}

          {!loadingAccounts && accrualEntry && !settlementAccountsReady && (
            <p className="mb-4 text-xs font-medium text-amber-700">
              Link Cash and Cash Equivalents before settling the 13th month payable.
            </p>
          )}

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee Name</TableHead>
                <TableHead>Total Basic Salary ({targetYear})</TableHead>
                <TableHead>Months of Service</TableHead>
                <TableHead className="text-right">Calculated 13th Month Pay</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {calculationResult.length > 0 ? (
                calculationResult.map((result) => (
                  <TableRow key={result.employeeId}>
                    <TableCell className="font-medium">{result.employeeName}</TableCell>
                    <TableCell>{formatCurrency(result.totalBasicSalary)}</TableCell>
                    <TableCell>{result.monthsOfService}</TableCell>
                    <TableCell className="text-right font-semibold">{formatCurrency(result.proRatedPay)}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="h-24 text-center">
                    No calculation has been run yet. Click "Calculate Pay" to begin.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
            {calculationResult.length > 0 && (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={3} className="text-right font-semibold">Total 13th Month Pay</TableCell>
                  <TableCell className="text-right text-base font-bold text-primary">{formatCurrency(totalPayout)}</TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </CardContent>
        <CardFooter className="flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className='text-xs text-muted-foreground'>
              Calculation: (Total Basic Salary Earned in the Year) / 12. Allowances and overtime are excluded.
            </p>
            <p className='text-xs text-muted-foreground'>
              Posting creates one balanced accrual. Settling clears the accrued payable against cash.
            </p>
            {accrualEntry && (
              <Link
                href="/dashboard/accounting/journal-account"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {accrualEntry.journalNumber} accrual is posted
              </Link>
            )}
            {paymentEntry && (
              <Link
                href="/dashboard/accounting/journal-account"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {paymentEntry.journalNumber} is settled to cash
              </Link>
            )}
            {accrualEntry && !paymentEntry && (
              <p className="text-xs font-medium text-muted-foreground">
                Outstanding payable: {formatCurrency(accruedAmount)}
              </p>
            )}
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button
              onClick={handlePostToAccounting}
              disabled={
                calculationResult.length === 0 ||
                isPosting ||
                isSettling ||
                loadingAccounts ||
                loadingJournals ||
                !accountsReady ||
                !canPost
              }
            >
              {accrualEntry ? (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Accrual Posted
                </>
              ) : isPosting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Posting...
                </>
              ) : (
                <>
                  <Landmark className="mr-2 h-4 w-4" />
                  Post to Chart of Accounts
                </>
              )}
            </Button>
            {accrualEntry && (
              <Button
                variant={paymentEntry ? 'outline' : 'default'}
                onClick={handleSettle}
                disabled={
                  Boolean(paymentEntry) ||
                  isPosting ||
                  isSettling ||
                  loadingAccounts ||
                  loadingJournals ||
                  !settlementAccountsReady ||
                  !canSettle
                }
              >
                {paymentEntry ? (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    13th Month Paid
                  </>
                ) : isSettling ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Settling...
                  </>
                ) : (
                  <>
                    <Banknote className="mr-2 h-4 w-4" />
                    Settle to Cash
                  </>
                )}
              </Button>
            )}
          </div>
        </CardFooter>
      </Card>
      <Toaster />
    </>
  );
}
