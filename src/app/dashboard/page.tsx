
'use client';

import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  DollarSign,
  Users,
  Package,
  ShoppingCart,
  TrendingUp,
  FileText,
  AlertTriangle,
  Landmark,
  UserCheck,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useCollection } from '@/lib/firestore';
import { format, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns';
import type { Invoice } from '@/lib/data';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HolidayCalendar } from '@/components/holiday-calendar';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { Account } from '@/lib/chartOfAccountsData';
import { StatCard } from '@/components/stat-card';
import { ChartCard } from '@/components/chart-card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, LineChart, Line } from 'recharts';

export default function DashboardPage() {
  const { data: employees } = useCollection<any>('employees');
  const { data: sales } = useCollection<any>('salesOrders');
  const { data: purchases } = useCollection<any>('purchaseOrders');
  const { data: inventory } = useCollection<any>('inventory');
  const { data: invoices } = useCollection<Invoice>('invoices');
  const { data: accounts } = useCollection<Account>('accounts');
  const { data: dailyAttendance } = useCollection<any>('dailyAttendance');

  type KPIData = {
    title: string;
    value: string | number;
    icon: any;
    description: string;
    href: string;
    trend?: {
      value: number;
      label: string;
      direction: 'up' | 'down' | 'neutral';
    };
  };

  const kpiData: Record<string, KPIData> = useMemo(() => {
    const totalRevenue = (sales || []).reduce((acc: number, order: any) => acc + order.totalAmount, 0);
    const outstandingAR = (invoices || [])
      .filter(inv => inv.status !== 'Paid' && inv.status !== 'Cancelled')
      .reduce((sum, inv) => {
        const totalPaid = (inv.payments || []).reduce((pSum, p) => pSum + p.amount, 0);
        return sum + (inv.totalAmount + (inv.vat || 0)) - totalPaid;
      }, 0);

    const apAccount = accounts?.find(acc => acc.code === '4110');
    const accountsPayable = apAccount?.balance || 0;
    const accountsPayableLink = apAccount ? `/dashboard/accounting/ledger-summary?accountId=${apAccount.id}` : '/dashboard/accounting/chart-of-accounts';


    const activeEmployees = (employees || []).filter((e: any) => e.status === 'Active').length;

    const todayKey = format(new Date(), 'yyyy-MM-dd');
    const todaysRecords = dailyAttendance?.find(rec => rec.id === todayKey) || {};
    const relevantEmployees = (employees || []).filter(e => e.status !== 'Inactive');
    const presentToday = Object.keys(todaysRecords).filter(key => key !== 'id' && todaysRecords[key]?.clockIn).length;
    const absentToday = relevantEmployees.length - presentToday;

    const inventoryValue = (inventory || []).reduce((acc: number, item: any) => acc + (item.quantity * (item.unitCost || 0)), 0);

    const now = new Date();
    const currentMonthStart = startOfMonth(now);
    const currentMonthEnd = endOfMonth(now);
    const monthlySales = (sales || []).filter((order: any) => {
      const orderDate = parseISO(order.orderDate);
      return isWithinInterval(orderDate, { start: currentMonthStart, end: currentMonthEnd });
    }).reduce((acc: number, order: any) => acc + order.totalAmount, 0);

    const pendingOrders = (purchases || []).filter((po: any) => po.status === 'Pending').length;

    // Calculate attendance rate
    const attendanceRate = relevantEmployees.length > 0
      ? Math.round((presentToday / relevantEmployees.length) * 100)
      : 0;

    return {
      totalRevenue: { title: "Total Revenue", value: `₱${totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: TrendingUp, description: "Total value of all sales orders.", href: '/dashboard/sales/reports', trend: { value: 12.5, label: 'vs last month', direction: 'up' as const } },
      monthlySales: { title: "Monthly Sales", value: `₱${monthlySales.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: DollarSign, description: "Total sales generated in the current month.", href: '/dashboard/sales/reports', trend: { value: 8.3, label: 'vs last month', direction: 'up' as const } },
      outstandingAR: { title: "Outstanding A/R", value: `₱${outstandingAR.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: FileText, description: "Total accounts receivable from unpaid invoices.", href: '/dashboard/sales/collections', trend: { value: -5.2, label: 'vs last month', direction: 'down' as const } },
      accountsPayable: { title: "Accounts Payable", value: `₱${accountsPayable.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: Landmark, description: "Total amount owed to suppliers.", href: accountsPayableLink },
      activeEmployees: { title: "Active Employees", value: activeEmployees, icon: Users, description: "Total number of currently active employees.", href: '/dashboard/employees' },
      presentToday: { title: "Present Today", value: presentToday, icon: UserCheck, description: "Employees who have clocked in today.", href: '/dashboard/attendance', trend: { value: attendanceRate, label: `${attendanceRate}% attendance rate`, direction: attendanceRate >= 90 ? 'up' as const : attendanceRate >= 75 ? 'neutral' as const : 'down' as const } },
      absentToday: { title: "Absent Today", value: absentToday, icon: UserX, description: "Employees who have not clocked in today.", href: '/dashboard/attendance' },
      inventoryValue: { title: "Inventory Value", value: `₱${inventoryValue.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: Package, description: "Total value of all items currently in stock.", href: '/dashboard/inventory/product-stock' },
      pendingOrders: { title: "Pending Orders", value: pendingOrders, icon: ShoppingCart, description: "Total number of purchase orders awaiting receipt.", href: '/dashboard/purchases/orders' },
    };
  }, [sales, employees, inventory, purchases, invoices, accounts, dailyAttendance]);

  const lowStockCount = useMemo(() => {
    if (!inventory) return 0;
    return (inventory || []).filter((item: any) => item.quantity > 0 && item.quantity <= item.reorderLevel).length;
  }, [inventory]);

  // Attendance trend data for the last 7 days
  const attendanceTrendData = useMemo(() => {
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - i));
      return format(date, 'yyyy-MM-dd');
    });

    return last7Days.map(dateKey => {
      const records = dailyAttendance?.find(rec => rec.id === dateKey) || {};
      const present = Object.keys(records).filter(key => key !== 'id' && records[key]?.clockIn).length;
      return {
        date: format(parseISO(dateKey), 'MMM dd'),
        present,
      };
    });
  }, [dailyAttendance]);

  const salesLogs = useMemo(() => {
    return (sales || [])
      .map(s => ({
        id: s.id,
        type: 'Sale',
        date: s.orderDate,
        description: `SO ${s.orderNumber} to ${s.customerName}`,
        amount: s.totalAmount,
      }))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 10);
  }, [sales]);

  const purchaseLogs = useMemo(() => {
    return (purchases || [])
      .map(p => ({
        id: p.id,
        type: 'Purchase',
        date: p.orderDate,
        description: `PO to ${p.vendorName}`,
        amount: p.totalAmount,
      }))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 10);
  }, [purchases]);

  const kpiOrder = [
    kpiData.totalRevenue,
    kpiData.monthlySales,
    kpiData.outstandingAR,
    kpiData.accountsPayable,
    kpiData.activeEmployees,
    kpiData.presentToday,
    kpiData.absentToday,
    kpiData.inventoryValue,
    kpiData.pendingOrders,
  ].filter(Boolean);


  return (
    <TooltipProvider>
      <div className="space-y-8 animate-fade-in">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">Welcome back! Here's what's happening with your business today.</p>
        </div>

        {/* Enhanced KPI Cards */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {kpiOrder.slice(0, 8).map((kpi) => (
            <Link href={kpi.href} key={kpi.title} className="block">
              <StatCard
                title={kpi.title}
                value={kpi.value}
                icon={kpi.icon}
                description={kpi.description}
                trend={kpi.trend}
              />
            </Link>
          ))}
        </div>

        {/* Charts Section */}
        <div className="grid gap-6 md:grid-cols-2">
          <ChartCard
            title="Attendance Trend"
            description="Employee attendance over the last 7 days"
            icon={UserCheck}
          >
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={attendanceTrendData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="date" className="text-xs" />
                <YAxis className="text-xs" />
                <RechartsTooltip />
                <Line type="monotone" dataKey="present" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ fill: 'hsl(var(--primary))' }} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          <HolidayCalendar />
        </div>
        <div className="space-y-6">
          <Card className="hover:shadow-lg transition-shadow duration-300 h-full">
            <CardHeader>
              <CardTitle>Transaction Logs</CardTitle>
              <CardDescription>Recent sales and supplier activities.</CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="sales">
                <TabsList>
                  <TabsTrigger value="sales">Sales</TabsTrigger>
                  <TabsTrigger value="purchases">Purchases</TabsTrigger>
                </TabsList>
                <TabsContent value="sales" className="pt-4">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Date</TableHead>
                        <TableHead className="text-xs">Description</TableHead>
                        <TableHead className="text-right text-xs">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {salesLogs.map(log => (
                        <TableRow key={log.id}>
                          <TableCell className="text-xs">{format(parseISO(log.date), 'MMM dd, yyyy')}</TableCell>
                          <TableCell className="text-xs">{log.description}</TableCell>
                          <TableCell className="text-right font-medium text-xs">₱{log.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TabsContent>
                <TabsContent value="purchases" className="pt-4">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Date</TableHead>
                        <TableHead className="text-xs">Description</TableHead>
                        <TableHead className="text-right text-xs">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {purchaseLogs.map(log => (
                        <TableRow key={log.id}>
                          <TableCell className="text-xs">{format(parseISO(log.date), 'MMM dd, yyyy')}</TableCell>
                          <TableCell className="text-xs">{log.description}</TableCell>
                          <TableCell className="text-right font-medium text-xs">₱{log.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
          {lowStockCount > 0 && (
            <Link href="/dashboard/inventory/product-stock" className="block">
              <Card className="bg-yellow-50 border-yellow-200 hover:bg-yellow-100 transition-colors">
                <CardHeader className="flex flex-row items-center gap-4">
                  <AlertTriangle className="h-8 w-8 text-yellow-600" />
                  <div>
                    <CardTitle className="text-yellow-800">Low Stock Alert</CardTitle>
                    <CardDescription className="text-yellow-700">{lowStockCount} items need restocking.</CardDescription>
                  </div>
                </CardHeader>
              </Card>
            </Link>
          )}
        </div>
      </div>
    </TooltipProvider >
  );
}
