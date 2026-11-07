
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
import { PlusCircle, Edit, Trash2, MoreHorizontal, Search, Wrench, Calendar, CheckCircle, Clock, DollarSign, Package, HelpCircle } from "lucide-react";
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
import { format, isAfter, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar as CalendarIcon } from 'lucide-react';
import { Calendar as ShadCNCalendar } from '@/components/ui/calendar';
import type { FixedAsset, AssetMaintenance } from '@/lib/inventoryData';
import { Textarea } from '@/components/ui/textarea';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';


const getStatusBadgeVariant = (status: string) => {
    switch(status) {
        case 'Completed': return 'bg-green-100 text-green-800 border-green-200';
        case 'In Progress': return 'bg-info/10 text-info border-info/25';
        case 'Scheduled': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'Cancelled': return 'bg-muted text-foreground/80 border-border';
        default: return 'outline';
    }
}

export default function MaintenancePage() {
    const { data: maintenanceLogs, loading: loadingLogs } = useCollection<AssetMaintenance>('assetMaintenance');
    const { data: assets, loading: loadingAssets } = useCollection<FixedAsset>('fixedAssets');
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
    const [formData, setFormData] = useState<Partial<AssetMaintenance>>({});
    const [itemToDelete, setItemToDelete] = useState<AssetMaintenance | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();
    const [selectedAssetImage, setSelectedAssetImage] = useState<string | undefined>('');

    const enrichedLogs = useMemo(() => {
        if (loadingLogs || loadingAssets) return [];
        return (maintenanceLogs || []).map(log => {
            const asset = (assets || []).find(a => a.id === log.assetId);
            return {
                ...log,
                assetImage: asset?.image,
            }
        }).sort((a,b) => new Date(b.maintenanceDate).getTime() - new Date(a.maintenanceDate).getTime());
    }, [maintenanceLogs, assets, loadingLogs, loadingAssets]);


    const filteredLogs = useMemo(() => {
        return enrichedLogs.filter(log =>
            log.assetName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            log.maintenanceId.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [enrichedLogs, searchTerm]);

    const kpiData = useMemo(() => {
        const today = new Date();
        const monthStart = startOfMonth(today);
        const monthEnd = endOfMonth(today);

        const totalCostThisMonth = (maintenanceLogs || []).filter(log => 
            isWithinInterval(parseISO(log.maintenanceDate), { start: monthStart, end: monthEnd }) && log.status === 'Completed'
        ).reduce((sum, log) => sum + log.cost, 0);

        const upcomingMaintenance = (maintenanceLogs || []).filter(log => 
            log.status === 'Scheduled' && log.nextDueDate && isAfter(parseISO(log.nextDueDate), today)
        ).length;
        
        const overdueMaintenance = (maintenanceLogs || []).filter(log =>
            log.status === 'Scheduled' && log.nextDueDate && !isAfter(parseISO(log.nextDueDate), today)
        ).length;

        const completedThisMonth = (maintenanceLogs || []).filter(log =>
             isWithinInterval(parseISO(log.maintenanceDate), { start: monthStart, end: monthEnd }) && log.status === 'Completed'
        ).length;

        return {
            totalCostThisMonth: { title: "Cost This Month", value: `₱${totalCostThisMonth.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: DollarSign, description: "Total maintenance cost incurred this calendar month." },
            upcomingMaintenance: { title: "Upcoming Maintenance", value: upcomingMaintenance, icon: Calendar, description: "Number of scheduled maintenance activities in the future." },
            overdueMaintenance: { title: "Overdue Maintenance", value: overdueMaintenance, icon: Clock, description: "Scheduled maintenance that is past its due date." },
            completedThisMonth: { title: "Completed This Month", value: completedThisMonth, icon: CheckCircle, description: "Total number of maintenance activities completed this month." },
        };
    }, [maintenanceLogs]);


    const handleOpenForm = (mode: 'add' | 'edit', log?: AssetMaintenance) => {
        setFormMode(mode);
        if (mode === 'edit' && log) {
            setFormData(log);
            const asset = assets.find(a => a.id === log.assetId);
            setSelectedAssetImage(asset?.image);
        } else {
            const nextIdNumber = (maintenanceLogs || []).length > 0 ? Math.max(...(maintenanceLogs || []).map(l => parseInt(l.maintenanceId.split('-')[2]))) + 1 : 1;
            const newId = `MAINT-${new Date().getFullYear()}-${String(nextIdNumber).padStart(4, '0')}`;
            setFormData({
                maintenanceId: newId,
                status: 'Completed',
                maintenanceDate: format(new Date(), 'yyyy-MM-dd'),
                maintenanceType: 'Preventive',
                cost: 0,
            });
            setSelectedAssetImage('');
        }
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof AssetMaintenance, value: any) => {
        const newFormData = { ...formData, [field]: value };
        if (field === 'assetId') {
            const asset = assets.find(a => a.id === value);
            setSelectedAssetImage(asset?.image);
        }
        setFormData(newFormData);
    };

    const handleSave = async () => {
        const requiredFields: (keyof AssetMaintenance)[] = ['assetId', 'maintenanceDate', 'maintenanceType', 'details', 'cost', 'performedBy'];
        if (requiredFields.some(field => !formData[field as keyof typeof formData])) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill in all required fields.' });
            return;
        }

        const selectedAsset = assets.find(a => a.id === formData.assetId);
        if(!selectedAsset) {
             toast({ variant: 'destructive', title: 'Error', description: 'Invalid asset selected.' });
            return;
        }

        const dataToSave: Omit<AssetMaintenance, 'id'> = {
            ...formData,
            assetName: selectedAsset.name,
        } as Omit<AssetMaintenance, 'id'>;

        if (formMode === 'add') {
            await addDocument('assetMaintenance', dataToSave);
            toast({ title: 'Success', description: 'New maintenance log created.' });
        } else {
            if (!formData.id) return;
            await updateDocument('assetMaintenance', formData.id, dataToSave);
            toast({ title: 'Success', description: 'Maintenance log updated.' });
        }
        setIsFormOpen(false);
    };

    const handleDelete = async () => {
        if (!itemToDelete) return;
        await deleteDocument('assetMaintenance', itemToDelete.id);
        toast({ variant: 'destructive', title: 'Log Deleted', description: `${itemToDelete.maintenanceId} has been removed.` });
        setItemToDelete(null);
    };

    return (
        <TooltipProvider>
            <div className="space-y-6">
                 <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {Object.values(kpiData).map((kpi) => (
                        <Card key={kpi.title}>
                            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2 sm:pb-2">
                                <CardTitle className="text-sm font-medium flex items-center gap-1.5">
                                    {kpi.title}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>{kpi.description}</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </CardTitle>
                                <kpi.icon className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">{kpi.value}</div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
                <Card>
                    <CardHeader>
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div>
                                <CardTitle>Maintenance Log</CardTitle>
                                <CardDescription>A complete history of all maintenance activities for company assets.</CardDescription>
                            </div>
                             <div className="flex items-center gap-2 w-full md:w-auto">
                                <div className="relative flex-1">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input placeholder="Search logs..." className="pl-8" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                                </div>
                                <Button onClick={() => handleOpenForm('add')} className="w-full sm:w-auto">
                                    <PlusCircle className="mr-2 h-4 w-4" /> Log Maintenance
                                </Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Maint. ID</TableHead>
                                    <TableHead>Asset Name</TableHead>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Type</TableHead>
                                    <TableHead>Cost</TableHead>
                                    <TableHead>Performed By</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredLogs.map(log => (
                                    <TableRow key={log.id}>
                                        <TableCell className="font-medium">{log.maintenanceId}</TableCell>
                                        <TableCell>
                                            <div className="flex items-center gap-3">
                                                <Avatar className="h-10 w-10 rounded-md">
                                                    <AvatarImage src={log.assetImage} alt={log.assetName} data-ai-hint="asset image"/>
                                                    <AvatarFallback className="rounded-md"><Package className="h-5 w-5"/></AvatarFallback>
                                                </Avatar>
                                                <span>{log.assetName}</span>
                                            </div>
                                        </TableCell>
                                        <TableCell>{format(new Date(log.maintenanceDate), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell>{log.maintenanceType}</TableCell>
                                        <TableCell>₱{log.cost.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                        <TableCell>{log.performedBy}</TableCell>
                                        <TableCell><Badge className={cn('font-normal', getStatusBadgeVariant(log.status))}>{log.status}</Badge></TableCell>
                                        <TableCell className="text-right">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => handleOpenForm('edit', log)}><Edit className="mr-2 h-4 w-4" />Edit</DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => setItemToDelete(log)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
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
                <DialogContent className="max-w-xl">
                    <DialogHeader>
                        <DialogTitle>{formMode === 'add' ? 'Log New Maintenance' : 'Edit Maintenance Log'}</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="flex items-center gap-4">
                            <Avatar className="h-24 w-24 rounded-lg">
                                <AvatarImage src={selectedAssetImage} data-ai-hint="asset image"/>
                                <AvatarFallback className="rounded-lg"><Package className="h-12 w-12 text-muted-foreground"/></AvatarFallback>
                            </Avatar>
                            <div className="grid grid-cols-2 gap-4 flex-1">
                                <div className="space-y-2">
                                    <Label>Maintenance ID</Label>
                                    <Input value={formData.maintenanceId || ''} readOnly className="bg-muted"/>
                                </div>
                                <div className="space-y-2">
                                    <Label>Maintenance Date</Label>
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                <CalendarIcon className="mr-2 h-4 w-4" />
                                                {formData.maintenanceDate ? format(new Date(formData.maintenanceDate), "PPP") : <span>Pick a date</span>}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0">
                                            <ShadCNCalendar
                                                mode="single"
                                                selected={formData.maintenanceDate ? new Date(formData.maintenanceDate) : undefined}
                                                onSelect={d => handleFormChange('maintenanceDate', d ? format(d, 'yyyy-MM-dd') : '')}
                                                initialFocus
                                            />
                                        </PopoverContent>
                                    </Popover>
                                </div>
                            </div>
                        </div>
                         <div className="space-y-2">
                            <Label>Asset</Label>
                            <Select value={formData.assetId} onValueChange={v => handleFormChange('assetId', v)}>
                                <SelectTrigger><SelectValue placeholder="Select an asset"/></SelectTrigger>
                                <SelectContent>
                                    {(assets || []).map(asset => (
                                        <SelectItem key={asset.id} value={asset.id}>{asset.name} ({asset.assetId})</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Maintenance Type</Label>
                                <Select value={formData.maintenanceType} onValueChange={v => handleFormChange('maintenanceType', v as AssetMaintenance['maintenanceType'])}>
                                    <SelectTrigger><SelectValue/></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Preventive">Preventive</SelectItem>
                                        <SelectItem value="Corrective">Corrective</SelectItem>
                                        <SelectItem value="Upgrade">Upgrade</SelectItem>
                                        <SelectItem value="Inspection">Inspection</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Status</Label>
                                <Select value={formData.status} onValueChange={v => handleFormChange('status', v as AssetMaintenance['status'])}>
                                    <SelectTrigger><SelectValue/></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Scheduled">Scheduled</SelectItem>
                                        <SelectItem value="In Progress">In Progress</SelectItem>
                                        <SelectItem value="Completed">Completed</SelectItem>
                                        <SelectItem value="Cancelled">Cancelled</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                         <div className="space-y-2">
                            <Label>Details / Work Performed</Label>
                            <Textarea value={formData.details || ''} onChange={e => handleFormChange('details', e.target.value)} placeholder="Describe the maintenance work..." />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2"><Label>Performed By</Label><Input value={formData.performedBy || ''} onChange={e => handleFormChange('performedBy', e.target.value)} placeholder="e.g., John Doe or ABC Services" /></div>
                            <div className="space-y-2"><Label>Total Cost (PHP)</Label><Input type="number" value={formData.cost || ''} onChange={e => handleFormChange('cost', e.target.valueAsNumber)} placeholder="0.00" /></div>
                        </div>
                         <div className="space-y-2">
                            <Label>Next Scheduled Maintenance (Optional)</Label>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button variant="outline" className="w-full justify-start text-left font-normal">
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {formData.nextDueDate ? format(new Date(formData.nextDueDate), "PPP") : <span>Pick a date</span>}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0">
                                    <ShadCNCalendar
                                        mode="single"
                                        selected={formData.nextDueDate ? new Date(formData.nextDueDate) : undefined}
                                        onSelect={d => handleFormChange('nextDueDate', d ? format(d, 'yyyy-MM-dd') : undefined)}
                                        initialFocus
                                    />
                                </PopoverContent>
                            </Popover>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave}>Save Log</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the maintenance log: <span className="font-semibold">{itemToDelete?.maintenanceId}</span>.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Toaster />
        </TooltipProvider>
    );
}
