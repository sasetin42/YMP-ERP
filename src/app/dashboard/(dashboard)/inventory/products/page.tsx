

'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MoreHorizontal, PlusCircle, Trash2, Search, Edit, Package, AlertTriangle, Tag, Upload, Loader2, CheckCircle, FileText, TrendingUp, TrendingDown, DollarSign, ClipboardList, Warehouse, Milestone, CalendarClock } from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from '@/hooks/use-toast';
import { useCollection, addDocument, updateDocument, deleteDocument, writeBatchOperation } from '@/lib/firestore';
import { type InventoryItem, type Category } from '@/lib/data';
import type { Account } from '@/lib/chartOfAccountsData';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

const getStockStatusBadgeVariant = (status: 'Good' | 'Warning' | 'Out of Stock') => {
    switch (status) {
        case 'Good': return 'bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-100';
        case 'Warning': return 'bg-yellow-100 text-yellow-800 border-yellow-200 hover:bg-yellow-100';
        case 'Out of Stock': return 'bg-red-100 text-red-800 border-red-200 hover:bg-red-100';
        default: return 'secondary';
    }
};

export default function ProductsPage() {
    const { data: inventory, loading: loadingInventory } = useCollection<InventoryItem>('inventory');
    const { data: categories, loading: loadingCategories } = useCollection<Category>('categories');
    const { data: partNumbers, loading: loadingPartNumbers } = useCollection<any>('partNumbers');
    const { data: chartOfAccounts, loading: loadingAccounts } = useCollection<Account>('accounts');


    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit' | 'view'>('add');
    const [formData, setFormData] = useState<Partial<InventoryItem>>({});
    const [itemToDelete, setItemToDelete] = useState<InventoryItem | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');

    const { toast } = useToast();
    const imageInputRef = useRef<HTMLInputElement>(null);
    const [isAddPartNumberOpen, setIsAddPartNumberOpen] = useState(false);
    const [newPartNumber, setNewPartNumber] = useState('');
    const [partNumberToRemove, setPartNumberToRemove] = useState<any | null>(null);


    const filteredInventory = useMemo(() => {
        return inventory.filter(item => {
            const searchMatch = (item.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                (item.code && item.code.toLowerCase().includes(searchTerm.toLowerCase()));
            const categoryMatch = categoryFilter === 'all' || item.category === categoryFilter;
            return searchMatch && categoryMatch;
        }).sort((a, b) => (a.code || '').localeCompare(b.code || ''));
    }, [inventory, searchTerm, categoryFilter]);

    const { incomeAccounts, expenseAccounts } = useMemo(() => {
        if (!chartOfAccounts) return { incomeAccounts: [], expenseAccounts: [] };
        const income = chartOfAccounts.filter(acc => acc.type === 'Revenue');
        const expense = chartOfAccounts.filter(acc => acc.type === 'Cost of Sales');
        return { incomeAccounts: income, expenseAccounts: expense };
    }, [chartOfAccounts]);


    const kpiData = useMemo(() => {
        const activeProducts = inventory.filter(item => item.quantity > 0).length;
        const totalCategories = categories.length;
        const lowStockItems = inventory.filter(item => item.quantity > 0 && item.quantity <= item.reorderLevel).length;
        const totalValue = inventory.reduce((sum, item) => sum + (item.quantity * (item.unitCost || 0)), 0);
        return { activeProducts, totalCategories, lowStockItems, totalValue };
    }, [inventory, categories]);

    const handleOpenForm = (mode: 'add' | 'edit' | 'view', item?: InventoryItem) => {
        setFormMode(mode);
        if (mode === 'edit' && item) {
            setFormData(item);
        } else if (mode === 'view' && item) {
            setFormData(item);
        } else {
            const productCodes = inventory
                .filter(c => c.code && c.code.startsWith('PROD-'))
                .map(c => parseInt(c.code.split('-')[1]));
            const nextIdNumber = productCodes.length > 0 ? Math.max(...productCodes) + 1 : 1;
            const newCode = `PROD-${String(nextIdNumber).padStart(3, '0')}`;

            setFormData({
                code: newCode,
                name: '',
                description: '',
                category: '',
                uom: 'piece',
                quantity: 0,
                unitCost: 0,
                sellingPrice: 0,
                reorderLevel: 10,
                expiryTracking: false,
                image: '',
                partNumber: '',
                incomeAccountId: '',
                expenseAccountId: '',
            });
        }
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof Omit<InventoryItem, 'id'>, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    }

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = document.createElement('img');
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 512;
                const MAX_HEIGHT = 512;
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        height *= MAX_HEIGHT / height;
                        width = MAX_HEIGHT;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0, width, height);

                const webpDataUrl = canvas.toDataURL('image/webp', 0.85);

                const sizeInBytes = atob(webpDataUrl.split(',')[1]).length;
                if (sizeInBytes > 200 * 1024) { // 200KB limit
                    toast({
                        variant: 'destructive',
                        title: 'Upload Failed',
                        description: `Image is too large (${(sizeInBytes / 1024).toFixed(1)}KB). Please use an image under 200KB.`,
                    });
                } else {
                    handleFormChange('image', webpDataUrl);
                    toast({
                        title: 'Upload Successful',
                        description: `Image optimized to WebP (${(sizeInBytes / 1024).toFixed(1)}KB).`,
                    });
                }
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
    };

    const handleSaveItem = async () => {
        if (!formData.name || !formData.category || !formData.uom || !formData.incomeAccountId || !formData.expenseAccountId) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill all required fields, including Revenue and Cost of Sales accounts.' });
            return;
        }

        const { id: toastId, update } = toast({
            title: <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Saving Product...</span></div>,
            description: "Your changes are being saved.",
        });

        try {
            const { id, ...dataToSave } = formData;

            if (formMode === 'add') {
                await addDocument('inventory', dataToSave);
            } else { // Edit mode
                if (!id) throw new Error("Item ID is missing for update.");
                await updateDocument('inventory', id, dataToSave);
            }

            setTimeout(() => {
                update({
                    id: toastId,
                    title: <div className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" /><span>Success</span></div>,
                    description: `Product ${formMode === 'add' ? 'added' : 'updated'}.`
                });
            }, 1000);
            setIsFormOpen(false);

        } catch (error) {
            console.error("Failed to save product:", error);
            update({
                id: toastId,
                variant: 'destructive',
                title: 'Error',
                description: 'Failed to save product. Please try again.',
            });
        }
    };

    const handleDeleteItem = async () => {
        if (!itemToDelete || !itemToDelete.id) return;

        await deleteDocument('inventory', itemToDelete.id);

        toast({ variant: 'destructive', title: 'Product Deleted', description: `${itemToDelete.name} has been removed.` });
        setItemToDelete(null);
    };

    const getStockStatus = (item: InventoryItem): 'Good' | 'Warning' | 'Out of Stock' => {
        if (item.quantity <= 0) return 'Out of Stock';
        if (item.quantity <= item.reorderLevel) return 'Warning';
        return 'Good';
    }

    const uomOptions = ['piece', 'ream', 'unit', 'pack', 'set', 'box', 'kg', 'liter', 'meter'];

    const handleAddPartNumber = async () => {
        if (!newPartNumber.trim()) return;
        await addDocument('partNumbers', { name: newPartNumber.trim() });
        handleFormChange('partNumber', newPartNumber.trim());
        setNewPartNumber('');
        setIsAddPartNumberOpen(false);
    };

    const handleConfirmRemovePartNumber = async () => {
        if (!partNumberToRemove) return;
        await deleteDocument('partNumbers', partNumberToRemove.id);
        setPartNumberToRemove(null);
    };

    return (
        <>
            <div className="space-y-6">
                <h1 className="text-3xl font-bold">Product Catalog</h1>
                <p className="text-muted-foreground -mt-4">Manage your inventory items, pricing, and stock levels for efficient operations.</p>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                        <Package className="h-8 w-8 text-blue-500" />
                        <div><p className="text-muted-foreground text-sm">Total Product Listing</p><p className="text-2xl font-bold">{kpiData.activeProducts}</p></div>
                    </div>
                    <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                        <Tag className="h-8 w-8 text-indigo-500" />
                        <div><p className="text-muted-foreground text-sm">Categories</p><p className="text-2xl font-bold">{kpiData.totalCategories}</p></div>
                    </div>
                    <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                        <AlertTriangle className="h-8 w-8 text-yellow-500" />
                        <div><p className="text-muted-foreground text-sm">Low Stock Items</p><p className="text-2xl font-bold">{kpiData.lowStockItems}</p></div>
                    </div>
                    <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                        <span className="text-3xl font-bold text-green-500">₱</span>
                        <div><p className="text-muted-foreground text-sm">Total Inventory Value</p><p className="text-2xl font-bold text-green-600">{kpiData.totalValue.toLocaleString('en-US', { minimumFractionDigits: 0 })}</p></div>
                    </div>
                </div>

                <Card>
                    <CardHeader>
                        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <Package className="h-6 w-6 text-primary" />
                                <div>
                                    <CardTitle>Inventory Management</CardTitle>
                                    <CardDescription>Track products, stock levels, and pricing with expiry date monitoring.</CardDescription>
                                </div>
                            </div>
                            <Button onClick={() => handleOpenForm('add')}>
                                <PlusCircle className="mr-2 h-4 w-4" /> Add Product
                            </Button>
                        </div>
                        <div className="flex flex-col md:flex-row items-center gap-2 pt-4">
                            <div className="relative flex-1 w-full">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Search products by code or name..."
                                    className="pl-8"
                                    value={searchTerm}
                                    onChange={e => setSearchTerm(e.target.value)}
                                />
                            </div>
                            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                                <SelectTrigger className="w-full md:w-[240px]">
                                    <SelectValue placeholder="All Categories" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Categories</SelectItem>
                                    {categories.map(cat => <SelectItem key={cat.id} value={cat.name}>{cat.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="whitespace-nowrap">Code</TableHead>
                                    <TableHead className="w-[30%] whitespace-nowrap">Product Name</TableHead>
                                    <TableHead className="whitespace-nowrap">Category</TableHead>
                                    <TableHead className="whitespace-nowrap">UOM</TableHead>
                                    <TableHead className="whitespace-nowrap">Unit Cost</TableHead>
                                    <TableHead className="whitespace-nowrap">Selling Price</TableHead>
                                    <TableHead className="whitespace-nowrap">Stock Status</TableHead>
                                    <TableHead className="whitespace-nowrap">Expiry Tracking</TableHead>
                                    <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredInventory.map((item) => {
                                    const status = getStockStatus(item);
                                    return (
                                        <TableRow key={item.id}>
                                            <TableCell className="font-mono text-sm whitespace-nowrap">
                                                <Button variant="link" className="p-0 h-auto" onClick={() => handleOpenForm('view', item)}>
                                                    {item.code}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="font-medium whitespace-nowrap">
                                                <div>{item.name}</div>
                                                <div className="text-xs text-muted-foreground">{item.description}</div>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap">{item.category}</TableCell>
                                            <TableCell className="whitespace-nowrap">{item.uom}</TableCell>
                                            <TableCell className="whitespace-nowrap">₱{(item.unitCost || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                            <TableCell className="whitespace-nowrap">₱{(item.sellingPrice || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                <div className="flex items-center gap-2">
                                                    <Badge variant="outline" className={cn('font-semibold', getStockStatusBadgeVariant(status))}>
                                                        {status}
                                                    </Badge>
                                                    <span className="text-sm text-muted-foreground">({item.quantity})</span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                <Badge variant={item.expiryTracking ? "default" : "secondary"} className={cn('font-semibold', item.expiryTracking ? 'bg-primary text-primary-foreground' : 'bg-gray-200 text-gray-800')}>
                                                    {item.expiryTracking ? "Yes" : "No"}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right whitespace-nowrap">
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <Button variant="ghost" size="icon">
                                                            <MoreHorizontal className="h-4 w-4" />
                                                        </Button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end">
                                                        <DropdownMenuItem onClick={() => handleOpenForm('edit', item)}>
                                                            <Edit className="mr-2 h-4 w-4" />
                                                            <span>Edit</span>
                                                        </DropdownMenuItem>
                                                        <DropdownMenuItem
                                                            onClick={() => setItemToDelete(item)}
                                                            className="text-destructive focus:text-destructive"
                                                        >
                                                            <Trash2 className="mr-2 h-4 w-4" />
                                                            <span>Delete</span>
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>{formMode === 'add' ? 'Add New Product' : (formMode === 'edit' ? 'Edit Product' : 'View Product Details')}</DialogTitle>
                    </DialogHeader>
                    <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-8 py-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="space-y-4">
                            <Avatar className="h-40 w-40 rounded-lg">
                                <AvatarImage src={formData.image} data-ai-hint="product image" />
                                <AvatarFallback className="rounded-lg"><Package className="h-16 w-16 text-muted-foreground" /></AvatarFallback>
                            </Avatar>
                            {formMode !== 'view' && (
                                <Button type="button" variant="outline" className="w-full" onClick={() => imageInputRef.current?.click()}>
                                    <Upload className="mr-2 h-4 w-4" /> Upload
                                </Button>
                            )}
                            <Input type="file" ref={imageInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
                        </div>
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label icon={Tag} htmlFor="code">Product Code</Label>
                                    <Input id="code" value={formData.code || ''} readOnly className="bg-muted" />
                                </div>
                                <div className="space-y-2">
                                    <Label icon={Package} htmlFor="name">Product Name</Label>
                                    <Input id="name" value={formData.name || ''} onChange={e => handleFormChange('name', e.target.value)} readOnly={formMode === 'view'} placeholder="e.g., Office Chair" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label icon={ClipboardList} htmlFor="partNumber">Part No.</Label>
                                <div className="flex items-center gap-2">
                                    <Select value={formData.partNumber} onValueChange={v => handleFormChange('partNumber', v)} disabled={formMode === 'view'}>
                                        <SelectTrigger id="partNumber"><SelectValue placeholder="Select a part number" /></SelectTrigger>
                                        <SelectContent>
                                            {(partNumbers || []).map((pn: any) => (
                                                <div key={pn.id} className="flex items-center justify-between pr-2">
                                                    <SelectItem value={pn.name} className="flex-grow">{pn.name}</SelectItem>
                                                    {formMode !== 'view' && (
                                                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); setPartNumberToRemove(pn) }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                                    )}
                                                </div>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {formMode !== 'view' && (
                                        <Button variant="outline" onClick={() => setIsAddPartNumberOpen(true)}><PlusCircle className="h-4 w-4" /></Button>
                                    )}
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label icon={TrendingUp} htmlFor="incomeAccountId">Revenue</Label>
                                    <Select value={formData.incomeAccountId} onValueChange={v => handleFormChange('incomeAccountId', v)} disabled={formMode === 'view'}>
                                        <SelectTrigger id="incomeAccountId"><SelectValue placeholder="Select a revenue account" /></SelectTrigger>
                                        <SelectContent>
                                            {incomeAccounts.map(acc => <SelectItem key={acc.id} value={acc.id}>{acc.code} - {acc.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label icon={DollarSign} htmlFor="sellingPrice">Selling Price</Label>
                                    <Input id="sellingPrice" type="number" value={formData.sellingPrice || ''} onChange={e => handleFormChange('sellingPrice', e.target.valueAsNumber)} readOnly={formMode === 'view'} placeholder="0.00" />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label icon={TrendingDown} htmlFor="expenseAccountId">Cost of Sales</Label>
                                    <Select value={formData.expenseAccountId} onValueChange={v => handleFormChange('expenseAccountId', v)} disabled={formMode === 'view'}>
                                        <SelectTrigger id="expenseAccountId"><SelectValue placeholder="Select a Cost of Sales account" /></SelectTrigger>
                                        <SelectContent>
                                            {expenseAccounts.map(acc => <SelectItem key={acc.id} value={acc.id}>{acc.code} - {acc.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label icon={DollarSign} htmlFor="unitCost">Unit Cost</Label>
                                    <Input id="unitCost" type="number" value={formData.unitCost || ''} onChange={e => handleFormChange('unitCost', e.target.valueAsNumber)} readOnly={formMode === 'view'} placeholder="0.00" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label icon={FileText} htmlFor="description">Description</Label>
                                <Textarea id="description" value={formData.description || ''} onChange={e => handleFormChange('description', e.target.value)} readOnly={formMode === 'view'} placeholder="Enter a brief description of the product..." />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label icon={Tag} htmlFor="category">Category</Label>
                                    <Select value={formData.category} onValueChange={v => handleFormChange('category', v)} disabled={formMode === 'view'}>
                                        <SelectTrigger id="category"><SelectValue placeholder="Select a category" /></SelectTrigger>
                                        <SelectContent>
                                            {categories.map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label icon={Milestone} htmlFor="uom">UOM</Label>
                                    <Select value={formData.uom} onValueChange={v => handleFormChange('uom', v)} disabled={formMode === 'view'}>
                                        <SelectTrigger id="uom"><SelectValue placeholder="Select UOM" /></SelectTrigger>
                                        <SelectContent>
                                            {uomOptions.map(uom => <SelectItem key={uom} value={uom}>{uom.charAt(0).toUpperCase() + uom.slice(1)}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label icon={Warehouse} htmlFor="quantity">Stock Quantity</Label>
                                    <Input id="quantity" type="number" value={formData.quantity || ''} onChange={e => handleFormChange('quantity', e.target.valueAsNumber)} readOnly={formMode === 'view'} placeholder="0" />
                                </div>
                                <div className="space-y-2">
                                    <Label icon={AlertTriangle} htmlFor="reorderLevel">Reorder Level</Label>
                                    <Input id="reorderLevel" type="number" value={formData.reorderLevel || ''} onChange={e => handleFormChange('reorderLevel', e.target.valueAsNumber)} readOnly={formMode === 'view'} placeholder="e.g., 10" />
                                </div>
                            </div>
                            <div className="flex items-center space-x-2 pt-2">
                                <Switch id="expiryTracking" checked={formData.expiryTracking} onCheckedChange={c => handleFormChange('expiryTracking', c)} disabled={formMode === 'view'} />
                                <Label icon={CalendarClock} htmlFor="expiryTracking">Enable Expiry Date Tracking</Label>
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>{formMode === 'view' ? 'Close' : 'Cancel'}</Button>
                        {formMode !== 'view' && <Button onClick={handleSaveItem}>Save Product</Button>}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the product: <span className="font-semibold">{itemToDelete?.name}</span>. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteItem} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={isAddPartNumberOpen} onOpenChange={setIsAddPartNumberOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Add New Part Number</DialogTitle>
                    </DialogHeader>
                    <div className="py-4 space-y-2">
                        <Label htmlFor="new-part-number">Part Number</Label>
                        <Input id="new-part-number" value={newPartNumber} onChange={e => setNewPartNumber(e.target.value)} placeholder="e.g., HW-00123-B" />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsAddPartNumberOpen(false)}>Cancel</Button>
                        <Button onClick={handleAddPartNumber}>Add Part No.</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!partNumberToRemove} onOpenChange={() => setPartNumberToRemove(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will remove "{partNumberToRemove?.name}" from the list of part numbers. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleConfirmRemovePartNumber} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
