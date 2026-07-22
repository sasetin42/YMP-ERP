

'use client';

import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DollarSign, ShoppingCart, BarChart, PieChart, Download, Users as UsersIcon, Package, HelpCircle, FileText } from 'lucide-react';
import { Area, AreaChart, Bar, CartesianGrid, XAxis, ResponsiveContainer, YAxis, Tooltip as RechartsTooltip, Legend } from 'recharts';
import { ChartContainer, ChartTooltipContent } from '@/components/ui/chart';
import { SalesByCustomerPieChart } from '@/components/sales-by-customer-pie-chart';
import { Label } from '@/components/ui/label';
import { useCollection } from '@/lib/firestore';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { format, parseISO, getMonth, getYear, isAfter } from 'date-fns';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import type { Invoice } from '@/lib/data';
import Link from 'next/link';

const getStatusBadgeVariant = (status: string) => {
    switch (status?.toLowerCase()) {
      case "paid": return "bg-green-100 text-green-800 border-green-200";
      case "sent": return "bg-blue-100 text-blue-800 border-blue-200";
      case "overdue": return "bg-red-100 text-red-800 border-red-200";
      case "draft": return "bg-gray-100 text-gray-800 border-gray-200";
      case "down payment":
      case "payment incomplete": return "bg-purple-100 text-purple-800 border-purple-200";
      default: return "secondary";
    }
};

export default function SalesReportPage() {
    const { data: salesOrders, loading: loadingSales } = useCollection<any>('salesOrders');
    const { data: clients, loading: loadingClients } = useCollection<any>('clients');
    const { data: inventory, loading: loadingInventory } = useCollection<any>('inventory');
    const { data: invoices, loading: loadingInvoices } = useCollection<Invoice>('invoices');

    const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
    const [selectedCustomerInvoices, setSelectedCustomerInvoices] = useState<{ name: string; invoices: Invoice[] }>({ name: '', invoices: [] });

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
    
    const calculateInvoiceStatus = (invoice: Invoice): Invoice['status'] => {
        const totalPaid = (invoice.payments || []).reduce((sum, p) => sum + p.amount, 0);
        const totalDue = invoice.totalAmount + (invoice.vat || 0);
        
        if (totalPaid >= totalDue) return 'Paid';
        if (totalPaid > 0 && totalPaid < totalDue) {
            return (invoice.payments || []).length === 1 ? 'Down Payment' : 'Payment Incomplete';
        }
        if (isAfter(new Date(), parseISO(invoice.dueDate))) return 'Overdue';
        return invoice.status;
    };

    const monthlySalesData = useMemo(() => {
        if (!salesOrders) return [];

        const monthlyTotals: { [key: number]: number } = {};
        const currentYear = new Date().getFullYear();

        salesOrders.forEach(order => {
            const orderDate = parseISO(order.orderDate);
            if (getYear(orderDate) === currentYear) {
                const month = getMonth(orderDate);
                monthlyTotals[month] = (monthlyTotals[month] || 0) + order.totalAmount;
            }
        });

        return Array.from({ length: 12 }, (_, i) => {
            const monthName = format(new Date(currentYear, i), 'MMM');
            return {
                month: monthName,
                sales: monthlyTotals[i] || 0,
            };
        });
    }, [salesOrders]);

    const salesByCustomerData = useMemo(() => {
        if (!salesOrders || !clients || reportData.totalSales === 0) return [];
        
        const customerSales: { [key: string]: number } = {};
        salesOrders.forEach(order => {
            customerSales[order.customerName] = (customerSales[order.customerName] || 0) + order.totalAmount;
        });

        const sortedCustomers = Object.entries(customerSales)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 4);

        let topCustomersTotal = 0;
        const chartData = sortedCustomers.map(([customer, value], index) => {
            topCustomersTotal += value;
            return {
                customer,
                value,
                fill: `var(--color-chart-${index + 1})`,
            };
        });

        const totalSales = reportData.totalSales;
        if (totalSales > topCustomersTotal) {
            chartData.push({
                customer: 'Others',
                value: totalSales - topCustomersTotal,
                fill: 'var(--color-chart-5)',
            });
        }
        
        // Convert absolute values to percentages for the pie chart
        return chartData.map(d => ({ ...d, value: parseFloat(((d.value / totalSales) * 100).toFixed(1)) }));

    }, [salesOrders, clients, reportData.totalSales]);

    const productPerformanceData = useMemo(() => {
        if (!salesOrders || !inventory) return [];

        const productSales = new Map<string, { totalQuantity: number, totalRevenue: number, orderCount: number, name: string, code: string }>();

        salesOrders.forEach(order => {
            order.items.forEach((item: any) => {
                const existing = productSales.get(item.productId) || {
                    totalQuantity: 0,
                    totalRevenue: 0,
                    orderCount: 0,
                    name: item.name || 'Unknown Product',
                    code: inventory.find(p => p.id === item.productId)?.code || 'N/A'
                };
                
                existing.totalQuantity += item.quantity;
                existing.totalRevenue += item.quantity * item.unitPrice;
                existing.orderCount += 1;
                
                productSales.set(item.productId, existing);
            });
        });

        return Array.from(productSales.values())
            .map(data => ({
                ...data,
                averagePrice: data.totalQuantity > 0 ? data.totalRevenue / data.totalQuantity : 0,
            }))
            .sort((a, b) => b.totalRevenue - a.totalRevenue);

    }, [salesOrders, inventory]);
    
    const customerInsightsData = useMemo(() => {
        if (!salesOrders || !clients) return [];

        const customerSales = new Map<string, { totalOrders: number, totalRevenue: number, code: string }>();

        salesOrders.forEach(order => {
            const customer = clients.find(c => c.companyName === order.customerName);
            const customerId = customer ? customer.id : order.customerName;
            
            const existing = customerSales.get(customerId) || {
                totalOrders: 0,
                totalRevenue: 0,
                code: customer?.code || 'N/A'
            };
            
            existing.totalOrders += 1;
            existing.totalRevenue += order.totalAmount;
            
            customerSales.set(customerId, existing);
        });

        return Array.from(customerSales.entries())
            .map(([customerId, data]) => {
                const client = clients.find(c => c.id === customerId);
                return {
                    id: customerId,
                    name: client ? client.companyName : customerId,
                    ...data,
                    averageOrderValue: data.totalOrders > 0 ? data.totalRevenue / data.totalOrders : 0
                };
            })
            .sort((a,b) => b.totalRevenue - a.totalRevenue);
    }, [salesOrders, clients]);
    
    const handleViewInvoices = (customerName: string) => {
        const customerInvoices = (invoices || [])
            .filter(inv => inv.customerName === customerName)
            .map(inv => ({ ...inv, status: calculateInvoiceStatus(inv) }))
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        
        setSelectedCustomerInvoices({ name: customerName, invoices: customerInvoices });
        setIsInvoiceModalOpen(true);
    };

    const kpiCards = [
        { title: "Total Sales", value: `₱${reportData.totalSales.toLocaleString('en-US', {minimumFractionDigits: 0})}`, change: "+12% from last month", icon: DollarSign, description: "Total revenue from all completed sales orders." },
        { title: "Total Orders", value: reportData.totalOrders, change: "+8% from last month", icon: ShoppingCart, description: "Total number of sales orders created." },
        { title: "Average Order", value: `₱${reportData.averageOrder.toLocaleString('en-US', {minimumFractionDigits: 0})}`, change: "+5% from last month", icon: BarChart, description: "The average value of each sales order." },
        { title: "Gross Profit", value: `₱${reportData.grossProfit.toLocaleString('en-US', {minimumFractionDigits: 0})}`, change: "34.5% margin", icon: PieChart, description: "Estimated gross profit based on a 34.5% margin." },
    ];

    const totalYearlySales = useMemo(() => monthlySalesData.reduce((acc, month) => acc + month.sales, 0), [monthlySalesData]);

    return (
        <TooltipProvider>
            <div className="space-y-6">
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-3xl font-bold">Sales Reports</h1>
                        <p className="text-muted-foreground">Analyze sales performance and trends</p>
                    </div>
                    <Button variant="outline">
                        <Download className="mr-2 h-4 w-4" />
                        Export Reports
                    </Button>
                </div>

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
                
                <Tabs defaultValue="overview">
                    <TabsList>
                        <TabsTrigger value="overview">Overview</TabsTrigger>
                        <TabsTrigger value="products">Products</TabsTrigger>
                        <TabsTrigger value="customers">Customers</TabsTrigger>
                        <TabsTrigger value="sales-team">Sales Team</TabsTrigger>
                    </TabsList>
                    <TabsContent value="overview" className="space-y-6 pt-4">
                        <Card>
                            <CardHeader>
                                <CardTitle>Report Parameters</CardTitle>
                                <CardDescription>Customize your sales report view</CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2">
                                    <Label>Time Period</Label>
                                    <Select defaultValue="current-month">
                                        <SelectTrigger><SelectValue/></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="current-month">Current Month</SelectItem>
                                            <SelectItem value="last-month">Last Month</SelectItem>
                                            <SelectItem value="last-6-months">Last 6 Months</SelectItem>
                                            <SelectItem value="year-to-date">Year to Date</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </CardContent>
                        </Card>
                        <div className="grid gap-6 lg:grid-cols-3">
                            <Card className="lg:col-span-2">
                                <CardHeader>
                                    <CardTitle>Monthly Sales Trend</CardTitle>
                                    <CardDescription>Sales performance over the current year</CardDescription>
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
                                <CardFooter>
                                    <div className="flex w-full items-start gap-2 text-sm">
                                        <div className="grid gap-2">
                                        <div className="flex items-center gap-2 font-medium leading-none">
                                            Total Sales this year: ₱{totalYearlySales.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </div>
                                        </div>
                                    </div>
                                </CardFooter>
                            </Card>
                            <Card>
                                <CardHeader>
                                    <CardTitle>Sales by Customer</CardTitle>
                                    <CardDescription>Revenue distribution across top customers</CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <SalesByCustomerPieChart data={salesByCustomerData} />
                                </CardContent>
                            </Card>
                        </div>
                    </TabsContent>
                    <TabsContent value="products">
                        <Card>
                            <CardHeader>
                                <CardTitle>Product Performance</CardTitle>
                                <CardDescription>A detailed breakdown of sales by product.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Product Code</TableHead>
                                            <TableHead>Product Name</TableHead>
                                            <TableHead className="text-right">Units Sold</TableHead>
                                            <TableHead className="text-right">Total Revenue</TableHead>
                                            <TableHead className="text-right">Average Price</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {productPerformanceData.map((product) => (
                                            <TableRow key={product.code}>
                                                <TableCell>{product.code}</TableCell>
                                                <TableCell className="font-medium">{product.name}</TableCell>
                                                <TableCell className="text-right">{product.totalQuantity.toLocaleString()}</TableCell>
                                                <TableCell className="text-right font-semibold">₱{product.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right">₱{product.averagePrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="customers">
                        <Card>
                            <CardHeader>
                                <CardTitle>Customer Insights</CardTitle>
                                <CardDescription>A detailed breakdown of sales by customer.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Customer Code</TableHead>
                                            <TableHead>Customer Name</TableHead>
                                            <TableHead className="text-right">Total Orders</TableHead>
                                            <TableHead className="text-right">Total Revenue</TableHead>
                                            <TableHead className="text-right">Average Order Value</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {customerInsightsData.map((customer) => (
                                            <TableRow key={customer.id}>
                                                <TableCell>{customer.code}</TableCell>
                                                <TableCell className="font-medium">{customer.name}</TableCell>
                                                <TableCell className="text-right">{customer.totalOrders.toLocaleString()}</TableCell>
                                                <TableCell className="text-right font-semibold">
                                                    <Button variant="link" className="p-0 h-auto" asChild>
                                                        <Link href="/dashboard/sales/collections">
                                                            ₱{customer.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                                        </Link>
                                                    </Button>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                     <Button variant="link" className="p-0 h-auto" asChild>
                                                        <Link href="/dashboard/sales/collections">
                                                            ₱{customer.averageOrderValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                                        </Link>
                                                    </Button>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="outline" size="sm" onClick={() => handleViewInvoices(customer.name)}>
                                                        <FileText className="mr-2 h-4 w-4" /> View Invoices
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="sales-team">
                        <Card className="flex flex-col items-center justify-center text-center p-10 min-h-[400px]">
                            <CardHeader>
                                <div className="mx-auto bg-muted rounded-full p-4 w-fit">
                                    <UsersIcon className="h-12 w-12 text-muted-foreground" />
                                </div>
                                <CardTitle className="mt-4">Sales Team Performance</CardTitle>
                                <CardDescription>This feature is coming soon.</CardDescription>
                            </CardHeader>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>
            
            <Dialog open={isInvoiceModalOpen} onOpenChange={setIsInvoiceModalOpen}>
                <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>Invoice History for {selectedCustomerInvoices.name}</DialogTitle>
                    </DialogHeader>
                    <div className="max-h-[60vh] overflow-y-auto pr-4">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Invoice ID</TableHead>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Due Date</TableHead>
                                    <TableHead>Amount</TableHead>
                                    <TableHead>Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {selectedCustomerInvoices.invoices.map(invoice => (
                                    <TableRow key={invoice.id}>
                                        <TableCell>{invoice.id}</TableCell>
                                        <TableCell>{format(parseISO(invoice.date), 'PPP')}</TableCell>
                                        <TableCell>{format(parseISO(invoice.dueDate), 'PPP')}</TableCell>
                                        <TableCell>₱{(invoice.totalAmount + (invoice.vat || 0)).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell>
                                            <Badge className={getStatusBadgeVariant(invoice.status)}>{invoice.status}</Badge>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsInvoiceModalOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </TooltipProvider>
    );
}
