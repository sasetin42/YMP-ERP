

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
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from '@/components/ui/input';
import { Search, Package, PackageCheck, PackageX, History } from 'lucide-react';
import { useCollection } from '@/lib/firestore';
import type { InventoryItem, StockMovement } from '@/lib/data';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from '@/components/ui/button';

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
        default: return 'outline';
    }
};

export default function ProductStockPage() {
    const { data: inventory, loading: loadingInventory } = useCollection<InventoryItem>('inventory');
    const { data: movements, loading: loadingMovements } = useCollection<StockMovement>('stockMovements');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);

    const filteredInventory = useMemo(() => {
        return inventory.filter(item => 
            item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (item.code && item.code.toLowerCase().includes(searchTerm.toLowerCase()))
        );
    }, [inventory, searchTerm]);

    const kpiData = useMemo(() => {
        const good = inventory.filter(item => item.quantity > item.reorderLevel).length;
        const low = inventory.filter(item => item.quantity > 0 && item.quantity <= item.reorderLevel).length;
        const outOfStock = inventory.filter(item => item.quantity <= 0).length;
        return { good, low, outOfStock };
    }, [inventory]);
    
    const selectedItemMovements = useMemo(() => {
        if (!selectedItem) return [];
        return movements
            .filter(m => m.itemId === selectedItem.id)
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .slice(0, 10); // Show last 10 movements
    }, [selectedItem, movements]);

    return (
        <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                  <PackageCheck className="h-8 w-8 text-blue-500" />
                  <div><p className="text-muted-foreground text-sm">Good Stock</p><p className="text-2xl font-bold">{kpiData.good}</p></div>
                </div>
                <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                  <Package className="h-8 w-8 text-yellow-500" />
                  <div><p className="text-muted-foreground text-sm">Low Stock</p><p className="text-2xl font-bold">{kpiData.low}</p></div>
                </div>
                <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                  <PackageX className="h-8 w-8 text-red-500" />
                  <div><p className="text-muted-foreground text-sm">Out of Stock</p><p className="text-2xl font-bold">{kpiData.outOfStock}</p></div>
                </div>
            </div>
            
            <Card>
                <CardHeader>
                    <div className="flex justify-between items-center">
                        <div>
                            <CardTitle>Product Stock Details</CardTitle>
                            <CardDescription>View current stock levels and recent movements for all products.</CardDescription>
                        </div>
                        <div className="relative w-full max-w-sm">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Search products..."
                                className="pl-8"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Product Code</TableHead>
                                <TableHead>Product Name</TableHead>
                                <TableHead>Category</TableHead>
                                <TableHead>Current Stock</TableHead>
                                <TableHead>Reorder Level</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Recent Movements</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                           {filteredInventory.map(item => (
                                <TableRow key={item.id}>
                                    <TableCell className="font-mono">{item.code}</TableCell>
                                    <TableCell className="font-medium">{item.name}</TableCell>
                                    <TableCell>{item.category}</TableCell>
                                    <TableCell>{item.quantity}</TableCell>
                                    <TableCell>{item.reorderLevel}</TableCell>
                                    <TableCell>
                                        <Badge className={cn('font-semibold', getStockStatusBadgeVariant(item))}>{getStockStatusText(item)}</Badge>
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="sm" onClick={() => setSelectedItem(item)}>
                                            <History className="mr-2 h-4 w-4" />
                                            View Log
                                        </Button>
                                    </TableCell>
                                </TableRow>
                           ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <Dialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Recent Stock Movements</DialogTitle>
                        <DialogDescription>
                            Showing the last 10 movements for <span className="font-semibold">{selectedItem?.name}</span>.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="max-h-[60vh] overflow-y-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Type</TableHead>
                                    <TableHead>Quantity</TableHead>
                                    <TableHead>Reference</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {selectedItemMovements.map(mov => (
                                    <TableRow key={mov.id}>
                                        <TableCell>{format(new Date(mov.date), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell><Badge className={getMovementBadgeVariant(mov.type)}>{mov.type}</Badge></TableCell>
                                        <TableCell>{mov.quantity}</TableCell>
                                        <TableCell>{mov.reference}</TableCell>
                                    </TableRow>
                                ))}
                                {selectedItemMovements.length === 0 && (
                                    <TableRow><TableCell colSpan={4} className="h-24 text-center">No movements recorded.</TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
