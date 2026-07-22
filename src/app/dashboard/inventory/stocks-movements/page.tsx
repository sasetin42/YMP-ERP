
'use client';

import { useState, useMemo } from 'react';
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
import { MoreHorizontal, PlusCircle, Trash2, Search, Edit, Eye, Download, ArrowDown, ArrowUp, ArrowRight, Filter, Calendar as CalendarIcon } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { useCollection } from '@/lib/firestore';
import type { InventoryItem, StockMovement } from '@/lib/data';
import { cn } from '@/lib/utils';

const getStatusBadgeVariant = (type: string) => {
    switch(type) {
        case 'In': return 'bg-green-100 text-green-800 border-green-200';
        case 'Out': return 'bg-red-100 text-red-800 border-red-200';
        case 'Transfer': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'Adjustment': return 'bg-blue-100 text-blue-800 border-blue-200';
        default: return 'outline';
    }
};

const TypeIcon = ({ type }: { type: string }) => {
    switch(type) {
        case 'In': return <ArrowDown className="h-4 w-4 mr-2" />;
        case 'Out': return <ArrowUp className="h-4 w-4 mr-2" />;
        case 'Transfer': return <ArrowRight className="h-4 w-4 mr-2" />;
        case 'Adjustment': return <Filter className="h-4 w-4 mr-2" />;
        default: return null;
    }
}

export default function StockMovementsPage() {
    const { data: movements, loading: loadingMovements } = useCollection<StockMovement>('stockMovements');
    const { data: inventory, loading: loadingInventory } = useCollection<InventoryItem>('inventory');
    const { data: warehouses } = useCollection<any>('warehouses');

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formData, setFormData] = useState<Partial<StockMovement>>({});
    const [searchTerm, setSearchTerm] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');

    const { toast } = useToast();

    const enrichedMovements = useMemo(() => {
        return (movements || []).map(mov => {
            const product = (inventory || []).find(item => item.id === mov.itemId);
            return {
                ...mov,
                productName: product?.name || 'Unknown Product',
                productCode: product?.code || 'N/A',
                unitCost: product?.unitCost || 0,
            }
        }).sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [movements, inventory]);

    const filteredMovements = useMemo(() => {
        return enrichedMovements.filter(mov => {
            const searchMatch = searchTerm ? 
                mov.reference.toLowerCase().includes(searchTerm.toLowerCase()) ||
                mov.productName.toLowerCase().includes(searchTerm.toLowerCase())
                : true;
            const typeMatch = typeFilter === 'all' || mov.type === typeFilter;
            return searchMatch && typeMatch;
        });
    }, [enrichedMovements, searchTerm, typeFilter]);

    const kpiData = useMemo(() => {
        const stockIn = enrichedMovements.filter(m => m.type === 'In').length;
        const stockOut = enrichedMovements.filter(m => m.type === 'Out').length;
        const transfers = enrichedMovements.filter(m => m.type === 'Transfer').length;
        const adjustments = enrichedMovements.filter(m => m.type === 'Adjustment').length;
        return { stockIn, stockOut, transfers, adjustments };
    }, [enrichedMovements]);


    const handleOpenForm = () => {
        const nextIdNumber = (Math.max(0, ...enrichedMovements.map(m => parseInt((m.reference || '0').split('-')[2] || '0'))) + 1);
        const refPrefix = 'ADJ';
        const newRef = `${refPrefix}-${format(new Date(), 'yyyy')}-${String(nextIdNumber).padStart(3, '0')}`;
        
        setFormData({
            date: format(new Date(), 'yyyy-MM-dd'),
            type: 'Adjustment',
            reference: newRef
        });
        setIsFormOpen(true);
    };
    
    const handleFormChange = (field: keyof StockMovement, value: any) => {
        setFormData(prev => ({...prev, [field]: value}));
    }

    const handleSave = () => {
        // Here you would add the logic to save the new movement to Firestore
        // and also update the inventory quantity.
        toast({ title: "Movement Recorded", description: "The new stock movement has been saved."});
        setIsFormOpen(false);
    }

    return (
        <>
            <div className="space-y-6">
                <div>
                    <h1 className="text-3xl font-bold">Stock Movements</h1>
                    <p className="text-muted-foreground">Track all inventory movements including receipts, issues, transfers, and adjustments</p>
                </div>

                 <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Stock In</CardTitle><ArrowDown className="h-5 w-5 text-green-500" /></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.stockIn}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Stock Out</CardTitle><ArrowUp className="h-5 w-5 text-red-500" /></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.stockOut}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Transfers</CardTitle><ArrowRight className="h-5 w-5 text-yellow-500" /></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.transfers}</div></CardContent></Card>
                    <Card><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Adjustments</CardTitle><Filter className="h-5 w-5 text-blue-500" /></CardHeader><CardContent><div className="text-2xl font-bold">{kpiData.adjustments}</div></CardContent></Card>
                </div>
                
                <Card>
                    <CardHeader>
                        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                            <div>
                                <CardTitle>Stock Movement History</CardTitle>
                                <CardDescription>Complete audit trail of all inventory movements</CardDescription>
                            </div>
                            <div className="flex items-center gap-2 w-full md:w-auto">
                               <Button variant="outline"><Download className="mr-2 h-4 w-4" /> Export</Button>
                               <Button onClick={handleOpenForm}><PlusCircle className="mr-2 h-4 w-4" /> Record Movement</Button>
                            </div>
                        </div>
                         <div className="flex flex-col md:flex-row items-center gap-2 pt-4">
                            <div className="relative flex-1 w-full">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Search by reference or product..."
                                    className="pl-8"
                                    value={searchTerm}
                                    onChange={e => setSearchTerm(e.target.value)}
                                />
                            </div>
                             <Select value={typeFilter} onValueChange={setTypeFilter}>
                                <SelectTrigger className="w-full md:w-[240px]">
                                    <SelectValue placeholder="All Types" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Types</SelectItem>
                                    <SelectItem value="In">Stock In</SelectItem>
                                    <SelectItem value="Out">Stock Out</SelectItem>
                                    <SelectItem value="Transfer">Transfer</SelectItem>
                                    <SelectItem value="Adjustment">Adjustment</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Reference</TableHead>
                                    <TableHead>Product</TableHead>
                                    <TableHead>Warehouse</TableHead>
                                    <TableHead>Type</TableHead>
                                    <TableHead>Quantity</TableHead>
                                    <TableHead>Unit Cost</TableHead>
                                    <TableHead>Total Value</TableHead>
                                    <TableHead>Batch/Expiry</TableHead>
                                </TableRow>
                            </TableHeader>
                             <TableBody>
                                {filteredMovements.map(mov => {
                                    const totalValue = (mov.quantity || 0) * (mov.unitCost || 0);
                                    const isNegative = mov.type === 'Out' || (mov.type === 'Adjustment' && (mov.quantity || 0) < 0);
                                    return (
                                    <TableRow key={mov.id}>
                                        <TableCell>{format(new Date(mov.date), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell>{mov.reference}</TableCell>
                                        <TableCell>
                                            <div className="font-medium">{mov.productName}</div>
                                            <div className="text-xs text-muted-foreground">{mov.productCode}</div>
                                        </TableCell>
                                        <TableCell>{mov.warehouseName || 'Main Warehouse'}</TableCell>
                                        <TableCell>
                                            <Badge variant="outline" className={cn("font-medium", getStatusBadgeVariant(mov.type))}>
                                                <TypeIcon type={mov.type} />
                                                {mov.type}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className={cn(isNegative ? 'text-red-600' : 'text-green-600', 'font-semibold')}>
                                            {isNegative ? '' : '+'}{mov.quantity}
                                        </TableCell>
                                        <TableCell>₱{(mov.unitCost || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell>₱{totalValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell>{mov.batch || (mov.expiry ? `Exp: ${mov.expiry}` : '')}</TableCell>
                                    </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>
             <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Record Stock Movement</DialogTitle>
                        <DialogDescription>Manually record a stock adjustment or other movement.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="date">Date</Label>
                                <Popover>
                                <PopoverTrigger asChild>
                                    <Button variant="outline" className="w-full justify-start text-left font-normal">
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {formData.date ? format(new Date(formData.date), 'PPP') : <span>Pick a date</span>}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0">
                                    <Calendar mode="single" selected={formData.date ? new Date(formData.date) : new Date()} onSelect={(d) => handleFormChange('date', d ? format(d, 'yyyy-MM-dd') : '')} />
                                </PopoverContent>
                            </Popover>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="reference">Reference</Label>
                                <Input id="reference" value={formData.reference || ''} onChange={e => handleFormChange('reference', e.target.value)} />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="itemId">Product</Label>
                            <Select value={formData.itemId} onValueChange={v => handleFormChange('itemId', v)}>
                                <SelectTrigger id="itemId"><SelectValue placeholder="Select a product" /></SelectTrigger>
                                <SelectContent>
                                    {inventory.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="type">Movement Type</Label>
                                <Select value={formData.type} onValueChange={v => handleFormChange('type', v)}>
                                    <SelectTrigger id="type"><SelectValue/></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Adjustment">Adjustment</SelectItem>
                                        <SelectItem value="In">Stock In (Manual)</SelectItem>
                                        <SelectItem value="Out">Stock Out (Manual)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="quantity">Quantity</Label>
                                <Input id="quantity" type="number" value={formData.quantity || ''} onChange={e => handleFormChange('quantity', e.target.valueAsNumber)} placeholder="Use negative for reduction"/>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="notes">Notes/Reason</Label>
                            <Textarea id="notes" value={formData.notes || ''} onChange={e => handleFormChange('notes', e.target.value)} />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave}>Record Movement</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
