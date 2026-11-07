
'use client';

import { useState, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from '@/components/ui/button';
import { Download, ChevronsRight, ArrowDown, ArrowUp, Loader2 } from 'lucide-react';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { PieChart, Pie, Cell, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { cn } from '@/lib/utils';
import { useCollection } from '@/lib/firestore';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry } from '@/lib/journalData';
import { startOfMonth, endOfMonth, startOfYear, parseISO, isWithinInterval, subMonths, getMonth, getYear, format } from 'date-fns';
import { SYSTEM_ACCOUNTS } from '@/lib/constants';

const formatCurrency = (value: number) => `₱${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const calculatePeriodBalances = (accounts: Account[], journalEntries: JournalEntry[], periodStart: Date, periodEnd: Date) => {
    const balances = new Map<string, { change: number, endBalance: number }>();
    
    const relevantAccountTypes = ['Cost of Sales', 'General & Admin Expenses'];

    accounts.forEach(acc => {
        if (relevantAccountTypes.includes(acc.type)) {
            let change = 0;
            journalEntries.filter(j => isWithinInterval(parseISO(j.date), { start: periodStart, end: periodEnd })).forEach(j => {
                j.splits.forEach(s => {
                    if (s.accountId === acc.id) {
                         change += (s.debit || 0) - (s.credit || 0);
                    }
                })
            });
            balances.set(acc.id, { change, endBalance: 0 }); // endBalance not needed here
        }
    });

    return balances;
};


export default function CostOfSalesReportPage() {
    const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: journalEntries, loading: loadingJournal } = useCollection<JournalEntry>('journalEntries');
    
    const [year, setYear] = useState(new Date().getFullYear().toString());
    const [month, setMonth] = useState((new Date().getMonth()).toString());
    const [department, setDepartment] = useState('all');
    
    const allCostOfSalesAccounts = useMemo(() => {
        return (accounts || []).filter(acc => acc.type === 'Cost of Sales' || acc.type === 'General & Admin Expenses');
    }, [accounts]);
    
    const accountCodeMap = useMemo(() => {
        if (!allCostOfSalesAccounts) return {};
        return {
            RAW_MATERIALS: allCostOfSalesAccounts.find(a => a.code === '7100')?.id,
            PRODUCTION_SUPPLIES: allCostOfSalesAccounts.find(a => a.code === '7200')?.id,
            SALARIES_WAGES_PARENT: allCostOfSalesAccounts.find(a => a.code === SYSTEM_ACCOUNTS.SALARIES_EXPENSE)?.id,
            OTHER_EXPENSES_PARENT: allCostOfSalesAccounts.find(a => a.code === '7400')?.id,
        }
    }, [allCostOfSalesAccounts]);
    
    const salarySubAccounts = useMemo(() => {
        if (!accountCodeMap.SALARIES_WAGES_PARENT || !accounts) return [];
        return accounts.filter(acc => acc.parentId === accountCodeMap.SALARIES_WAGES_PARENT);
    }, [accounts, accountCodeMap.SALARIES_WAGES_PARENT]);

    const otherExpenseAccounts = useMemo(() => {
        if (!accountCodeMap.OTHER_EXPENSES_PARENT || !accounts) return [];
        return accounts.filter(acc => acc.parentId === accountCodeMap.OTHER_EXPENSES_PARENT);
    }, [accounts, accountCodeMap.OTHER_EXPENSES_PARENT]);

    const { periodData, lastMonthData, ytdData } = useMemo(() => {
        if (loadingAccounts || loadingJournal || !accounts || !journalEntries) return { periodData: new Map(), lastMonthData: new Map(), ytdData: new Map() };

        const currentMonthDate = new Date(parseInt(year), parseInt(month));
        const periodStart = startOfMonth(currentMonthDate);
        const periodEnd = endOfMonth(currentMonthDate);
        
        const lastMonthDate = subMonths(currentMonthDate, 1);
        const lastMonthStart = startOfMonth(lastMonthDate);
        const lastMonthEnd = endOfMonth(lastMonthDate);

        const yearStart = startOfYear(currentMonthDate);

        return {
            periodData: calculatePeriodBalances(accounts, journalEntries, periodStart, periodEnd),
            lastMonthData: calculatePeriodBalances(accounts, journalEntries, lastMonthStart, lastMonthEnd),
            ytdData: calculatePeriodBalances(accounts, journalEntries, yearStart, periodEnd),
        }
    }, [year, month, accounts, journalEntries, loadingAccounts, loadingJournal]);

    const getAccountValue = (data: Map<string, { change: number }>, accountId?: string) => {
        if (!accountId) return 0;
        return data.get(accountId)?.change || 0;
    };
    
    const computedData = useMemo(() => {
        const rmUsed = getAccountValue(periodData, accountCodeMap.RAW_MATERIALS);
        const psUsed = getAccountValue(periodData, accountCodeMap.PRODUCTION_SUPPLIES);
        const swTotal = salarySubAccounts.reduce((sum, acc) => sum + getAccountValue(periodData, acc.id), 0);
        const oeTotal = otherExpenseAccounts.reduce((sum, acc) => sum + getAccountValue(periodData, acc.id), 0);
        const summaryTotal = rmUsed + psUsed + swTotal + oeTotal;
        
        const ytd_rmUsed = getAccountValue(ytdData, accountCodeMap.RAW_MATERIALS);
        const ytd_psUsed = getAccountValue(ytdData, accountCodeMap.PRODUCTION_SUPPLIES);
        const ytd_swTotal = salarySubAccounts.reduce((sum, acc) => sum + getAccountValue(ytdData, acc.id), 0);
        const ytd_oeTotal = otherExpenseAccounts.reduce((sum, acc) => sum + getAccountValue(ytdData, acc.id), 0);
        const ytd_summaryTotal = ytd_rmUsed + ytd_psUsed + ytd_swTotal + ytd_oeTotal;
        
        const last_rm = getAccountValue(lastMonthData, accountCodeMap.RAW_MATERIALS);
        const last_ps = getAccountValue(lastMonthData, accountCodeMap.PRODUCTION_SUPPLIES);
        const last_sw = salarySubAccounts.reduce((sum, acc) => sum + getAccountValue(lastMonthData, acc.id), 0);
        const last_oe = otherExpenseAccounts.reduce((sum, acc) => sum + getAccountValue(lastMonthData, acc.id), 0);
        const last_total = last_rm + last_ps + last_sw + last_oe;

        const diffRm = rmUsed - last_rm;
        const diffPs = psUsed - last_ps;
        const diffSw = swTotal - last_sw;
        const diffOe = oeTotal - last_oe;
        const diffTotal = summaryTotal - last_total;

        return {
            rmUsed, psUsed, swTotal, oeTotal, summaryTotal,
            ytd: { rmUsed: ytd_rmUsed, psUsed: ytd_psUsed, swTotal: ytd_swTotal, oeTotal: ytd_oeTotal, summaryTotal: ytd_summaryTotal },
            lastMonth: { rm: last_rm, ps: last_ps, sw: last_sw, oe: last_oe, total: last_total },
            diff: {
                rm: { amount: diffRm, percent: last_rm !== 0 ? (diffRm / Math.abs(last_rm)) * 100 : 0 },
                ps: { amount: diffPs, percent: last_ps !== 0 ? (diffPs / Math.abs(last_ps)) * 100 : 0 },
                sw: { amount: diffSw, percent: last_sw !== 0 ? (diffSw / Math.abs(last_sw)) * 100 : 0 },
                oe: { amount: diffOe, percent: last_oe !== 0 ? (diffOe / Math.abs(last_oe)) * 100 : 0 },
                total: { amount: diffTotal, percent: last_total !== 0 ? (diffTotal / Math.abs(last_total)) * 100 : 0 },
            }
        };
    }, [periodData, ytdData, lastMonthData, otherExpenseAccounts, accountCodeMap, salarySubAccounts]);

    const pieChartData = [
        { name: 'Raw Materials & Supplies', value: computedData.rmUsed + computedData.psUsed, fill: 'hsl(var(--primary))' },
        { name: 'Salaries & Wages', value: computedData.swTotal, fill: 'hsl(var(--chart-2))' },
        { name: 'Other Expenses', value: computedData.oeTotal, fill: 'hsl(var(--chart-3))' },
    ];
    
     const monthlyTrendData = useMemo(() => {
        if (!accounts || !journalEntries) return [];
        const yearNum = parseInt(year);
        const months = Array.from({ length: 12 }, (_, i) => i);
        
        return months.map(m => {
            const date = new Date(yearNum, m);
            const periodStart = startOfMonth(date);
            const periodEnd = endOfMonth(date);
            const monthBalances = calculatePeriodBalances(accounts, journalEntries, periodStart, periodEnd);
            
            const rm = getAccountValue(monthBalances, accountCodeMap.RAW_MATERIALS);
            const ps = getAccountValue(monthBalances, accountCodeMap.PRODUCTION_SUPPLIES);
            const sw = salarySubAccounts.reduce((sum, acc) => sum + getAccountValue(monthBalances, acc.id), 0);
            const oe = otherExpenseAccounts.reduce((sum, acc) => sum + getAccountValue(monthBalances, acc.id), 0);
            
            return {
                name: format(date, 'MMM'),
                totalCost: rm + ps + sw + oe
            };
        });
    }, [accounts, journalEntries, year, accountCodeMap, otherExpenseAccounts, salarySubAccounts]);

    
     if (loadingAccounts || loadingJournal) {
        return (
            <div className="flex items-center justify-center h-full">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                <p className="ml-4">Loading financial data...</p>
            </div>
        );
    }
    
    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <CardTitle className="text-2xl">Cost of Sales Report (原価計算書)</CardTitle>
                        <CardDescription>A detailed breakdown of manufacturing and production costs.</CardDescription>
                    </div>
                    <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                        <Select value={year} onValueChange={setYear}><SelectTrigger className="w-full sm:w-[120px]"><SelectValue/></SelectTrigger><SelectContent>{[...Array(5)].map((_,i) => <SelectItem key={i} value={(new Date().getFullYear() - i).toString()}>{new Date().getFullYear() - i}</SelectItem>)}</SelectContent></Select>
                        <Select value={month} onValueChange={setMonth}><SelectTrigger className="w-full sm:w-[140px]"><SelectValue/></SelectTrigger><SelectContent>{[...Array(12)].map((_,i) => <SelectItem key={i} value={i.toString()}>{new Date(0,i).toLocaleString('default', { month: 'long' })}</SelectItem>)}</SelectContent></Select>
                        <Select value={department} onValueChange={setDepartment}><SelectTrigger className="w-full sm:w-[180px]"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All Departments</SelectItem></SelectContent></Select>
                        <Button variant="outline" className="w-full sm:w-auto"><Download className="mr-2 h-4 w-4"/>Export</Button>
                    </div>
                </CardHeader>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <div className="lg:col-span-2 space-y-6">
                    <ReportSection title="Raw Materials &amp; Production Supplies (原材料 &amp; 消耗品)">
                        <Table>
                           <TableHeader className="border-t-0"><TableRow><TableHead className="py-2">Item</TableHead><TableHead className="text-right font-bold py-2">Used This Month</TableHead></TableRow></TableHeader>
                            <TableBody>
                                <TableRow><TableCell className="py-2">Raw Materials</TableCell><TableCell className="text-right font-bold py-2">{formatCurrency(computedData.rmUsed)}</TableCell></TableRow>
                                <TableRow><TableCell className="py-2">Production Supplies</TableCell><TableCell className="text-right font-bold py-2">{formatCurrency(computedData.psUsed)}</TableCell></TableRow>
                            </TableBody>
                        </Table>
                    </ReportSection>

                    <ReportSection title="Salaries &amp; Wages (給料)">
                        <Table>
                           <TableHeader className="border-t-0"><TableRow><TableHead className="py-2">Item</TableHead><TableHead className="text-right py-2">This Month</TableHead><TableHead className="text-right py-2">Year to Date</TableHead></TableRow></TableHeader>
                           <TableBody>
                                {salarySubAccounts.map(acc => (
                                    <TableRow key={acc.id}><TableCell className="py-2">{acc.name}</TableCell><TableCell className="text-right py-2">{formatCurrency(getAccountValue(periodData, acc.id))}</TableCell><TableCell className="text-right py-2">{formatCurrency(getAccountValue(ytdData, acc.id))}</TableCell></TableRow>
                                ))}
                                <TableRow className="font-bold bg-muted/50"><TableCell className="py-2">Total</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.swTotal)}</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.ytd.swTotal)}</TableCell></TableRow>
                           </TableBody>
                        </Table>
                    </ReportSection>

                     <ReportSection title="Other Expenses (その他経費)">
                        <Table>
                             <TableHeader className="border-t-0"><TableRow><TableHead className="py-2">Expense Type</TableHead><TableHead className="text-right py-2">This Month</TableHead><TableHead className="text-right py-2">Year to Date</TableHead></TableRow></TableHeader>
                             <TableBody>
                                {otherExpenseAccounts.map(acc => <TableRow key={acc.id}><TableCell className="py-2">{acc.name}</TableCell><TableCell className="text-right py-2">{formatCurrency(getAccountValue(periodData, acc.id))}</TableCell><TableCell className="text-right py-2">{formatCurrency(getAccountValue(ytdData, acc.id))}</TableCell></TableRow>)}
                                <TableRow className="font-bold bg-muted/50"><TableCell className="py-2">Total</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.oeTotal)}</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.ytd.oeTotal)}</TableCell></TableRow>
                            </TableBody>
                        </Table>
                    </ReportSection>
                </div>

                <div className="lg:col-span-1 space-y-6">
                    <ReportSection title="SUMMARY (総集計)">
                         <Table>
                             <TableHeader className="border-t-0"><TableRow><TableHead className="py-2">Account</TableHead><TableHead className="text-right py-2">This Month</TableHead><TableHead className="text-right py-2">Year to Date</TableHead></TableRow></TableHeader>
                            <TableBody>
                                <TableRow><TableCell className="py-2">Raw Materials</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.rmUsed)}</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.ytd.rmUsed)}</TableCell></TableRow>
                                <TableRow><TableCell className="py-2">Production Supplies</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.psUsed)}</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.ytd.psUsed)}</TableCell></TableRow>
                                <TableRow><TableCell className="py-2">Salaries &amp; Wages</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.swTotal)}</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.ytd.swTotal)}</TableCell></TableRow>
                                <TableRow><TableCell className="py-2">Other Expenses</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.oeTotal)}</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.ytd.oeTotal)}</TableCell></TableRow>
                                <TableRow className="font-bold bg-primary/10 text-primary"><TableCell className="py-2">TOTAL</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.summaryTotal)}</TableCell><TableCell className="text-right py-2">{formatCurrency(computedData.ytd.summaryTotal)}</TableCell></TableRow>
                            </TableBody>
                        </Table>
                    </ReportSection>
                    
                     <ReportSection title="Comparison (比較)">
                        <Table>
                            <TableHeader className="border-t-0"><TableRow><TableHead className="py-2">Account</TableHead><TableHead className="text-right py-2">Last Month</TableHead><TableHead className="text-right py-2">Difference (₱)</TableHead><TableHead className="text-right py-2">Difference (%)</TableHead></TableRow></TableHeader>
                            <TableBody>
                                <ComparisonRow label="RM" value={computedData.lastMonth.rm} diff={computedData.diff.rm} />
                                <ComparisonRow label="PS" value={computedData.lastMonth.ps} diff={computedData.diff.ps} />
                                <ComparisonRow label="SW" value={computedData.lastMonth.sw} diff={computedData.diff.sw} />
                                <ComparisonRow label="OE" value={computedData.lastMonth.oe} diff={computedData.diff.oe} />
                                <ComparisonRow label="TOTAL" value={computedData.lastMonth.total} diff={computedData.diff.total} isTotal />
                            </TableBody>
                        </Table>
                    </ReportSection>

                    <ReportSection title="Cost Distribution">
                         <ChartContainer config={{}} className="min-h-[250px] w-full">
                                <PieChart>
                                <Tooltip content={<ChartTooltipContent nameKey="name" />} />
                                <Pie data={pieChartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} labelLine={false} label={({ cx, cy, midAngle, innerRadius, outerRadius, percent }) => {
                                    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
                                    const x = cx + radius * Math.cos(-midAngle * (Math.PI / 180));
                                    const y = cy + radius * Math.sin(-midAngle * (Math.PI / 180));
                                    return <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" className="text-sm font-bold">{(percent * 100).toFixed(0)}%</text>;
                                }}>
                                    {pieChartData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.fill} />)}
                                </Pie>
                                 <Legend content={({ payload }) => (
                                    <ul className="flex flex-wrap gap-x-4 justify-center mt-4">
                                        {payload?.map((entry, index) => (
                                        <li key={`item-${index}`} className="flex items-center gap-2 text-xs">
                                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }}/>
                                            {entry.value}
                                        </li>
                                        ))}
                                    </ul>
                                )} />
                                </PieChart>
                        </ChartContainer>
                    </ReportSection>
                </div>
            </div>

            <ReportSection title="Month-to-Month Comparison">
                 <ChartContainer config={{}} className="min-h-[300px] w-full">
                        <LineChart data={monthlyTrendData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="name" />
                            <YAxis tickFormatter={(value) => `₱${Number(value)/1000}k`} />
                            <Tooltip content={<ChartTooltipContent formatter={(value) => formatCurrency(Number(value))}/>}/>
                            <Legend />
                            <Line type="monotone" dataKey="totalCost" stroke="hsl(var(--primary))" strokeWidth={2} name="Total Cost" />
                        </LineChart>
                </ChartContainer>
            </ReportSection>

        </div>
    );
}


function ReportSection({ title, children }: { title: string, children: React.ReactNode }) {
    return (
        <Card className="shadow-md">
            <CardHeader className="py-3 px-4">
                <CardTitle className="flex items-center gap-2 text-base">
                    <ChevronsRight className="h-5 w-5 text-primary"/>
                    {title}
                </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
                {children}
            </CardContent>
        </Card>
    );
}

function ComparisonRow({ label, value, diff, isTotal = false }: { label: string, value: number, diff: { amount: number, percent: number }, isTotal?: boolean }) {
    const isIncrease = diff.amount > 0;
    const rowClass = isTotal ? "font-bold bg-muted/50" : "";
    const diffColorClass = diff.amount === 0 ? "text-muted-foreground" : isIncrease ? "text-red-600" : "text-green-600";
    
    return (
        <TableRow className={rowClass}>
            <TableCell className="py-2">{label}</TableCell>
            <TableCell className="text-right py-2">{formatCurrency(value)}</TableCell>
            <TableCell className={cn("text-right py-2", diffColorClass)}>
                <div className="flex items-center justify-end gap-1">
                    {diff.amount !== 0 && (isIncrease ? <ArrowUp className="h-3 w-3"/> : <ArrowDown className="h-3 w-3"/>)}
                    {formatCurrency(Math.abs(diff.amount))}
                </div>
            </TableCell>
            <TableCell className={cn("text-right py-2", diffColorClass)}>{diff.percent.toFixed(2)}%</TableCell>
        </TableRow>
    );
}
