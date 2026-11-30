
'use client';

import React, { useState, useMemo } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { PlusCircle, Edit, Trash2, MoreHorizontal, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Eye, X } from "lucide-react";
import type { JournalEntry, JournalSplit } from '@/lib/journalData';
import type { Account, AccountType } from '@/lib/chartOfAccountsData';
import { initialAccountTypes, initialChartOfAccounts } from '@/lib/chartOfAccountsData';
import type { DateRange } from 'react-day-picker';
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { Calendar } from '@/components/ui/calendar';
import { format, parseISO, isToday } from 'date-fns';
import { isTransactionInDateRange } from '@/lib/time-utils';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useCollection, addDocument, updateDocument, deleteDocument, writeBatchOperation } from '@/lib/firestore';
import { AccountCombobox } from '@/components/shared/account-combobox';
import { accountingService } from '@/lib/services/accounting';


const ITEMS_PER_PAGE = 15;

const generateNewJournalNumber = (entries: JournalEntry[], systemSettings: any): string => {
    const prefix = systemSettings.journalPrefix || '#JUR';
    const lastNumber = (entries || []).reduce((max, entry) => {
        if (entry.journalNumber && entry.journalNumber.startsWith(prefix)) {
            const numPart = entry.journalNumber.substring(prefix.length);
            const num = parseInt(numPart, 10);
            return isNaN(num) ? max : Math.max(max, num);
        }
        return max;
    }, 0);
    return `${prefix}${String(lastNumber + 1).padStart(5, '0')}`;
};

export default function JournalAccountPage() {
    const { data: journalEntries, loading: loadingEntries } = useCollection<JournalEntry>('journalEntries');
    const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: accountTypes, loading: loadingTypes } = useCollection<AccountType>('accountTypes');
    const { data: settingsData } = useCollection<any>('settings');

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit' | 'view'>('add');
    const [formData, setFormData] = useState<Partial<JournalEntry>>({});
    const [entryToDelete, setEntryToDelete] = useState<JournalEntry | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
    const [datePickerOpen, setDatePickerOpen] = useState(false);

    const { toast } = useToast();

    const systemSettings = useMemo(() => settingsData?.find(s => s.id === 'main') || {}, [settingsData]);

    const seedingRef = React.useRef({ types: false, accounts: false });

    // Phase 1: seed account types if empty
    React.useEffect(() => {
        if (loadingTypes || seedingRef.current.types) return;
        if (!accountTypes || accountTypes.length === 0) {
            seedingRef.current.types = true;
            console.log('Seeding Account Types...');
            writeBatchOperation(async (batch) => {
                initialAccountTypes.forEach(type => addDocument('accountTypes', type, batch));
            }).catch(console.error);
        }
    }, [loadingTypes, accountTypes]);

    // Phase 2: seed accounts after types exist
    React.useEffect(() => {
        if (loadingAccounts || loadingTypes) return;
        if (seedingRef.current.accounts) return;
        if (accountTypes && accountTypes.length > 0 && (!accounts || accounts.length === 0)) {
            seedingRef.current.accounts = true;
            console.log('Seeding Chart of Accounts...');
            writeBatchOperation(async (batch) => {
                initialChartOfAccounts.forEach(account => addDocument('accounts', account, batch));
            }).then(() => {
                toast({ title: 'Chart of Accounts Initialized', description: 'Default accounts have been added.' });
            }).catch(console.error);
        }
    }, [loadingAccounts, loadingTypes, accounts, accountTypes, toast]);

    const sortedEntries = useMemo(() => {
        if (!journalEntries) return [];
        return [...journalEntries].sort((a, b) => (b.journalNumber || '').localeCompare(a.journalNumber || ''));
    }, [journalEntries]);

    const filteredEntries = useMemo(() => {
        if (!sortedEntries) return [];
        return sortedEntries.filter(entry => {
            if (!entry.date) return true;
            if (dateRange?.from) {
                // If only 'from' is selected but not 'to' yet
                const toDate = dateRange.to || dateRange.from;
                return isTransactionInDateRange(entry.date, dateRange.from, toDate);
            }
            return true;
        });
    }, [sortedEntries, dateRange]);

    const { paginatedEntries, totalPages } = useMemo(() => {
        const total = Math.max(1, Math.ceil(filteredEntries.length / ITEMS_PER_PAGE));
        const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
        const endIndex = startIndex + ITEMS_PER_PAGE;
        return { paginatedEntries: filteredEntries.slice(startIndex, endIndex), totalPages: total };
    }, [filteredEntries, currentPage]);

    React.useEffect(() => {
        setCurrentPage(1);
    }, [dateRange]);

    const sortedAccounts = useMemo(() => {
        if (!accounts) return [];
        return [...accounts]
            .filter(a => a.status === 'active')
            .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
    }, [accounts]);

    const handleOpenForm = (mode: 'add' | 'edit' | 'view', entry?: JournalEntry) => {
        setFormMode(mode);
        if ((mode === 'edit' || mode === 'view') && entry) {
            setFormData(JSON.parse(JSON.stringify(entry)));
        } else {
            setFormData({
                date: format(new Date(), 'yyyy-MM-dd'),
                journalNumber: generateNewJournalNumber(journalEntries || [], systemSettings),
                splits: [
                    { id: Date.now(), accountId: '', debit: 0, credit: 0, description: '' },
                    { id: Date.now() + 1, accountId: '', debit: 0, credit: 0, description: '' },
                ]
            });
        }
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof Omit<JournalEntry, 'splits'>, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const selectedDate = useMemo<Date | undefined>(() => {
        if (!formData.date) return undefined;
        return parseISO(formData.date);
    }, [formData.date]);

    const handleDateSelect = (day: Date | undefined) => {
        setFormData(prev => ({
            ...prev,
            date: day ? format(day, 'yyyy-MM-dd') : '',
            endDate: undefined,
        }));
        if (day) setDatePickerOpen(false);
    };

    const handleSplitChange = (splitId: number, field: keyof JournalSplit, value: any) => {
        setFormData(prev => {
            const newSplits = (prev.splits || []).map(split => {
                if (split.id === splitId) {
                    const updatedSplit = { ...split, [field]: value };
                    if (field === 'debit' && parseFloat(value) > 0) {
                        updatedSplit.credit = 0;
                    } else if (field === 'credit' && parseFloat(value) > 0) {
                        updatedSplit.debit = 0;
                    }
                    return updatedSplit;
                }
                return split;
            });
            return { ...prev, splits: newSplits };
        });
    };

    const addSplit = () => {
        setFormData(prev => ({
            ...prev,
            splits: [...(prev.splits || []), { id: Date.now(), accountId: '', debit: 0, credit: 0, description: '' }]
        }));
    };

    const removeSplit = (splitId: number) => {
        setFormData(prev => ({
            ...prev,
            splits: (prev.splits || []).filter(split => split.id !== splitId)
        }));
    };

    const { totalDebit, totalCredit } = useMemo(() => {
        const totals = (formData.splits || []).reduce(
            (acc, split) => {
                acc.debit += Number(split.debit) || 0;
                acc.credit += Number(split.credit) || 0;
                return acc;
            },
            { debit: 0, credit: 0 }
        );
        return { totalDebit: totals.debit, totalCredit: totals.credit };
    }, [formData.splits]);


    const handleSave = async () => {
        if (!formData.date || !formData.splits || formData.splits.length < 2) {
            toast({ variant: 'destructive', title: 'Error', description: 'A journal entry must have a date and at least two accounts.' });
            return;
        }

        if (totalDebit.toFixed(2) !== totalCredit.toFixed(2) || totalDebit === 0) {
            toast({ variant: 'destructive', title: 'Unbalanced Entry', description: 'Total debits must equal total credits and cannot be zero.' });
            return;
        }

        if (formData.splits.some(split => !split.accountId)) {
            toast({ variant: 'destructive', title: 'Missing Account', description: 'Please select an account for each line.' });
            return;
        }

        const currentAccounts = accounts || [];

        // Group splits by accountId and check for self-offsetting splits
        const splitsByAccount: Record<string, { debit: number; credit: number }> = {};
        for (const split of formData.splits) {
            if (!split.accountId) continue;
            if (!splitsByAccount[split.accountId]) {
                splitsByAccount[split.accountId] = { debit: 0, credit: 0 };
            }
            splitsByAccount[split.accountId].debit += Number(split.debit) || 0;
            splitsByAccount[split.accountId].credit += Number(split.credit) || 0;
        }

        for (const [accountId, totals] of Object.entries(splitsByAccount)) {
            if (totals.debit > 0 && totals.credit > 0) {
                const accountObj = currentAccounts.find(a => a.id === accountId);
                const accountName = accountObj ? accountObj.name : 'Unknown Account';
                toast({
                    variant: 'destructive',
                    title: 'Self-Offsetting Split Detected',
                    description: `The account "${accountName}" cannot have both debit and credit splits in the same transaction.`
                });
                return;
            }
        }

        try {
            if (formMode === 'add') {
                const newEntry: Omit<JournalEntry, 'id'> = {
                    journalNumber: formData.journalNumber!,
                    reference: formData.reference,
                    date: formData.date!,
                    endDate: formData.endDate,
                    description: formData.description || '',
                    splits: formData.splits,
                };

                await accountingService.recordJournalEntry(newEntry, currentAccounts);
                toast({ title: 'Success', description: 'New journal entry created.' });
            } else { // edit mode
                const originalEntry = journalEntries?.find(entry => entry.id === formData.id);
                if (!originalEntry) {
                    toast({ variant: 'destructive', title: 'Error', description: 'Original entry not found.' });
                    return;
                }

                // We need to pass the ID for update
                const entryToUpdate: Omit<JournalEntry, 'id'> & { id?: string } = {
                    id: formData.id,
                    journalNumber: formData.journalNumber!,
                    reference: formData.reference,
                    date: formData.date!,
                    endDate: formData.endDate,
                    description: formData.description || '',
                    splits: formData.splits,
                };

                await accountingService.recordJournalEntry(entryToUpdate, currentAccounts, originalEntry);
                toast({ title: 'Success', description: 'Journal entry updated.' });
            }
            setIsFormOpen(false);
        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: 'Error', description: 'Failed to save journal entry: ' + error.message });
        }
    };

    const handleDelete = async () => {
        if (!entryToDelete) return;

        const currentAccounts = accounts || [];

        try {
            await accountingService.deleteJournalEntry(entryToDelete, currentAccounts);
            toast({ title: 'Success', description: 'Journal entry deleted.' });
        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: 'Error', description: 'Failed to delete journal entry: ' + error.message });
        }
        setEntryToDelete(null);
    };

    const handlePageChange = (direction: 'next' | 'prev') => {
        if (direction === 'next' && currentPage < totalPages) {
            setCurrentPage(prev => prev + 1);
        } else if (direction === 'prev' && currentPage > 1) {
            setCurrentPage(prev => prev - 1);
        }
    }

    const getTotalAmount = (splits: JournalSplit[]) => {
        if (!Array.isArray(splits)) return 0;
        return splits.reduce((sum, split) => sum + (split.debit || 0), 0);
    }

    const dialogTitle = useMemo(() => {
        if (formMode === 'add') return 'Create Journal Entry';
        if (formMode === 'edit') return 'Edit Journal Entry';
        return 'View Journal Entry';
    }, [formMode]);

    return (
        <>
            <Card>
                <CardHeader>
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div>
                            <div className="flex items-center gap-2">
                                <CardTitle>Journal Entries</CardTitle>
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live
                                </span>
                            </div>
                            <CardDescription>Record and manage all your business transactions.</CardDescription>
                        </div>
                        <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:items-center">
                            <div className="hidden items-center gap-2 md:flex">
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className={cn("w-[260px] justify-start text-left font-normal", !dateRange?.from && "text-muted-foreground")}>
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {dateRange?.from ? (
                                                dateRange.to ? (
                                                    <>
                                                        {format(dateRange.from, "LLL dd, y")} - {format(dateRange.to, "LLL dd, y")}
                                                    </>
                                                ) : (
                                                    format(dateRange.from, "LLL dd, y")
                                                )
                                            ) : (
                                                <span>Filter by Date Range</span>
                                            )}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0" align="end">
                                        <Calendar
                                            initialFocus
                                            mode="range"
                                            defaultMonth={dateRange?.from}
                                            selected={dateRange}
                                            onSelect={setDateRange}
                                            numberOfMonths={2}
                                        />
                                    </PopoverContent>
                                </Popover>
                                {dateRange?.from && (
                                    <Button variant="ghost" onClick={() => setDateRange(undefined)} className="h-9 px-2">
                                        Clear Filter
                                    </Button>
                                )}
                            </div>
                            <div className="md:hidden">
                                <FilterSheet
                                    activeCount={dateRange?.from ? 1 : 0}
                                    onClear={() => setDateRange(undefined)}
                                    title="Journal filters"
                                    description="Filter journal entries by their transaction date."
                                >
                                    <div className="space-y-2">
                                        <span className="text-xs font-medium text-muted-foreground">Date range</span>
                                        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
                                            <Calendar
                                                mode="range"
                                                defaultMonth={dateRange?.from}
                                                selected={dateRange}
                                                onSelect={setDateRange}
                                                numberOfMonths={1}
                                            />
                                        </div>
                                    </div>
                                </FilterSheet>
                            </div>
                            <Button onClick={() => handleOpenForm('add')} className="w-full md:w-auto">
                                <PlusCircle className="mr-2 h-4 w-4" /> Create Entry
                            </Button>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="overflow-hidden rounded-lg border border-border/70">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Journal No.</TableHead>
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Date</TableHead>
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Description</TableHead>
                                    <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total Amount</TableHead>
                                    <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {paginatedEntries.map(entry => (
                                    <TableRow key={entry.id} className="transition-colors hover:bg-muted/35">
                                        <TableCell className="py-2.5 font-mono text-[12px] font-semibold text-foreground">
                                            {entry.journalNumber}
                                        </TableCell>
                                        <TableCell className="py-2.5 font-mono text-[12px] tabular-nums text-muted-foreground">
                                            {entry.endDate && entry.endDate !== entry.date ? (
                                                `${format(parseISO(entry.date), 'MMM dd, yyyy')} - ${format(parseISO(entry.endDate), 'MMM dd, yyyy')}`
                                            ) : (
                                                format(parseISO(entry.date), 'MMM dd, yyyy')
                                            )}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-[12px] text-foreground/90">
                                            {entry.description ? entry.description : <span className="text-muted-foreground">—</span>}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums text-foreground">
                                            ₱{getTotalAmount(entry.splits).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-right">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="default" size="icon" className="h-8 w-8 bg-primary text-primary-foreground shadow-sm hover:bg-primary/90">
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => handleOpenForm('view', entry)}>
                                                        <Eye className="mr-2 h-4 w-4" /> View
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => handleOpenForm('edit', entry)}>
                                                        <Edit className="mr-2 h-4 w-4" /> Edit
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => setEntryToDelete(entry)} className="text-destructive focus:text-destructive">
                                                        <Trash2 className="mr-2 h-4 w-4" /> Delete
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {paginatedEntries.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={5} className="h-24 text-center text-[12px] text-muted-foreground">
                                            No journal entries found.
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
                <CardFooter className="flex items-center justify-end gap-4">
                    <span className="text-[12px] text-muted-foreground">
                        Page {currentPage} of {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => handlePageChange('prev')} disabled={currentPage === 1}>
                            <ChevronLeft className="h-4 w-4" /> Previous
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => handlePageChange('next')} disabled={currentPage === totalPages}>
                            Next <ChevronRight className="h-4 w-4" />
                        </Button>
                    </div>
                </CardFooter>
            </Card>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-[92vw] xl:max-w-6xl journal-entry-modal rounded-[5px] border border-border/80 shadow-2xl bg-white p-6" onInteractOutside={e => e.preventDefault()}>
                    <DialogHeader className="pb-4 border-b border-border/60">
                        <DialogTitle className="text-xl font-bold text-foreground tracking-tight">{dialogTitle}</DialogTitle>
                        <p className="text-xs text-muted-foreground/70 mt-1">
                            Dashboard &gt; Double Entry &gt; <span className="text-primary font-semibold">{formMode} Journal Entry</span>
                        </p>
                    </DialogHeader>
                    
                    <div className="max-h-[65vh] overflow-y-auto pr-2 space-y-5 py-4">
                        {/* Header Details Card */}
                        <Card className="border border-border/60 shadow-sm rounded-[5px] overflow-hidden">
                            <CardContent className="pt-5 space-y-4 bg-muted/40">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="journalNumber" className="text-xs font-semibold text-muted-foreground">Journal Number</Label>
                                        <Input id="journalNumber" value={formData.journalNumber || ''} readOnly className="bg-muted/80 text-foreground/80 font-mono text-sm border-border h-10 rounded-[5px] focus:ring-0 cursor-not-allowed" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="date" className="text-xs font-semibold text-muted-foreground">Transaction Date</Label>
                                        <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
                                            <PopoverTrigger asChild disabled={formMode === 'view'}>
                                                <Button
                                                    id="date"
                                                    variant="outline"
                                                    className={cn(
                                                        'w-full justify-start text-left font-normal h-10 border-border hover:bg-muted/40 rounded-[5px] text-sm text-foreground/80',
                                                        !formData.date && 'text-muted-foreground'
                                                    )}
                                                >
                                                    <CalendarIcon className="mr-2.5 h-4 w-4 text-info shrink-0" />
                                                    <span className="flex-1">
                                                        {formData.date ? (
                                                            <span className="font-medium text-foreground/80">
                                                                {format(parseISO(formData.date), 'EEEE, MMMM do, yyyy')}
                                                            </span>
                                                        ) : (
                                                            <span>Pick a date</span>
                                                        )}
                                                    </span>
                                                    {formData.date && isToday(parseISO(formData.date)) && (
                                                        <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-primary bg-info/10 px-2 py-0.5 rounded-[5px]">
                                                            Today
                                                        </span>
                                                    )}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-auto p-0 shadow-xl border border-border/80 rounded-[5px]" align="start">
                                                <div className="flex items-center gap-1 px-3 pt-3 pb-1">
                                                    <Input
                                                        id="journal-date"
                                                        name="journal-date"
                                                        type="date"
                                                        value={formData.date || ''}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            if (val) {
                                                                setFormData(prev => ({
                                                                    ...prev,
                                                                    date: val,
                                                                    endDate: undefined,
                                                                }));
                                                            }
                                                        }}
                                                        className="h-8 text-xs rounded-[5px] border-border"
                                                        disabled={formMode === 'view'}
                                                    />
                                                </div>
                                                <Calendar
                                                    mode="single"
                                                    selected={selectedDate}
                                                    onSelect={handleDateSelect}
                                                    initialFocus
                                                    className="rounded-[5px]"
                                                />
                                                <div className="border-t flex items-center justify-between gap-2 px-3 py-2 bg-muted/40">
                                                    <div className="flex items-center gap-1">
                                                        <Button size="sm" variant="ghost" className="h-7 text-xs rounded-[5px] text-muted-foreground" onClick={() => handleDateSelect(new Date())}>Today</Button>
                                                        <Button size="sm" variant="ghost" className="h-7 text-xs rounded-[5px] text-muted-foreground" onClick={() => {
                                                            const tomorrow = new Date();
                                                            tomorrow.setDate(tomorrow.getDate() + 1);
                                                            handleDateSelect(tomorrow);
                                                        }}>Tomorrow</Button>
                                                    </div>
                                                    {formData.date && (
                                                        <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground/70 hover:text-muted-foreground rounded-[5px]" onClick={() => { setFormData(prev => ({ ...prev, date: '', endDate: undefined })); setDatePickerOpen(false); }}>
                                                            <X className="h-3 w-3 mr-1" />Clear
                                                        </Button>
                                                    )}
                                                </div>
                                            </PopoverContent>
                                        </Popover>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="reference" className="text-xs font-semibold text-muted-foreground">Reference (Optional)</Label>
                                        <Input id="reference" value={formData.reference || ''} onChange={e => handleFormChange('reference', e.target.value)} readOnly={formMode === 'view'} className="border-border h-10 rounded-[5px] text-sm focus:border-info focus:ring-1 focus:ring-info" placeholder="e.g., INV-00123" />
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="description" className="text-xs font-semibold text-muted-foreground">Description (Optional)</Label>
                                    <Textarea id="description" value={formData.description || ''} onChange={e => handleFormChange('description', e.target.value)} readOnly={formMode === 'view'} className="border-border rounded-[5px] text-sm focus:border-info focus:ring-1 focus:ring-info min-h-[70px] resize-none" placeholder="e.g., To record monthly office supplies expense" />
                                </div>
                            </CardContent>
                        </Card>

                        {/* Transaction Splits Table */}
                        <Card className="border border-border/60 shadow-sm rounded-[5px] overflow-hidden">
                            <CardHeader className="flex flex-row items-center justify-between bg-muted/60 px-5 py-4 border-b border-border/60">
                                <div>
                                    <CardTitle className="text-sm font-bold text-foreground/80">Transaction Details</CardTitle>
                                </div>
                            </CardHeader>
                            <CardContent className="p-0">
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader className="bg-muted/30">
                                            <TableRow className="border-b border-border/60">
                                                <TableHead className="w-[32%] text-xs font-bold text-muted-foreground px-5 py-3">Account</TableHead>
                                                <TableHead className="w-[16%] text-xs font-bold text-muted-foreground py-3">Debit</TableHead>
                                                <TableHead className="w-[16%] text-xs font-bold text-muted-foreground py-3">Credit</TableHead>
                                                <TableHead className="w-[23%] text-xs font-bold text-muted-foreground py-3">Description</TableHead>
                                                <TableHead className="w-[13%] text-xs font-bold text-muted-foreground text-right px-5 py-3">Amount</TableHead>
                                                {formMode !== 'view' && <TableHead className="w-[50px] py-3"></TableHead>}
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody className="divide-y divide-border/60">
                                            {formData.splits?.map(split => (
                                                <TableRow key={split.id} className="hover:bg-muted/30 transition-colors">
                                                    <TableCell className="px-5 py-3.5">
                                                        <AccountCombobox
                                                            accounts={sortedAccounts}
                                                            value={split.accountId}
                                                            onChange={(value) => handleSplitChange(split.id, 'accountId', value)}
                                                            disabled={formMode === 'view'}
                                                            loading={loadingAccounts}
                                                        />
                                                    </TableCell>
                                                    <TableCell className="py-3.5">
                                                        <CurrencyInput
                                                            id={`debit-${split.id}`}
                                                            name={`debit-${split.id}`}
                                                            value={split.debit}
                                                            onValueChange={num => handleSplitChange(split.id, 'debit', num)}
                                                            disabled={formMode === 'view' || (split.credit || 0) > 0}
                                                            className="h-9 border-border focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-[5px] text-sm"
                                                        />
                                                    </TableCell>
                                                    <TableCell className="py-3.5">
                                                        <CurrencyInput
                                                            id={`credit-${split.id}`}
                                                            name={`credit-${split.id}`}
                                                            value={split.credit}
                                                            onValueChange={num => handleSplitChange(split.id, 'credit', num)}
                                                            disabled={formMode === 'view' || (split.debit || 0) > 0}
                                                            className="h-9 border-border focus:border-info focus:ring-1 focus:ring-info rounded-[5px] text-sm"
                                                        />
                                                    </TableCell>
                                                    <TableCell className="py-3.5">
                                                        <Input 
                                                            id={`description-${split.id}`} 
                                                            name={`description-${split.id}`} 
                                                            placeholder="Line item description" 
                                                            value={split.description} 
                                                            onChange={e => handleSplitChange(split.id, 'description', e.target.value)} 
                                                            readOnly={formMode === 'view'} 
                                                            className="h-9 border-border focus:border-info focus:ring-1 focus:ring-info rounded-[5px] text-sm"
                                                        />
                                                    </TableCell>
                                                    <TableCell className="text-right px-5 py-3.5 font-mono text-sm font-semibold text-foreground/80">
                                                        ₱{Math.max(split.debit || 0, split.credit || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </TableCell>
                                                    {formMode !== 'view' && (
                                                        <TableCell className="py-3.5 text-center">
                                                            <Button variant="ghost" size="icon" className="text-muted-foreground/70 hover:text-red-600 hover:bg-red-50 rounded-[5px] h-8 w-8 transition-colors" onClick={() => removeSplit(split.id)}><Trash2 className="h-4 w-4" /></Button>
                                                        </TableCell>
                                                    )}
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                                
                                {/* Totals Summary Section */}
                                <div className="bg-muted/30 p-4 border-t border-border/60 flex justify-end">
                                    <div className="w-80 space-y-2 text-sm pr-6">
                                        <div className="flex justify-between text-muted-foreground">
                                            <span className="font-medium">Total Debit:</span>
                                            <span className="font-mono font-semibold">₱{totalDebit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="flex justify-between text-muted-foreground">
                                            <span className="font-medium">Total Credit:</span>
                                            <span className="font-mono font-semibold">₱{totalCredit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="border-t border-border pt-2 flex justify-between font-bold">
                                            <span className="text-foreground/80">Difference:</span>
                                            <span className={cn("font-mono", totalDebit.toFixed(2) === totalCredit.toFixed(2) ? 'text-emerald-600' : 'text-rose-600')}>
                                                ₱{(totalDebit - totalCredit).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                    
                    <DialogFooter className="pt-4 border-t border-border/60 flex items-center justify-end gap-2">
                        <Button variant="outline" onClick={() => setIsFormOpen(false)} className="rounded-[5px] border-border hover:bg-muted/40 text-muted-foreground font-medium">{formMode === 'view' ? 'Close' : 'Cancel'}</Button>
                        {formMode !== 'view' && (
                            <>
                                <Button variant="outline" onClick={addSplit} className="bg-emerald-600 hover:bg-emerald-700 text-white border-0 shadow-sm text-sm h-10 px-4 rounded-[5px] font-semibold flex items-center transition-colors">
                                    <PlusCircle className="mr-1.5 h-4 w-4" /> Add Account
                                </Button>
                                <Button onClick={handleSave} className="bg-primary hover:bg-primary/90 text-white rounded-[5px] font-semibold px-4 transition-colors">Save Changes</Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <style dangerouslySetInnerHTML={{ __html: `
                .journal-entry-modal input,
                .journal-entry-modal textarea,
                .journal-entry-modal button,
                .journal-entry-modal select,
                .journal-entry-modal [role="combobox"] {
                    border-radius: 5px !important;
                }
            ` }} />

            <AlertDialog open={!!entryToDelete} onOpenChange={(open) => !open && setEntryToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the journal entry. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
