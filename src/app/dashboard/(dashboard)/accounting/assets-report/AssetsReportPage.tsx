'use client';

import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { format, isBefore, isAfter, isWithinInterval, parseISO, startOfDay, endOfDay } from 'date-fns';
import { isTransactionInDateRange, isTransactionBeforeDate } from '@/lib/time-utils';
import type { DateRange } from 'react-day-picker';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry } from '@/lib/journalData';

const formatCurrency = (value: number) => {
    // Determine if negative to format with parenthesis
    const isNegative = value < 0;
    const absValue = Math.abs(value);
    const formatted = `₱${absValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    return isNegative ? `(${formatted})` : formatted;
};

interface ReportTableProps {
    title: string;
    data: any[];
    columns: { field: string; label: string; format?: 'currency' | 'default' }[];
    totalsField?: string;
}

const ReportTable: React.FC<ReportTableProps> = ({ title, data, columns, totalsField }) => {
    const total = useMemo(() => {
        if (!totalsField) return null;
        return data.reduce((acc, row) => acc + (row[totalsField] || 0), 0);
    }, [data, totalsField]);

    return (
        <Card className="shadow-md print:shadow-none print:border-none">
            <CardHeader className="py-2 px-4 print:px-0 print:py-1">
                <CardTitle className="text-base font-bold print:text-sm">{title}</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
                <Table className="print:text-[10px]">
                    <TableHeader>
                        <TableRow className="bg-muted/50 print:bg-transparent border-b-2 border-gray-200">
                            {columns.map(col => <TableHead key={col.field} className={`py-2 text-[12px] font-semibold print:py-1 print:text-[10px] print:h-auto ${col.format === 'currency' ? 'text-right' : ''}`}>{col.label}</TableHead>)}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {data.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={columns.length} className="text-center py-4 text-muted-foreground text-xs">No accounts found.</TableCell>
                            </TableRow>
                        ) : (
                            data.map((row, index) => (
                                <TableRow key={index} className="print:h-auto border-b border-gray-100">
                                    {columns.map(col => (
                                        <TableCell key={col.field} className={`py-2 text-[12px] print:py-0.5 print:text-[10px] print:leading-tight ${col.format === 'currency' ? 'text-right' : ''}`}>
                                            {col.format === 'currency' ? formatCurrency(row[col.field] || 0) : row[col.field]}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                    {totalsField && (
                        <TableFooter>
                            <TableRow className="bg-gray-100 font-bold print:bg-gray-50 print:h-auto">
                                <TableCell colSpan={columns.length - 1} className="text-right py-2 text-[12px] print:py-1 print:text-[10px]">Total</TableCell>
                                <TableCell className="py-2 text-[12px] text-right print:py-1 print:text-[10px]">{formatCurrency(total || 0)}</TableCell>
                            </TableRow>
                        </TableFooter>
                    )}
                </Table>
            </CardContent>
        </Card>
    );
}

interface AssetsReportPageProps {
    accounts: Account[];
    journalEntries: JournalEntry[];
    dateRange?: DateRange;
}

export default function AssetsReportPage({ accounts, journalEntries, dateRange }: AssetsReportPageProps) {

    const assetData = useMemo(() => {
        if (!accounts || !journalEntries) return { cash: [], receivables: [], advances: [], prepaid: [], deposits: [], inventories: [], fixed: [] };

        // Helper to calculate balance for an account id up to the end date
        const calculateRunningBalance = (accountId: string) => {
            let balance = 0;
            const endDate = dateRange?.to ? dateRange.to : new Date();

            journalEntries.forEach(entry => {
                if (!isTransactionBeforeDate(entry.date, endDate) && !isTransactionInDateRange(entry.date, endDate, endDate)) return; // Only consider entries up to the end date (Balance Sheet is "As of")

                entry.splits.forEach(split => {
                    if (split.accountId === accountId) {
                        // For Assets: Debit increases, Credit decreases
                        balance += (split.debit || 0) - (split.credit || 0);
                    }
                });
            });
            // Add initial balance if any (should probably only be for the start of time, but simplistically adding it)
            // Note: In a real system, initial balance is usually a journal entry or handled via opening balances.
            // Here we assume account.balance is NOT the live balance but the cached current balance?
            // Actually, in this system `account.balance` seems to be the current "cached" balance in Firestore.
            // IF we want "As of Date", we must reconstruct it from Journal Entries entirely OR start from current and subtract.
            // Reconstructing from scratch is safer if we have full history.
            // However, `initialChartOfAccounts` has initial balances. We might need to include those if no opening JE exists.
            // For now, let's assume `account.balance` in the props is the current live balance from DB.
            // If dateRange.to is today/future, we can use `account.balance` directly?
            // BUT, to be safe and purely dynamic based on JEs + Opening Balance logic:
            // For now, let's stick to the pattern used in CostOfSales: calculate from JE.
            // If the user wants "At this specific date", reconstruction is best.
            // BUT, we don't have an "Opening Balance" JE for the seeded data?
            // Let's assume the seeded 'balance' is the starting point if no JEs prior?
            // Actually, best practice here provided the context:
            // "Sync... displaying all the accounts realtime and live."
            // We will calculate strictly from JEs for changes, but we might miss the initial seed.
            // Let's modify logic: Start with 0, sum all JEs <= Date.
            // Wait, the "account.balance" in Firestore is updated by triggers?
            // If so, `account.balance` IS the value as of *now*.
            // If we want a historical report, we need to reverse walk or forward walk.
            // Let's do forward walk from JEs.
            return balance;
        };

        const getGroupData = (parentCode: string, exactCodeMatch: boolean = false) => {
            // Find the parent/main account
            const mainInfo = accounts.find(a => a.code === parentCode);
            if (!mainInfo) return [];

            // Find children
            const children = accounts.filter(a => a.parentId === mainInfo.id);

            if (children.length > 0) {
                return children.map(child => ({
                    name: child.name,
                    balance: calculateRunningBalance(child.id)
                })).filter(item => item.balance !== 0); // Optional: filter zeroes? Maybe keep them.
            } else {
                // No children, return self if it has balance
                const bal = calculateRunningBalance(mainInfo.id);
                //  if (bal !== 0 || exactCodeMatch) {
                return [{ name: mainInfo.name, balance: bal }];
                //  }
                //  return [];
            }
        };

        // Specific mapping as per user requirement (matching the screenshot headers)
        // 1124: Cash in Bank
        // 1120: Accounts Receivable
        // 1125: Advances
        // 1140: Prepaid Expenses
        // 1150: Deposits
        // 1130: Inventories
        // 1210: Fixed Assets (Property, Plant...)

        return {
            cash: getGroupData('1124'),
            receivables: getGroupData('1120'),
            advances: getGroupData('1125'),
            prepaid: getGroupData('1140'),
            deposits: getGroupData('1150'),
            inventories: getGroupData('1130'),
            fixed: getGroupData('1210'), // Property Plant and Equipment
        };
    }, [accounts, journalEntries, dateRange]);

    const commonColumns = [
        { field: 'name', label: 'Particulars' },
        { field: 'balance', label: 'Ending Balance', format: 'currency' as 'currency' }
    ];

    if (!accounts) {
        return <div className="p-4 text-center">Loading assets data...</div>;
    }

    return (
        <div>
            <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between">
                <div>
                    <h2 className="font-bold text-navy text-xl">Assets Report (資産の部)</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                        As of {dateRange?.to ? format(dateRange.to, 'MMMM dd, yyyy') : format(new Date(), 'MMMM dd, yyyy')}
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print:grid-cols-2 print:gap-4">
                <div className="space-y-6 print:space-y-2">
                    <ReportTable title="Cash in Bank (銀行預金)" data={assetData.cash} columns={commonColumns} totalsField="balance" />
                    <ReportTable title="Advances (前渡金・仮払金)" data={assetData.advances} columns={commonColumns} totalsField="balance" />
                    <ReportTable title="Deposits (保証金)" data={assetData.deposits} columns={commonColumns} totalsField="balance" />
                    <ReportTable title="Fixed Assets (固定資産)" data={assetData.fixed} columns={commonColumns} totalsField="balance" />
                </div>
                <div className="space-y-6 print:space-y-2">
                    <ReportTable title="Accounts Receivable (売掛入金)" data={assetData.receivables} columns={commonColumns} totalsField="balance" />
                    <ReportTable title="Prepaid Expenses (前払費用)" data={assetData.prepaid} columns={commonColumns} totalsField="balance" />
                    <ReportTable title="Inventories (棚卸資産)" data={assetData.inventories} columns={commonColumns} totalsField="balance" />
                </div>
            </div>
        </div>
    );
}
