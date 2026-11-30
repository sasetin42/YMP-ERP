'use client';

import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Download, ChevronDown, ChevronRight as ChevronRightIcon } from 'lucide-react';
import { cn, formatCurrency as utilFormatCurrency } from '@/lib/utils';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry } from '@/lib/journalData';
import { startOfMonth, endOfMonth, startOfYear, parseISO, isWithinInterval, subMonths } from 'date-fns';
import { isTransactionInDateRange } from '@/lib/time-utils';

const formatCurrency = (value: number) => {
    if (value < 0) {
        return <span className="text-red-600">({Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})</span>;
    }
    return `₱${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const calculatePeriodBalances = (accounts: Account[], journalEntries: JournalEntry[], periodStart: Date, periodEnd: Date) => {
    const balances = new Map<string, number>();
    accounts.forEach(acc => {
        let change = 0;
        journalEntries.filter(j => isTransactionInDateRange(j.date, periodStart, periodEnd)).forEach(j => {
            j.splits.forEach(s => {
                if (s.accountId === acc.id) {
                    change += (s.debit || 0) - (s.credit || 0);
                }
            })
        });
        balances.set(acc.id, change);
    });
    return balances;
};

export interface GeneralAdminExpensesReportPageProps {
    accounts: Account[];
    journalEntries: JournalEntry[];
    dateRange?: { from?: Date; to?: Date };
    displayType?: 'detailed' | 'summary' | 'comparative';
}


export default function GeneralAdminExpensesReportPage({ accounts, journalEntries, dateRange }: GeneralAdminExpensesReportPageProps) {

    // Derive dates directly from props
    const { periodStart, periodEnd, lastMonthStart, lastMonthEnd, yearStart } = useMemo(() => {
        const toDate = dateRange?.to || new Date();
        const fromDate = dateRange?.from || startOfMonth(toDate);

        // "This Month" context - strictly based on the selected range's END month usually, 
        // or just use the provided range as the "Period".
        // However, the report columns say "This Month", "Last Month".
        // To be consistent with "This Month" header, we should usually stick to Monthly views or treat the range as "This Period".
        // Let's align with the Header "This Month".

        const currentEnd = toDate;
        const currentStart = startOfMonth(currentEnd); // Force start of month for "This Month" column?
        // Or should "This Month" be the exact range selected? 
        // If the user picks Jan 1 - Jan 15, "This Month" usually means Jan 1 - Jan 31 or Jan 1 - Jan 15?
        // Let's use the explicit dateRange for the "this period" column.

        const pStart = dateRange?.from || startOfMonth(new Date());
        const pEnd = dateRange?.to || endOfMonth(new Date());

        const lStart = startOfMonth(subMonths(pEnd, 1));
        const lEnd = endOfMonth(subMonths(pEnd, 1));

        const yStart = startOfYear(pEnd);

        return { periodStart: pStart, periodEnd: pEnd, lastMonthStart: lStart, lastMonthEnd: lEnd, yearStart: yStart };
    }, [dateRange]);

    const gaAccounts = useMemo(() => {
        if (!accounts) return [];
        // Filter by Type OR Code prefix 8 (standard for G&A/Expenses often) to catch all
        return accounts.filter(acc => acc.type === 'General & Admin Expenses' || acc.code.startsWith('8'));
    }, [accounts]);

    const { periodData, lastMonthData, ytdData } = useMemo(() => {
        if (!gaAccounts || !journalEntries) return { periodData: new Map(), lastMonthData: new Map(), ytdData: new Map() };

        return {
            periodData: calculatePeriodBalances(gaAccounts, journalEntries, periodStart, periodEnd),
            lastMonthData: calculatePeriodBalances(gaAccounts, journalEntries, lastMonthStart, lastMonthEnd),
            ytdData: calculatePeriodBalances(gaAccounts, journalEntries, yearStart, periodEnd),
        }
    }, [gaAccounts, journalEntries, periodStart, periodEnd, lastMonthStart, lastMonthEnd, yearStart]);

    const reportRows = useMemo(() => {
        const rootAccounts = gaAccounts
            .filter(acc => !acc.parentId)
            .sort((a, b) => a.name.localeCompare(b.name));

        const rows: any[] = [];

        rootAccounts.forEach(rootAcc => {
            const children = gaAccounts.filter(acc => acc.parentId === rootAcc.id);
            const thisMonthRoot = periodData.get(rootAcc.id) || 0;
            const ytdRoot = ytdData.get(rootAcc.id) || 0;
            const lastMonthRoot = lastMonthData.get(rootAcc.id) || 0;

            rows.push({
                ...rootAcc,
                isParent: true,
                thisMonth: thisMonthRoot,
                ytd: ytdRoot,
                lastMonth: lastMonthRoot,
                children: children.map(child => {
                    const thisMonthChild = periodData.get(child.id) || 0;
                    const ytdChild = ytdData.get(child.id) || 0;
                    const lastMonthChild = lastMonthData.get(child.id) || 0;
                    return { ...child, thisMonth: thisMonthChild, ytd: ytdChild, lastMonth: lastMonthChild };
                }).sort((a, b) => a.name.localeCompare(b.name))
            });
        });

        return rows;

    }, [gaAccounts, periodData, ytdData, lastMonthData]);

    const totals = useMemo(() => {
        const thisMonth = Array.from(periodData.values()).reduce((s, v) => s + v, 0);
        const ytd = Array.from(ytdData.values()).reduce((s, v) => s + v, 0);
        const lastMonth = Array.from(lastMonthData.values()).reduce((s, v) => s + v, 0);
        return { thisMonth, ytd, lastMonth };
    }, [periodData, ytdData, lastMonthData]);


    return (
        <div className="space-y-6 print:space-y-2">
            <Card className="print:shadow-none print:border-none">
                <CardHeader className="py-2 print:py-0">
                    <div>
                        <CardTitle className="text-[18px] leading-[22px] print:text-sm">General & Administrative Expenses</CardTitle>
                        <CardDescription className="print:text-xs">A detailed breakdown of G&A expenses.</CardDescription>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <Table className="print:text-[9px] print:leading-none">
                        <TableHeader className="bg-white sticky top-0 shadow-sm z-10 print:static print:shadow-none">
                            <TableRow className="border-t-2 border-input print:border-border print:text-[9px] print:h-auto">
                                <TableHead className="w-1/3 py-2 text-[12px] print:py-0.5 print:h-auto print:text-[9px] print:leading-none">Account Name</TableHead>
                                <TableHead className="text-right py-2 text-[12px] print:py-0.5 print:h-auto print:text-[9px] print:leading-none">This Month</TableHead>
                                <TableHead className="text-right py-2 text-[12px] print:py-0.5 print:h-auto print:text-[9px] print:leading-none">Year to Date</TableHead>
                                <TableHead className="text-right py-2 text-[12px] print:py-0.5 print:h-auto print:text-[9px] print:leading-none">Last Month</TableHead>
                                <TableHead className="text-right py-2 text-[12px] print:py-0.5 print:h-auto print:text-[9px] print:leading-none">Difference</TableHead>
                                <TableHead className="text-right py-2 text-[12px] print:py-0.5 print:h-auto print:text-[9px] print:leading-none">Difference (%)</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {reportRows.map(row => (
                                <ReportRowGroup key={row.id} row={row} />
                            ))}
                        </TableBody>
                        <TableFooter>
                            <TableRow className="bg-muted font-bold text-base print:text-[10px] print:h-auto print:bg-muted">
                                <TableCell className="text-[12px] print:py-0.5 print:text-[10px] print:leading-tight">TOTAL</TableCell>
                                <TableCell className="text-right text-[12px] print:py-0.5 print:text-[10px] print:leading-tight">{formatCurrency(totals.thisMonth)}</TableCell>
                                <TableCell className="text-right text-[12px] print:py-0.5 print:text-[10px] print:leading-tight">{formatCurrency(totals.ytd)}</TableCell>
                                <TableCell className="text-right text-[12px] print:py-0.5 print:text-[10px] print:leading-tight">{formatCurrency(totals.lastMonth)}</TableCell>
                                <TableCell className="text-right text-[12px] print:py-0.5 print:text-[10px] print:leading-tight">{formatCurrency(totals.thisMonth - totals.lastMonth)}</TableCell>
                                <TableCell className="text-right text-[12px] print:py-0.5 print:text-[10px] print:leading-tight">
                                    {totals.lastMonth !== 0 ? `${((totals.thisMonth - totals.lastMonth) / Math.abs(totals.lastMonth) * 100).toFixed(2)}%` : 'N/A'}
                                </TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}

const ReportRowGroup = ({ row }: { row: any }) => {
    const [isOpen, setIsOpen] = useState(true);

    if (row.children.length === 0) {
        return (
            <TableRow className="print:h-auto">
                <TableCell className="py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{row.name}</TableCell>
                <TableCell className="text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{formatCurrency(row.thisMonth)}</TableCell>
                <TableCell className="text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{formatCurrency(row.ytd)}</TableCell>
                <TableCell className="text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{formatCurrency(row.lastMonth)}</TableCell>
                <TableCell className="text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{formatCurrency(row.thisMonth - row.lastMonth)}</TableCell>
                <TableCell className={cn("text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight", (row.thisMonth - row.lastMonth) < 0 ? 'text-red-600' : 'text-green-600')}>
                    {row.lastMonth !== 0 ? `${(((row.thisMonth - row.lastMonth) / Math.abs(row.lastMonth)) * 100).toFixed(2)}%` : 'N/A'}
                </TableCell>
            </TableRow>
        );
    }

    return (
        <React.Fragment>
            <TableRow className="bg-muted hover:bg-muted/80 font-semibold cursor-pointer print:bg-muted print:h-auto" onClick={() => setIsOpen(!isOpen)}>
                <TableCell colSpan={6} className="py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">
                    <div className="flex items-center gap-2">
                        {isOpen ? <ChevronDown className="h-4 w-4 print:h-3 print:w-3" /> : <ChevronRightIcon className="h-4 w-4 print:h-3 print:w-3" />}
                        {row.name}
                    </div>
                </TableCell>
            </TableRow>
            {isOpen && row.children.map((child: any) => (
                <TableRow key={child.id} className="print:h-auto">
                    <TableCell className="pl-12 py-2 text-[12px] print:pl-6 print:py-0.5 print:text-[9px] print:leading-tight">{child.name}</TableCell>
                    <TableCell className="text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{formatCurrency(child.thisMonth)}</TableCell>
                    <TableCell className="text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{formatCurrency(child.ytd)}</TableCell>
                    <TableCell className="text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{formatCurrency(child.lastMonth)}</TableCell>
                    <TableCell className="text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight">{formatCurrency(child.thisMonth - child.lastMonth)}</TableCell>
                    <TableCell className={cn("text-right py-2 text-[12px] print:py-0.5 print:text-[9px] print:leading-tight", (child.thisMonth - child.lastMonth) < 0 ? 'text-red-600' : 'text-green-600')}>
                        {child.lastMonth !== 0 ? `${(((child.thisMonth - child.lastMonth) / Math.abs(child.lastMonth)) * 100).toFixed(2)}%` : 'N/A'}
                    </TableCell>
                </TableRow>
            ))}
        </React.Fragment>
    )
}
