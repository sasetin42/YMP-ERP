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
import { PlusCircle, Edit, Trash2, MoreHorizontal, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Eye, Printer, Receipt, Loader2 } from "lucide-react";
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalSplit } from '@/lib/journalData';
import { voucherReceiptService, type OfficialReceipt } from '@/lib/services/voucher-receipt';
import {
    Dialog,
    DialogContent,
    DialogDescription,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format, parseISO } from 'date-fns';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useCollection } from '@/lib/firestore';
import { AccountCombobox } from '@/components/shared/account-combobox';

const ITEMS_PER_PAGE = 10;

export default function OfficialReceiptPage() {
    const { data: receipts, loading: loadingReceipts } = useCollection<OfficialReceipt>('officialReceipts');
    const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isPrintOpen, setIsPrintOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit' | 'view'>('add');
    const [formData, setFormData] = useState<Partial<OfficialReceipt>>({});
    const [selectedReceiptForPrint, setSelectedReceiptForPrint] = useState<OfficialReceipt | null>(null);
    const [receiptToDelete, setReceiptToDelete] = useState<OfficialReceipt | null>(null);
    const [currentPage, setCurrentPage] = useState(1);

    const { toast } = useToast();

    const sortedReceipts = useMemo(() => {
        if (!receipts) return [];
        return [...receipts].sort((a, b) => (b.receiptNumber || '').localeCompare(a.receiptNumber || ''));
    }, [receipts]);

    const { paginatedReceipts, totalPages } = useMemo(() => {
        const total = Math.ceil(sortedReceipts.length / ITEMS_PER_PAGE) || 1;
        const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
        const endIndex = startIndex + ITEMS_PER_PAGE;
        return { paginatedReceipts: sortedReceipts.slice(startIndex, endIndex), totalPages: total };
    }, [sortedReceipts, currentPage]);

    const sortedAccounts = useMemo(() => {
        if (!accounts) return [];
        return accounts
            .filter((a) => a.status === 'active')
            .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
    }, [accounts]);

    const handleOpenForm = (mode: 'add' | 'edit' | 'view', receipt?: OfficialReceipt) => {
        setFormMode(mode);
        if ((mode === 'edit' || mode === 'view') && receipt) {
            setFormData(JSON.parse(JSON.stringify(receipt)));
        } else {
            setFormData({
                date: format(new Date(), 'yyyy-MM-dd'),
                receiptNumber: voucherReceiptService.generateNextNumber(receipts || [], 'OR-'),
                receivedFrom: '',
                paymentMethod: 'Cash',
                referenceNumber: '',
                description: '',
                totalAmount: 0,
                splits: [
                    { id: Date.now(), accountId: '', debit: 0, credit: 0, description: '' },
                    { id: Date.now() + 1, accountId: '', debit: 0, credit: 0, description: '' },
                ]
            });
        }
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof Omit<OfficialReceipt, 'splits'>, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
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
        if (!formData.date || !formData.receivedFrom || !formData.paymentMethod) {
            toast({ variant: 'destructive', title: 'Missing Fields', description: 'Please fill in date, customer, and payment method.' });
            return;
        }

        if (!formData.splits || formData.splits.length < 2) {
            toast({ variant: 'destructive', title: 'Invalid splits', description: 'A receipt must have at least two ledger lines.' });
            return;
        }

        if (totalDebit.toFixed(2) !== totalCredit.toFixed(2) || totalDebit === 0) {
            toast({ variant: 'destructive', title: 'Unbalanced Splits', description: 'Total debits must equal total credits.' });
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
            const originalReceipt = receipts?.find(r => r.id === formData.id);

            const payload: Omit<OfficialReceipt, 'id'> & { id?: string } = {
                id: formData.id,
                receiptNumber: formData.receiptNumber!,
                date: formData.date!,
                receivedFrom: formData.receivedFrom!,
                paymentMethod: formData.paymentMethod!,
                referenceNumber: formData.referenceNumber || '',
                description: formData.description || '',
                totalAmount: totalDebit,
                splits: formData.splits,
                journalEntryId: formData.journalEntryId,
            };

            await voucherReceiptService.saveOfficialReceipt(payload, currentAccounts, originalReceipt);
            toast({ title: 'Success', description: `Receipt ${payload.receiptNumber} has been saved.` });
            setIsFormOpen(false);
        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: 'Error Saving', description: error.message || 'Something went wrong.' });
        }
    };

    const handleDelete = async () => {
        if (!receiptToDelete) return;
        try {
            await voucherReceiptService.deleteOfficialReceipt(receiptToDelete, accounts || []);
            toast({ title: 'Success', description: 'Official Receipt deleted.' });
        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: 'Delete Failed', description: error.message });
        }
        setReceiptToDelete(null);
    };

    const handlePrint = (receipt: OfficialReceipt) => {
        setSelectedReceiptForPrint(receipt);
        setIsPrintOpen(true);
    };

    const executePrint = () => {
        window.print();
    };

    return (
        <>
            <style jsx global>{`
                @media print {
                    body * {
                        visibility: hidden;
                    }
                    #printable-receipt-area, #printable-receipt-area * {
                        visibility: visible;
                    }
                    #printable-receipt-area {
                        position: absolute;
                        left: 0;
                        top: 0;
                        width: 100%;
                        padding: 20px;
                        background: white;
                        color: black;
                    }
                    .no-print {
                        display: none !important;
                    }
                }
            `}</style>

            <Card className="no-print">
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <CardTitle>Official Receipts</CardTitle>
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Live
                            </span>
                        </div>
                        <CardDescription>Issue and track collection receipts linked to your general ledger.</CardDescription>
                    </div>
                    <Button onClick={() => handleOpenForm('add')}>
                        <PlusCircle className="mr-2 h-4 w-4" /> Create Official Receipt
                    </Button>
                </CardHeader>
                <CardContent>
                    <div className="overflow-hidden rounded-lg border border-border/70">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Receipt No.</TableHead>
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Date</TableHead>
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Received From</TableHead>
                                    <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Payment Method</TableHead>
                                    <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total Amount</TableHead>
                                    <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loadingReceipts ? (
                                    <TableRow>
                                        <TableCell colSpan={6} className="py-8 text-center">
                                            <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
                                        </TableCell>
                                    </TableRow>
                                ) : paginatedReceipts.map(receipt => (
                                    <TableRow key={receipt.id} className="transition-colors hover:bg-muted/35">
                                        <TableCell className="py-2.5 font-mono text-[12px] font-semibold text-foreground">
                                            {receipt.receiptNumber}
                                        </TableCell>
                                        <TableCell className="py-2.5 font-mono text-[12px] tabular-nums text-muted-foreground">
                                            {format(parseISO(receipt.date), 'MMM dd, yyyy')}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-[12px] font-medium text-foreground">
                                            {receipt.receivedFrom}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-[12px]">
                                            <div className="inline-flex items-center gap-1.5">
                                                <span className="inline-flex items-center rounded-md border border-border/70 bg-muted/60 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                                    {receipt.paymentMethod}
                                                </span>
                                                {receipt.referenceNumber && (
                                                    <span className="font-mono text-[11px] text-muted-foreground">
                                                        #{receipt.referenceNumber}
                                                    </span>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums text-foreground">
                                            ₱{receipt.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </TableCell>
                                        <TableCell className="py-2.5 text-right">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="default" size="icon" className="h-8 w-8 bg-primary text-primary-foreground shadow-sm hover:bg-primary/90">
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => handleOpenForm('view', receipt)}>
                                                        <Eye className="mr-2 h-4 w-4" /> View Details
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => handleOpenForm('edit', receipt)}>
                                                        <Edit className="mr-2 h-4 w-4" /> Edit
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => handlePrint(receipt)}>
                                                        <Printer className="mr-2 h-4 w-4" /> Print Preview
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => setReceiptToDelete(receipt)} className="text-destructive focus:text-destructive">
                                                        <Trash2 className="mr-2 h-4 w-4" /> Delete
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {paginatedReceipts.length === 0 && !loadingReceipts && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="h-24 text-center text-[12px] text-muted-foreground">
                                            No official receipts found.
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
                        <Button variant="outline" size="sm" onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))} disabled={currentPage === 1}>
                            <ChevronLeft className="h-4 w-4" /> Previous
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))} disabled={currentPage === totalPages}>
                            Next <ChevronRight className="h-4 w-4" />
                        </Button>
                    </div>
                </CardFooter>
            </Card>

            {/* Form Dialog */}
            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-5xl no-print" onInteractOutside={e => e.preventDefault()}>
                    <DialogHeader>
                        <DialogTitle>{formMode === 'add' ? 'New Official Receipt' : formMode === 'edit' ? 'Edit Official Receipt' : 'View Official Receipt'}</DialogTitle>
                        <DialogDescription>Yamashita Mold Philippines ERP Accounting System</DialogDescription>
                    </DialogHeader>
                    <div className="max-h-[70vh] overflow-y-auto pr-4 space-y-4">
                        <Card>
                            <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="receiptNumber">Receipt Number</Label>
                                    <Input id="receiptNumber" value={formData.receiptNumber || ''} readOnly className="bg-muted" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="date">Receipt Date</Label>
                                    <Popover>
                                        <PopoverTrigger asChild disabled={formMode === 'view'}>
                                            <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                <CalendarIcon className="mr-2 h-4 w-4" />
                                                {formData.date ? format(parseISO(formData.date), 'PPP') : <span>Pick date</span>}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0">
                                            <Calendar
                                                mode="single"
                                                selected={formData.date ? parseISO(formData.date) : new Date()}
                                                onSelect={(d) => handleFormChange('date', d ? format(d, 'yyyy-MM-dd') : '')}
                                                initialFocus
                                            />
                                        </PopoverContent>
                                    </Popover>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="receivedFrom">Received From (Customer)</Label>
                                    <Input id="receivedFrom" value={formData.receivedFrom || ''} onChange={e => handleFormChange('receivedFrom', e.target.value)} readOnly={formMode === 'view'} placeholder="Customer or payor name" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="paymentMethod">Payment Method</Label>
                                    <Select value={formData.paymentMethod} onValueChange={v => handleFormChange('paymentMethod', v)} disabled={formMode === 'view'}>
                                        <SelectTrigger id="paymentMethod"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Cash">Cash</SelectItem>
                                            <SelectItem value="Check">Check</SelectItem>
                                            <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                                            <SelectItem value="Other">Other</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="referenceNumber">Reference Number (Optional)</Label>
                                    <Input id="referenceNumber" value={formData.referenceNumber || ''} onChange={e => handleFormChange('referenceNumber', e.target.value)} readOnly={formMode === 'view'} placeholder="Check # or Transfer Reference" />
                                </div>
                                <div className="md:col-span-3 space-y-2">
                                    <Label htmlFor="description">Particulars / Description</Label>
                                    <Textarea id="description" value={formData.description || ''} onChange={e => handleFormChange('description', e.target.value)} readOnly={formMode === 'view'} placeholder="Explanation of collections..." />
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between">
                                <CardTitle className="text-lg">Accounting Distribution</CardTitle>
                                {formMode !== 'view' && (
                                    <Button variant="outline" size="sm" onClick={addSplit} className="bg-green-600 hover:bg-green-700 text-white">
                                        <PlusCircle className="mr-1 h-3.5 w-3.5" /> Add Account
                                    </Button>
                                )}
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[35%]">Account</TableHead>
                                            <TableHead className="w-[15%]">Debit</TableHead>
                                            <TableHead className="w-[15%]">Credit</TableHead>
                                            <TableHead className="w-[35%]">Description</TableHead>
                                            {formMode !== 'view' && <TableHead className="w-[40px]"></TableHead>}
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {formData.splits?.map(split => (
                                            <TableRow key={split.id}>
                                                <TableCell>
                                                    <AccountCombobox
                                                        accounts={sortedAccounts}
                                                        loading={loadingAccounts}
                                                        value={split.accountId}
                                                        onChange={(v) => handleSplitChange(split.id, 'accountId', v)}
                                                        disabled={formMode === 'view'}
                                                    />
                                                </TableCell>
                                                <TableCell>
                                                    <CurrencyInput value={split.debit} onValueChange={num => handleSplitChange(split.id, 'debit', num)} disabled={formMode === 'view' || (split.credit || 0) > 0} />
                                                </TableCell>
                                                <TableCell>
                                                    <CurrencyInput value={split.credit} onValueChange={num => handleSplitChange(split.id, 'credit', num)} disabled={formMode === 'view' || (split.debit || 0) > 0} />
                                                </TableCell>
                                                <TableCell>
                                                    <Input placeholder="Distribution detail" value={split.description} onChange={e => handleSplitChange(split.id, 'description', e.target.value)} readOnly={formMode === 'view'} />
                                                </TableCell>
                                                {formMode !== 'view' && (
                                                    <TableCell>
                                                        <Button variant="ghost" size="icon" className="text-red-500" onClick={() => removeSplit(split.id)}><Trash2 className="h-4 w-4" /></Button>
                                                    </TableCell>
                                                )}
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>

                                <div className="mt-4 flex flex-col items-end gap-1.5 font-semibold pr-12">
                                    <div className="flex justify-between w-60 text-sm">
                                        <span>Total Debit:</span>
                                        <span>₱{totalDebit.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                                    </div>
                                    <div className="flex justify-between w-60 text-sm">
                                        <span>Total Credit:</span>
                                        <span>₱{totalCredit.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                                    </div>
                                    <div className={cn("flex justify-between w-60 border-t pt-1.5 text-base font-bold", totalDebit.toFixed(2) === totalCredit.toFixed(2) ? "text-green-600" : "text-red-600")}>
                                        <span>Difference:</span>
                                        <span>₱{(totalDebit - totalCredit).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                    <DialogFooter className="pt-4 border-t">
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>{formMode === 'view' ? 'Close' : 'Cancel'}</Button>
                        {formMode !== 'view' && (
                            <Button onClick={handleSave}>Save Changes</Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Print Preview Dialog */}
            <Dialog open={isPrintOpen} onOpenChange={setIsPrintOpen}>
                <DialogContent className="max-w-4xl no-print">
                    <DialogHeader>
                        <DialogTitle>Receipt Print Preview</DialogTitle>
                        <DialogDescription>Check formatting and click Print to trigger system paper dialog.</DialogDescription>
                    </DialogHeader>
                    
                    <div className="border p-8 bg-white text-black font-sans shadow-inner rounded-md" id="printable-receipt-area">
                        <div className="flex justify-between items-start border-b-2 border-black pb-4">
                            <div>
                                <h1 className="text-2xl font-bold tracking-tight text-foreground">YAMASHITA MOLD PHILIPPINES</h1>
                                <p className="text-xs text-muted-foreground uppercase">Cavite Light Industrial Park, Silang, Cavite</p>
                                <p className="text-xs text-muted-foreground">Tel: (046) 430-1234</p>
                            </div>
                            <div className="text-right">
                                <h2 className="text-xl font-extrabold text-green-700 tracking-wider">OFFICIAL RECEIPT</h2>
                                <p className="text-sm font-semibold mt-1">OR No: <span className="underline">{selectedReceiptForPrint?.receiptNumber}</span></p>
                                <p className="text-xs text-muted-foreground">Date: {selectedReceiptForPrint?.date && format(parseISO(selectedReceiptForPrint.date), 'MMMM dd, yyyy')}</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-y-3 gap-x-6 py-6 border-b text-sm">
                            <div>
                                <span className="text-muted-foreground block text-xs font-semibold uppercase">Received From (Payor)</span>
                                <span className="font-bold text-foreground text-base">{selectedReceiptForPrint?.receivedFrom}</span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block text-xs font-semibold uppercase">Payment Method</span>
                                <span className="font-bold text-foreground">{selectedReceiptForPrint?.paymentMethod}</span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block text-xs font-semibold uppercase">Reference / Doc No.</span>
                                <span className="font-bold text-foreground font-mono">{selectedReceiptForPrint?.referenceNumber || 'N/A'}</span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block text-xs font-semibold uppercase">Total Amount Paid</span>
                                <span className="font-bold text-foreground text-base">₱{selectedReceiptForPrint?.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                            </div>
                        </div>

                        <div className="py-4 border-b text-sm">
                            <span className="text-muted-foreground block text-xs font-semibold uppercase mb-1">Particulars / Explanation</span>
                            <p className="text-foreground/80 leading-relaxed font-medium">{selectedReceiptForPrint?.description || "No particulars provided."}</p>
                        </div>

                        <div className="py-6 border-b">
                            <span className="text-muted-foreground block text-xs font-semibold uppercase mb-2">Accounting Entries Distribution</span>
                            <table className="w-full text-xs text-left border-collapse border border-input">
                                <thead>
                                    <tr className="bg-muted text-foreground/80">
                                        <th className="border p-2">Account Title</th>
                                        <th className="border p-2 w-[15%] text-right">Debit</th>
                                        <th className="border p-2 w-[15%] text-right">Credit</th>
                                        <th className="border p-2">Line Particulars</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {selectedReceiptForPrint?.splits.map((split, index) => {
                                        const acc = accounts?.find(a => a.id === split.accountId);
                                        return (
                                            <tr key={index} className="hover:bg-muted/40">
                                                <td className="border p-2 font-medium">{acc ? `${acc.code} - ${acc.name}` : 'N/A'}</td>
                                                <td className="border p-2 text-right font-mono">{split.debit > 0 ? `₱${split.debit.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '-'}</td>
                                                <td className="border p-2 text-right font-mono">{split.credit > 0 ? `₱${split.credit.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '-'}</td>
                                                <td className="border p-2 text-muted-foreground">{split.description}</td>
                                            </tr>
                                        );
                                    })}
                                    <tr className="font-bold bg-muted/40">
                                        <td className="border p-2 text-right">TOTAL</td>
                                        <td className="border p-2 text-right font-mono">₱{selectedReceiptForPrint?.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                                        <td className="border p-2 text-right font-mono">₱{selectedReceiptForPrint?.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                                        <td className="border p-2"></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <div className="grid grid-cols-2 gap-8 pt-12 text-center text-xs">
                            <div className="space-y-6">
                                <div className="border-b border-black h-8"></div>
                                <span className="font-semibold uppercase text-muted-foreground block">Received By (Signature over Printed Name)</span>
                            </div>
                            <div className="space-y-6">
                                <div className="border-b border-black h-8"></div>
                                <span className="font-semibold uppercase text-muted-foreground block">Authorized Representative</span>
                            </div>
                        </div>
                    </div>

                    <DialogFooter className="no-print pt-4 border-t">
                        <Button variant="outline" onClick={() => setIsPrintOpen(false)}>Close</Button>
                        <Button onClick={executePrint} className="bg-primary text-white"><Printer className="mr-2 h-4 w-4" /> Print Document</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!receiptToDelete} onOpenChange={open => !open && setReceiptToDelete(null)}>
                <AlertDialogContent className="no-print">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the Official Receipt <span className="font-semibold text-destructive">{receiptToDelete?.receiptNumber}</span> and remove its linked ledger entries.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/95">Delete Permanently</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
