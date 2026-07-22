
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
import { PlusCircle, Edit, Trash2, Search, ShieldCheck, CheckCircle, XCircle, AlertTriangle } from "lucide-react";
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
import type { WorkOrder, QualityControlInspection } from '@/lib/inventoryData';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as CalendarIcon } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const getStatusBadgeVariant = (status: string) => {
    switch(status) {
        case 'Passed':
        case 'Passed with Remarks':
            return 'bg-green-100 text-green-800 border-green-200';
        case 'Failed': return 'bg-red-100 text-red-800 border-red-200';
        case 'Pending': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        default: return 'outline';
    }
}

export default function QualityControlPage() {
    const { data: inspections, loading: loadingInspections } = useCollection<QualityControlInspection>('qualityControl');
    const { data: workOrders, loading: loadingWos } = useCollection<WorkOrder>('workOrders');
    
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formData, setFormData] = useState<Partial<QualityControlInspection>>({});
    const [itemToDelete, setItemToDelete] = useState<QualityControlInspection | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();

    const filteredInspections = useMemo(() => {
        return (inspections || []).filter(insp =>
            insp.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            insp.inspectionId.toLowerCase().includes(searchTerm.toLowerCase()) ||
            insp.workOrderId.toLowerCase().includes(searchTerm.toLowerCase())
        ).sort((a,b) => new Date(b.inspectionDate).getTime() - new Date(a.inspectionDate).getTime());
    }, [inspections, searchTerm]);
    
    const workOrdersReadyForQc = useMemo(() => {
        return (workOrders || []).filter(wo => wo.status === 'Completed');
    }, [workOrders]);
    
    const kpiData = useMemo(() => {
        const totalInspections = (inspections || []).length;
        const totalPassed = (inspections || []).reduce((sum, i) => sum + i.quantityPassed, 0);
        const totalFailed = (inspections || []).reduce((sum, i) => sum + i.quantityFailed, 0);
        const totalInspected = totalPassed + totalFailed;
        const passRate = totalInspected > 0 ? (totalPassed / totalInspected) * 100 : 0;
        return { totalInspections, totalPassed, totalFailed, passRate };
    }, [inspections]);

    const handleOpenForm = () => {
        const nextIdNumber = (inspections || []).length > 0 ? Math.max(...(inspections || []).map(i => parseInt(i.inspectionId.split('-')[2]))) + 1 : 1;
        const newId = `QC-${new Date().getFullYear()}-${String(nextIdNumber).padStart(4, '0')}`;
        setFormData({
            inspectionId: newId,
            inspectionDate: format(new Date(), 'yyyy-MM-dd'),
            status: 'Pending',
        });
        setIsFormOpen(true);
    };
    
    const handleFormChange = (field: keyof QualityControlInspection, value: any) => {
        const newFormData = { ...formData, [field]: value };
        if (field === 'workOrderId') {
            const wo = workOrdersReadyForQc.find(w => w.id === value);
            if(wo) {
                newFormData.productId = wo.productId;
                newFormData.productName = wo.productName;
                newFormData.quantityInspected = wo.quantityToProduce;
            }
        }
        if (field === 'quantityPassed' && newFormData.quantityInspected) {
            newFormData.quantityFailed = newFormData.quantityInspected - Number(value);
        }
        if (field === 'quantityFailed' && newFormData.quantityInspected) {
            newFormData.quantityPassed = newFormData.quantityInspected - Number(value);
        }

        setFormData(newFormData);
    };

    const handleSave = async () => {
        const requiredFields: (keyof QualityControlInspection)[] = ['workOrderId', 'inspectorName', 'quantityPassed', 'quantityFailed'];
        if (requiredFields.some(field => formData[field as keyof typeof formData] === undefined)) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill in all required fields.' });
            return;
        }

        const dataToSave: Omit<QualityControlInspection, 'id'> = {
            inspectionId: formData.inspectionId!,
            workOrderId: formData.workOrderId!,
            productId: formData.productId!,
            productName: formData.productName!,
            inspectionDate: formData.inspectionDate!,
            inspectorName: formData.inspectorName!,
            quantityInspected: formData.quantityInspected!,
            quantityPassed: formData.quantityPassed!,
            quantityFailed: formData.quantityFailed!,
            status: formData.status!,
            notes: formData.notes || '',
        };

        await addDocument('qualityControl', dataToSave);
        toast({ title: 'Success', description: 'New QC inspection has been logged.' });
        setIsFormOpen(false);
    };

    const handleDelete = async () => {
        if (!itemToDelete) return;
        await deleteDocument('qualityControl', itemToDelete.id);
        toast({ variant: 'destructive', title: 'Inspection Deleted' });
        setItemToDelete(null);
    };

    return (
        <>
            <div className="space-y-6">
                 <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Total Inspections</CardTitle><ShieldCheck className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.totalInspections}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Total Passed</CardTitle><CheckCircle className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold text-green-600">{kpiData.totalPassed.toLocaleString()}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Total Failed</CardTitle><XCircle className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold text-red-600">{kpiData.totalFailed.toLocaleString()}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Overall Pass Rate</CardTitle><AlertTriangle className="h-4 w-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.passRate.toFixed(1)}%</div></CardContent></Card>
                </div>
                <Card>
                    <CardHeader>
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div>
                                <CardTitle>Quality Control Log</CardTitle>
                                <CardDescription>Record and manage quality inspections for completed work orders.</CardDescription>
                            </div>
                             <div className="flex items-center gap-2 w-full md:w-auto">
                                <div className="relative flex-1">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input placeholder="Search inspections..." className="pl-8" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                                </div>
                                <Button onClick={handleOpenForm}>
                                    <PlusCircle className="mr-2 h-4 w-4" /> Log Inspection
                                </Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Inspection ID</TableHead>
                                    <TableHead>WO ID</TableHead>
                                    <TableHead>Product</TableHead>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Inspected</TableHead>
                                    <TableHead>Passed</TableHead>
                                    <TableHead>Failed</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                             <TableBody>
                                {filteredInspections.map(insp => (
                                    <TableRow key={insp.id}>
                                        <TableCell className="font-medium">{insp.inspectionId}</TableCell>
                                        <TableCell>{insp.workOrderId}</TableCell>
                                        <TableCell>{insp.productName}</TableCell>
                                        <TableCell>{format(new Date(insp.inspectionDate), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell>{insp.quantityInspected}</TableCell>
                                        <TableCell className="text-green-600">{insp.quantityPassed}</TableCell>
                                        <TableCell className="text-red-600">{insp.quantityFailed}</TableCell>
                                        <TableCell><Badge className={getStatusBadgeVariant(insp.status)}>{insp.status}</Badge></TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="ghost" size="icon" onClick={() => setItemToDelete(insp)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Log Quality Inspection</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2"><Label>Inspection ID</Label><Input value={formData.inspectionId || ''} readOnly className="bg-muted"/></div>
                             <div className="space-y-2">
                                <Label>Inspection Date</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="w-full justify-start text-left font-normal">
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {formData.inspectionDate ? format(new Date(formData.inspectionDate), 'PPP') : <span>Pick a date</span>}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={formData.inspectionDate ? new Date(formData.inspectionDate) : undefined} onSelect={d => handleFormChange('inspectionDate', d?.toISOString().split('T')[0])} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>Work Order</Label>
                             <Select onValueChange={v => handleFormChange('workOrderId', v)} value={formData.workOrderId}>
                                <SelectTrigger><SelectValue placeholder="Select a completed Work Order"/></SelectTrigger>
                                <SelectContent>
                                    {workOrdersReadyForQc.map(wo => <SelectItem key={wo.id} value={wo.id}>{wo.productName} ({wo.workOrderId})</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Inspector Name</Label>
                            <Input value={formData.inspectorName || ''} onChange={e => handleFormChange('inspectorName', e.target.value)} placeholder="e.g., Jane Smith" />
                        </div>
                         <div className="grid grid-cols-3 gap-4">
                            <div className="space-y-2"><Label>Qty Inspected</Label><Input type="number" value={formData.quantityInspected || ''} readOnly className="bg-muted" /></div>
                            <div className="space-y-2"><Label>Qty Passed</Label><Input type="number" value={formData.quantityPassed || ''} onChange={e => handleFormChange('quantityPassed', e.target.valueAsNumber)} /></div>
                            <div className="space-y-2"><Label>Qty Failed</Label><Input type="number" value={formData.quantityFailed || ''} onChange={e => handleFormChange('quantityFailed', e.target.valueAsNumber)} /></div>
                        </div>
                        <div className="space-y-2">
                            <Label>Status</Label>
                            <Select onValueChange={v => handleFormChange('status', v)} value={formData.status}>
                                <SelectTrigger><SelectValue placeholder="Select inspection status"/></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Pending">Pending</SelectItem>
                                    <SelectItem value="Passed">Passed</SelectItem>
                                    <SelectItem value="Failed">Failed</SelectItem>
                                    <SelectItem value="Passed with Remarks">Passed with Remarks</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Notes/Remarks</Label>
                            <Textarea value={formData.notes || ''} onChange={e => handleFormChange('notes', e.target.value)} />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave}>Save Inspection</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the inspection log: <span className="font-semibold">{itemToDelete?.inspectionId}</span>.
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
