
'use client';

import React from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { PlusCircle, Edit, Trash2, MoreHorizontal, Settings, BookText, Search, Loader2, ChevronsUpDown, Check, ChevronDown, ChevronRight as ChevronRightIcon, RefreshCw, GitBranch } from "lucide-react";
import { useCollection, addDocument, updateDocument, deleteDocument, writeBatchOperation } from '@/lib/firestore';
import { getDb } from '@/lib/firebase/config';
import { collection, getDocs } from 'firebase/firestore';
import { accountingService } from '@/lib/services/accounting';
import type { Account, AccountType } from '@/lib/chartOfAccountsData';
import { initialAccountTypes, initialChartOfAccounts } from '@/lib/chartOfAccountsData';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn, formatCurrency } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import Link from 'next/link';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import { recalculateAccountBalances, recalculateSingleAccountBalance } from '@/lib/cloudFunctions';
import { AccountCombobox } from '@/components/shared/account-combobox';
import { Checkbox } from '@/components/ui/checkbox';

export default function ChartOfAccountsPage() {
    const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: accountTypes, loading: loadingTypes } = useCollection<AccountType>('accountTypes');

    const [isFormOpen, setIsFormOpen] = React.useState(false);
    const [isTypesManagerOpen, setIsTypesManagerOpen] = React.useState(false);
    const [formMode, setFormMode] = React.useState<'add' | 'edit'>('add');
    const [formData, setFormData] = React.useState<Partial<Account>>({});
    const [accountToDelete, setAccountToDelete] = React.useState<Account | null>(null);

    const [newAccountTypeName, setNewAccountTypeName] = React.useState('');
    const [newAccountTypeCode, setNewAccountTypeCode] = React.useState('');

    const [typeToEdit, setTypeToEdit] = React.useState<{ id: string, name: string, code: string } | null>(null);
    const [editTypeName, setEditTypeName] = React.useState('');
    const [editTypeCode, setEditTypeCode] = React.useState('');

    const [searchTerm, setSearchTerm] = React.useState('');
    const [typeFilter, setTypeFilter] = React.useState('all');
    const [openCollapsibles, setOpenCollapsibles] = React.useState<string[]>([]);
    const [isRefreshing, setIsRefreshing] = React.useState(false);
    const [showMainAccountsOnly, setShowMainAccountsOnly] = React.useState(false);

    const [isReconciling, setIsReconciling] = React.useState(false);
    const [discrepancies, setDiscrepancies] = React.useState<{ accountId: string; accountName: string; currentBalance: number; calculatedBalance: number }[]>([]);
    const [isReconcileDialogOpen, setIsReconcileDialogOpen] = React.useState(false);

    const { toast } = useToast();

    React.useEffect(() => {
        // One-time data seeding if collections are empty
        const seedDatabase = async () => {
            if (!loadingTypes && accountTypes.length === 0) {
                console.log("Seeding Account Types...");
                await writeBatchOperation(async (batch) => {
                    initialAccountTypes.forEach(type => {
                        addDocument('accountTypes', type, batch);
                    });
                });
            }
            if (!loadingAccounts && accounts.length === 0 && accountTypes.length > 0) {
                console.log("Seeding Chart of Accounts...");
                await writeBatchOperation(async (batch) => {
                    initialChartOfAccounts.forEach(account => {
                        addDocument('accounts', account, batch);
                    });
                });
                toast({
                    title: "Chart of Accounts Initialized",
                    description: "Default accounts have been added to the system.",
                });
            }
        };
        seedDatabase();
    }, [loadingAccounts, loadingTypes, accounts, accountTypes, toast]);


    const groupedAndSortedAccounts = React.useMemo(() => {
        if (!accounts || !accountTypes) return [];

        let filteredAccounts = accounts;

        if (showMainAccountsOnly) {
            filteredAccounts = filteredAccounts.filter(acc => !acc.parentId);
        }

        if (typeFilter !== 'all') {
            filteredAccounts = filteredAccounts.filter(acc => acc.type === typeFilter);
        }

        if (searchTerm) {
            filteredAccounts = filteredAccounts.filter(acc =>
                acc.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                acc.code.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }

        const sortedAccountTypes = [...accountTypes].sort((a, b) => a.code.localeCompare(b.code));
        const result: { type: string; accounts: Account[] }[] = [];

        sortedAccountTypes.forEach(type => {
            const typeAccounts = filteredAccounts.filter(acc => acc.type === type.name);
            if (typeAccounts.length === 0) return;

            const rootAccounts = typeAccounts.filter(acc => !acc.parentId);

            const allDescendants: Account[] = [];
            const processedIds = new Set<string>();

            const flatten = (acc: any, level: number) => {
                if (processedIds.has(acc.id)) return;
                allDescendants.push({ ...acc, level } as any);
                processedIds.add(acc.id);
                const children = filteredAccounts.filter(child => child.parentId === acc.id)
                    .sort((a, b) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true }));
                children.forEach(child => flatten(child, level + 1));
            };

            rootAccounts.sort((a, b) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true })).forEach(acc => flatten(acc, 0));

            if (allDescendants.length > 0) {
                result.push({ type: type.name, accounts: allDescendants });
            }
        });

        return result;
    }, [accounts, accountTypes, searchTerm, typeFilter, showMainAccountsOnly]);


    React.useEffect(() => {
        // When the data loads or changes, set all collapsibles to be open by default.
        setOpenCollapsibles(groupedAndSortedAccounts.map(g => g.type));
    }, [groupedAndSortedAccounts]);

    const getRollupBalance = React.useCallback((accountId: string) => {
        if (!accounts) return 0;
        let total = 0;
        const traverse = (id: string) => {
            const acc = accounts.find(a => a.id === id);
            if (acc) {
                total += (acc.balance || 0);
                const children = accounts.filter(a => a.parentId === id);
                children.forEach(c => traverse(c.id));
            }
        };
        traverse(accountId);
        return total;
    }, [accounts]);

    const handleOpenForm = (mode: 'add' | 'edit', account?: Account, asSubAccount = false) => {
        setFormMode(mode);
        if (mode === 'edit' && account) {
            setFormData(account);
        } else { // add mode
            const nextCode = Math.max(...(accounts || []).map(a => parseInt(a.code)).filter(Number.isFinite), 0) + 10;
            let initialData: Partial<Account> = { code: nextCode.toString(), status: 'active', balance: 0, parentId: null, isSystemAccount: false };
            if (asSubAccount && account) {
                initialData.parentId = account.id;
                initialData.type = account.type;
            }
            setFormData(initialData);
        }
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof Omit<Account, 'id' | 'balance'>, value: any) => {
        const newFormData = { ...formData, [field]: value };
        if (field === 'type') {
            newFormData.parentId = null; // Reset parent when type changes
        }
        if (field === 'parentId' && (value === 'null' || !value)) {
            newFormData.parentId = null;
        }
        setFormData(newFormData);
    };

    const handleSave = async () => {
        if (!formData.name || !formData.code || !formData.type) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill all required fields.' });
            return;
        }

        const dataToSave = { ...formData };
        if (dataToSave.parentId === undefined) {
            dataToSave.parentId = null;
        }

        const { id, ...finalData } = dataToSave;

        if (formMode === 'add') {
            await addDocument('accounts', finalData);
            toast({ title: 'Success', description: 'New account created.' });
        } else {
            if (!id) return;
            await updateDocument('accounts', id, finalData);
            toast({ title: 'Success', description: 'Account updated.' });
        }
        setIsFormOpen(false);
    };

    const handleDelete = async () => {
        if (!accountToDelete || !accountToDelete.id) return;

        if (accounts.some(acc => acc.parentId === accountToDelete.id)) {
            toast({ variant: 'destructive', title: 'Error', description: 'Cannot delete an account with sub-accounts.' });
            setAccountToDelete(null);
            return;
        }

        try {
            // Check for referential integrity
            await accountingService.validateAccountDeletion(accountToDelete.id);

            await deleteDocument('accounts', accountToDelete.id);
            toast({ variant: 'destructive', title: "Account Deleted", description: "Account has been removed." });
        } catch (error: any) {
            console.error(error);
            toast({
                variant: 'destructive',
                title: 'Cannot Delete Account',
                description: error.message || 'This account is likely invalid or in use.'
            });
        }
        setAccountToDelete(null);
    };

    const handleToggleStatus = async () => {
        if (!formData.id) return;
        const newStatus = formData.status === 'active' ? 'inactive' : 'active';
        await updateDocument('accounts', formData.id, { status: newStatus });
        toast({ title: "Status Updated", description: `Account has been ${newStatus === 'active' ? 'enabled' : 'disabled'}.` });
        setIsFormOpen(false);
    }

    const getParentName = (parentId: string | null | undefined) => {
        if (!parentId) return '-';
        return accounts.find(acc => acc.id === parentId)?.name || 'N/A';
    }

    const parentAccountOptions = React.useMemo(() => {
        if (!formData.type) return [];
        return accounts
            .filter(acc => acc.type === formData.type && acc.id !== formData.id)
            .sort((a, b) => a.code.localeCompare(b.code));
    }, [formData.type, formData.id, accounts]);


    const handleAddAccountType = async () => {
        if (!newAccountTypeName.trim() || !newAccountTypeCode.trim()) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please provide both type name and code.' });
            return;
        }
        const newType = {
            name: newAccountTypeName.trim(),
            code: newAccountTypeCode.trim(),
            isSystem: false
        };
        if (accountTypes.some(at => at.name.toLowerCase() === newType.name.toLowerCase() || at.code === newType.code)) {
            toast({ variant: 'destructive', title: 'Error', description: 'Account type name or code already exists.' });
            return;
        }
        await addDocument('accountTypes', newType);
        setNewAccountTypeName('');
        setNewAccountTypeCode('');
        toast({ title: 'Success', description: `Account type "${newType.name}" added.` });
    }

    const handleDeleteAccountType = async (typeId: string, typeName: string) => {
        if (accounts.some(acc => acc.type === typeName)) {
            toast({ variant: 'destructive', title: 'Error', description: 'Cannot delete an account type that is currently in use.' });
            return;
        }
        await deleteDocument('accountTypes', typeId);
        toast({ variant: 'destructive', title: 'Success', description: 'Account type deleted.' });
    }

    const handleOpenEditTypeDialog = (type: any) => {
        setTypeToEdit(type);
        setEditTypeName(type.name);
        setEditTypeCode(type.code);
    };

    const handleSaveAccountType = async () => {
        if (!typeToEdit || !editTypeName.trim() || !editTypeCode.trim()) {
            toast({ variant: 'destructive', title: 'Error', description: 'Name and code cannot be empty.' });
            return;
        }

        await updateDocument('accountTypes', typeToEdit.id, { name: editTypeName.trim(), code: editTypeCode.trim() });

        toast({ title: 'Success', description: 'Account type updated successfully.' });
        setTypeToEdit(null);
    }

    const handleToggleCollapsible = (type: string) => {
        setOpenCollapsibles(prev =>
            prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]
        );
    };

    const handleRefreshBalances = async () => {
        setIsRefreshing(true);
        toast({
            title: "Refreshing Balances...",
            description: "Recalculating all account balances from journal entries. This may take a moment."
        });

        try {
            const result = await recalculateAccountBalances();
            if (result.success) {
                toast({
                    title: "Balances Refreshed",
                    description: `${result.updatedCount} accounts have been updated successfully.`,
                });
            } else {
                throw new Error(result.message);
            }
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: "Refresh Failed",
                description: error.message || "An unexpected error occurred while refreshing balances.",
            });
        } finally {
            setIsRefreshing(false);
        }
    };

    const handleRecalculateSingle = async (account: Account) => {
        toast({
            title: `Recalculating ${account.name}...`,
            description: `Fetching all journal entries to update the balance.`
        });

        try {
            const result = await recalculateSingleAccountBalance({ accountId: account.id });
            if (result.success) {
                toast({
                    title: "Recalculation Complete",
                    description: `${account.name}'s balance has been updated to ${formatCurrency(result.newBalance)}.`,
                });
            } else {
                throw new Error(result.message);
            }
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: "Recalculation Failed",
                description: error.message || "An unexpected error occurred.",
            });
        }
    };


    const [isResetConfirmOpen, setIsResetConfirmOpen] = React.useState(false);

    const handleResetAllBalances = async () => {
        setIsRefreshing(true);
        toast({
            title: "Resetting Balances...",
            description: "Resetting all account balances to 0 and clearing journal entries. Please wait."
        });

        try {
            const db = getDb();
            
            // Get all journal entries to delete
            const journalEntriesRef = collection(db, 'journalEntries');
            const journalSnap = await getDocs(journalEntriesRef);

            await writeBatchOperation(async (batch) => {
                // Reset all account balances to 0
                accounts.forEach(account => {
                    updateDocument('accounts', account.id, { balance: 0 }, batch);
                });
                
                // Delete all journal entries
                journalSnap.docs.forEach(journalDoc => {
                    deleteDocument('journalEntries', journalDoc.id, batch);
                });
            });

            toast({
                title: "Reset Successful",
                description: `All account balances set to 0, and ${journalSnap.size} journal entries deleted.`,
            });
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: "Reset Failed",
                description: error.message || "An unexpected error occurred while resetting balances.",
            });
        } finally {
            setIsRefreshing(false);
            setIsResetConfirmOpen(false);
        }
    };

    const handleReconcile = async () => {
        setIsReconciling(true);
        toast({
            title: "Running Reconciliation...",
            description: "Calculating ledger totals and checking Firestore balances."
        });
        try {
            const found = await accountingService.reconcileBalances(accounts || []);
            setDiscrepancies(found);
            setIsReconcileDialogOpen(true);
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Reconciliation Failed',
                description: error.message || 'An error occurred during reconciliation.',
            });
        } finally {
            setIsReconciling(false);
        }
    };

    const handleFixBalances = async () => {
        setIsReconciling(true);
        try {
            await accountingService.fixBalances(discrepancies);
            toast({
                title: 'Balances Corrected',
                description: `${discrepancies.length} account balances fixed successfully.`,
            });
            setIsReconcileDialogOpen(false);
            setDiscrepancies([]);
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Correction Failed',
                description: error.message || 'An error occurred while correcting balances.',
            });
        } finally {
            setIsReconciling(false);
        }
    };

    return (
        <>
            <Card>
                <CardHeader>
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div>
                            <CardTitle>Chart of Accounts</CardTitle>
                            <CardDescription>Manage your company's financial accounts and categories.</CardDescription>
                        </div>
                        <div className="flex items-center gap-2 w-full md:w-auto">
                            <Button variant="outline" className='text-destructive border-destructive hover:bg-destructive/10' onClick={() => setIsResetConfirmOpen(true)} disabled={isRefreshing || isReconciling}>
                                <Trash2 className="mr-2 h-4 w-4" /> Reset All Balances
                            </Button>
                            <Button variant="outline" onClick={handleRefreshBalances} disabled={isRefreshing || isReconciling}>
                                {isRefreshing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                                Refresh Balances
                            </Button>
                            <Button variant="outline" className="border-primary text-primary hover:bg-primary/5" onClick={handleReconcile} disabled={isRefreshing || isReconciling}>
                                {isReconciling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                                Reconcile Balances
                            </Button>
                            <Button variant="outline" onClick={() => setIsTypesManagerOpen(true)}>
                                <Settings className="mr-2 h-4 w-4" /> Manage Types
                            </Button>
                            <Button onClick={() => handleOpenForm('add')} className="w-full md:w-auto">
                                <PlusCircle className="mr-2 h-4 w-4" /> Create Account
                            </Button>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 pt-4">
                        <div className="relative flex-1">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Search accounts by name or code..."
                                className="pl-8"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                        <Select value={typeFilter} onValueChange={setTypeFilter}>
                            <SelectTrigger className="w-[200px]">
                                <SelectValue placeholder="Filter by type..." />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Account Types</SelectItem>
                                {accountTypes.sort((a, b) => a.code.localeCompare(b.code)).map(type => (
                                    <SelectItem key={type.id} value={type.name}>
                                        {type.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <div className="flex items-center space-x-2">
                            <Checkbox id="main-accounts-filter" checked={showMainAccountsOnly} onCheckedChange={(checked) => setShowMainAccountsOnly(Boolean(checked))} />
                            <Label htmlFor="main-accounts-filter">Show Main Accounts Only</Label>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="border rounded-lg">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[120px]">Code</TableHead>
                                    <TableHead className="w-2/5">Name</TableHead>
                                    <TableHead>Parent Account</TableHead>
                                    <TableHead className="text-right">Balance</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right w-[100px]">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            {loadingAccounts || loadingTypes ? (
                                <TableBody>
                                    <TableRow>
                                        <TableCell colSpan={6} className="text-center h-24">
                                            <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                                        </TableCell>
                                    </TableRow>
                                </TableBody>
                            ) : groupedAndSortedAccounts.length > 0 ? groupedAndSortedAccounts.map((group) => (
                                <Collapsible asChild key={group.type} open={openCollapsibles.includes(group.type)} onOpenChange={() => handleToggleCollapsible(group.type)}>
                                    <tbody data-state={openCollapsibles.includes(group.type) ? 'open' : 'closed'}>
                                        <CollapsibleTrigger asChild>
                                            <TableRow className="bg-muted hover:bg-muted/80 cursor-pointer">
                                                <TableCell colSpan={3} className="font-extrabold text-base py-3 tracking-wider">
                                                    <div className="flex items-center gap-2">
                                                        {openCollapsibles.includes(group.type) ? <ChevronDown className="h-5 w-5" /> : <ChevronRightIcon className="h-5 w-5" />}
                                                        {group.type.toUpperCase() === 'LIABILITY' ? 'LIABILITIES' : group.type.toUpperCase()}
                                                    </div>
                                                </TableCell>
                                                <TableCell className={cn("text-right font-extrabold font-mono text-base", group.accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0) < 0 && "text-destructive")}>
                                                    ₱{group.accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </TableCell>
                                                <TableCell colSpan={2}></TableCell>
                                            </TableRow>
                                        </CollapsibleTrigger>
                                        {(group.accounts as (Account & { level: number })[]).map((account) => (
                                            <CollapsibleContent asChild key={account.id}>
                                                <TableRow>
                                                    <TableCell>{account.code}</TableCell>
                                                    <TableCell style={{ paddingLeft: `${account.level * 2 + 1}rem` }}>{account.name}</TableCell>
                                                    <TableCell className="text-muted-foreground">{getParentName(account.parentId)}</TableCell>
                                                    <TableCell className={cn("text-right font-mono", getRollupBalance(account.id) < 0 && "text-destructive")}>₱{getRollupBalance(account.id).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                                    <TableCell>
                                                        <Badge variant={account.status === 'active' ? 'secondary' : 'outline'} className={cn('font-normal', account.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-muted text-foreground/80')}>
                                                            {account.status === 'active' ? 'Active' : 'Inactive'}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <DropdownMenu>
                                                            <DropdownMenuTrigger asChild>
                                                                <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                                                            </DropdownMenuTrigger>
                                                            <DropdownMenuContent align="end">
                                                                <DropdownMenuItem asChild>
                                                                    <Link href={`/dashboard/accounting/ledger-summary?accountId=${account.id}`}>
                                                                        <BookText className="mr-2 h-4 w-4" /> Transaction Summary
                                                                    </Link>
                                                                </DropdownMenuItem>
                                                                <DropdownMenuItem onClick={() => handleOpenForm('add', account, true)}>
                                                                    <GitBranch className="mr-2 h-4 w-4" /> Add Sub-account
                                                                </DropdownMenuItem>
                                                                <DropdownMenuItem onClick={() => handleOpenForm('edit', account)}>
                                                                    <Edit className="mr-2 h-4 w-4" /> Edit
                                                                </DropdownMenuItem>
                                                                <DropdownMenuItem onClick={() => handleRecalculateSingle(account)}>
                                                                    <RefreshCw className="mr-2 h-4 w-4" /> Recalculate
                                                                </DropdownMenuItem>
                                                                {!account.isSystemAccount && (
                                                                    <>
                                                                        <DropdownMenuSeparator />
                                                                        <DropdownMenuItem onClick={() => setAccountToDelete(account)} className="text-destructive focus:text-destructive">
                                                                            <Trash2 className="mr-2 h-4 w-4" /> Delete
                                                                        </DropdownMenuItem>
                                                                    </>
                                                                )}
                                                            </DropdownMenuContent>
                                                        </DropdownMenu>
                                                    </TableCell>
                                                </TableRow>
                                            </CollapsibleContent>
                                        ))}
                                    </tbody>
                                </Collapsible>
                            )) : (
                                <TableBody>
                                    <TableRow>
                                        <TableCell colSpan={6} className="text-center h-24">
                                            No accounts found.
                                        </TableCell>
                                    </TableRow>
                                </TableBody>
                            )}
                        </Table>
                    </div>
                </CardContent>
            </Card>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{formMode === 'add' ? 'Create New Account' : 'Edit Account'}</DialogTitle>
                        <DialogDescription>
                            {formMode === 'add' ? 'Fill in the details for the new financial account.' : `Editing account: ${formData.name}`}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="code">Account Code</Label>
                                <Input id="code" value={formData.code || ''} onChange={e => handleFormChange('code', e.target.value)} placeholder="e.g., 1110" />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="name">Account Name</Label>
                                <Input id="name" value={formData.name || ''} onChange={e => handleFormChange('name', e.target.value)} placeholder="e.g., Cash on Hand" />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="type">Account Type</Label>
                            <Select value={formData.type} onValueChange={v => handleFormChange('type', v)}>
                                <SelectTrigger id="type"><SelectValue placeholder="Select a type" /></SelectTrigger>
                                <SelectContent>
                                    {accountTypes.sort((a, b) => a.code.localeCompare(b.code)).map(type => (
                                        <SelectItem key={type.id} value={type.name}>
                                            {type.code} - {type.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="parentId">Parent Account (Optional)</Label>
                            <AccountCombobox
                                accounts={parentAccountOptions}
                                value={formData.parentId || ''}
                                onChange={(value) => handleFormChange('parentId', value)}
                                disabled={!formData.type}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="description">Description (Optional)</Label>
                            <Textarea id="description" value={formData.description || ''} onChange={e => handleFormChange('description', e.target.value)} placeholder="Enter a brief description of the account's purpose..." />
                        </div>
                    </div>
                    <DialogFooter>
                        {formMode === 'edit' && (
                            <Button
                                variant={formData.status === 'active' ? 'destructive' : 'secondary'}
                                className={cn(formData.status === 'active' ? 'mr-auto' : 'mr-auto')}
                                onClick={handleToggleStatus}
                            >
                                {formData.status === 'active' ? 'Disable Account' : 'Enable Account'}
                            </Button>
                        )}
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave}>Save Changes</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!accountToDelete} onOpenChange={(open) => !open && setAccountToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the account: <span className="font-semibold">{accountToDelete?.name}</span>. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={isResetConfirmOpen} onOpenChange={setIsResetConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Reset All Balances?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will reset the balance of <span className="font-bold text-destructive">ALL ACCOUNTS</span> to 0. This typically should only be done if you are clearing test data or starting a fresh fiscal year.
                            <br /><br />
                            <span className="font-bold">This action cannot be undone.</span>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleResetAllBalances} className="bg-destructive hover:bg-destructive/90">
                            Reset All to 0
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={isTypesManagerOpen} onOpenChange={setIsTypesManagerOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Manage Account Types</DialogTitle>
                        <DialogDescription>
                            Add, view, or remove custom account types. System types cannot be removed.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label>New Account Type</Label>
                            <div className="flex gap-2">
                                <Input
                                    id="new-account-type-code"
                                    placeholder="Code (e.g., 5300)"
                                    value={newAccountTypeCode}
                                    onChange={(e) => setNewAccountTypeCode(e.target.value)}
                                />
                                <Input
                                    id="new-account-type-name"
                                    placeholder="Type Name (e.g., Other Assets)"
                                    className="flex-grow"
                                    value={newAccountTypeName}
                                    onChange={(e) => setNewAccountTypeName(e.target.value)}
                                />
                                <Button onClick={handleAddAccountType}>Add</Button>
                            </div>
                        </div>
                        <Separator />
                        <div className="rounded-md border max-h-60 overflow-y-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Code</TableHead>
                                        <TableHead>Type Name</TableHead>
                                        <TableHead className="text-right w-[80px]">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {accountTypes.map(type => (
                                        <TableRow key={type.id}>
                                            <TableCell>{type.code}</TableCell>
                                            <TableCell>{type.name}</TableCell>
                                            <TableCell className="text-right">
                                                {type.isSystem ? (
                                                    <Badge variant="outline">System</Badge>
                                                ) : (
                                                    <div className="flex justify-end">
                                                        <Button variant="ghost" size="icon" onClick={() => handleOpenEditTypeDialog(type)}>
                                                            <Edit className="h-4 w-4" />
                                                        </Button>
                                                        <Button variant="ghost" size="icon" onClick={() => handleDeleteAccountType(type.id, type.name)}>
                                                            <Trash2 className="h-4 w-4 text-destructive" />
                                                        </Button>
                                                    </div>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsTypesManagerOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!typeToEdit} onOpenChange={(open) => !open && setTypeToEdit(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit Account Type</DialogTitle>
                        <DialogDescription>
                            Update the code and name for the custom account type.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="edit-type-code">Account Type Code</Label>
                            <Input id="edit-type-code" value={editTypeCode} onChange={(e) => setEditTypeCode(e.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="edit-type-name">Account Type Name</Label>
                            <Input id="edit-type-name" value={editTypeName} onChange={(e) => setEditTypeName(e.target.value)} />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setTypeToEdit(null)}>Cancel</Button>
                        <Button onClick={handleSaveAccountType}>Save Changes</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <Dialog open={isReconcileDialogOpen} onOpenChange={setIsReconcileDialogOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Reconcile Ledger Balances</DialogTitle>
                        <DialogDescription>
                            Compare Firestore-denormalized values with actual calculated balances from all journal entries.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                        {discrepancies.length === 0 ? (
                            <div className="text-center py-6 space-y-2">
                                <div className="text-emerald-600 font-bold text-lg">✓ Perfect Match</div>
                                <div className="text-xs text-muted-foreground">All account balances match the ledger splits perfectly. No discrepancies found.</div>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="text-xs text-warning font-semibold">
                                    Found {discrepancies.length} discrepancy(ies) between cached balances and the ledger totals:
                                </div>
                                <div className="max-h-48 overflow-y-auto border rounded-md p-2 divide-y text-xs">
                                    {discrepancies.map((d, index) => (
                                        <div key={index} className="py-1.5 flex justify-between">
                                            <div>
                                                <span className="font-semibold">{d.accountName}</span>
                                            </div>
                                            <div className="text-right font-mono">
                                                <span className="text-muted-foreground">Current: {formatCurrency(d.currentBalance)}</span>
                                                <span className="mx-1">→</span>
                                                <span className="text-primary font-bold">Ledger: {formatCurrency(d.calculatedBalance)}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                    Clicking "Correct Balances" will update the cached Firestore values to match the correct totals calculated from the journal splits.
                                </div>
                            </div>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsReconcileDialogOpen(false)}>Close</Button>
                        {discrepancies.length > 0 && (
                            <Button onClick={handleFixBalances} disabled={isReconciling} className="bg-primary hover:bg-primary/90 text-white">
                                Correct Balances
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
