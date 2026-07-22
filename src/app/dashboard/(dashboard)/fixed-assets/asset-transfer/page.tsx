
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
import { PlusCircle, Edit, Trash2, MoreHorizontal, ArrowRightLeft, Search, Package, Check, ChevronsUpDown } from "lucide-react";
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
import { Toaster } from '@/components/ui/toaster';
import { useCollection, addDocument, updateDocument, deleteDocument, writeBatchOperation } from '@/lib/firestore';
import { format, parseISO } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import type { FixedAsset, AssetTransfer } from '@/lib/inventoryData';
import type { Employee } from '@/hooks/useEmployeeForm';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar as CalendarIcon } from 'lucide-react';
import { Calendar as ShadCNCalendar } from '@/components/ui/calendar';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';


const getStatusBadgeVariant = (status: string) => {
    switch (status) {
        case 'Completed': return 'bg-green-100 text-green-800 border-green-200';
        case 'Pending': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        default: return 'outline';
    }
}

export default function AssetTransferPage() {
    const { data: transfers, loading: loadingTransfers } = useCollection<AssetTransfer>('assetTransfers');
    const { data: assets, loading: loadingAssets } = useCollection<FixedAsset>('fixedAssets');
    const { data: employees, loading: loadingEmployees } = useCollection<Employee>('employees');
    const { data: departments, loading: loadingDepartments } = useCollection<any>('departments');
    
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formData, setFormData] = useState<Partial<AssetTransfer>>({});
    const [itemToDelete, setItemToDelete] = useState<AssetTransfer | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedAssetImage, setSelectedAssetImage] = useState<string | undefined>('');
    const { toast } = useToast();

    const enrichedTransfers = useMemo(() => {
        if (loadingTransfers || loadingAssets) return [];
        return (transfers || []).map(transfer => {
            const asset = (assets || []).find(a => a.id === transfer.assetId);
            return {
                ...transfer,
                assetImage: asset?.image,
            }
        }).sort((a,b) => new Date(b.transferDate).getTime() - new Date(a.transferDate).getTime());
    }, [transfers, assets, loadingTransfers, loadingAssets]);

    const filteredTransfers = useMemo(() => {
        if (!searchTerm) return enrichedTransfers;
        return enrichedTransfers.filter(t => 
            t.assetName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            t.transferId.toLowerCase().includes(searchTerm.toLowerCase()) ||
            t.fromDepartmentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            t.toDepartmentName.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [enrichedTransfers, searchTerm]);

    const handleOpenForm = () => {
        const nextIdNumber = (transfers || []).length > 0 ? Math.max(...(transfers || []).map(t => parseInt(t.transferId.split('-')[2]))) + 1 : 1;
        const newId = `TRN-${new Date().getFullYear()}-${String(nextIdNumber).padStart(4, '0')}`;
        setFormData({
            transferId: newId,
            transferDate: format(new Date(), 'yyyy-MM-dd'),
            status: 'Completed',
        });
        setSelectedAssetImage('');
        setIsFormOpen(true);
    };
    
    const handleFormChange = (field: keyof AssetTransfer, value: any) => {
        const newFormData = { ...formData, [field]: value };

        if (field === 'assetId') {
            const asset = assets.find(a => a.id === value);
            if (asset) {
                newFormData.fromDepartmentId = asset.departmentId;
                const fromDept = departments.find((d: any) => d.id === asset.departmentId);
                newFormData.fromDepartmentName = fromDept?.name;
                setSelectedAssetImage(asset.image);
            } else {
                setSelectedAssetImage('');
            }
        }
        setFormData(newFormData);
    };

    const handleSave = async () => {
        const requiredFields: (keyof AssetTransfer)[] = ['assetId', 'toDepartmentId', 'transferredByEmployeeId', 'transferredToEmployeeId'];
        if (requiredFields.some(field => !formData[field])) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill in all required fields.' });
            return;
        }

        const asset = assets.find(a => a.id === formData.assetId);
        const toDept = departments.find((d: any) => d.id === formData.toDepartmentId);
        const transferredByEmployee = employees.find(e => e.id === formData.transferredByEmployeeId);
        const transferredToEmployee = employees.find(e => e.id === formData.transferredToEmployeeId);
        
        if (!asset || !toDept || !transferredByEmployee || !transferredToEmployee) {
            toast({ variant: 'destructive', title: 'Invalid Data', description: 'Could not find asset, department, or employee.'});
            return;
        }

        const dataToSave: Omit<AssetTransfer, 'id'> = {
            transferId: formData.transferId!,
            assetId: asset.id,
            assetName: asset.name,
            transferDate: formData.transferDate!,
            fromDepartmentId: formData.fromDepartmentId!,
            fromDepartmentName: formData.fromDepartmentName!,
            toDepartmentId: toDept.id,
            toDepartmentName: toDept.name,
            transferredByEmployeeId: transferredByEmployee.id,
            transferredByEmployeeName: transferredByEmployee.name,
            transferredToEmployeeId: transferredToEmployee.id,
            transferredToEmployeeName: transferredToEmployee.name,
            notes: formData.notes || '',
            status: 'Completed',
        };
        
        await writeBatchOperation(async (batch) => {
            // Create the transfer record
            addDocument('assetTransfers', dataToSave, batch);
            // Update the asset's department and owner
            updateDocument('fixedAssets', asset.id, { departmentId: toDept.id, currentOwnerId: transferredToEmployee.id }, batch);
        });

        toast({ title: 'Success', description: 'Asset transfer has been recorded successfully.' });
        setIsFormOpen(false);
    };

    const handleDelete = async () => {
        if (!itemToDelete) return;
        // Note: A real implementation should consider reversing the asset's department change.
        await deleteDocument('assetTransfers', itemToDelete.id);
        toast({ variant: 'destructive', title: 'Transfer Deleted' });
        setItemToDelete(null);
    };


    return (
        <>
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="flex items-center gap-3">
                            <ArrowRightLeft className="h-8 w-8 text-primary"/>
                            <div>
                                <CardTitle>Asset Transfer</CardTitle>
                                <CardDescription>Record the transfer of assets between Sections or locations.</CardDescription>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 w-full md:w-auto">
                            <div className="relative flex-1">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input placeholder="Search transfers..." className="pl-8" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                            </div>
                            <Button onClick={handleOpenForm}>
                                <PlusCircle className="mr-2 h-4 w-4" /> New Transfer
                            </Button>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Transfer ID</TableHead>
                                <TableHead>Asset</TableHead>
                                <TableHead>Date</TableHead>
                                <TableHead>From Section</TableHead>
                                <TableHead>To Section</TableHead>
                                <TableHead>Transferred By</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filteredTransfers.map(t => (
                                <TableRow key={t.id}>
                                    <TableCell className="font-medium">{t.transferId}</TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-3">
                                            <Avatar className="h-10 w-10 rounded-md">
                                                <AvatarImage src={t.assetImage} alt={t.assetName} data-ai-hint="asset image"/>
                                                <AvatarFallback className="rounded-md"><Package className="h-5 w-5"/></AvatarFallback>
                                            </Avatar>
                                            <span>{t.assetName}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell>{format(parseISO(t.transferDate), 'MMM dd, yyyy')}</TableCell>
                                    <TableCell>{t.fromDepartmentName}</TableCell>
                                    <TableCell>{t.toDepartmentName}</TableCell>
                                    <TableCell>{t.transferredByEmployeeName}</TableCell>
                                    <TableCell><Badge className={getStatusBadgeVariant(t.status)}>{t.status}</Badge></TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="icon" onClick={() => setItemToDelete(t)}>
                                            <Trash2 className="h-4 w-4 text-destructive" />
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>

        <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
            <DialogContent className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>Record New Asset Transfer</DialogTitle>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                     <div className="flex items-center gap-4">
                        <Avatar className="h-24 w-24 rounded-lg">
                            <AvatarImage src={selectedAssetImage} data-ai-hint="asset image"/>
                            <AvatarFallback className="rounded-lg"><Package className="h-12 w-12 text-muted-foreground"/></AvatarFallback>
                        </Avatar>
                        <div className="grid grid-cols-2 gap-4 flex-1">
                            <div className="space-y-2">
                                <Label>Transfer ID</Label>
                                <Input value={formData.transferId || ''} readOnly className="bg-muted"/>
                            </div>
                            <div className="space-y-2">
                                <Label>Transfer Date</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="w-full justify-start text-left font-normal">
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {formData.transferDate ? format(parseISO(formData.transferDate), "PPP") : <span>Pick a date</span>}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <ShadCNCalendar
                                            mode="single"
                                            selected={formData.transferDate ? parseISO(formData.transferDate) : undefined}
                                            onSelect={d => handleFormChange('transferDate', d ? format(d, 'yyyy-MM-dd') : '')}
                                        />
                                    </PopoverContent>
                                </Popover>
                            </div>
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label>Asset to Transfer</Label>
                        <Select value={formData.assetId} onValueChange={v => handleFormChange('assetId', v)}>
                            <SelectTrigger><SelectValue placeholder="Select an asset"/></SelectTrigger>
                            <SelectContent>
                                {(assets || []).map(asset => <SelectItem key={asset.id} value={asset.id}>{asset.name} ({asset.assetId})</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                         <div className="space-y-2">
                            <Label>From Section</Label>
                            <Select value={formData.fromDepartmentId || ''} onValueChange={v => handleFormChange('fromDepartmentId', v)}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select a section" />
                                </SelectTrigger>
                                <SelectContent>
                                    {(departments || []).map((dept: any) => <SelectItem key={dept.id} value={dept.id}>{dept.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>To Section</Label>
                            <Select value={formData.toDepartmentId} onValueChange={v => handleFormChange('toDepartmentId', v)}>
                                <SelectTrigger><SelectValue placeholder="Select destination"/></SelectTrigger>
                                <SelectContent>
                                    {(departments || []).map((dept: any) => <SelectItem key={dept.id} value={dept.id}>{dept.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                     <div className="space-y-2">
                        <Label>Transferred By</Label>
                        <EmployeeCombobox
                            employees={employees || []}
                            value={formData.transferredByEmployeeId || ''}
                            onChange={(value) => handleFormChange('transferredByEmployeeId', value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>Transferred To (New Owner)</Label>
                        <EmployeeCombobox
                            employees={employees || []}
                            value={formData.transferredToEmployeeId || ''}
                            onChange={(value) => handleFormChange('transferredToEmployeeId', value)}
                        />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="notes">Notes/Reason (Optional)</Label>
                        <Textarea id="notes" value={formData.notes || ''} onChange={e => handleFormChange('notes', e.target.value)} />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                    <Button onClick={handleSave}>Record Transfer</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
        
        <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This will permanently delete the transfer record <span className="font-semibold">{itemToDelete?.transferId}</span>.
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

function EmployeeCombobox({ employees, value, onChange }: { employees: Employee[], value: string, onChange: (value: string) => void }) {
    const [open, setOpen] = useState(false);
    const selectedEmployee = employees.find(emp => emp.id === value);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    className="w-full justify-between"
                >
                    {selectedEmployee ? selectedEmployee.name : "Select employee..."}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                <Command>
                    <CommandInput placeholder="Search employee..." />
                    <CommandList>
                        <CommandEmpty>No employee found.</CommandEmpty>
                        <CommandGroup>
                            {employees.map((employee) => (
                                <CommandItem
                                    key={employee.id}
                                    value={employee.name}
                                    onSelect={() => {
                                        onChange(employee.id)
                                        setOpen(false)
                                    }}
                                >
                                    <Check
                                        className={cn(
                                            "mr-2 h-4 w-4",
                                            value === employee.id ? "opacity-100" : "opacity-0"
                                        )}
                                    />
                                    {employee.name}
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
