
'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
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
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Calendar as CalendarIcon, Loader2, Printer } from 'lucide-react';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry, JournalSplit } from '@/lib/journalData';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns';
import { isTransactionBeforeDate, isTransactionInDateRange } from '@/lib/time-utils';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { useCollection } from '@/lib/firestore';
import { AccountCombobox } from '@/components/shared/account-combobox';

interface LedgerRow {
    accountName: string;
    name: string; // From journal description or split description
    transactionType: string; // Heuristic based on description
    transactionDate: string;
    debit: number;
    credit: number;
    balance: number;
}


function LedgerSummaryContent() {
    const searchParams = useSearchParams();
    const accountIdFromUrl = searchParams ? searchParams.get('accountId') : null;

    const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: journalEntries, loading: loadingEntries } = useCollection<JournalEntry>('journalEntries');
    
    const [startDate, setStartDate] = useState<Date | undefined>(startOfMonth(new Date()));
    const [endDate, setEndDate] = useState<Date | undefined>(endOfMonth(new Date()));
    const [selectedAccountId, setSelectedAccountId] = useState<string>('');
    
    const [filteredLedger, setFilteredLedger] = useState<LedgerRow[]>([]);

    useEffect(() => {
        if (!loadingAccounts) {
            if (accountIdFromUrl) {
                setSelectedAccountId(accountIdFromUrl);
            } else if (accounts && accounts.length > 0) {
                const defaultAccount = accounts.find((acc: Account) => acc.name === 'Accounts Receivable') || accounts[0];
                setSelectedAccountId(defaultAccount.id);
            }
        }
    }, [accountIdFromUrl, loadingAccounts, accounts]);
    
    const determineTransactionType = (description: string): string => {
        const desc = description.toLowerCase();
        if (desc.includes('invoice') || desc.includes('sale')) return 'Invoice';
        if (desc.includes('payment')) return 'Invoice Payment';
        if (desc.includes('credit note')) return 'Credit Note';
        if (desc.includes('payroll')) return 'Payroll';
        if (desc.includes('expense')) return 'Expense';
        if (desc.includes('adjustment')) return 'Adjustment';
        return 'Journal Entry';
    };

    const extractName = (description: string, splits: JournalSplit[]): string => {
        // A more sophisticated logic could be added here to extract names from descriptions
        if(description.includes('Payroll for')) return 'Company Payroll';
        const parts = description.split(' for ');
        if (parts.length > 1) return parts[1];
        return '-';
    };

    const handleFilter = () => {
        if (!selectedAccountId || !startDate || !endDate || !accounts || !journalEntries) {
            setFilteredLedger([]);
            return;
        }

        const selectedAccount = accounts.find(acc => acc.id === selectedAccountId);
        if (!selectedAccount) return;

        const isDebitNormal = ['Asset', 'General & Admin Expenses', 'Cost of Sales'].includes(selectedAccount.type);

        let bal = 0;
        
        // Calculate balance before the start date
        journalEntries
            .filter(entry => isTransactionBeforeDate(entry.date, startDate))
            .flatMap(entry => entry.splits)
            .filter(split => split.accountId === selectedAccountId)
            .forEach(split => {
                bal += isDebitNormal ? (split.debit - split.credit) : (split.credit - split.debit);
            });
        
        let runningBalance = bal;

        const ledgerRows: LedgerRow[] = journalEntries
            .filter(entry => isTransactionInDateRange(entry.date, startDate, endDate))
            .flatMap(entry => 
                entry.splits
                    .filter(split => split.accountId === selectedAccountId && (split.debit > 0 || split.credit > 0))
                    .map(split => {
                        return {
                            accountName: selectedAccount.name,
                            name: extractName(entry.description, entry.splits),
                            transactionType: determineTransactionType(entry.description || split.description),
                            transactionDate: entry.date,
                            debit: split.debit,
                            credit: split.credit,
                            balance: 0 // Placeholder, will be calculated next
                        };
                    })
            )
            .sort((a, b) => new Date(a.transactionDate).getTime() - new Date(b.transactionDate).getTime());
            
        // Calculate running balance after sorting
        const finalLedgerRows = ledgerRows.map(row => {
            runningBalance += isDebitNormal ? (row.debit - row.credit) : (row.credit - row.debit);
            return { ...row, balance: runningBalance };
        });


        setFilteredLedger(finalLedgerRows);
    };

    useEffect(() => {
        if (selectedAccountId && startDate && endDate) {
            handleFilter();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedAccountId, startDate, endDate, accounts, journalEntries]);

    
    const handlePrint = () => {
        window.print();
    }
    
    const sortedAccounts = React.useMemo(() => {
        if (!accounts) return [];
        return [...accounts].sort((a,b) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true }));
    }, [accounts]);

  return (
    <div className="space-y-6">
        <div className='flex justify-between items-start no-print'>
            <div>
                <h1 className="text-2xl font-bold">Ledger Summary</h1>
                <p className="text-muted-foreground">
                    Dashboard &gt; <span className="text-primary">Ledger Summary</span>
                </p>
            </div>
        </div>

        <Card className="no-print">
            <CardContent className="pt-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 items-end">
                    <div className="space-y-2">
                        <Label>Start Date</Label>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !startDate && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {startDate ? format(startDate, 'yyyy-MM-dd') : <span>Pick a date</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar mode="single" selected={startDate} onSelect={setStartDate} initialFocus />
                            </PopoverContent>
                        </Popover>
                    </div>
                     <div className="space-y-2">
                        <Label>End Date</Label>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !endDate && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {endDate ? format(endDate, 'yyyy-MM-dd') : <span>Pick a date</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar mode="single" selected={endDate} onSelect={setEndDate} initialFocus />
                            </PopoverContent>
                        </Popover>
                    </div>
                     <div className="space-y-2">
                        <Label>Account</Label>
                        <AccountCombobox 
                            accounts={sortedAccounts}
                            value={selectedAccountId}
                            onChange={setSelectedAccountId}
                        />
                    </div>
                </div>
            </CardContent>
        </Card>
        
        <div className="printable-area">
            <Card className="card">
                <CardHeader>
                    <div className="flex justify-between items-center">
                        <div>
                            <h2 className="text-xl font-bold">
                                {accounts?.find(acc => acc.id === selectedAccountId)?.name || 'Ledger'}
                            </h2>
                            <p className="text-muted-foreground">
                                {startDate && endDate && `${format(startDate, 'MMMM dd, yyyy')} - ${format(endDate, 'MMMM dd, yyyy')}`}
                            </p>
                        </div>
                        <Button onClick={handlePrint} variant="outline" className="no-print">
                            <Printer className="mr-2 h-4 w-4" /> Print Report
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="mx-6 mb-6 overflow-hidden rounded-lg border border-border/70">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Account Name</TableHead>
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Name</TableHead>
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Transaction Type</TableHead>
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Transaction Date</TableHead>
                                    <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Debit</TableHead>
                                    <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Credit</TableHead>
                                    <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Balance</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredLedger.length > 0 ? filteredLedger.map((row, index) => (
                                    <TableRow key={index} className="transition-colors hover:bg-muted/35">
                                        <TableCell className="py-2.5 text-[12px] font-medium text-foreground">{row.accountName}</TableCell>
                                        <TableCell className="py-2.5 text-[12px] text-foreground/90">{row.name}</TableCell>
                                        <TableCell className="py-2.5 text-[12px]">
                                            <span className="inline-flex items-center rounded-md border border-border/70 bg-muted/60 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                                {row.transactionType}
                                            </span>
                                        </TableCell>
                                        <TableCell className="py-2.5 font-mono text-[12px] tabular-nums text-muted-foreground">{row.transactionDate}</TableCell>
                                        <TableCell className={cn("py-2.5 text-right font-mono text-[12px] tabular-nums", row.debit > 0 ? "font-medium text-foreground" : "text-muted-foreground")}>
                                            ₱{row.debit > 0 ? row.debit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                                        </TableCell>
                                        <TableCell className={cn("py-2.5 text-right font-mono text-[12px] tabular-nums", row.credit > 0 ? "font-medium text-foreground" : "text-muted-foreground")}>
                                            ₱{row.credit > 0 ? row.credit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums text-foreground">
                                            ₱{row.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </TableCell>
                                    </TableRow>
                                )) : (
                                    <TableRow>
                                        <TableCell colSpan={7} className="h-24 text-center text-[12px] text-muted-foreground">
                                            No transactions found for the selected criteria.
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                            {filteredLedger.length > 0 && (
                                <TableFooter>
                                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                                        <TableCell colSpan={4} className="py-2.5 text-[12px] font-semibold text-foreground">
                                            Totals ({filteredLedger.length} {filteredLedger.length === 1 ? 'entry' : 'entries'})
                                        </TableCell>
                                        <TableCell className="py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums text-foreground">
                                            ₱{filteredLedger.reduce((sum, r) => sum + (r.debit || 0), 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums text-foreground">
                                            ₱{filteredLedger.reduce((sum, r) => sum + (r.credit || 0), 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-right font-mono text-[12px] font-bold tabular-nums text-primary">
                                            ₱{filteredLedger[filteredLedger.length - 1].balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </TableCell>
                                    </TableRow>
                                </TableFooter>
                            )}
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </div>
    </div>
  );
}


export default function LedgerSummaryPage() {
    return (
        <Suspense fallback={
            <div className="flex items-center justify-center h-full">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        }>
            <LedgerSummaryContent />
        </Suspense>
    )
}
