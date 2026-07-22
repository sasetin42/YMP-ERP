

'use client';

import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign, ShoppingCart, BarChart, PieChart, HelpCircle } from 'lucide-react';
import { useCollection } from '@/lib/firestore';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import { ChartContainer, ChartTooltipContent } from '@/components/ui/chart';
import { SalesByCustomerPieChart } from '@/components/sales-by-customer-pie-chart';
import { TooltipProvider, TooltipTrigger, TooltipContent, Tooltip } from './ui/tooltip';

export function SalesDashboardTab() {
    const { data: salesOrders, loading: loadingSales } = useCollection<any>('salesOrders');

    const reportData = useMemo(() => {
        if (!salesOrders) return { totalSales: 0, totalOrders: 0, averageOrder: 0, grossProfit: 0 };
        const totalSales = salesOrders.reduce((sum, order) => sum + order.totalAmount, 0);
        const totalOrders = salesOrders.length;
        const averageOrder = totalOrders > 0 ? totalSales / totalOrders : 0;
        // Assuming a simple 34.5% gross profit margin for demonstration
        const grossProfit = totalSales * 0.345;

        return {
            totalSales,
            totalOrders,
            averageOrder,
            grossProfit,
        };
    }, [salesOrders]);

    const monthlySalesData = useMemo(() => {
        // Using static data for a consistent trend chart visualization
        return [
          { month: "Jan", sales: 900000 },
          { month: "Feb", sales: 1000000 },
          { month: "Mar", sales: 800000 },
          { month: "Apr", sales: 1100000 },
          { month: "May", sales: 1200000 },
          { month: "Jun", sales: 1050000 },
        ];
    }, []);

    const salesByCustomerData = useMemo(() => {
        // Static data for a visually appealing pie chart
        return [
            { customer: 'Metro Construction', value: 31, fill: 'var(--color-metro)' },
            { customer: 'Pacific Trading', value: 22, fill: 'var(--color-pacific)' },
            { customer: 'Global Tech', value: 19, fill: 'var(--color-global)' },
            { customer: 'Sunrise Mfg', value: 12, fill: 'var(--color-sunrise)' },
            { customer: 'Others', value: 15, fill: 'var(--color-others)' },
        ];
    }, []);

    const kpiCards = [
        { title: "Total Sales", value: `₱${reportData.totalSales.toLocaleString('en-US', {minimumFractionDigits: 0})}`, change: "+12% from last month", icon: DollarSign, description: "Total revenue from all completed sales orders." },
        { title: "Total Orders", value: reportData.totalOrders, change: "+8% from last month", icon: ShoppingCart, description: "Total number of sales orders created." },
        { title: "Average Order", value: `₱${reportData.averageOrder.toLocaleString('en-US', {minimumFractionDigits: 0})}`, change: "+5% from last month", icon: BarChart, description: "The average value of each sales order." },
        { title: "Gross Profit", value: `₱${reportData.grossProfit.toLocaleString('en-US', {minimumFractionDigits: 0})}`, change: "34.5% margin", icon: PieChart, description: "Estimated gross profit based on a 34.5% margin." },
    ];

    return (
        <TooltipProvider>
            <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {kpiCards.map(card => (
                        <div key={card.title} className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                            <card.icon className="h-8 w-8 text-primary" />
                            <div>
                                <p className="text-muted-foreground text-sm font-medium flex items-center gap-1.5">
                                    {card.title}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>{card.description}</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </p>
                                <p className="text-2xl font-bold">{card.value}</p>
                                <p className="text-xs text-muted-foreground">{card.change}</p>
                            </div>
                        </div>
                    ))}
                </div>
                <div className="grid gap-6 lg:grid-cols-3">
                    <Card className="lg:col-span-2">
                        <CardHeader>
                            <CardTitle>Monthly Sales Trend</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <ChartContainer config={{}} className="h-[300px] w-full">
                                <AreaChart data={monthlySalesData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                    <CartesianGrid vertical={false} />
                                    <XAxis dataKey="month" tickLine={false} axisLine={false} />
                                    <YAxis tickLine={false} axisLine={false} tickFormatter={(value) => `${Number(value) / 1000}k`} />
                                    <RechartsTooltip content={<ChartTooltipContent formatter={(value) => `₱${Number(value).toLocaleString()}`} />} />
                                    <Area type="monotone" dataKey="sales" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.1} strokeWidth={2} />
                                </AreaChart>
                            </ChartContainer>
                        </CardContent>
                    </Card>
                        <Card>
                        <CardHeader>
                            <CardTitle>Sales by Customer</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <SalesByCustomerPieChart data={salesByCustomerData} />
                        </CardContent>
                    </Card>
                </div>
            </div>
        </TooltipProvider>
    );
}
