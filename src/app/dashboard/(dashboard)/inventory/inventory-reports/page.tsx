

'use client';

import { useState, useMemo } from 'react';
import type { DateRange } from 'react-day-picker';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Download, FileText, Calendar as CalendarIcon, Package, AlertTriangle, TrendingUp, HelpCircle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { useCollection } from '@/lib/firestore';
import type { InventoryItem, Category, StockMovement } from '@/lib/data';
import { format, isWithinInterval, parseISO } from 'date-fns';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import jsPDF from 'jspdf';
import 'jspdf-autotable';

const getStockStatusBadgeVariant = (item: InventoryItem) => {
  if (item.quantity <= 0) return 'bg-red-100 text-red-800 border-red-200';
  if (item.quantity <= item.reorderLevel) return 'bg-yellow-100 text-yellow-800 border-yellow-200';
  return 'bg-blue-100 text-blue-800 border-blue-200';
};

const getStockStatusText = (item: InventoryItem) => {
    if (item.quantity <= 0) return 'Out of Stock';
    if (item.quantity <= item.reorderLevel) return 'Low Stock';
    return 'Good';
}

const getMovementBadgeVariant = (type: string) => {
    switch(type) {
        case 'In': return 'bg-green-100 text-green-800 border-green-200';
        case 'Out': return 'bg-red-100 text-red-800 border-red-200';
        case 'Transfer': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'Adjustment': return 'bg-blue-100 text-blue-800 border-blue-200';
        default: return 'outline';
    }
};

export default function InventoryReportsPage() {
    const { data: inventory } = useCollection<InventoryItem>('inventory');
    const { data: categories } = useCollection<Category>('categories');
    const { data: stockMovements } = useCollection<StockMovement>('stockMovements');

    const [dateRange, setDateRange] = useState<DateRange | undefined>();
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [productFilter, setProductFilter] = useState('all');

    const kpiData = useMemo(() => {
        const totalValue = (inventory || []).reduce((sum, item) => sum + (item.quantity * item.unitCost), 0);
        const totalSKUs = (inventory || []).length;
        const lowStock = (inventory || []).filter(item => item.quantity > 0 && item.quantity <= item.reorderLevel).length;
        const outOfStock = (inventory || []).filter(item => item.quantity <= 0).length;
        return {
            totalValue: { title: "Total Inventory Value", value: `₱${totalValue.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: FileText, description: "Total current value of all stock on hand." },
            totalSKUs: { title: "Total SKUs", value: totalSKUs, icon: Package, description: "Total number of unique products in inventory." },
            lowStock: { title: "Low Stock Items", value: lowStock, icon: AlertTriangle, description: "Products at or below their reorder level." },
            outOfStock: { title: "Out of Stock Items", value: outOfStock, icon: TrendingUp, description: "Products with zero quantity on hand." }
        };
    }, [inventory]);

    const filteredValuationData = useMemo(() => {
        return (inventory || []).filter(item => 
            (categoryFilter === 'all' || item.category === categoryFilter) &&
            (productFilter === 'all' || item.id === productFilter)
        );
    }, [inventory, categoryFilter, productFilter]);

    const filteredMovementData = useMemo(() => {
        return (stockMovements || []).filter(mov => {
            const item = (inventory || []).find(i => i.id === mov.itemId);
            const dateMatch = dateRange?.from ? isWithinInterval(parseISO(mov.date), { start: dateRange.from, end: dateRange.to || dateRange.from }) : true;
            const categoryMatch = categoryFilter === 'all' || item?.category === categoryFilter;
            const productMatch = productFilter === 'all' || mov.itemId === productFilter;
            return dateMatch && categoryMatch && productMatch;
        }).map(mov => ({...mov, productName: (inventory || []).find(i => i.id === mov.itemId)?.name || 'N/A' }));
    }, [stockMovements, inventory, dateRange, categoryFilter, productFilter]);

    const handleExport = (reportType: 'valuation' | 'movement') => {
        const doc = new jsPDF();
        doc.setFontSize(18);
        
        if (reportType === 'valuation') {
            doc.text("Stock Valuation Report", 14, 22);
            (doc as any).autoTable({
                startY: 30,
                head: [['Code', 'Name', 'Category', 'Quantity', 'Unit Cost', 'Total Value']],
                body: filteredValuationData.map(item => [
                    item.code,
                    item.name,
                    item.category,
                    item.quantity,
                    `₱${item.unitCost.toLocaleString('en-US', {minimumFractionDigits: 2})}`,
                    `₱${(item.quantity * item.unitCost).toLocaleString('en-US', {minimumFractionDigits: 2})}`
                ]),
            });
        } else {
            doc.text("Stock Movement Report", 14, 22);
            (doc as any).autoTable({
                startY: 30,
                head: [['Date', 'Product', 'Type', 'Quantity', 'Reference']],
                body: filteredMovementData.map(mov => [
                    format(parseISO(mov.date), 'yyyy-MM-dd HH:mm'),
                    mov.productName,
                    mov.type,
                    mov.quantity,
                    mov.reference
                ]),
            });
        }
        
        doc.save(`${reportType}_report.pdf`);
    };

    return (
        <TooltipProvider>
            <div className="space-y-6">
                <div>
                    <h1 className="text-3xl font-bold">Inventory Reports</h1>
                    <p className="text-muted-foreground">Analyze stock levels, valuation, and movement history.</p>
                </div>
                
                 <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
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
                        <CardTitle>Report Filters</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div className="space-y-2"><Label>Date Range (for Movement)</Label><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start text-left font-normal"><CalendarIcon className="mr-2 h-4 w-4" />{dateRange?.from ? (dateRange.to ? `${format(dateRange.from, "LLL dd, y")} - ${format(dateRange.to, "LLL dd, y")}` : format(dateRange.from, "LLL dd, y")) : <span>Pick a date range</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="range" selected={dateRange} onSelect={setDateRange} /></PopoverContent></Popover></div>
                        <div className="space-y-2"><Label>Category</Label><Select value={categoryFilter} onValueChange={setCategoryFilter}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All Categories</SelectItem>{(categories || []).map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}</SelectContent></Select></div>
                        <div className="space-y-2"><Label>Product</Label><Select value={productFilter} onValueChange={setProductFilter}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All Products</SelectItem>{(inventory || []).map(i => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent></Select></div>
                    </CardContent>
                </Card>

                <Tabs defaultValue="valuation">
                    <TabsList>
                        <TabsTrigger value="valuation">Stock Valuation</TabsTrigger>
                        <TabsTrigger value="movement">Movement History</TabsTrigger>
                    </TabsList>
                    <TabsContent value="valuation" className="pt-4">
                        <Card>
                            <CardHeader><div className="flex justify-between items-center"><div><CardTitle>Stock Valuation Report</CardTitle><CardDescription>Current stock quantities and their financial value.</CardDescription></div><Button variant="outline" onClick={() => handleExport('valuation')}><Download className="mr-2 h-4 w-4"/> Export PDF</Button></div></CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Category</TableHead><TableHead>Quantity</TableHead><TableHead>Unit Cost</TableHead><TableHead>Total Value</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {filteredValuationData.map(item => (
                                            <TableRow key={item.id}>
                                                <TableCell>{item.code}</TableCell><TableCell>{item.name}</TableCell><TableCell>{item.category}</TableCell>
                                                <TableCell>{item.quantity}</TableCell><TableCell>₱{item.unitCost.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                                <TableCell>₱{(item.quantity * item.unitCost).toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                                <TableCell><Badge className={getStockStatusBadgeVariant(item)}>{getStockStatusText(item)}</Badge></TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="movement" className="pt-4">
                         <Card>
                            <CardHeader><div className="flex justify-between items-center"><div><CardTitle>Stock Movement Report</CardTitle><CardDescription>A log of all inventory transactions within the selected period.</CardDescription></div><Button variant="outline" onClick={() => handleExport('movement')}><Download className="mr-2 h-4 w-4"/> Export PDF</Button></div></CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Product</TableHead><TableHead>Type</TableHead><TableHead>Quantity</TableHead><TableHead>Reference</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {filteredMovementData.map(mov => (
                                            <TableRow key={mov.id}>
                                                <TableCell>{format(parseISO(mov.date), 'yyyy-MM-dd HH:mm')}</TableCell><TableCell>{mov.productName}</TableCell>
                                                <TableCell><Badge className={getMovementBadgeVariant(mov.type)}>{mov.type}</Badge></TableCell>
                                                <TableCell className={cn(mov.type === 'Out' ? 'text-red-600' : 'text-green-600')}>{mov.type === 'Out' ? '-' : '+'}{mov.quantity}</TableCell>
                                                <TableCell>{mov.reference}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>
        </TooltipProvider>
    );
}
