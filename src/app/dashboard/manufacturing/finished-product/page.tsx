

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
import { Search, Package, PackageCheck, PackageX, DollarSign } from 'lucide-react';
import { useCollection } from '@/lib/firestore';
import type { InventoryItem } from '@/lib/data';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import Link from 'next/link';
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

export default function FinishedProductPage() {
    const { data: inventory, loading: loadingInventory } = useCollection<InventoryItem>('inventory');
    const [searchTerm, setSearchTerm] = useState('');

    const finishedGoods = useMemo(() => {
        return (inventory || []).filter(item => item.category === 'Finished Goods');
    }, [inventory]);

    const filteredGoods = useMemo(() => {
        return finishedGoods.filter(item => 
            item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (item.code && item.code.toLowerCase().includes(searchTerm.toLowerCase()))
        );
    }, [finishedGoods, searchTerm]);

    const kpiData = useMemo(() => {
        const totalProducts = finishedGoods.length;
        const totalStockValue = finishedGoods.reduce((sum, item) => sum + (item.quantity * (item.unitCost || 0)), 0);
        const totalUnits = finishedGoods.reduce((sum, item) => sum + item.quantity, 0);
        return { totalProducts, totalStockValue, totalUnits };
    }, [finishedGoods]);

    return (
        <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                  <PackageCheck className="h-8 w-8 text-blue-500" />
                  <div><p className="text-muted-foreground text-sm">Total Finished Products</p><p className="text-2xl font-bold">{kpiData.totalProducts}</p></div>
                </div>
                <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                  <DollarSign className="h-8 w-8 text-green-500" />
                  <div><p className="text-muted-foreground text-sm">Total Stock Value</p><p className="text-2xl font-bold">₱{kpiData.totalStockValue.toLocaleString('en-US', {minimumFractionDigits: 2})}</p></div>
                </div>
                <div className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                  <PackageX className="h-8 w-8 text-indigo-500" />
                  <div><p className="text-muted-foreground text-sm">Total Stock Units</p><p className="text-2xl font-bold">{kpiData.totalUnits.toLocaleString()}</p></div>
                </div>
            </div>
            
            <Card>
                <CardHeader>
                    <div className="flex justify-between items-center">
                        <div>
                            <CardTitle>Finished Goods Inventory</CardTitle>
                            <CardDescription>A complete list of all manufactured products and their current stock levels.</CardDescription>
                        </div>
                        <div className="relative w-full max-w-sm">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Search finished goods..."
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
                                <TableHead className="w-[40%]">Product Name</TableHead>
                                <TableHead>Current Stock</TableHead>
                                <TableHead>Unit Cost</TableHead>
                                <TableHead>Selling Price</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>BOM</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                           {filteredGoods.map(item => (
                                <TableRow key={item.id}>
                                    <TableCell className="font-mono">{item.code}</TableCell>
                                    <TableCell className="font-medium">
                                        <div className="flex items-center gap-3">
                                            <Avatar className="h-10 w-10 rounded-md">
                                                <AvatarImage src={item.image} alt={item.name} />
                                                <AvatarFallback className="rounded-md"><Package className="h-5 w-5"/></AvatarFallback>
                                            </Avatar>
                                            <span>{item.name}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell>{item.quantity.toLocaleString()}</TableCell>
                                    <TableCell>₱{(item.unitCost || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                    <TableCell>₱{(item.sellingPrice || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                    <TableCell>
                                        <Badge className={cn('font-semibold', getStockStatusBadgeVariant(item))}>{getStockStatusText(item)}</Badge>
                                    </TableCell>
                                    <TableCell>
                                        <Button asChild variant="link" className="p-0 h-auto">
                                            <Link href="/dashboard/manufacturing/bill-of-materials">View BOM</Link>
                                        </Button>
                                    </TableCell>
                                </TableRow>
                           ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}
