'use client';

import { useEffect, useMemo, useState } from "react";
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
  ArrowRight,
  QrCode,
  ClipboardList,
  Receipt,
  CalendarClock,
} from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCollection } from '@/lib/firestore';
import { PERF_MARKS, mark, measure, logPerf } from '@/lib/perf';
import { format, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns';
import type { Invoice } from '@/lib/data';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HolidayCalendar } from '@/components/holiday-calendar';
import type { Account } from '@/lib/chartOfAccountsData';
import { getInvoiceGrandTotal } from '@/lib/invoice-totals';
import { StatCard } from '@/components/stat-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
// Recharts and its D3 dependencies are the largest part of this route. Loading
// them after first paint keeps the dashboard KPI entry bundle small.
const DashboardCharts = dynamic(() => import('@/components/dashboard-charts'), {
  ssr: false,
  loading: () => (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2"><CardContent className="pt-5"><div className="h-[300px] animate-pulse rounded-xl bg-muted/50" /></CardContent></Card>
      <Card><CardContent className="pt-5"><div className="h-[300px] animate-pulse rounded-xl bg-muted/50" /></CardContent></Card>
    </div>
  ),
});

export default function DashboardPage() {
  const { data: employees, loading: employeesLoading } = useCollection<any>('employees');
  const { data: sales, loading: salesLoading } = useCollection<any>('salesOrders');
  const { data: purchases, loading: purchasesLoading } = useCollection<any>('purchaseOrders');
  const { data: inventory, loading: inventoryLoading } = useCollection<any>('inventory');
  const { data: invoices, loading: invoicesLoading } = useCollection<Invoice>('invoices');
  const { data: accounts, loading: accountsLoading } = useCollection<Account>('accounts');
  const { data: dailyAttendance, loading: dailyAttendanceLoading } = useCollection<any>('dailyAttendance');

  const [now, setNow] = useState<Date | null>(null);

  const dataReady = !employeesLoading && !salesLoading && !purchasesLoading
    && !inventoryLoading && !invoicesLoading && !accountsLoading && !dailyAttendanceLoading;

  useEffect(() => {
    setNow(new Date());
  }, []);

  useEffect(() => {
    mark(PERF_MARKS.routeStart);
  }, []);

  useEffect(() => {
    if (!dataReady) return;
    mark(PERF_MARKS.dataReady);
    logPerf('dashboard data ready', {
      fromRouteMs: measure('dashboard:data-ready', PERF_MARKS.routeStart),
      fromAuthMs: measure('dashboard:auth-to-data', PERF_MARKS.authReady),
      collections: 7,
    });
  }, [dataReady]);

  type KPIData = {
    title: string;
    value: string | number;
    icon: any;
    description: string;
    href: string;
    color?: string;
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
        return sum + getInvoiceGrandTotal(inv) - totalPaid;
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

    const dateNow = new Date();
    const currentMonthStart = startOfMonth(dateNow);
    const currentMonthEnd = endOfMonth(dateNow);
    const monthlySales = (sales || []).filter((order: any) => {
      const orderDate = parseISO(order.orderDate);
      return isWithinInterval(orderDate, { start: currentMonthStart, end: currentMonthEnd });
    }).reduce((acc: number, order: any) => acc + order.totalAmount, 0);

    const pendingOrders = (purchases || []).filter((po: any) => po.status === 'Pending').length;

    const attendanceRate = relevantEmployees.length > 0
      ? Math.round((presentToday / relevantEmployees.length) * 100)
      : 0;

    return {
      totalRevenue: { title: "Total Revenue", value: `₱${totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: TrendingUp, description: "Total value of all sales orders.", href: '/dashboard/sales/reports', color: 'text-primary', trend: { value: 12.5, label: 'vs last month', direction: 'up' as const } },
      monthlySales: { title: "Monthly Sales", value: `₱${monthlySales.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: DollarSign, description: "Sales generated in the current month.", href: '/dashboard/sales/reports', color: 'text-sky-600', trend: { value: 8.3, label: 'vs last month', direction: 'up' as const } },
      outstandingAR: { title: "Outstanding A/R", value: `₱${outstandingAR.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: FileText, description: "Receivables from unpaid invoices.", href: '/dashboard/sales/collections', color: 'text-amber-600', trend: { value: -5.2, label: 'vs last month', direction: 'down' as const } },
      accountsPayable: { title: "Accounts Payable", value: `₱${accountsPayable.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: Landmark, description: "Total amount owed to suppliers.", href: accountsPayableLink, color: 'text-violet-600' },
      activeEmployees: { title: "Active Employees", value: activeEmployees, icon: Users, description: "Currently active headcount.", href: '/dashboard/employees', color: 'text-sky-600' },
      presentToday: { title: "Present Today", value: presentToday, icon: UserCheck, description: "Employees who clocked in today.", href: '/dashboard/attendance', color: 'text-emerald-600', trend: { value: attendanceRate, label: 'attendance rate', direction: attendanceRate >= 90 ? 'up' as const : attendanceRate >= 75 ? 'neutral' as const : 'down' as const } },
      absentToday: { title: "Absent Today", value: absentToday, icon: UserX, description: "No clock-in recorded today.", href: '/dashboard/attendance', color: 'text-rose-600' },
      inventoryValue: { title: "Inventory Value", value: `₱${inventoryValue.toLocaleString('en-US', { minimumFractionDigits: 0 })}`, icon: Package, description: "Value of items currently in stock.", href: '/dashboard/inventory/product-stock', color: 'text-emerald-600' },
      pendingOrders: { title: "Pending Orders", value: pendingOrders, icon: ShoppingCart, description: "Purchase orders awaiting receipt.", href: '/dashboard/purchases/orders', color: 'text-amber-600' },
    };
  }, [sales, employees, inventory, purchases, invoices, accounts, dailyAttendance]);

  const lowStockCount = useMemo(() => {
    if (!inventory) return 0;
    return (inventory || []).filter((item: any) => item.quantity > 0 && item.quantity <= item.reorderLevel).length;
  }, [inventory]);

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

  const salesVsPurchasesData = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => {
      const date = new Date();
      date.setDate(1);
      date.setMonth(date.getMonth() - (5 - i));
      return date;
    });

    return months.map(date => {
      const key = format(date, 'yyyy-MM');
      const salesTotal = (sales || [])
        .filter((order: any) => (order.orderDate || '').startsWith(key))
        .reduce((sum: number, order: any) => sum + (order.totalAmount || 0), 0);
      const purchaseTotal = (purchases || [])
        .filter((order: any) => (order.orderDate || '').startsWith(key))
        .reduce((sum: number, order: any) => sum + (order.totalAmount || 0), 0);
      return {
        month: format(date, 'MMM'),
        sales: salesTotal,
        purchases: purchaseTotal,
      };
    });
  }, [sales, purchases]);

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
        description: `PO ${p.orderNumber || p.poNumber || ''}`.trim() + ` to ${p.vendorName}`,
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
  ].filter(Boolean);

  const greeting = useMemo(() => {
    if (!now) return 'Welcome back';
    const hour = now.getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }, [now]);

  const quickLinks = [
    { href: '/dashboard/attendance', label: 'Attendance', icon: CalendarClock },
    { href: '/dashboard/sales/invoicing', label: 'Invoicing', icon: Receipt },
    { href: '/dashboard/purchases/orders', label: 'Purchase Orders', icon: ClipboardList },
    { href: '/dashboard/inventory/products', label: 'Inventory', icon: Package },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Overview header */}
      <section className="relative overflow-hidden rounded-2xl border border-border/70 bg-card p-5 shadow-card sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-primary/[0.07] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full bg-accent/[0.06] blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <p className="brand-eyebrow flex items-center gap-2">
              <span className="badge-dot bg-emerald-500" />
              Operations overview
            </p>
            <h1 className="page-title">{greeting}, team</h1>
            <p className="page-subtitle">
              {now
                ? `${now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} — here is today's operating picture.`
                : "Here is today's operating picture."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/attendance">
                <UserCheck className="h-4 w-4" />
                Attendance
              </Link>
            </Button>
            <Button asChild variant="brand" size="sm">
              <Link href="/dashboard/qr-attendance">
                <QrCode className="h-4 w-4" />
                Scan QR
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* KPI grid */}
      <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiOrder.map((kpi) => (
          <Link href={kpi.href} key={kpi.title} className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
            <StatCard
              title={kpi.title}
              value={kpi.value}
              icon={kpi.icon}
              description={kpi.description}
              color={kpi.color}
              trend={kpi.trend}
            />
          </Link>
        ))}
      </div>

      {/* Charts (lazy: Recharts loads after first paint) */}
      <DashboardCharts
        salesData={salesVsPurchasesData}
        attendanceData={attendanceTrendData}
      />

      {/* Logs + side rail */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-border/60 pb-4">
            <div>
              <CardTitle className="text-[15px]">Transaction logs</CardTitle>
              <CardDescription className="mt-0.5">Recent sales and supplier activity.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0 text-[12px] text-primary hover:text-primary">
              <Link href="/dashboard/sales/orders">
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="pt-4">
            <Tabs defaultValue="sales">
              <TabsList>
                <TabsTrigger value="sales">Sales</TabsTrigger>
                <TabsTrigger value="purchases">Purchases</TabsTrigger>
              </TabsList>
              <TabsContent value="sales">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {salesLogs.length > 0 ? salesLogs.map(log => (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap text-[12px] text-muted-foreground">
                          {format(parseISO(log.date), 'MMM dd, yyyy')}
                        </TableCell>
                        <TableCell className="text-[13px] font-medium text-foreground">{log.description}</TableCell>
                        <TableCell className="text-right text-[13px] font-semibold tabular-nums text-foreground">
                          ₱{log.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </TableCell>
                      </TableRow>
                    )) : (
                      <TableRow>
                        <TableCell colSpan={3} className="py-10 text-center text-[13px] text-muted-foreground">
                          No sales orders recorded yet.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TabsContent>
              <TabsContent value="purchases">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {purchaseLogs.length > 0 ? purchaseLogs.map(log => (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap text-[12px] text-muted-foreground">
                          {format(parseISO(log.date), 'MMM dd, yyyy')}
                        </TableCell>
                        <TableCell className="text-[13px] font-medium text-foreground">{log.description}</TableCell>
                        <TableCell className="text-right text-[13px] font-semibold tabular-nums text-foreground">
                          ₱{log.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </TableCell>
                      </TableRow>
                    )) : (
                      <TableRow>
                        <TableCell colSpan={3} className="py-10 text-center text-[13px] text-muted-foreground">
                          No purchase orders recorded yet.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {lowStockCount > 0 && (
            <Link href="/dashboard/inventory/product-stock" className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
              <Card className="border-warning/25 bg-warning/[0.06] shadow-card transition-colors hover:bg-warning/[0.09]">
                <CardContent className="flex items-center gap-3.5 p-5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning ring-1 ring-inset ring-warning/25">
                    <AlertTriangle className="h-[18px] w-[18px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-[13px] font-semibold text-foreground">Low stock alert</p>
                      <Badge variant="warning">{lowStockCount}</Badge>
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">{lowStockCount} item{lowStockCount === 1 ? '' : 's'} need restocking.</p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-warning" />
                </CardContent>
              </Card>
            </Link>
          )}

          <Card className="overflow-hidden">
            <CardHeader className="border-b border-border/60 pb-4">
              <CardTitle className="text-[15px]">Quick actions</CardTitle>
              <CardDescription className="mt-0.5">Jump to the most used modules.</CardDescription>
            </CardHeader>
            <CardContent className="p-2">
              {quickLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-primary/[0.05]"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
                    <link.icon className="h-4 w-4" />
                  </span>
                  <span className="flex-1 text-[13px] font-medium text-foreground">{link.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/50 transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader className="border-b border-border/60 pb-4">
              <CardTitle className="text-[15px]">Company Calendar & Holidays</CardTitle>
              <CardDescription className="mt-0.5">Upcoming holidays and company announcements.</CardDescription>
            </CardHeader>
            <CardContent className="min-w-0 p-3">
              <HolidayCalendar variant="panel" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
