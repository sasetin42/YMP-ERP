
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
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { PlusCircle, Edit, Trash2, MoreHorizontal, Search, ClipboardList, Package, Check, ChevronsUpDown } from "lucide-react";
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
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';
import { useCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firestore';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import type { BillOfMaterials, BomComponent, InventoryItem } from '@/lib/inventoryData';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { cn, toJSDate } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';


export default function BillOfMaterialsPage() {
    const { data: boms, loading: loadingBoms } = useCollection<BillOfMaterials>('billOfMaterials');
    const { data: inventory, loading: loadingInventory } = useCollection<InventoryItem>('inventory');
    
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
    const [formData, setFormData] = useState<Partial<BillOfMaterials>>({});
    const [itemToDelete, setItemToDelete] = useState<BillOfMaterials | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();

    const finishedGoods = useMemo(() => (inventory || []).filter(item => item.category === 'Finished Goods'), [inventory]);
    const rawMaterials = useMemo(() => (inventory || []).filter(item => item.category !== 'Finished Goods'), [inventory]);

    const filteredBoms = useMemo(() => {
        return (boms || []).filter(bom =>
            bom.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            bom.bomId.toLowerCase().includes(searchTerm.toLowerCase())
        ).sort((a,b) => a.bomId.localeCompare(b.bomId));
    }, [boms, searchTerm]);

    const handleOpenForm = (mode: 'add' | 'edit', bom?: BillOfMaterials) => {
        setFormMode(mode);
        if (mode === 'edit' && bom) {
            setFormData(bom);
        } else {
             const nextIdNumber = (boms || []).length > 0 ? Math.max(...(boms || []).map(b => parseInt(b.bomId.split('-')[1]))) + 1 : 1;
             const newBomId = `BOM-${String(nextIdNumber).padStart(4, '0')}`;
            setFormData({
                bomId: newBomId,
                status: 'Active',
                components: [{ id: Date.now(), itemId: '', itemName: '', quantity: 1, uom: '' }],
                totalCost: 0,
                createdAt: new Date().toISOString(),
            });
        }
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof BillOfMaterials, value: any) => {
        const newFormData = { ...formData, [field]: value };

        if (field === 'productId') {
            const product = finishedGoods.find(p => p.id === value);
            newFormData.productName = product?.name || '';
        }
        setFormData(newFormData);
    };

    const handleComponentChange = (componentId: number, field: keyof BomComponent, value: string | number) => {
        let newComponents = [...(formData.components || [])];
        const componentIndex = newComponents.findIndex(c => c.id === componentId);
        if (componentIndex === -1) return;
        
        const updatedComponent = { ...newComponents[componentIndex], [field]: value };
        
        if (field === 'itemId') {
            const material = rawMaterials.find(m => m.id === value);
            if (material) {
                updatedComponent.itemName = material.name;
                updatedComponent.uom = material.uom;
            }
        }
        
        newComponents[componentIndex] = updatedComponent;

        const totalCost = newComponents.reduce((sum, comp) => {
            const material = inventory.find(i => i.id === comp.itemId);
            return sum + ((material?.unitCost || 0) * comp.quantity);
        }, 0);

        setFormData(prev => ({ ...prev, components: newComponents, totalCost }));
    };

    const addComponent = () => {
        setFormData(prev => ({
            ...prev,
            components: [...(prev.components || []), { id: Date.now(), itemId: '', itemName: '', quantity: 1, uom: '' }]
        }));
    };

    const removeComponent = (componentId: number) => {
        const newComponents = (formData.components || []).filter(c => c.id !== componentId);
        const totalCost = newComponents.reduce((sum, comp) => {
            const material = inventory.find(i => i.id === comp.itemId);
            return sum + ((material?.unitCost || 0) * comp.quantity);
        }, 0);
        setFormData(prev => ({ ...prev, components: newComponents, totalCost }));
    };

    const handleSave = async () => {
        if (!formData.productId || !formData.components || formData.components.length === 0) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please select a product and add at least one component.' });
            return;
        }

        const dataToSave: Omit<BillOfMaterials, 'id'> = {
            bomId: formData.bomId!,
            productName: formData.productName!,
            productId: formData.productId!,
            description: formData.description,
            components: formData.components,
            totalCost: formData.totalCost!,
            createdAt: formData.createdAt || new Date().toISOString(),
            status: formData.status!,
        };

        if (formMode === 'add') {
            await addDocument('billOfMaterials', dataToSave);
            toast({ title: 'Success', description: 'New Bill of Materials created.' });
        } else {
            if (!formData.id) return;
            await updateDocument('billOfMaterials', formData.id, dataToSave);
            toast({ title: 'Success', description: 'Bill of Materials updated.' });
        }
        setIsFormOpen(false);
    };

    const handleDelete = async () => {
        if (!itemToDelete) return;
        await deleteDocument('billOfMaterials', itemToDelete.id);
        toast({ variant: 'destructive', title: 'BOM Deleted', description: `${itemToDelete.bomId} has been removed.` });
        setItemToDelete(null);
    };

    return (
        <>
            <div className="space-y-6">
                <Card>
                    <CardHeader>
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div className="flex items-center gap-3">
                                <ClipboardList className="h-8 w-8 text-primary"/>
                                <div>
                                    <CardTitle>Bill of Materials (BOM)</CardTitle>
                                    <CardDescription>Manage the components and raw materials required for each finished product.</CardDescription>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 w-full md:w-auto">
                                <div className="relative flex-1">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input placeholder="Search BOMs..." className="pl-8" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                                </div>
                                <Button onClick={() => handleOpenForm('add')}>
                                    <PlusCircle className="mr-2 h-4 w-4" /> Create BOM
                                </Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>BOM ID</TableHead>
                                    <TableHead>Finished Product</TableHead>
                                    <TableHead># Components</TableHead>
                                    <TableHead>Total Cost</TableHead>
                                    <TableHead>Created At</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredBoms.map(bom => (
                                    <TableRow key={bom.id}>
                                        <TableCell className="font-medium">{bom.bomId}</TableCell>
                                        <TableCell>{bom.productName}</TableCell>
                                        <TableCell>{bom.components.length}</TableCell>
                                        <TableCell>₱{bom.totalCost.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                        <TableCell>{(() => {
                                            const date = toJSDate(bom.createdAt);
                                            return date ? format(date, 'MMM dd, yyyy') : 'Unknown';
                                        })()}</TableCell>
                                        <TableCell><Badge variant={bom.status === 'Active' ? 'secondary' : 'outline'} className={bom.status === 'Active' ? 'bg-green-100 text-green-800' : ''}>{bom.status}</Badge></TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="ghost" size="icon" onClick={() => handleOpenForm('edit', bom)}><Edit className="h-4 w-4" /></Button>
                                            <Button variant="ghost" size="icon" onClick={() => setItemToDelete(bom)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>{formMode === 'add' ? 'Create New Bill of Materials' : 'Edit Bill of Materials'}</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2"><Label>BOM ID</Label><Input value={formData.bomId || ''} readOnly className="bg-muted"/></div>
                            <div className="space-y-2 md:col-span-2">
                                <Label>Finished Product</Label>
                                <Select onValueChange={v => handleFormChange('productId', v)} value={formData.productId}>
                                    <SelectTrigger><SelectValue placeholder="Select a finished product"/></SelectTrigger>
                                    <SelectContent>
                                        {finishedGoods.map(p => <SelectItem key={p.id} value={p.id}>{p.name} ({p.code})</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                         <div className="space-y-2">
                            <Label>Description (Optional)</Label>
                            <Textarea value={formData.description || ''} onChange={e => handleFormChange('description', e.target.value)} />
                        </div>
                        <div className="space-y-4">
                            <h3 className="font-semibold text-lg">Components</h3>
                             <div className="border rounded-lg p-2 space-y-2 bg-muted/30">
                                <div className="hidden grid-cols-[1fr_120px_100px_auto] items-center gap-2 px-2 text-xs font-medium text-muted-foreground sm:grid">
                                    <span>Component / Raw Material</span>
                                    <span className="text-right">Quantity</span>
                                    <span>UOM</span>
                                </div>
                                {formData.components?.map(comp => (
                                    <div key={comp.id} className="grid grid-cols-1 items-center gap-2 rounded-md bg-white p-2 shadow-sm sm:grid-cols-[1fr_120px_100px_auto]">
                                        <div className="space-y-1">
                                            <Label className="text-[11px] sm:hidden">Component / Raw Material</Label>
                                            <ItemCombobox 
                                                items={rawMaterials} 
                                                value={comp.itemId}
                                                onChange={(value) => handleComponentChange(comp.id, 'itemId', value)}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] sm:hidden">Quantity</Label>
                                            <Input aria-label="Quantity" type="number" value={comp.quantity} onChange={e => handleComponentChange(comp.id, 'quantity', e.target.valueAsNumber)} className="text-right" />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] sm:hidden">UOM</Label>
                                            <Input aria-label="Unit of measure" value={comp.uom} readOnly className="bg-muted" />
                                        </div>
                                        <Button variant="ghost" size="icon" className="justify-self-start sm:justify-self-auto" onClick={() => removeComponent(comp.id)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                    </div>
                                ))}
                            </div>
                            <Button variant="outline" size="sm" onClick={addComponent}>Add Component</Button>
                        </div>
                        <div className="flex justify-end pt-4">
                            <div className="w-64 space-y-2">
                                <div className="flex justify-between font-bold text-lg">
                                    <span>Total Material Cost:</span>
                                    <span>₱{(formData.totalCost || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave}>Save BOM</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the Bill of Materials: <span className="font-semibold">{itemToDelete?.bomId}</span>.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Toaster />
        </>
    );
}

function ItemCombobox({ items, value, onChange }: { items: InventoryItem[], value: string, onChange: (value: string) => void }) {
    const [open, setOpen] = useState(false);
    const selectedItem = items.find(item => item.id === value);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="outline" role="combobox" className="w-full justify-between">
                    {selectedItem ? `${selectedItem.name} (${selectedItem.code})` : "Select item..."}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                <Command>
                    <CommandInput placeholder="Search item..." />
                    <CommandList>
                        <CommandEmpty>No item found.</CommandEmpty>
                        <CommandGroup>
                            {items.map((item) => (
                                <CommandItem
                                    key={item.id}
                                    value={`${item.name} ${item.code}`}
                                    onSelect={() => {
                                        onChange(item.id);
                                        setOpen(false);
                                    }}
                                >
                                    <Check className={cn("mr-2 h-4 w-4", value === item.id ? "opacity-100" : "opacity-0")} />
                                    {item.name} ({item.code})
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
