

'use client';

import { useState, useMemo, useEffect } from 'react';
import type { DateRange } from 'react-day-picker';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Download, FileText, Calendar as CalendarIcon, Package, TrendingUp, Users, HelpCircle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { useCollection } from '@/lib/firestore';
import type { PurchaseOrder, GoodsReceipt } from '@/lib/data';
import type { Client } from '@/components/customer-tab';
import { differenceInDays, parseISO } from 'date-fns';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';


const getPerformanceBadgeVariant = (status: string) => {
    switch(status) {
        case 'Excellent': return 'bg-blue-100 text-blue-800 border-blue-200';
        case 'Good': return 'bg-green-100 text-green-800 border-green-200';
        case 'Average': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        default: return 'bg-gray-100 text-gray-800 border-gray-200';
    }
}


export default function ProcurementReportsPage() {
    const { data: purchaseOrders } = useCollection<PurchaseOrder>('purchaseOrders');
    const { data: suppliers } = useCollection<Client>('clients');
    const { data: goodsReceipts } = useCollection<GoodsReceipt>('goodsReceipts');

    const kpiData = useMemo(() => {
        const receivedOrders = (purchaseOrders || []).filter(po => po.status === 'Received');
        const totalValue = receivedOrders.reduce((sum, po) => sum + po.totalAmount, 0);
        const totalOrders = (purchaseOrders || []).length;
        const activeSuppliers = (suppliers || []).filter(s => s.status === 'active' && (s.role === 'Partner' || s.role === 'Supplier')).length;
        const averageValue = totalOrders > 0 ? totalValue / receivedOrders.length : 0;
        return {
            totalValue: { title: "Total Procurement Value", value: `₱${totalValue.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: FileText, description: "Total value of all received purchase orders." },
            totalOrders: { title: "Total Purchase Orders", value: totalOrders, icon: Package, description: "Total number of all purchase orders created." },
            activeSuppliers: { title: "Active Suppliers", value: activeSuppliers, icon: Users, description: "Number of currently active suppliers." },
            averageValue: { title: "Average Order Value", value: `₱${averageValue.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: TrendingUp, description: "Average value of received purchase orders." }
        };
    }, [purchaseOrders, suppliers]);
    
    const supplierPerformanceData = useMemo(() => {
        if (!suppliers || !purchaseOrders || !goodsReceipts) return [];

        const partnerSuppliers = suppliers.filter(s => s.role === 'Partner' || s.role === 'Supplier');
        
        return partnerSuppliers.map(supplier => {
            const supplierPOs = purchaseOrders.filter(po => po.vendorName === supplier.companyName);
            const receivedPOs = supplierPOs.filter(po => po.status === 'Received');
            
            const totalOrders = supplierPOs.length;
            const totalValue = receivedPOs.reduce((sum, po) => sum + po.totalAmount, 0);

            const relevantReceipts = goodsReceipts.filter(gr => receivedPOs.some(po => po.id === gr.poId));

            let onTimeDeliveries = 0;
            let totalLeadTime = 0;

            relevantReceipts.forEach(receipt => {
                const po = receivedPOs.find(p => p.id === receipt.poId);
                if (po) {
                    const expectedDate = parseISO(po.expectedDelivery);
                    const receiptDate = parseISO(receipt.receiptDate);
                    if (receiptDate <= expectedDate) {
                        onTimeDeliveries++;
                    }
                    totalLeadTime += differenceInDays(receiptDate, parseISO(po.orderDate));
                }
            });

            const onTimeRate = relevantReceipts.length > 0 ? onTimeDeliveries / relevantReceipts.length : 0;
            const avgLeadTime = relevantReceipts.length > 0 ? Math.round(totalLeadTime / relevantReceipts.length) : 0;
            
            // Mock quality rating as it's not in the data model
            const qualityRating = (supplier.companyName.length % 10) / 10 + 4.0; 
            
            let status = 'Average';
            if (onTimeRate > 0.9 && qualityRating > 4.5) status = 'Excellent';
            else if (onTimeRate > 0.8 && qualityRating > 4.2) status = 'Good';

            return {
                id: supplier.id,
                code: supplier.code,
                name: supplier.companyName,
                totalOrders,
                totalValue,
                onTimeRate,
                qualityRating,
                avgLeadTime,
                status
            }
        }).sort((a,b) => b.totalValue - a.totalValue);
    }, [suppliers, purchaseOrders, goodsReceipts]);


    return (
        <TooltipProvider>
            <div className="space-y-6">
                <div>
                    <h1 className="text-3xl font-bold">Procurement Reports</h1>
                    <p className="text-muted-foreground">Comprehensive procurement analysis, supplier performance, and spend analytics</p>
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
                        <div className="flex justify-between items-center">
                            <div>
                                <CardTitle>Report Parameters</CardTitle>
                                <CardDescription>Configure report filters and date ranges</CardDescription>
                            </div>
                            <div className="flex gap-2">
                                <Button variant="outline"><Download className="mr-2 h-4 w-4" /> Export PDF</Button>
                                <Button variant="outline"><Download className="mr-2 h-4 w-4" /> Export Excel</Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label>Report Type</Label>
                            <Select defaultValue="supplier-performance"><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="supplier-performance">Supplier Performance</SelectItem></SelectContent></Select>
                        </div>
                        <div className="space-y-2"><Label>Date From</Label><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start text-left font-normal"><CalendarIcon className="mr-2 h-4 w-4" /><span>dd/mm/yyyy</span></Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" /></PopoverContent></Popover></div>
                        <div className="space-y-2"><Label>Date To</Label><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start text-left font-normal"><CalendarIcon className="mr-2 h-4 w-4" /><span>dd/mm/yyyy</span></Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" /></PopoverContent></Popover></div>
                        <div className="space-y-2">
                            <Label>Supplier</Label>
                            <Select defaultValue="all-suppliers"><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all-suppliers">All Suppliers</SelectItem></SelectContent></Select>
                        </div>
                    </CardContent>
                </Card>

                <Tabs defaultValue="supplier-performance">
                    <TabsList>
                        <TabsTrigger value="supplier-performance">Supplier Performance</TabsTrigger>
                        <TabsTrigger value="purchase-analysis">Purchase Analysis</TabsTrigger>
                        <TabsTrigger value="spend-analytics">Spend Analytics</TabsTrigger>
                        <TabsTrigger value="pending-orders">Pending Orders</TabsTrigger>
                    </TabsList>
                    <TabsContent value="supplier-performance" className="pt-4">
                        <Card>
                            <CardHeader>
                                <CardTitle>Supplier Performance Report</CardTitle>
                                <CardDescription>Comprehensive supplier performance metrics and ratings</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Supplier Code</TableHead>
                                            <TableHead>Supplier Name</TableHead>
                                            <TableHead>Total Orders</TableHead>
                                            <TableHead>Total Value</TableHead>
                                            <TableHead>On-Time Rate</TableHead>
                                            <TableHead>Quality Rating</TableHead>
                                            <TableHead>Avg Lead Time</TableHead>
                                            <TableHead>Performance Status</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {supplierPerformanceData.map(d => (
                                            <TableRow key={d.id}>
                                                <TableCell>{d.code}</TableCell>
                                                <TableCell className="font-medium">{d.name}</TableCell>
                                                <TableCell>{d.totalOrders}</TableCell>
                                                <TableCell>₱{d.totalValue.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                                <TableCell>{(d.onTimeRate * 100).toFixed(1)}%</TableCell>
                                                <TableCell>{d.qualityRating.toFixed(1)} / 5.0</TableCell>
                                                <TableCell>{d.avgLeadTime} days</TableCell>
                                                <TableCell><Badge className={cn('font-normal', getPerformanceBadgeVariant(d.status))}>{d.status}</Badge></TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="purchase-analysis"><Card><CardHeader><CardTitle>Coming Soon</CardTitle></CardHeader></Card></TabsContent>
                    <TabsContent value="spend-analytics"><Card><CardHeader><CardTitle>Coming Soon</CardTitle></CardHeader></Card></TabsContent>
                    <TabsContent value="pending-orders"><Card><CardHeader><CardTitle>Coming Soon</CardTitle></CardHeader></Card></TabsContent>
                </Tabs>

            </div>
        </TooltipProvider>
    );
}
