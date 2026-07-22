

'use client';

import React, { useState, useMemo, useRef } from 'react';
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
import { PlusCircle, Edit, Trash2, MoreHorizontal, Search, Library, DollarSign, Calendar, BarChart2, ChevronsUpDown, Check, Upload, Package, HelpCircle } from "lucide-react";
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
import { useToast } from '@/hooks/use-toast';
import { useCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firestore';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar as CalendarIcon } from 'lucide-react';
import type { FixedAsset } from '@/lib/inventoryData';
import { Calendar as ShadCNCalendar } from '@/components/ui/calendar';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';


interface AssetCategory {
    id: string;
    name: string;
}

const getStatusBadgeVariant = (status: string) => {
    switch(status) {
        case 'In Use': return 'bg-green-100 text-green-800 border-green-200';
        case 'In Storage': return 'bg-blue-100 text-blue-800 border-blue-200';
        case 'Under Maintenance': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'Disposed': return 'bg-gray-100 text-gray-700 border-gray-200';
        default: return 'outline';
    }
}

export default function AssetRegisterPage() {
    const { data: assets } = useCollection<FixedAsset>('fixedAssets');
    const { data: categories } = useCollection<AssetCategory>('assetCategories');
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
    const [formData, setFormData] = useState<Partial<FixedAsset>>({});
    const [itemToDelete, setItemToDelete] = useState<FixedAsset | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();
    const imageInputRef = useRef<HTMLInputElement>(null);

    const filteredAssets = useMemo(() => {
        return (assets || []).filter(asset =>
            asset.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            asset.assetId.toLowerCase().includes(searchTerm.toLowerCase()) ||
            asset.category.toLowerCase().includes(searchTerm.toLowerCase())
        ).sort((a,b) => a.assetId.localeCompare(b.assetId));
    }, [assets, searchTerm]);

    const kpiData = useMemo(() => {
        const totalAssets = (assets || []).length;
        const totalPurchaseCost = (assets || []).reduce((sum, asset) => sum + asset.purchaseCost, 0);
        const totalSalvageValue = (assets || []).reduce((sum, asset) => sum + asset.salvageValue, 0);
        return {
            totalAssets: { title: "Total Assets", value: totalAssets, icon: Library, description: "Total number of registered fixed assets." },
            totalPurchaseCost: { title: "Total Purchase Cost", value: `₱${totalPurchaseCost.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: DollarSign, description: "Total acquisition cost of all assets." },
            totalSalvageValue: { title: "Total Salvage Value", value: `₱${totalSalvageValue.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: BarChart2, description: "Total estimated resale value of assets at the end of their useful life." },
        };
    }, [assets]);


    const handleOpenForm = (mode: 'add' | 'edit', asset?: FixedAsset) => {
        setFormMode(mode);
        if (mode === 'edit' && asset) {
            setFormData(asset);
        } else {
            const nextIdNumber = (assets || []).length > 0 ? Math.max(...(assets || []).map(a => parseInt(a.assetId.split('-')[1]))) + 1 : 1;
            const newAssetId = `FA-${String(nextIdNumber).padStart(4, '0')}`;
            setFormData({
                assetId: newAssetId,
                status: 'In Use',
                depreciationMethod: 'Straight-line',
                usefulLife: 5,
                salvageValue: 0,
                image: '',
            });
        }
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof FixedAsset, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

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
                        width *= MAX_HEIGHT / height;
                        width = MAX_HEIGHT;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0, width, height);
                
                const webpDataUrl = canvas.toDataURL('image/webp', 0.85); // 0.85 quality
                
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
                        title: 'Image Uploaded',
                        description: `The image is ready to be saved. (Size: ${(sizeInBytes/1024).toFixed(1)}KB)`,
                    });
                }
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
    };

    const handleSave = async () => {
        const requiredFields: (keyof FixedAsset)[] = ['name', 'category', 'purchaseDate', 'purchaseCost', 'usefulLife'];
        if (requiredFields.some(field => !formData[field])) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill in all required fields.' });
            return;
        }

        const dataToSave = { ...formData };
        if (formMode === 'add') {
            await addDocument('fixedAssets', dataToSave);
            toast({ title: 'Success', description: 'New asset added to the register.' });
        } else {
            if (!formData.id) return;
            await updateDocument('fixedAssets', formData.id, dataToSave);
            toast({ title: 'Success', description: 'Asset details updated.' });
        }
        setIsFormOpen(false);
    };

    const handleDelete = async () => {
        if (!itemToDelete) return;
        await deleteDocument('fixedAssets', itemToDelete.id);
        toast({ variant: 'destructive', title: 'Asset Deleted', description: `${itemToDelete.name} has been removed.` });
        setItemToDelete(null);
    };

    return (
        <TooltipProvider>
            <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {Object.values(kpiData).map((kpi) => (
                         <div key={kpi.title} className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                            <kpi.icon className="h-8 w-8 text-primary" />
                            <div>
                                <p className="text-muted-foreground text-sm font-medium flex items-center gap-1.5">
                                    {kpi.title}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>{kpi.description}</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </p>
                                <p className="text-2xl font-bold">{kpi.value}</p>
                            </div>
                        </div>
                    ))}
                </div>
                <Card>
                    <CardHeader>
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div>
                                <CardTitle>Asset Register</CardTitle>
                                <CardDescription>A comprehensive list of all company fixed assets.</CardDescription>
                            </div>
                            <div className="flex items-center gap-2 w-full md:w-auto">
                                <div className="relative flex-1">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input placeholder="Search assets..." className="pl-8" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                                </div>
                                <Button onClick={() => handleOpenForm('add')} className="w-full sm:w-auto">
                                    <PlusCircle className="mr-2 h-4 w-4" /> Add Asset
                                </Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Asset ID</TableHead>
                                    <TableHead>Name</TableHead>
                                    <TableHead>Category</TableHead>
                                    <TableHead>Purchase Date</TableHead>
                                    <TableHead>Purchase Cost</TableHead>
                                    <TableHead>Salvage Value</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredAssets.map(asset => (
                                    <TableRow key={asset.id}>
                                        <TableCell className="font-medium">{asset.assetId}</TableCell>
                                        <TableCell>
                                            <div className="flex items-center gap-3">
                                                <Avatar className="h-10 w-10 rounded-md">
                                                    <AvatarImage src={asset.image} alt={asset.name} data-ai-hint="asset image" />
                                                    <AvatarFallback className="rounded-md"><Package className="h-5 w-5"/></AvatarFallback>
                                                </Avatar>
                                                <span>{asset.name}</span>
                                            </div>
                                        </TableCell>
                                        <TableCell>{asset.category}</TableCell>
                                        <TableCell>{format(new Date(asset.purchaseDate), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell>₱{asset.purchaseCost.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                        <TableCell>₱{asset.salvageValue.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                        <TableCell><Badge className={cn('font-normal', getStatusBadgeVariant(asset.status))}>{asset.status}</Badge></TableCell>
                                        <TableCell className="text-right">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => handleOpenForm('edit', asset)}><Edit className="mr-2 h-4 w-4" />Edit</DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => setItemToDelete(asset)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>{formMode === 'add' ? 'Add New Asset' : 'Edit Asset'}</DialogTitle>
                    </DialogHeader>
                    <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-8 py-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="space-y-4 flex flex-col items-center">
                            <Avatar className="h-40 w-40 rounded-lg border">
                                <AvatarImage src={formData.image} data-ai-hint="asset image"/>
                                <AvatarFallback className="rounded-lg"><Package className="h-16 w-16 text-muted-foreground"/></AvatarFallback>
                            </Avatar>
                            <Button type="button" variant="outline" className="w-full" onClick={() => imageInputRef.current?.click()}>
                                <Upload className="mr-2 h-4 w-4"/> Upload Photo
                            </Button>
                            <Input type="file" ref={imageInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
                        </div>
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2"><Label>Asset ID</Label><Input value={formData.assetId || ''} readOnly className="bg-muted"/></div>
                                <div className="space-y-2"><Label>Asset Name</Label><Input value={formData.name || ''} onChange={e => handleFormChange('name', e.target.value)} placeholder="e.g., Dell XPS 15 Laptop" /></div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Category</Label>
                                    <CategoryCombobox 
                                        categories={categories || []}
                                        value={formData.category || ''}
                                        onChange={(value) => handleFormChange('category', value)}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>Purchase Date</Label>
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button
                                                variant="outline"
                                                className={cn(
                                                    "w-full justify-start text-left font-normal",
                                                    !formData.purchaseDate && "text-muted-foreground"
                                                )}
                                            >
                                                <CalendarIcon className="mr-2 h-4 w-4" />
                                                {formData.purchaseDate ? (
                                                    format(new Date(formData.purchaseDate), "PPP")
                                                ) : (
                                                    <span>Pick a date</span>
                                                )}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0">
                                            <ShadCNCalendar
                                                mode="single"
                                                selected={formData.purchaseDate ? new Date(formData.purchaseDate) : undefined}
                                                onSelect={d => handleFormChange('purchaseDate', d ? format(d, 'yyyy-MM-dd') : '')}
                                                captionLayout="dropdown-buttons"
                                                fromYear={new Date().getFullYear() - 20}
                                                toYear={new Date().getFullYear()}
                                                initialFocus
                                            />
                                        </PopoverContent>
                                    </Popover>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2"><Label>Purchase Cost</Label><Input type="number" value={formData.purchaseCost || ''} onChange={e => handleFormChange('purchaseCost', e.target.valueAsNumber)} placeholder="0.00" /></div>
                                <div className="space-y-2"><Label>Salvage Value</Label><Input type="number" value={formData.salvageValue || ''} onChange={e => handleFormChange('salvageValue', e.target.valueAsNumber)} placeholder="0.00" /></div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Depreciation Method</Label>
                                    <Select value={formData.depreciationMethod} onValueChange={v => handleFormChange('depreciationMethod', v as FixedAsset['depreciationMethod'])}>
                                        <SelectTrigger><SelectValue/></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Straight-line">Straight-line</SelectItem>
                                            <SelectItem value="Double declining balance">Double declining balance</SelectItem>
                                            <SelectItem value="Units of production">Units of production</SelectItem>
                                            <SelectItem value="Sum of years digits">Sum of years digits</SelectItem>
                                            <SelectItem value="None">None</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2"><Label>Useful Life (Years)</Label><Input type="number" value={formData.usefulLife || ''} onChange={e => handleFormChange('usefulLife', e.target.valueAsNumber)} disabled={formData.depreciationMethod === 'None'} /></div>
                            </div>
                            <div className="space-y-2">
                                <Label>Status</Label>
                                <Select value={formData.status} onValueChange={v => handleFormChange('status', v as FixedAsset['status'])}>
                                    <SelectTrigger><SelectValue/></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="In Use">In Use</SelectItem>
                                        <SelectItem value="In Storage">In Storage</SelectItem>
                                        <SelectItem value="Under Maintenance">Under Maintenance</SelectItem>
                                        <SelectItem value="Disposed">Disposed</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave}>Save Asset</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the asset: <span className="font-semibold">{itemToDelete?.name}</span>.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </TooltipProvider>
    );
}

function CategoryCombobox({ categories, value, onChange }: { categories: AssetCategory[], value: string, onChange: (value: string) => void }) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const { toast } = useToast();

    const handleAddCategory = async () => {
        if (!search.trim()) return;
        const newCategoryName = search.trim();
        if ((categories || []).some(cat => cat.name.toLowerCase() === newCategoryName.toLowerCase())) {
            toast({ variant: 'destructive', title: 'Category exists', description: 'This category already exists.' });
            return;
        }
        await addDocument('assetCategories', { name: newCategoryName });
        onChange(newCategoryName);
        setSearch("");
        setOpen(false);
        toast({ title: 'Category Added', description: `"${newCategoryName}" has been added.` });
    };

    const filteredCategories = (categories || []).filter(cat => cat.name.toLowerCase().includes(search.toLowerCase()));
    
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    className="w-full justify-between"
                >
                    {value || "Select category..."}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                <Command>
                    <CommandInput 
                        placeholder="Search or create category..." 
                        value={search}
                        onValueChange={setSearch}
                    />
                    <CommandList>
                        <CommandEmpty>
                            {search.trim() ? (
                                <div className="p-2 text-center text-sm">
                                    No category found.
                                    <Button
                                        variant="link"
                                        className="h-auto p-1 mt-1"
                                        onClick={handleAddCategory}
                                    >
                                        Add "{search.trim()}"
                                    </Button>
                                </div>
                            ) : "No categories found."}
                        </CommandEmpty>
                        <CommandGroup>
                            {filteredCategories.map((category) => (
                                <CommandItem
                                    key={category.id}
                                    value={category.name}
                                    onSelect={(currentValue) => {
                                        onChange(currentValue === value ? "" : category.name);
                                        setOpen(false);
                                    }}
                                >
                                    <Check
                                        className={cn(
                                            "mr-2 h-4 w-4",
                                            value === category.name ? "opacity-100" : "opacity-0"
                                        )}
                                    />
                                    {category.name}
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
