'use client';

import { useEffect } from 'react';
import { PERF_MARKS, mark, measure, logPerf } from '@/lib/perf';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import { TrendingUp, UserCheck } from 'lucide-react';
import { ChartCard } from '@/components/chart-card';
import { formatCurrency } from '@/lib/utils';

export interface SalesPurchasesPoint {
  month: string;
  sales: number;
  purchases: number;
}

export interface AttendancePoint {
  date: string;
  present: number;
}

const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid hsl(var(--border))',
  background: 'hsl(var(--popover))',
  fontSize: 12,
  boxShadow: '0 12px 32px -12px rgb(15 23 42 / 0.18)',
};

export default function DashboardCharts({
  salesData,
  attendanceData,
}: {
  salesData: SalesPurchasesPoint[];
  attendanceData: AttendancePoint[];
}) {
  useEffect(() => {
    mark(PERF_MARKS.chartsReady);
    logPerf('dashboard charts ready', {
      fromRouteMs: measure('dashboard:charts-ready', PERF_MARKS.routeStart),
    });
  }, []);

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <ChartCard
        className="xl:col-span-2"
        title="Sales vs purchases"
        description="Order value over the last six months"
        icon={TrendingUp}
        headerAction={
          <div className="hidden items-center gap-3 text-[11px] font-medium text-muted-foreground sm:flex">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-primary" /> Sales</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[hsl(var(--chart-2))]" /> Purchases</span>
          </div>
        }
      >
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={salesData} barGap={6}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border/60" />
            <XAxis dataKey="month" tickLine={false} axisLine={false} className="text-[11px]" tick={{ fill: 'hsl(var(--muted-foreground))' }} />
            <YAxis tickLine={false} axisLine={false} width={56} className="text-[11px]" tick={{ fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
            <RechartsTooltip
              cursor={{ fill: 'hsl(var(--primary) / 0.04)' }}
              contentStyle={tooltipStyle}
              formatter={(value: any, name: any) => [formatCurrency(Number(value)), String(name)]}
            />
            <Bar dataKey="sales" name="Sales" fill="hsl(var(--chart-1))" radius={[6, 6, 0, 0]} maxBarSize={34} />
            <Bar dataKey="purchases" name="Purchases" fill="hsl(var(--chart-2))" radius={[6, 6, 0, 0]} maxBarSize={34} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Attendance trend"
        description="Clocked-in employees, last 7 days"
        icon={UserCheck}
      >
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={attendanceData}>
            <defs>
              <linearGradient id="attendanceFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.28} />
                <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border/60" />
            <XAxis dataKey="date" tickLine={false} axisLine={false} className="text-[11px]" tick={{ fill: 'hsl(var(--muted-foreground))' }} />
            <YAxis tickLine={false} axisLine={false} width={32} className="text-[11px]" tick={{ fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
            <RechartsTooltip contentStyle={tooltipStyle} />
            <Area type="monotone" dataKey="present" name="Present" stroke="hsl(var(--chart-1))" strokeWidth={2.5} fill="url(#attendanceFill)" dot={{ r: 3, fill: 'hsl(var(--chart-1))', strokeWidth: 0 }} activeDot={{ r: 5 }} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
