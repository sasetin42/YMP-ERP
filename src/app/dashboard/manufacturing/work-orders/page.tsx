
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
import { PlusCircle, Edit, Trash2, Search, FileSignature, CheckCircle, XCircle, MoreHorizontal, Clock, Loader2, PlayCircle } from "lucide-react";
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
import { useCollection, addDocument, updateDocument, deleteDocument, writeBatchOperation } from '@/lib/firestore';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import type { WorkOrder, BillOfMaterials, InventoryItem } from '@/lib/inventoryData';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as CalendarIcon } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

const getStatusBadgeVariant = (status: string) => {
    switch(status) {
        case 'Completed': return 'bg-green-100 text-green-800 border-green-200';
        case 'In Progress': return 'bg-blue-100 text-blue-800 border-blue-200';
        case 'Pending': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'Cancelled': return 'bg-gray-100 text-gray-700 border-gray-200';
        default: return 'outline';
    }
}

export default function WorkOrdersPage() {
    const { data: workOrders, loading: loadingWos } = useCollection<WorkOrder>('workOrders');
    const { data: boms, loading: loadingBoms } = useCollection<BillOfMaterials>('billOfMaterials');
    const { data: inventory, loading: loadingInventory } = useCollection<InventoryItem>('inventory');
    
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formData, setFormData] = useState<Partial<WorkOrder>>({});
    const [itemToDelete, setItemToDelete] = useState<WorkOrder | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();

    const filteredWos = useMemo(() => {
        return (workOrders || []).filter(wo =>
            wo.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            wo.workOrderId.toLowerCase().includes(searchTerm.toLowerCase())
        ).sort((a,b) => b.workOrderId.localeCompare(a.workOrderId));
    }, [workOrders, searchTerm]);

    const kpiData = useMemo(() => {
        const totalWos = (workOrders || []).length;
        const pending = (workOrders || []).filter(wo => wo.status === 'Pending').length;
        const inProgress = (workOrders || []).filter(wo => wo.status === 'In Progress').length;
        const completed = (workOrders || []).filter(wo => wo.status === 'Completed').length;
        return { totalWos, pending, inProgress, completed };
    }, [workOrders]);

    const handleOpenForm = () => {
        const nextIdNumber = (workOrders || []).length > 0 ? Math.max(...(workOrders || []).map(wo => parseInt(wo.workOrderId.split('-')[1]))) + 1 : 1;
        const newWoId = `WO-${String(nextIdNumber).padStart(4, '0')}`;
        setFormData({
            workOrderId: newWoId,
            status: 'Pending',
            startDate: new Date().toISOString().split('T')[0],
        });
        setIsFormOpen(true);
    };
    
    const handleFormChange = (field: keyof WorkOrder, value: any) => {
        const newFormData = { ...formData, [field]: value };
        if (field === 'bomId') {
            const selectedBom = boms.find(b => b.id === value);
            if (selectedBom) {
                newFormData.productId = selectedBom.productId;
                newFormData.productName = selectedBom.productName;
                newFormData.totalMaterialCost = selectedBom.totalCost * (newFormData.quantityToProduce || 1);
            }
        }
        if (field === 'quantityToProduce') {
             const selectedBom = boms.find(b => b.id === newFormData.bomId);
             if (selectedBom) {
                newFormData.totalMaterialCost = selectedBom.totalCost * (value || 1);
             }
        }
        setFormData(newFormData);
    };

    const handleSave = async () => {
        const requiredFields: (keyof WorkOrder)[] = ['bomId', 'quantityToProduce', 'startDate', 'completionDate'];
        if (requiredFields.some(field => !formData[field as keyof typeof formData])) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill in all required fields.' });
            return;
        }

        const dataToSave: Omit<WorkOrder, 'id'> = {
            workOrderId: formData.workOrderId!,
            bomId: formData.bomId!,
            productId: formData.productId!,
            productName: formData.productName!,
            quantityToProduce: formData.quantityToProduce!,
            startDate: formData.startDate!,
            completionDate: formData.completionDate!,
            status: 'Pending',
            notes: formData.notes,
            totalMaterialCost: formData.totalMaterialCost!,
        };

        await addDocument('workOrders', dataToSave);
        toast({ title: 'Success', description: 'New Work Order has been created.' });
        setIsFormOpen(false);
    };

    const handleStatusUpdate = async (wo: WorkOrder, newStatus: WorkOrder['status']) => {
        if (newStatus === 'Completed') {
            // Logic to increase finished good stock and decrease raw materials
            const bom = boms.find(b => b.id === wo.bomId);
            if (!bom) {
                toast({ variant: 'destructive', title: 'Error', description: 'Could not find Bill of Materials for this order.' });
                return;
            }
            
            await writeBatchOperation(async (batch) => {
                // Increase finished good stock
                const product = inventory.find(i => i.id === wo.productId);
                if (product) {
                    updateDocument('inventory', product.id, { quantity: (product.quantity || 0) + wo.quantityToProduce }, batch);
                }
                
                // This is a simplified stock update. A real system might need more complex logic
                // for things like lot tracking, serial numbers, etc.
                updateDocument('workOrders', wo.id, { status: newStatus }, batch);
            });

        } else {
            await updateDocument('workOrders', wo.id, { status: newStatus });
        }
        toast({ title: 'Status Updated', description: `Work Order ${wo.workOrderId} is now ${newStatus}.` });
    };

    const handleDelete = async () => {
        if (!itemToDelete) return;
        await deleteDocument('workOrders', itemToDelete.id);
        toast({ variant: 'destructive', title: 'Work Order Deleted' });
        setItemToDelete(null);
    };

    return (
        <>
            <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Total Orders</CardTitle><FileSignature className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.totalWos}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Pending</CardTitle><Clock className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold text-yellow-600">{kpiData.pending}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">In Progress</CardTitle><Loader2 className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold text-blue-600">{kpiData.inProgress}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Completed</CardTitle><CheckCircle className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold text-green-600">{kpiData.completed}</div></CardContent></Card>
                </div>
                <Card>
                    <CardHeader>
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div className="flex items-center gap-3">
                                <div>
                                    <CardTitle>Work Orders</CardTitle>
                                    <CardDescription>Create and manage production work orders.</CardDescription>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 w-full md:w-auto">
                                <div className="relative flex-1">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input placeholder="Search orders..." className="pl-8" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                                </div>
                                <Button onClick={handleOpenForm}>
                                    <PlusCircle className="mr-2 h-4 w-4" /> Create WO
                                </Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>WO ID</TableHead>
                                    <TableHead>Product</TableHead>
                                    <TableHead>Quantity</TableHead>
                                    <TableHead>Start Date</TableHead>
                                    <TableHead>Est. Completion</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredWos.map(wo => (
                                    <TableRow key={wo.id}>
                                        <TableCell className="font-medium">{wo.workOrderId}</TableCell>
                                        <TableCell>{wo.productName}</TableCell>
                                        <TableCell>{wo.quantityToProduce}</TableCell>
                                        <TableCell>{format(new Date(wo.startDate), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell>{format(new Date(wo.completionDate), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell><Badge className={getStatusBadgeVariant(wo.status)}>{wo.status}</Badge></TableCell>
                                        <TableCell className="text-right">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => handleStatusUpdate(wo, 'In Progress')} disabled={wo.status !== 'Pending'}>
                                                        <PlayCircle className="mr-2 h-4 w-4" /> Start Production
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => handleStatusUpdate(wo, 'Completed')} disabled={wo.status !== 'In Progress'}>
                                                        <CheckCircle className="mr-2 h-4 w-4" /> Mark as Completed
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => handleStatusUpdate(wo, 'Cancelled')} disabled={wo.status === 'Completed'}>
                                                        <XCircle className="mr-2 h-4 w-4" /> Cancel Order
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => setItemToDelete(wo)} className="text-destructive focus:text-destructive">
                                                        <Trash2 className="mr-2 h-4 w-4" /> Delete
                                                    </DropdownMenuItem>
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
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Create New Work Order</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2"><Label>Work Order ID</Label><Input value={formData.workOrderId || ''} readOnly className="bg-muted"/></div>
                             <div className="space-y-2">
                                <Label>Bill of Materials (BOM)</Label>
                                <Select onValueChange={v => handleFormChange('bomId', v)} value={formData.bomId}>
                                    <SelectTrigger><SelectValue placeholder="Select a BOM"/></SelectTrigger>
                                    <SelectContent>
                                        {(boms || []).map(b => <SelectItem key={b.id} value={b.id}>{b.productName} ({b.bomId})</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                         <div className="space-y-2">
                            <Label>Finished Product</Label>
                            <Input value={formData.productName || 'Select a BOM to populate'} readOnly className="bg-muted"/>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                             <div className="space-y-2">
                                <Label>Quantity to Produce</Label>
                                <Input type="number" value={formData.quantityToProduce || ''} onChange={e => handleFormChange('quantityToProduce', e.target.valueAsNumber)} />
                            </div>
                            <div className="space-y-2">
                                <Label>Total Material Cost</Label>
                                <Input value={`₱${(formData.totalMaterialCost || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}`} readOnly className="bg-muted font-semibold"/>
                            </div>
                        </div>
                         <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Start Date</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="w-full justify-start text-left font-normal">
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {formData.startDate ? format(new Date(formData.startDate), 'PPP') : <span>Pick a date</span>}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={formData.startDate ? new Date(formData.startDate) : undefined} onSelect={d => handleFormChange('startDate', d?.toISOString().split('T')[0])} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                             <div className="space-y-2">
                                <Label>Est. Completion Date</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="w-full justify-start text-left font-normal">
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {formData.completionDate ? format(new Date(formData.completionDate), 'PPP') : <span>Pick a date</span>}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={formData.completionDate ? new Date(formData.completionDate) : undefined} onSelect={d => handleFormChange('completionDate', d?.toISOString().split('T')[0])} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>Notes (Optional)</Label>
                            <Textarea value={formData.notes || ''} onChange={e => handleFormChange('notes', e.target.value)} />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave}>Create Work Order</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the work order: <span className="font-semibold">{itemToDelete?.workOrderId}</span>.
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
