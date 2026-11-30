

'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import type { DateRange } from 'react-day-picker';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    TableFooter,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Download, Calendar as CalendarIcon, Loader2, Printer, FileText, ImageDown, TrendingUp, DollarSign, ArrowDown, ArrowUp, ChevronsRight, PieChart as PieChartIcon } from 'lucide-react';
import type { Account } from '@/lib/chartOfAccountsData';
import { useCollection } from '@/lib/firestore';
import { format, startOfYear, endOfYear, startOfQuarter, endOfQuarter, isWithinInterval, parseISO, startOfMonth, endOfMonth, subMonths, subYears, startOfYear as dateFnsStartOfYear, getMonth, getYear, addMonths, isBefore, isAfter, startOfDay, endOfDay } from 'date-fns';
import { cn } from '@/lib/utils';
import { isTransactionInDateRange, isTransactionBeforeDate } from '@/lib/time-utils';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { JournalEntry } from '@/lib/journalData';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import type { SalesOrder } from '@/lib/data';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import { ChevronDown, ChevronRight as ChevronRightIcon } from 'lucide-react';
import { Line, ComposedChart, Bar, Pie, Cell, XAxis, YAxis, Tooltip, Legend, LineChart, PieChart, CartesianGrid } from 'recharts';
import { ChartContainer, ChartTooltipContent, ChartTooltip, ChartLegend, ChartLegendContent } from '@/components/ui/chart';
const GeneralAdminExpensesReportPage = dynamic(
    () => import('../general-admin-expenses-report/GeneralAdminExpensesReportPage'),
    { ssr: false }
);
const AssetsReportPage = dynamic(() => import('../assets-report/AssetsReportPage'), { ssr: false });


type ReportType = 'trial-balance' | 'statement-of-changes-in-equity' | 'balance-sheet' | 'income-statement' | 'cash-flow-statement' | 'sales-report' | 'cost-of-sales' | 'general-admin-expenses' | 'assets-breakdown' | 'liability-breakdown' | 'other-income-breakdown' | 'overview-report' | 'sales-balance-report' | 'cost-of-sales-report' | 'general-admin-expenses-report' | 'liabilities-report' | 'assets-report' | 'other-incomes-report';
type DisplayType = 'detailed' | 'summary' | 'comparative';

interface ReportRow {
    name: string;
    level: number;
    amount: number | null;
    previousAmount?: number | null;
    isHeader?: boolean;
    isTotal?: boolean;
    thisMonth?: number | null;
    total?: number | null;
}

const formatCurrency = (value: number | null) => {
    if (value === null || value === undefined) return '₱0.00';
    if (value < 0) {
        return <span className="text-destructive font-mono">({Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})</span>;
    }
    return <span className="text-blue-900 font-mono">₱{value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>;
};

const formatPercentage = (value: number | null, total: number) => {
    if (total === 0 || value === null || value === undefined) return <span className="text-muted-foreground text-xs font-normal">0.00%</span>;
    const percentage = (value / total) * 100;
    const displayValue = `${percentage.toFixed(2)}%`;
    if (percentage < 0) {
        return <span className="text-destructive text-xs font-normal">({Math.abs(percentage).toFixed(2)}%)</span>;
    }
    return <span className="text-xs font-normal">{displayValue}</span>;
}


const calculateIncomeStatementData = (accounts: Account[], journalEntries: JournalEntry[], dateRange: DateRange | undefined, displayType: DisplayType) => {
    const periodBalances = new Map<string, number>();
    const ytdBalances = new Map<string, number>();

    if (dateRange?.from && dateRange.to) {
        const yearStart = startOfYear(dateRange.to);

        journalEntries.forEach(entry => {
            const isInPeriod = isTransactionInDateRange(entry.date, dateRange.from!, dateRange.to!);
            const isInYtd = isTransactionInDateRange(entry.date, yearStart, dateRange.to!);

            entry.splits.forEach(split => {
                const account = accounts.find(a => a.id === split.accountId);
                if (!account || !['Revenue', 'Cost of Sales', 'General & Admin Expenses'].includes(account.type)) return;

                const change = split.credit - split.debit;
                if (isInPeriod) {
                    periodBalances.set(split.accountId, (periodBalances.get(split.accountId) || 0) + change);
                }
                if (isInYtd) {
                    ytdBalances.set(split.accountId, (ytdBalances.get(split.accountId) || 0) + change);
                }
            });
        });
    }

    const generateRows = (types: Account['type'][], isSummary: boolean) => {
        const periodRows: ReportRow[] = [];
        const ytdRows: ReportRow[] = [];
        let periodTotal = 0;
        let ytdTotal = 0;

        const buildRows = (account: Account, level: number) => {
            let periodBalance = periodBalances.get(account.id) || 0;
            let ytdBalance = ytdBalances.get(account.id) || 0;

            const children = accounts.filter(a => a.parentId === account.id);
            
            let childrenPeriodTotal = 0;
            let childrenYtdTotal = 0;
            const childPeriodRows: ReportRow[] = [];
            const childYtdRows: ReportRow[] = [];

            children.forEach(child => {
                const { pRows, yRows, pTotal, yTotal } = buildRows(child, level + 1);
                childPeriodRows.push(...pRows);
                childYtdRows.push(...yRows);
                childrenPeriodTotal += pTotal;
                childrenYtdTotal += yTotal;
            });

            const totalPeriod = periodBalance + childrenPeriodTotal;
            const totalYtd = ytdBalance + childrenYtdTotal;

            const pRows: ReportRow[] = [];
            const yRows: ReportRow[] = [];

            if (totalPeriod !== 0 || totalYtd !== 0 || children.length > 0) {
                pRows.push({ name: account.name, level, amount: totalPeriod });
                yRows.push({ name: account.name, level, amount: totalYtd });
                
                if (!isSummary) {
                    pRows.push(...childPeriodRows);
                    yRows.push(...childYtdRows);
                }
            }

            return { pRows, yRows, pTotal: totalPeriod, yTotal: totalYtd };
        };

        types.forEach(type => {
            const rootAccounts = accounts.filter(acc => acc.type === type && !acc.parentId);
            rootAccounts.forEach(account => {
                const { pRows, yRows, pTotal, yTotal } = buildRows(account, 1);
                periodRows.push(...pRows);
                ytdRows.push(...yRows);
                periodTotal += pTotal;
                ytdTotal += yTotal;
            });
        });
        return { periodRows, ytdRows, periodTotal, ytdTotal };
    };

    const { periodRows: revenuePeriodRows, ytdRows: revenueYtdRows, periodTotal: totalRevenuePeriod, ytdTotal: totalRevenueYtd } = generateRows(['Revenue'], displayType === 'summary');
    const { periodRows: cogsPeriodRows, ytdRows: cogsYtdRows, periodTotal: totalCogsPeriod, ytdTotal: totalCogsYtd } = generateRows(['Cost of Sales'], displayType === 'summary');
    const { periodRows: expensePeriodRows, ytdRows: expenseYtdRows, periodTotal: totalExpensesPeriod, ytdTotal: totalExpensesYtd } = generateRows(['General & Admin Expenses'], displayType === 'summary');

    // For simplicity, Other Income is grouped with Sales for now.
    const grossProfitPeriod = totalRevenuePeriod + totalCogsPeriod;
    const grossProfitYtd = totalRevenueYtd + totalCogsYtd;
    const operatingIncomePeriod = grossProfitPeriod + totalExpensesPeriod;
    const operatingIncomeYtd = grossProfitYtd + totalCogsYtd;
    // Assuming no "Other Income/Expenses" for now
    const netIncomePeriod = operatingIncomePeriod;
    const netIncomeYtd = operatingIncomeYtd;

    return {
        revenueRows: revenuePeriodRows, revenueYtdRows, totalRevenuePeriod, totalRevenueYtd,
        cogsRows: cogsPeriodRows, cogsYtdRows, totalCogsPeriod, totalCogsYtd,
        expenseRows: expensePeriodRows, expenseYtdRows, totalExpensesPeriod, totalExpensesYtd,
        grossProfitPeriod, grossProfitYtd, operatingIncomePeriod, operatingIncomeYtd, netIncomePeriod, netIncomeYtd,
    };
};

const calculateOverviewData = (accounts: Account[], journalEntries: JournalEntry[], dateRange: DateRange | undefined) => {
    if (!dateRange?.from || !dateRange.to || !accounts || !journalEntries) {
        return null;
    }

    const yearStart = startOfYear(dateRange.to);

    let monthSales = 0, monthCogs = 0, monthGa = 0;
    let ytdSales = 0, ytdCogs = 0, ytdGa = 0;

    journalEntries.forEach(entry => {
        const isInMonth = isTransactionInDateRange(entry.date, dateRange.from!, dateRange.to!);
        const isInYtd = isTransactionInDateRange(entry.date, yearStart, dateRange.to!);

        entry.splits.forEach(split => {
            const account = accounts.find(a => a.id === split.accountId);
            if (!account) return;

            const change = (split.credit || 0) - (split.debit || 0);

            if (account.type === 'Revenue') {
                if (isInMonth) monthSales += change;
                if (isInYtd) ytdSales += change;
            } else if (account.type === 'Cost of Sales') {
                if (isInMonth) monthCogs += change;
                if (isInYtd) ytdCogs += change;
            } else if (account.type === 'General & Admin Expenses') {
                if (isInMonth) monthGa += change;
                if (isInYtd) ytdGa += change;
            }
        });
    });

    return {
        month: { income: { sales: monthSales }, expenses: { cogs: monthCogs, ga: monthGa } },
        ytd: { income: { sales: ytdSales }, expenses: { cogs: ytdCogs, ga: ytdGa } }
    };
};


export default function FinancialReportsPage() {
    const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: journalEntries, loading: loadingJournal } = useCollection<JournalEntry>('journalEntries');
    const { data: salesOrders, loading: loadingSales } = useCollection<SalesOrder>('salesOrders');

    const [accountsReport, setAccountsReport] = useState<ReportType>('overview-report');
    const [reportType, setReportType] = useState<DisplayType>('detailed');
    const [dateRange, setDateRange] = useState<DateRange | undefined>();
    const [isExportingJpg, setIsExportingJpg] = useState(false);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const reportRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setDateRange({
            from: startOfMonth(new Date()),
            to: endOfMonth(new Date()),
        });
    }, []);

    const reportDescription = useMemo(() => {
        switch (accountsReport) {
            case 'overview-report': return "A high-level overview of financial performance for the selected period compared to year-to-date totals.";
            case 'trial-balance': return "A listing of all general ledger accounts with debit and credit balances for the selected period.";
            case 'cash-flow-statement': return "Cash inflows and outflows from operating, investing, and financing activities.";
            case 'statement-of-changes-in-equity': return "Reconciliation of beginning equity, net income, and ending equity.";
            case 'balance-sheet': return "A snapshot of the company's financial health, showing assets, liabilities, and equity.";
            case 'income-statement': return "A summary of revenues, expenses, and profits over a specific period.";
            case 'liabilities-report': return "A detailed breakdown of all company liabilities.";
            case 'assets-report': return "A detailed breakdown of all company assets.";
            case 'cost-of-sales-report': return "A detailed breakdown of manufacturing and production costs.";
            case 'general-admin-expenses-report': return "A detailed breakdown of G&A expenses.";
            case 'other-incomes-report': return "A detailed report of other incomes and expenses (non-operating).";
            case 'sales-report': return "An analysis of sales performance by customer and product.";
            case 'sales-balance-report': return "A report showing monthly sales trends, cumulative balance, and a 3-month forecast.";
            default: return "Select a report to see a description.";
        }
    }, [accountsReport]);

    if (loadingAccounts || loadingJournal || loadingSales) {
        return (
            <div className="flex items-center justify-center h-full">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    const handlePrint = () => {
        window.print();
    };

    const handleDownloadJpg = async () => {
        if (!reportRef.current || isExportingJpg) return;
        setIsExportingJpg(true);
        try {
            const { toJpeg } = await import('html-to-image');
            const dataUrl = await toJpeg(reportRef.current, { cacheBust: true, backgroundColor: '#ffffff', pixelRatio: 2 });
            const link = document.createElement('a');
            link.download = `${accountsReport.replace(/-/g, '_')}.jpg`;
            link.href = dataUrl;
            link.click();
        } catch (err) {
            console.error('Failed to export JPG:', err);
        } finally {
            setIsExportingJpg(false);
        }
    };

    const handleDownloadPdf = async () => {
        if (!reportRef.current || isExportingPdf) return;
        setIsExportingPdf(true);
        try {
            const [{ toPng }, jspdfModule] = await Promise.all([
                import('html-to-image'),
                import('jspdf'),
            ]);
            const JsPDF = jspdfModule.jsPDF ?? jspdfModule.default;
            const dataUrl = await toPng(reportRef.current, { cacheBust: true, backgroundColor: '#ffffff', pixelRatio: 2 });
            const img = new Image();
            await new Promise<void>((resolve, reject) => {
                img.onload = () => resolve();
                img.onerror = reject;
                img.src = dataUrl;
            });
            const orientation = img.width > img.height ? 'l' : 'p';
            const doc = new JsPDF({ orientation, unit: 'mm', format: 'a4' });
            const pageWidth = doc.internal.pageSize.getWidth();
            const pageHeight = doc.internal.pageSize.getHeight();
            const margin = 10;
            const maxWidth = pageWidth - margin * 2;
            const maxHeight = pageHeight - margin * 2;
            const ratio = Math.min(maxWidth / img.width, maxHeight / img.height);
            doc.addImage(dataUrl, 'PNG', margin, margin, img.width * ratio, img.height * ratio);
            doc.save(`${accountsReport.replace(/-/g, '_')}.pdf`);
        } catch (err) {
            console.error('Failed to export PDF:', err);
        } finally {
            setIsExportingPdf(false);
        }
    };

    const applyPresetRange = (preset: 'this-month' | 'last-month' | 'this-quarter' | 'ytd') => {
        const now = new Date();
        if (preset === 'this-month') {
            setDateRange({ from: startOfMonth(now), to: endOfMonth(now) });
        } else if (preset === 'last-month') {
            const prev = subMonths(now, 1);
            setDateRange({ from: startOfMonth(prev), to: endOfMonth(prev) });
        } else if (preset === 'this-quarter') {
            setDateRange({ from: startOfQuarter(now), to: endOfQuarter(now) });
        } else {
            setDateRange({ from: startOfYear(now), to: now });
        }
    };

    const renderReport = () => {
        const props = { accounts: accounts || [], journalEntries: journalEntries || [], salesOrders: salesOrders || [], dateRange, displayType: reportType, loadingAccounts, loadingJournal };
        switch (accountsReport) {
            case 'trial-balance':
                return <TrialBalanceReport {...props} />;
            case 'balance-sheet':
                return <BalanceSheetReport {...props} />;
            case 'income-statement':
                return <IncomeStatementReport {...props} />;
            case 'liabilities-report':
                return <LiabilitiesReport {...props} />;
            case 'assets-report':
                return <AssetsReportPage {...props} />;
            case 'cash-flow-statement':
                return <CashFlowStatementReport {...props} />;
            case 'statement-of-changes-in-equity':
                return <StatementOfChangesInEquityReport {...props} />;
            case 'overview-report':
                return <OverviewReport {...props} />;
            case 'sales-report':
                return <SalesReport {...props} />;
            case 'sales-balance-report':
                return <SalesAndBalanceReport {...props} />;
            case 'cost-of-sales-report':
                return <CostOfSalesReport {...props} />;
            case 'general-admin-expenses-report':
                return <GeneralAdminExpensesReportPage {...props} />;
            case 'other-incomes-report':
                return <OtherIncomesReport {...props} />;
            case 'cost-of-sales':
            case 'general-admin-expenses':
            case 'assets-breakdown':
            case 'liability-breakdown':
            case 'other-income-breakdown':
                return <BreakdownReport {...props} reportType={accountsReport} />;
            default:
                return <Card><CardContent><p className="p-8 text-center">Please select a report type to generate.</p></CardContent></Card>;
        }
    };


    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-3 no-print sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="text-3xl font-bold">Financial Reports</h1>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Live • {(journalEntries || []).length} entries
                        </span>
                    </div>
                    <p className="text-muted-foreground">{reportDescription}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button onClick={handleDownloadJpg} disabled={isExportingJpg} variant="outline" className="h-9">
                        {isExportingJpg ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImageDown className="mr-2 h-4 w-4" />}
                        Download JPG
                    </Button>
                    <Button onClick={handleDownloadPdf} disabled={isExportingPdf} variant="outline" className="h-9">
                        {isExportingPdf ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                        Download PDF
                    </Button>
                    <Button onClick={handlePrint} className="h-9 bg-[#2C812F] text-white hover:bg-[#2C812F]/90">
                        <Printer className="mr-2 h-4 w-4" /> Print Report
                    </Button>
                </div>
            </div>

            <Card className="no-print">
                <CardHeader className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
                    <CardTitle>Report Generator</CardTitle>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {(
                            [
                                { id: 'this-month', label: 'This Month' },
                                { id: 'last-month', label: 'Last Month' },
                                { id: 'this-quarter', label: 'This Quarter' },
                                { id: 'ytd', label: 'YTD' },
                            ] as const
                        ).map((preset) => (
                            <Button
                                key={preset.id}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-[11px] font-semibold"
                                onClick={() => applyPresetRange(preset.id)}
                            >
                                {preset.label}
                            </Button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                    <div className="space-y-2">
                        <Label>Accounts Report</Label>
                        <Select value={accountsReport} onValueChange={(v: any) => setAccountsReport(v)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="overview-report">Overview Report</SelectItem>
                                <SelectItem value="trial-balance">Trial Balance</SelectItem>
                                <SelectItem value="balance-sheet">Balance Sheet (貸借対照表)</SelectItem>
                                <SelectItem value="income-statement">Income Statement (損益計算表)</SelectItem>
                                <SelectItem value="cash-flow-statement">Cash Flow Statement</SelectItem>
                                <SelectItem value="statement-of-changes-in-equity">Statement of Changes in Equity</SelectItem>
                                <SelectItem value="assets-report">Assets Report</SelectItem>
                                <SelectItem value="liabilities-report">Liabilities Report</SelectItem>
                                <SelectItem value="cost-of-sales-report">Cost of Sales Report (原価計算書)</SelectItem>
                                <SelectItem value="general-admin-expenses-report">General & Admin Expenses Report</SelectItem>
                                <SelectItem value="other-incomes-report">Other Incomes (Losses) (営業外損益)</SelectItem>
                                <SelectItem value="sales-report">Sales Report (販売報告)</SelectItem>
                                <SelectItem value="sales-balance-report">Sales and Balance Report</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label>Report Type</Label>
                        <Select value={reportType} onValueChange={(v: any) => setReportType(v)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="detailed">Detailed Report</SelectItem>
                                <SelectItem value="summary">Summary Report</SelectItem>
                                <SelectItem value="comparative">Comparative Report</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label>Date Range</Label>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    id="date"
                                    variant={"outline"}
                                    className={cn("h-10 w-full justify-start text-left font-medium bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground", !dateRange && "text-primary-foreground/80")}
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {dateRange?.from ? (
                                        dateRange.to ? (
                                            <>
                                                {format(dateRange.from, "LLL dd, y")} - {format(dateRange.to, "LLL dd, y")}
                                            </>
                                        ) : (
                                            format(dateRange.from, "LLL dd, y")
                                        )
                                    ) : (
                                        <span>Pick a date range</span>
                                    )}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                    initialFocus
                                    mode="range"
                                    defaultMonth={dateRange?.from}
                                    selected={dateRange}
                                    onSelect={setDateRange}
                                    numberOfMonths={2}
                                />
                            </PopoverContent>
                        </Popover>
                    </div>
                </CardContent>
            </Card>

            <div className="printable-area" ref={reportRef}>
                {renderReport()}
            </div>
        </div>
    );
}


// --- REPORT COMPONENTS ---

interface ReportProps {
    accounts: Account[];
    journalEntries: JournalEntry[];
    salesOrders?: SalesOrder[];
    dateRange?: DateRange;
    displayType: DisplayType;
    reportType?: ReportType;
    loadingAccounts?: boolean;
    loadingJournal?: boolean;
}

const IncomeStatementReport = ({ accounts, journalEntries, dateRange, displayType }: ReportProps) => {
    const {
        revenueRows, revenueYtdRows, totalRevenuePeriod, totalRevenueYtd,
        cogsRows, cogsYtdRows, totalCogsPeriod, totalCogsYtd,
        expenseRows, expenseYtdRows, totalExpensesPeriod, totalExpensesYtd,
        grossProfitPeriod, grossProfitYtd, operatingIncomePeriod, operatingIncomeYtd, netIncomePeriod, netIncomeYtd,
    } = useMemo(() => calculateIncomeStatementData(accounts, journalEntries, dateRange, displayType), [accounts, journalEntries, dateRange, displayType]);

    const ReportRow = ({ name, periodAmount, ytdAmount, level = 0, isHeader = false, isTotal = false, isNet = false }: { name: string, periodAmount: number | null, ytdAmount: number | null, level?: number, isHeader?: boolean, isTotal?: boolean, isNet?: boolean }) => (
        <div className={cn("grid grid-cols-5 items-center py-2 text-navy", isHeader && "text-base font-bold text-primary", isTotal && "font-semibold border-t mt-2 pt-2", isNet && "font-bold text-lg text-orange-highlight border-t-2 border-orange-highlight mt-4 pt-2")}>
            <span style={{ paddingLeft: `${level * 1.5}rem` }} className="col-span-1">{name}</span>
            <div className="text-right">
                {formatCurrency(periodAmount)}
            </div>
            <div className="text-right">
                {formatPercentage(periodAmount, totalRevenuePeriod)}
            </div>
            <div className="text-right">
                {formatCurrency(ytdAmount)}
            </div>
            <div className="text-right">
                {formatPercentage(ytdAmount, totalRevenueYtd)}
            </div>
        </div>
    );

    return (
        <Card>
            <CardHeader>
                <CardTitle className="font-bold text-navy text-base">Income Statement (損益計算表)</CardTitle>
                <CardDescription>
                    For the period of {dateRange?.from ? format(dateRange.from, 'PPP') : '...'} to {dateRange?.to ? format(dateRange.to, 'PPP') : '...'}
                </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="grid grid-cols-5 font-bold mb-2 border-b pb-2 text-navy" style={{ fontSize: '16px' }}>
                    <span className="col-span-1"></span>
                    <span className="text-right">This Month</span>
                    <span className="text-right">%</span>
                    <span className="text-right">Total</span>
                    <span className="text-right">%</span>
                </div>

                <ReportRow name="Sales (売上)" periodAmount={null} ytdAmount={null} isHeader />
                {revenueRows.map((row, i) => <ReportRow key={`rev-p-${i}`} name={row.name} periodAmount={row.amount} ytdAmount={revenueYtdRows.find(y => y.name === row.name)?.amount || 0} level={row.level} />)}
                <ReportRow name="Total Sales" periodAmount={totalRevenuePeriod} ytdAmount={totalRevenueYtd} isTotal />

                <ReportRow name="Cost of Sales (直接原価)" periodAmount={null} ytdAmount={null} isHeader />
                {cogsRows.map((row, i) => <ReportRow key={`cogs-p-${i}`} name={row.name} periodAmount={row.amount} ytdAmount={cogsYtdRows.find(y => y.name === row.name)?.amount || 0} level={row.level} />)}
                <ReportRow name="Total Cost of Sales" periodAmount={totalCogsPeriod} ytdAmount={totalCogsYtd} isTotal />

                <ReportRow name="Gross Income (売上利益)" periodAmount={grossProfitPeriod} ytdAmount={grossProfitYtd} isNet />

                <ReportRow name="General & Administrative Expenses (一般管理費)" periodAmount={null} ytdAmount={null} isHeader />
                {expenseRows.map((row, i) => <ReportRow key={`exp-p-${i}`} name={row.name} periodAmount={row.amount} ytdAmount={expenseYtdRows.find(y => y.name === row.name)?.amount || 0} level={row.level} />)}
                <ReportRow name="Total G&A Expenses" periodAmount={totalExpensesPeriod} ytdAmount={totalExpensesYtd} isTotal />

                <ReportRow name="Operating Income (営業利益)" periodAmount={operatingIncomePeriod} ytdAmount={operatingIncomeYtd} isNet />

                <ReportRow name="Other Income/Expenses (営業外利益)" periodAmount={0} ytdAmount={0} isHeader />

                <ReportRow name="Net Income (経常利益)" periodAmount={netIncomePeriod} ytdAmount={netIncomeYtd} isNet />
            </CardContent>
        </Card>
    );
};

const OtherIncomesReport = ({ accounts, journalEntries, dateRange }: ReportProps) => {

    const calculatePeriodBalances = useCallback((accountIds: string[]) => {
        let thisMonth = 0;
        let yearToDate = 0;

        const monthStart = dateRange?.from ? startOfMonth(dateRange.from) : startOfMonth(new Date());
        const monthEnd = dateRange?.to ? endOfMonth(dateRange.to) : endOfMonth(new Date());
        const yearStart = dateRange?.from ? startOfYear(dateRange.from) : startOfYear(new Date());
        const yearEnd = dateRange?.to ? endOfDay(dateRange.to) : endOfDay(new Date());

        journalEntries.forEach(entry => {
            entry.splits.forEach(split => {
                if (accountIds.includes(split.accountId)) {
                    const amount = (split.credit || 0) - (split.debit || 0);

                    if (isTransactionInDateRange(entry.date, monthStart, monthEnd)) {
                        thisMonth += amount;
                    }
                    if (isTransactionInDateRange(entry.date, yearStart, yearEnd)) {
                        yearToDate += amount;
                    }
                }
            });
        });

        return { thisMonth, yearToDate };
    }, [journalEntries, dateRange]);

    const otherIncomeData = useMemo(() => {
        if (!accounts) return { income: [], expenses: [] };

        // Other Income accounts (6300-6700 range)
        const incomeAccounts = accounts.filter(a =>
            a.code >= '6300' && a.code < '6800' && a.type === 'Revenue'
        );

        // Other Expenses - we need to check if there are expense accounts for interest, FX losses, etc.
        // These might be in 8xxx range or specific codes
        const expenseAccounts = accounts.filter(a =>
        (a.name.toLowerCase().includes('interest expense') ||
            a.name.toLowerCase().includes('fx loss') ||
            a.name.toLowerCase().includes('foreign exchange loss') ||
            a.name.toLowerCase().includes('unrealized') && a.name.toLowerCase().includes('loss') ||
            a.name.toLowerCase().includes('realized') && a.name.toLowerCase().includes('loss'))
        );

        const income = incomeAccounts.map(acc => {
            const balances = calculatePeriodBalances([acc.id]);
            return {
                name: acc.name,
                thisMonth: balances.thisMonth,
                yearToDate: balances.yearToDate
            };
        }).filter(item => item.thisMonth !== 0 || item.yearToDate !== 0);

        const expenses = expenseAccounts.map(acc => {
            const balances = calculatePeriodBalances([acc.id]);
            return {
                name: acc.name,
                thisMonth: Math.abs(balances.thisMonth), // Show as positive
                yearToDate: Math.abs(balances.yearToDate)
            };
        }).filter(item => item.thisMonth !== 0 || item.yearToDate !== 0);

        return { income, expenses };
    }, [accounts, calculatePeriodBalances]);

    const totals = useMemo(() => {
        const incomeThisMonth = otherIncomeData.income.reduce((sum, item) => sum + item.thisMonth, 0);
        const incomeYTD = otherIncomeData.income.reduce((sum, item) => sum + item.yearToDate, 0);
        const expensesThisMonth = otherIncomeData.expenses.reduce((sum, item) => sum + item.thisMonth, 0);
        const expensesYTD = otherIncomeData.expenses.reduce((sum, item) => sum + item.yearToDate, 0);

        return {
            incomeThisMonth,
            incomeYTD,
            expensesThisMonth,
            expensesYTD,
            netThisMonth: incomeThisMonth - expensesThisMonth,
            netYTD: incomeYTD - expensesYTD
        };
    }, [otherIncomeData]);

    return (
        <Card className="print:shadow-none print:border-none print:m-0">
            <CardHeader className="print:py-1 print:px-0">
                <CardTitle className="font-bold text-navy text-base print:text-sm">Other Incomes (Losses) (営業外損益)</CardTitle>
                <CardDescription className="print:text-[10px] print:mt-0">
                    For the period of {dateRange?.from ? format(dateRange.from, 'PPP') : '...'} to {dateRange?.to ? format(dateRange.to, 'PPP') : '...'}
                </CardDescription>
            </CardHeader>
            <CardContent className="print:p-0 space-y-6 print:space-y-2">
                {/* Other Income Section */}
                <div>
                    <h3 className="font-bold text-sm mb-2 print:text-[10px] print:mb-1">1. Other Income (営業外収入)</h3>
                    <Table className="print:text-[8px]">
                        <TableHeader>
                            <TableRow className="bg-gray-100 print:!h-auto print:bg-gray-100">
                                <TableHead className="w-1/2 text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Particulars</TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">This month</TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Year to date</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {otherIncomeData.income.length === 0 ? (
                                <TableRow className="print:!h-auto">
                                    <TableCell colSpan={3} className="text-center text-muted-foreground text-[10px] print:text-[8px] print:!py-0.5">No income accounts found</TableCell>
                                </TableRow>
                            ) : (
                                otherIncomeData.income.map((item, idx) => (
                                    <TableRow key={idx} className="print:!h-auto">
                                        <TableCell className="text-[12px] print:text-[8px] print:!py-0 print:!h-[14px]">{item.name}</TableCell>
                                        <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-mono">{formatCurrency(item.thisMonth)}</TableCell>
                                        <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-mono">{formatCurrency(item.yearToDate)}</TableCell>
                                    </TableRow>
                                ))
                            )}
                            <TableRow className="bg-gray-100 font-bold print:!h-auto print:bg-gray-50">
                                <TableCell className="text-[12px] print:text-[8px] print:!py-0.5">TOTAL</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(totals.incomeThisMonth)}</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(totals.incomeYTD)}</TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>

                {/* Other Expenses Section */}
                <div>
                    <h3 className="font-bold text-sm mb-2 print:text-[10px] print:mb-1">2. Other Expenses (営業外費用)</h3>
                    <Table className="print:text-[8px]">
                        <TableHeader>
                            <TableRow className="bg-gray-100 print:!h-auto print:bg-gray-100">
                                <TableHead className="w-1/2 text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Particulars</TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">This month</TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Year to date</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {otherIncomeData.expenses.length === 0 ? (
                                <TableRow className="print:!h-auto">
                                    <TableCell colSpan={3} className="text-center text-muted-foreground text-[10px] print:text-[8px] print:!py-0.5">No expense accounts found</TableCell>
                                </TableRow>
                            ) : (
                                otherIncomeData.expenses.map((item, idx) => (
                                    <TableRow key={idx} className="print:!h-auto">
                                        <TableCell className="text-[12px] print:text-[8px] print:!py-0 print:!h-[14px]">{item.name}</TableCell>
                                        <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-mono">{formatCurrency(item.thisMonth)}</TableCell>
                                        <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-mono">{formatCurrency(item.yearToDate)}</TableCell>
                                    </TableRow>
                                ))
                            )}
                            <TableRow className="bg-gray-100 font-bold print:!h-auto print:bg-gray-50">
                                <TableCell className="text-[12px] print:text-[8px] print:!py-0.5">TOTAL</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(totals.expensesThisMonth)}</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(totals.expensesYTD)}</TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>

                {/* Sales/Disposal of Fixed Assets Section */}
                <div>
                    <h3 className="font-bold text-sm mb-2 print:text-[10px] print:mb-1">3. Sales/disposal of Fixed Assets</h3>
                    <Table className="print:text-[8px]">
                        <TableHeader>
                            <TableRow className="bg-gray-100 print:!h-auto print:bg-gray-100">
                                <TableHead className="text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Asset Name</TableHead>
                                <TableHead className="text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Asset Code</TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Sales Amount</TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Book Value</TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Income(loss)</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {/* Placeholder rows - in a real implementation, this would pull from asset disposal transactions */}
                            <TableRow className="print:!h-auto">
                                <TableCell colSpan={5} className="text-center text-muted-foreground text-[10px] print:text-[8px] print:!py-0.5">No asset sales/disposals found</TableCell>
                            </TableRow>
                            <TableRow className="bg-gray-100 font-bold print:!h-auto print:bg-gray-50">
                                <TableCell colSpan={2} className="text-[12px] print:text-[8px] print:!py-0.5">TOTAL</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(0)}</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(0)}</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(0)}</TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>

                {/* Summary Section */}
                <div>
                    <h3 className="font-bold text-sm mb-2 print:text-[10px] print:mb-1">4. Summary of Other Incomes(Losses) (営業外損益)</h3>
                    <Table className="print:text-[8px]">
                        <TableHeader>
                            <TableRow className="bg-gray-100 print:!h-auto print:bg-gray-100">
                                <TableHead className="w-1/2 text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold"></TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">This month</TableHead>
                                <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold">Year to date</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            <TableRow className="print:!h-auto">
                                <TableCell className="text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-semibold">INCOME (営業外収入)</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-mono">{formatCurrency(totals.incomeThisMonth)}</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-mono">{formatCurrency(totals.incomeYTD)}</TableCell>
                            </TableRow>
                            <TableRow className="print:!h-auto">
                                <TableCell className="text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-semibold">LOSS (営業外費用)</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-mono">{formatCurrency(totals.expensesThisMonth)}</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!h-[14px] font-mono">{formatCurrency(totals.expensesYTD)}</TableCell>
                            </TableRow>
                            <TableRow className="bg-blue-50 font-bold print:!h-auto print:bg-blue-100">
                                <TableCell className="text-[12px] print:text-[8px] print:!py-0.5">TOTAL</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(totals.netThisMonth)}</TableCell>
                                <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0.5 font-mono">{formatCurrency(totals.netYTD)}</TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
        </Card>
    );
};

const LiabilitiesReport = ({ accounts, journalEntries, dateRange }: ReportProps) => {

    const calculateMovements = useCallback((account: Account) => {
        let beginning = 0;
        let debit = 0;
        let credit = 0;

        const startDate = dateRange?.from ? startOfDay(dateRange.from) : startOfDay(new Date());
        const endDate = dateRange?.to ? endOfDay(dateRange.to) : endOfDay(new Date());

        journalEntries.forEach(entry => {
            entry.splits.forEach(split => {
                if (split.accountId === account.id) {
                    if (isTransactionBeforeDate(entry.date, startDate)) {
                        // Previous period -> Beginning Balance
                        // Liability: Credit increases, Debit decreases
                        beginning += (split.credit || 0) - (split.debit || 0);
                    } else if (isTransactionInDateRange(entry.date, startDate, endDate)) {
                        // Current period
                        debit += (split.debit || 0);
                        credit += (split.credit || 0);
                    }
                }
            });
        });

        const ending = beginning + credit - debit;

        return { beginning, debit, credit, ending };
    }, [journalEntries, dateRange]);


    const liabilityData = useMemo(() => {
        if (!accounts) return { payable: [], accrued: [], stockholders: [], shortTerm: [], longTerm: [] };

        const getGroupData = (criteria: (a: Account) => boolean) => {
            const matches = accounts.filter(criteria);
            // Get children of matches or matches themselves?
            // Usually we want leaf accounts.
            const data: any[] = [];

            const processAccount = (acc: Account) => {
                // Check if it has children
                const children = accounts.filter(a => a.parentId === acc.id);
                if (children.length > 0) {
                    children.forEach(processAccount);
                } else {
                    // Leaf
                    const m = calculateMovements(acc);
                    if (m.beginning !== 0 || m.debit !== 0 || m.credit !== 0 || m.ending !== 0) {
                        data.push({ ...acc, ...m });
                    }
                }
            };

            matches.forEach(processAccount);
            return data;
        };

        return {
            payable: getGroupData(a => a.code === '4110' || a.parentId === '4110'),
            accrued: getGroupData(a => a.code === '4120' || a.parentId === '4120'),
            stockholders: getGroupData(a => a.name.includes("Stockholder") || a.name.includes("Advance from")), // Loose matching for missing code
            shortTerm: getGroupData(a => a.code === '4130' || a.parentId === '4130'),
            longTerm: getGroupData(a => a.name.includes("Long term") || a.name.includes("Long-term") || a.code.startsWith("42")),
        };
    }, [accounts, calculateMovements]);

    const LiabilitySection = ({ title, data }: { title: string, data: any[] }) => {
        const totalBeg = data.reduce((s, r) => s + r.beginning, 0);
        const totalDr = data.reduce((s, r) => s + r.debit, 0);
        const totalCr = data.reduce((s, r) => s + r.credit, 0);
        const totalEnd = data.reduce((s, r) => s + r.ending, 0);

        return (
            <>
                <TableRow className="font-bold text-base bg-blue-50 text-[12px] print:text-[9px] print:bg-gray-100 print:!py-0 print:!h-auto wrap-text">
                    <TableCell colSpan={6} className="print:!py-0.5 print:!h-auto">{title}</TableCell>
                </TableRow>
                {data.length === 0 ? (
                    <TableRow className="print:!h-auto">
                        <TableCell colSpan={6} className="text-center text-muted-foreground text-[10px] italic print:text-[8px] print:!py-0 print:!h-auto">No accounts found</TableCell>
                    </TableRow>
                ) : (
                    data.map(acc => (
                        <TableRow key={acc.id} className="hover:bg-gray-50 border-b border-gray-100 print:!h-auto">
                            <TableCell className="pl-4 text-[12px] print:text-[8px] print:!py-0 print:!leading-none print:!h-[14px] truncate max-w-[200px]" title={acc.name}>{acc.name}</TableCell>
                            <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!leading-none print:!h-[14px] font-mono">{formatCurrency(acc.beginning)}</TableCell>
                            <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!leading-none print:!h-[14px] font-mono">{formatCurrency(acc.debit)}</TableCell>
                            <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!leading-none print:!h-[14px] font-mono">{formatCurrency(acc.credit)}</TableCell>
                            <TableCell className="text-right text-[12px] print:text-[8px] print:!py-0 print:!leading-none print:!h-[14px] font-mono font-semibold">{formatCurrency(acc.ending)}</TableCell>
                        </TableRow>
                    ))
                )}
                <TableRow className="font-bold bg-gray-100 text-[12px] border-t border-gray-300 print:text-[8px] print:!h-auto print:bg-gray-50">
                    <TableCell className="text-right px-4 print:!py-0.5 print:!h-auto">TOTAL</TableCell>
                    <TableCell className="text-right font-mono print:!py-0.5 print:!h-auto">{formatCurrency(totalBeg)}</TableCell>
                    <TableCell className="text-right font-mono print:!py-0.5 print:!h-auto">{formatCurrency(totalDr)}</TableCell>
                    <TableCell className="text-right font-mono print:!py-0.5 print:!h-auto">{formatCurrency(totalCr)}</TableCell>
                    <TableCell className="text-right font-mono print:!py-0.5 print:!h-auto">{formatCurrency(totalEnd)}</TableCell>
                </TableRow>
                <TableRow className="h-4 border-none print:h-1"><TableCell colSpan={6}></TableCell></TableRow>
            </>
        );
    }

    return (
        <Card className="print:shadow-none print:border-none print:m-0">
            <CardHeader className="print:py-1 print:px-0">
                <CardTitle className="font-bold text-navy text-base print:text-sm">Liabilities Report (負債報告)</CardTitle>
                <CardDescription className="print:text-[10px] print:mt-0">
                    For the period of {dateRange?.from ? format(dateRange.from, 'PPP') : '...'} to {dateRange?.to ? format(dateRange.to, 'PPP') : '...'}
                </CardDescription>
            </CardHeader>
            <CardContent className="print:p-0">
                <Table className="print:text-[8px]">
                    <TableHeader>
                        <TableRow className="bg-gray-100 text-[12px] print:text-[8px] print:!py-0 print:!h-auto print:bg-gray-100">
                            <TableHead className="w-1/3 text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold print:text-black">Particulars</TableHead>
                            <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold print:text-black">Beginning Balance</TableHead>
                            <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold print:text-black">Dr</TableHead>
                            <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold print:text-black">Cr</TableHead>
                            <TableHead className="text-right text-[12px] print:text-[8px] print:!py-0.5 print:!h-auto font-bold print:text-black">Ending Balance</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        <LiabilitySection title="1. Accounts Payable (未払い金)" data={liabilityData.payable} />
                        <LiabilitySection title="2. Accrued Expenses (未払い費用)" data={liabilityData.accrued} />
                        <LiabilitySection title="3. Advance from Stockholders (株主立替金)" data={liabilityData.stockholders} />
                        <LiabilitySection title="4. Short term Loan (短期借入金)" data={liabilityData.shortTerm} />
                        <LiabilitySection title="5. Long term Loan (長期借入金)" data={liabilityData.longTerm} />
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
};

const TrialBalanceReport = ({ accounts, journalEntries, dateRange, displayType }: ReportProps) => {
    const trialBalanceData = useMemo(() => {
        if (!accounts || !dateRange?.from) return { rows: [], totalDebit: 0, totalCredit: 0 };

        const balances = new Map<string, number>();

        accounts.forEach(acc => {
            balances.set(acc.id, 0); // Start with 0 for the period
        });

        const periodEntries = journalEntries.filter(entry =>
            isTransactionInDateRange(entry.date, dateRange.from!, dateRange.to || dateRange.from!)
        );

        periodEntries.forEach(entry => {
            entry.splits.forEach(split => {
                if (balances.has(split.accountId)) {
                    const currentBalance = balances.get(split.accountId) || 0;
                    balances.set(split.accountId, currentBalance + split.debit - split.credit);
                }
            });
        });

        let totalDebit = 0;
        let totalCredit = 0;

        const rows = accounts
            .map(acc => {
                const balance = balances.get(acc.id) || 0; // Use computed balance from JEs

                let debit = 0;
                let credit = 0;

                // balance = total_debits - total_credits
                if (balance > 0) {
                    debit = balance;
                } else if (balance < 0) {
                    credit = -balance;
                }

                totalDebit += debit;
                totalCredit += credit;

                return { code: acc.code, name: acc.name, debit, credit };
            })
            .filter(row => row.debit !== 0 || row.credit !== 0)
            .sort((a, b) => a.code.localeCompare(b.code));

        return { rows, totalDebit, totalCredit };
    }, [accounts, journalEntries, dateRange]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Trial Balance</CardTitle>
                <CardDescription>As of {dateRange?.to ? format(dateRange.to, 'MMMM dd, yyyy') : '...'}</CardDescription>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Account Code</TableHead>
                            <TableHead>Account Name</TableHead>
                            <TableHead className="text-right">Debit</TableHead>
                            <TableHead className="text-right">Credit</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {trialBalanceData.rows.map(row => (
                            <TableRow key={row.code}>
                                <TableCell>{row.code}</TableCell>
                                <TableCell>{row.name}</TableCell>
                                <TableCell className="text-right font-mono">
                                    {row.debit > 0 ? `₱${row.debit.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '-'}
                                </TableCell>
                                <TableCell className="text-right font-mono">
                                    {row.credit > 0 ? `₱${row.credit.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '-'}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                    <TableFooter>
                        <TableRow>
                            <TableCell colSpan={2} className="font-bold text-base">Totals</TableCell>
                            <TableCell className="text-right font-bold text-base font-mono">
                                ₱{trialBalanceData.totalDebit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell className="text-right font-bold text-base font-mono">
                                ₱{trialBalanceData.totalCredit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </TableCell>
                        </TableRow>
                    </TableFooter>
                </Table>
            </CardContent>
        </Card>
    );
};

const ACCOUNT_TRANSLATIONS: Record<string, string> = {
    // Assets
    "Current Assets": "流動資産",
    "Cash and Cash Equivalents": "現金および現金同等物",
    "Accounts Receivable": "売掛金",
    "Accounts Receivable (Others)": "未収金 (その他)",
    "Cash in Bank": "銀行預金",
    "Cash in Bank (Global Bank)": "銀行預金 (Global Bank)",
    "Cash in Bank (MBTC)": "銀行預金 (MBTC)",
    "Cash on Hand": "手元現金",
    "Petty Cash": "小口現金",
    "Advances": "前渡金",
    "Advances to Employees": "従業員立替金",
    "Advances to Officers / Employers": "役員/雇用主への貸付",
    "Advances to Other": "その他立替金",
    "Advances to Suppliers": "前払金",
    "Inventories": "棚卸資産",
    "Finished Products": "製品",
    "Raw Materials": "原材料",
    "Work in Process": "仕掛品",
    "Prepaid Expenses": "前払費用",
    "Other Prepaid Expenses": "その他前払費用",
    "Prepaid Tax": "前払税金",
    "Deposits": "預り金",
    "Input Tax": "仮払消費税",
    "Creditable Input Tax": "控除対象仮払消費税",
    "Deferred Income Tax": "繰延税金資産",
    "Construction in Progress": "建設仮勘定",
    "Contract Receivable": "契約未収金",

    // Non-Current Assets
    "Non-Current Assets": "固定資産",
    "Property, Plant, and Equipment": "有形固定資産",
    "Building": "建物",
    "Accumulated Depreciation - Building": "減価償却累計額 - 建物",
    "Furniture and Fixture": "家具・備品",
    "Accumulated Depreciation - F & F": "減価償却累計額 - 家具・備品",
    "Machinery and Equipment": "機械装置",
    "Accumulated Depreciation - M & E": "減価償却累計額 - 機械装置",
    "Transportation Equipment": "車両運搬具",
    "Accumulated Depreciation - Transpo Equip.": "減価償却累計額 - 車両運搬具",
    "Land": "土地",
    "Other Fixed Assets": "その他固定資産",
    "Other Fixed Assets / Office Equipment": "その他固定資産 / 事務機器",
    "Accumulated Depreciation - Other Fixed Assets": "減価償却累計額 - その他固定資産",
    "Prior Period Adjustment": "前期損益修正",
    "Security Deposit": "敷金・保証金",
    "Investment": "投資",
    "Securities": "有価証券",
    "Other Current Assets": "その他流動資産",

    // Liabilities
    "Current Liabilities": "流動負債",
    "Accounts Payable": "買掛金",
    "Accrued Expenses": "未払費用",
    "Short-term Loans": "短期借入金",
    "Short Term Loan": "短期借入金",
    "Withholding Tax Payable": "源泉徴収税預り金",
    "Expanded Withholding Tax (10%)": "拡大源泉徴収税 (10%)",
    "Expanded Withholding Tax (15%)": "拡大源泉徴収税 (15%)",
    "Expanded Withholding Tax (2%)": "拡大源泉徴収税 (2%)",
    "Expanded Withholding Tax (5%)": "拡大源泉徴収税 (5%)",
    "Final Tax Payable": "確定申告未払税",
    "Withholding on Salaries Employees": "給与源泉税 (従業員)",
    "Withholding on Salaries Employers": "給与源泉税 (事業主)",
    "Output VAT Payable": "未払消費税",
    "SSS Payable": "SSS預り金",
    "SSS Premiums Payable": "SSS保険料預り金",
    "PhilHealth Payable": "PhilHealth預り金",
    "Pag-IBIG Payable": "Pag-IBIG預り金",
    "Pag-IBIG Loans Payable": "Pag-IBIGローン未払金",
    "Pag-IBIG Premiums Payable": "Pag-IBIG保険料未払金",
    "SSS Loans Payable": "SSSローン未払金",
    "Advances from Affiliates": "関係会社借入金",
    "Advances from Stockholders": "株主借入金",
    "Mr. Takesako": "竹迫氏",
    "Yamashita Kanagata": "山下金型",
    "Current Portion of Long Term Loan": "1年以内返済予定長期借入金",
    "Long Term Loan": "長期借入金",
    "Other Current Liabilities": "その他流動負債",

    // Capital
    "Owner's Capital": "資本金",
    "Paid up Capital": "払込資本金",
    "Retained Earnings": "利益剰余金",
    "Current Year Earnings": "当期純利益",

    // Totals
    "Total Assets": "資産合計",
    "Total Liabilities": "負債合計",
    "Total Capitals": "資本合計",
    "Total Liabilities & Capitals": "負債・資本合計",
    "Total Liabilities & Capital": "負債・資本合計",
};

const getLocalizedAccountName = (name: string) => {
    if (ACCOUNT_TRANSLATIONS[name]) {
        return `${name} (${ACCOUNT_TRANSLATIONS[name]})`;
    }
    // Handle partial matches for Accumulated Depreciation if not explicitly defined
    if (name.startsWith("Accumulated Depreciation - ")) {
        const suffix = name.replace("Accumulated Depreciation - ", "");
        // Try to translate the suffix if possible, otherwise just use standard
        return `${name} (減価償却累計額 - ${suffix})`;
    }
    return name;
};

const BalanceSheetReport = ({ accounts, journalEntries, dateRange, displayType }: ReportProps) => {
    const { assetRows, liabilityEquityRows, totalAssets, totalLiabilitiesAndEquity, difference } = useMemo(() => {
        const calculateBalances = (accountTypes: Account['type'][]) => {
            const relevantAccounts = (accounts || []).filter(acc => (accountTypes as string[]).includes(acc.type));
            const balances = new Map<string, number>();

            // Initialize to 0
            relevantAccounts.forEach(acc => {
                balances.set(acc.id, 0);
            });

            // Calculate balances from JEs up to dateRange.to
            const endDate = dateRange?.to ? endOfDay(dateRange.to) : new Date();
            
            (journalEntries || []).forEach(entry => {
                if (isTransactionBeforeDate(entry.date, endDate) || isTransactionInDateRange(entry.date, endDate, endDate)) {
                    entry.splits.forEach(split => {
                        if (balances.has(split.accountId)) {
                            const currentBalance = balances.get(split.accountId) || 0;
                            const acc = relevantAccounts.find(a => a.id === split.accountId);
                            if (acc) {
                                // For Asset: debit increases, credit decreases
                                // For Liability/Capital: credit increases, debit decreases
                                const isAsset = acc.type === 'Asset';
                                const change = isAsset ? (split.debit - split.credit) : (split.credit - split.debit);
                                balances.set(split.accountId, currentBalance + change);
                            }
                        }
                    });
                }
            });

            return balances;
        };

        const generateReportRows = (types: ('Asset' | 'Liability' | 'Capital')[]) => {
            const balances = calculateBalances(types);
            const rows: ReportRow[] = [];

            types.forEach(type => {
                const typeAccounts = accounts.filter(acc => acc.type === type);
                if (typeAccounts.length === 0) return;

                const pluralType = type === 'Liability' ? 'Liabilities' : `${type}s`;
                rows.push({ name: pluralType, level: 0, amount: null, isHeader: true });

                const rootAccounts = typeAccounts.filter(acc => !acc.parentId);

                const processAccount = (account: Account, level: number) => {
                    let totalBalance = balances.get(account.id) || 0;
                    const childRows: ReportRow[] = [];
                    
                    const children = accounts.filter(child => child.parentId === account.id)
                        .sort((a, b) => a.name.localeCompare(b.name));
                        
                    children.forEach(child => {
                        const { total, rows: cRows } = processAccount(child, level + 1);
                        totalBalance += total;
                        childRows.push(...cRows);
                    });

                    const currentRows: ReportRow[] = [];
                    if (displayType === 'detailed' || level === 1) {
                        currentRows.push({ name: account.name, level, amount: totalBalance });
                        if (displayType === 'detailed') {
                            currentRows.push(...childRows);
                        }
                    }

                    return { total: totalBalance, rows: currentRows };
                };

                let typeTotal = 0;
                rootAccounts
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .forEach(acc => {
                        const { total, rows: accRows } = processAccount(acc, 1);
                        typeTotal += total;
                        rows.push(...accRows);
                    });

                rows.push({ name: `Total ${pluralType}`, level: 1, amount: typeTotal, isTotal: true });
            });
            return rows;
        };

        const assetRows = generateReportRows(['Asset']);
        const liabilityEquityRows = generateReportRows(['Liability', 'Capital']);

        const totalAssets = assetRows.find(r => r.name === 'Total Assets')?.amount || 0;
        const totalLiabilities = liabilityEquityRows.find(r => r.name === 'Total Liabilities')?.amount || 0;
        const totalEquity = liabilityEquityRows.find(r => r.name === 'Total Capitals')?.amount || 0;
        const totalLiabilitiesAndEquity = totalLiabilities + totalEquity;

        const difference = totalAssets - totalLiabilitiesAndEquity;

        return { assetRows, liabilityEquityRows, totalAssets, totalLiabilitiesAndEquity, difference };
    }, [accounts, displayType, journalEntries, dateRange]);

    return (
        <Card className="balance-sheet-report">
            <CardHeader className="print:py-1 print:px-2">
                <div className="flex items-center justify-between">
                    <CardTitle className="font-bold text-navy print:text-xs text-base">Balance Sheet (貸借対照表)</CardTitle>
                </div>
                <CardDescription className="print:text-[8pt]">
                    For the period of {dateRange?.from ? format(dateRange.from, 'PPP') : '...'} to {dateRange?.to ? format(dateRange.to, 'PPP') : '...'}
                </CardDescription>
            </CardHeader>
            <CardContent className="print:py-1 print:px-2">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 print:grid-cols-2 print:gap-2">
                    <div>
                        <div className="grid grid-cols-3 font-bold mb-4 border-b pb-2 text-navy print:mb-1 print:pb-0.5 print:text-[9pt]" style={{ fontSize: '16px' }}>
                            <h3 className="col-span-2 print:text-[9pt]">Assets (資産)</h3>
                            <span className="text-right print:text-[9pt]">Total</span>
                        </div>
                        {assetRows.map((row, index) => (
                            <div key={`asset-${index}`} className={`grid grid-cols-3 py-1.5 print:py-0.5 border-b border-gray-200 print:border-gray-300 ${row.isHeader ? 'font-bold text-primary print:text-[8pt]' : 'print:text-[7pt]'} ${row.isTotal ? 'font-semibold border-t-2 border-b-2 mt-2 pt-2 print:mt-0.5 print:pt-0.5 print:border-t-2' : ''}`} style={{ fontSize: '12px', lineHeight: '16px' }}>
                                <span style={{ paddingLeft: `${row.level * 1}rem` }} className="col-span-2 print:text-[7pt] print:leading-tight">{getLocalizedAccountName(row.name)}</span>
                                <span className="text-right font-mono print:text-[7pt] print:leading-tight">
                                    {row.amount !== null ? formatCurrency(row.amount) : ''}
                                </span>
                            </div>
                        ))}
                    </div>

                    <div>
                        <div className="grid grid-cols-3 font-bold mb-4 border-b pb-2 text-navy print:mb-1 print:pb-0.5 print:text-[9pt]" style={{ fontSize: '16px' }}>
                            <h3 className="col-span-2 print:text-[9pt]">Liabilities & Capital (負債・資本)</h3>
                            <span className="text-right print:text-[9pt]">Total</span>
                        </div>
                        {liabilityEquityRows.map((row, index) => (
                            <div key={`le-${index}`} className={`grid grid-cols-3 py-1.5 print:py-0.5 border-b border-gray-200 print:border-gray-300 ${row.isHeader ? 'font-bold text-primary print:text-[8pt]' : 'print:text-[7pt]'} ${row.isTotal ? 'font-semibold border-t-2 border-b-2 mt-2 pt-2 print:mt-0.5 print:pt-0.5 print:border-t-2' : ''}`} style={{ fontSize: '12px', lineHeight: '16px' }}>
                                <span style={{ paddingLeft: `${row.level * 1}rem` }} className="col-span-2 print:text-[7pt] print:leading-tight">{getLocalizedAccountName(row.name)}</span>
                                <span className="text-right font-mono print:text-[7pt] print:leading-tight">
                                    {row.amount !== null ? formatCurrency(row.amount) : ''}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-8 print:gap-2 mt-8 print:mt-2 pt-4 print:pt-1 border-t-2 font-bold text-base print:text-[8pt]">
                    <div className="flex justify-between">
                        <span>{getLocalizedAccountName("Total Assets")}</span>
                        <span className="font-mono">₱{totalAssets.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between">
                        <span>{getLocalizedAccountName("Total Liabilities & Capital")}</span>
                        <span className="font-mono">₱{totalLiabilitiesAndEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                    </div>
                </div>
                {difference.toFixed(2) !== '0.00' && (
                    <div className="mt-4 p-2 bg-red-50 text-red-700 border border-red-200 rounded-md text-center text-sm">
                        Difference: ₱{difference.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                )}
            </CardContent>
        </Card>
    );
};

const CashFlowStatementReport = ({ dateRange }: ReportProps) => {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="font-bold text-navy" style={{ fontSize: '16px' }}>Cash Flow Statement (キャッシュフロー計算書)</CardTitle>
                <CardDescription>For the period of {dateRange?.from ? format(dateRange.from, 'PPP') : '...'} to {dateRange?.to ? format(dateRange.to, 'PPP') : '...'}
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader><TableRow><TableHead>Particulars</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                    <TableBody>
                        <TableRow className="font-bold"><TableCell>Cash Flow from Operating Activities</TableCell><TableCell></TableCell></TableRow>
                        <TableRow><TableCell className="pl-8">Net Income</TableCell><TableCell className="text-right">₱0.00</TableCell></TableRow>
                        <TableRow className="font-bold"><TableCell>Cash Flow from Investing Activities</TableCell><TableCell></TableCell></TableRow>
                        <TableRow><TableCell className="pl-8">Purchase of Equipment</TableCell><TableCell className="text-right text-destructive">(₱0.00)</TableCell></TableRow>
                        <TableRow className="font-bold"><TableCell>Cash Flow from Financing Activities</TableCell><TableCell></TableCell></TableRow>
                        <TableRow><TableCell className="pl-8">Loan Proceeds</TableCell><TableCell className="text-right">₱0.00</TableCell></TableRow>
                    </TableBody>
                    <TableFooter>
                        <TableRow className="font-bold text-base"><TableCell>Net Change in Cash</TableCell><TableCell className="text-right">₱0.00</TableCell></TableRow>
                    </TableFooter>
                </Table>
                <p className="text-center text-sm text-muted-foreground mt-4">Note: This is a placeholder report. Full cash flow calculation is under development.</p>
            </CardContent>
        </Card>
    );
};


const StatementOfChangesInEquityReport = ({ accounts, journalEntries, dateRange, displayType }: ReportProps) => {
    const { beginningEquity, netIncome, endingEquity } = useMemo(() => {
        const equityAccounts = accounts.filter(acc => acc.type === 'Capital');

        const endingBalance = equityAccounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);

        const { netIncomePeriod: netIncomeForPeriod } = calculateIncomeStatementData(accounts, journalEntries, dateRange, displayType);

        return {
            beginningEquity: endingBalance - netIncomeForPeriod,
            netIncome: netIncomeForPeriod,
            endingEquity: endingBalance
        };
    }, [accounts, journalEntries, dateRange, displayType]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Statement of Changes in Equity</CardTitle>
                <CardDescription>For the period of {dateRange?.from ? format(dateRange.from, 'PPP') : '...'} to {dateRange?.to ? format(dateRange.to, 'PPP') : '...'}
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableBody>
                        <TableRow>
                            <TableCell>Beginning Equity</TableCell>
                            <TableCell className="text-right font-mono">₱{beginningEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                        </TableRow>
                        <TableRow>
                            <TableCell>Net Income for the Period</TableCell>
                            <TableCell className="text-right font-mono">₱{netIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                        </TableRow>
                        <TableRow>
                            <TableCell>Owner's Drawings</TableCell>
                            <TableCell className="text-right font-mono">(₱0.00)</TableCell>
                        </TableRow>
                        <TableRow className="font-bold border-t-2">
                            <TableCell>Ending Equity</TableCell>
                            <TableCell className="text-right font-mono">₱{endingEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
}

const BreakdownReport = ({ reportType, accounts, dateRange, displayType }: ReportProps) => {
    const { title, rows, total } = useMemo(() => {
        let title = "Breakdown Report";
        let accountTypes: Account['type'][] = [];

        switch (reportType) {
            case 'cost-of-sales': title = 'Breakdown of Cost of Sales'; accountTypes = ['Cost of Sales']; break;
            case 'general-admin-expenses': title = 'Breakdown of General & Admin Expenses'; accountTypes = ['General & Admin Expenses']; break;
            case 'assets-breakdown': title = 'Breakdown of Assets'; accountTypes = ['Asset']; break;
            case 'liability-breakdown': title = 'Breakdown of Liability'; accountTypes = ['Liability']; break;
            case 'other-income-breakdown': title = 'Breakdown of Other Income'; accountTypes = ['Revenue']; break;
        }

        const relevantAccounts = accounts.filter(acc => accountTypes.includes(acc.type));
        const balances = new Map<string, number>();

        relevantAccounts.forEach(acc => balances.set(acc.id, acc.balance || 0));

        const reportRows: ReportRow[] = [];
        const rootAccounts = relevantAccounts.filter(acc => !acc.parentId);

        const processAccount = (account: Account, level: number) => {
            let totalBalance = balances.get(account.id) || 0;
            const childRows: ReportRow[] = [];
            
            const children = accounts.filter(child => child.parentId === account.id);
            children.forEach(child => {
                const { total, rows: cRows } = processAccount(child, level + 1);
                totalBalance += total;
                childRows.push(...cRows);
            });

            const currentRows: ReportRow[] = [];
            if (totalBalance !== 0) {
                if (displayType === 'detailed' || (displayType === 'summary' && level === 1)) {
                    currentRows.push({ name: account.name, level, amount: totalBalance });
                    if (displayType === 'detailed') {
                        currentRows.push(...childRows);
                    }
                }
            }

            return { total: totalBalance, rows: currentRows };
        };

        let totalAmount = 0;
        rootAccounts.forEach(acc => {
            const { total, rows: accRows } = processAccount(acc, 1);
            totalAmount += total;
            reportRows.push(...accRows);
        });

        return { title, rows: reportRows, total: totalAmount };

    }, [reportType, accounts, displayType]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>{title}</CardTitle>
                <CardDescription>As of {dateRange?.to ? format(dateRange.to, 'MMMM dd, yyyy') : '...'}</CardDescription>
            </CardHeader>
            <CardContent>
                {rows.map((row, index) => (
                    <div key={index} className="flex justify-between py-1.5">
                        <span style={{ paddingLeft: `${row.level}rem` }}>{row.name}</span>
                        <span>₱{row.amount?.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                    </div>
                ))}
                <div className="flex justify-between font-bold text-lg border-t-2 mt-4 pt-2">
                    <span>Total</span>
                    <span>₱{total.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                </div>
            </CardContent>
        </Card>
    );
};

const OverviewReport = ({ accounts, journalEntries, dateRange }: ReportProps) => {
    const data = useMemo(() => {
        return calculateOverviewData(accounts, journalEntries, dateRange);
    }, [accounts, journalEntries, dateRange]);

    if (!data) {
        return (
            <Card>
                <CardHeader>
                    <CardTitle>Financial Overview</CardTitle>
                    <CardDescription>
                        A high-level overview of financial performance for the selected period compared to year-to-date totals.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <p className="text-center text-muted-foreground p-8">Select a valid date range to view the overview.</p>
                </CardContent>
            </Card>
        )
    }

    const netIncomeMonth = data.month.income.sales + data.month.expenses.cogs + data.month.expenses.ga;
    const netIncomeYtd = data.ytd.income.sales + data.ytd.expenses.cogs + data.ytd.expenses.ga;

    const formatKpiCurrency = (val: number) => {
        const formatted = Math.abs(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return val < 0 ? `-₱${formatted}` : `₱${formatted}`;
    };

    const kpis = [
        { title: 'Total Sales (YTD)', value: formatKpiCurrency(data.ytd.income.sales), icon: TrendingUp, iconColor: 'text-blue-600', valueColor: 'text-foreground' },
        { title: 'Gross Profit (YTD)', value: formatKpiCurrency(data.ytd.income.sales + data.ytd.expenses.cogs), icon: DollarSign, iconColor: 'text-emerald-600', valueColor: 'text-foreground' },
        { title: 'Net Income (This Month)', value: formatKpiCurrency(netIncomeMonth), icon: DollarSign, iconColor: netIncomeMonth < 0 ? 'text-destructive' : 'text-emerald-600', valueColor: netIncomeMonth < 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400' },
        { title: 'Net Income (YTD)', value: formatKpiCurrency(netIncomeYtd), icon: TrendingUp, iconColor: netIncomeYtd < 0 ? 'text-destructive' : 'text-emerald-600', valueColor: netIncomeYtd < 0 ? 'text-destructive' : 'text-foreground' },
    ];

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <CardTitle>Financial Overview</CardTitle>
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Live
                    </span>
                </div>
                <CardDescription>
                    A high-level overview of financial performance for the selected period compared to year-to-date totals.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {kpis.map(kpi => (
                        <div key={kpi.title} className="flex items-center gap-3.5 rounded-xl border border-border/60 bg-muted/35 p-4 transition-colors hover:bg-muted/50">
                            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border/60 bg-background shadow-xs">
                                <kpi.icon className={cn("h-5 w-5", kpi.iconColor)} />
                            </div>
                            <div className="min-w-0">
                                <p className="truncate text-xs font-medium text-muted-foreground">{kpi.title}</p>
                                <p className={cn("mt-0.5 truncate font-mono text-xl font-bold tabular-nums", kpi.valueColor)}>{kpi.value}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
};

const MOCK_RATES = { JPY: 0.39, USD: 58.50, THB: 1.60 };
const MOCK_CUSTOMER_CURRENCY: { [key: string]: 'JPY' | 'USD' | 'THB' | 'PHP' } = {
    'Global Tech Inc.': 'JPY',
    'Sunrise Manufacturing': 'USD',
    'Pacific Trading Co.': 'THB',
};

const SalesReport = ({ salesOrders, dateRange }: ReportProps) => {

    const { summary, byCustomer, grandTotalMonth, grandTotalYtd } = useMemo(() => {
        const getSalesData = (orders: SalesOrder[]) => {
            let exportSales: { [key in 'JPY' | 'USD' | 'THB']: { original: number, php: number } } = { JPY: { original: 0, php: 0 }, USD: { original: 0, php: 0 }, THB: { original: 0, php: 0 } };
            let localSales = 0;
            let customerSales: { [key: string]: { [key in 'JPY' | 'USD' | 'THB' | 'PHP']: number } } = {};

            orders.forEach(order => {
                const currency = MOCK_CUSTOMER_CURRENCY[order.customerName] || 'PHP';
                if (currency !== 'PHP') {
                    const rate = MOCK_RATES[currency] || 1;
                    exportSales[currency].original += order.totalAmount;
                    exportSales[currency].php += order.totalAmount * rate;
                } else {
                    localSales += order.totalAmount;
                }

                if (!customerSales[order.customerName]) {
                    customerSales[order.customerName] = { JPY: 0, USD: 0, THB: 0, PHP: 0 };
                }
                customerSales[order.customerName][currency] += order.totalAmount;
            });
            const totalExportPhp = Object.values(exportSales).reduce((sum, val) => sum + val.php, 0);
            const grandTotal = totalExportPhp + localSales;
            return { exportSales, localSales, customerSales, grandTotal };
        };

        const monthOrders = (salesOrders || []).filter(o => dateRange?.from && isWithinInterval(parseISO(o.orderDate), { start: dateRange.from, end: dateRange.to || dateRange.from }));
        const ytdOrders = (salesOrders || []).filter(o => dateRange?.to && isWithinInterval(parseISO(o.orderDate), { start: startOfYear(dateRange.to), end: dateRange.to }));

        const monthData = getSalesData(monthOrders);
        const ytdData = getSalesData(ytdOrders);

        return { summary: { month: monthData, ytd: ytdData }, byCustomer: { month: monthData.customerSales, ytd: ytdData.customerSales }, grandTotalMonth: monthData.grandTotal, grandTotalYtd: ytdData.grandTotal };
    }, [salesOrders, dateRange]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Sales Report (販売報告)</CardTitle>
                <CardDescription>
                    For the period of {dateRange?.from ? format(dateRange.from, 'PPP') : '...'} to {dateRange?.to ? format(dateRange.to, 'PPP') : '...'}
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div>
                    <h3 className="text-lg font-semibold mb-2">Summary (合計)</h3>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Accounts</TableHead>
                                <TableHead className="text-right">Sales (JPY)</TableHead>
                                <TableHead className="text-right">Rates</TableHead>
                                <TableHead className="text-right">Converted (PHP)</TableHead>
                                <TableHead className="text-right">This Month (PHP)</TableHead>
                                <TableHead className="text-right">Year-to-Date</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            <TableRow><TableCell className="font-semibold" colSpan={6}>Export Sales</TableCell></TableRow>
                            {Object.entries(summary.ytd.exportSales).filter(([currency]) => currency === 'JPY').map(([currency, total]) => (
                                <TableRow key={currency}>
                                    <TableCell className="pl-8">{`Export Sales (${currency})`}</TableCell>
                                    <TableCell className="text-right">{total.original.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                    <TableCell className="text-right">{MOCK_RATES[currency as keyof typeof MOCK_RATES]}</TableCell>
                                    <TableCell className="text-right">{total.php.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                    <TableCell className="text-right">{summary.month.exportSales[currency as keyof typeof summary.month.exportSales]?.php.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                    <TableCell className="text-right">{total.php.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                </TableRow>
                            ))}
                            <TableRow><TableCell className="font-semibold" colSpan={6}>Local Sales</TableCell></TableRow>
                            <TableRow>
                                <TableCell className="pl-8">Local Sales (PHP)</TableCell>
                                <TableCell className="text-right">-</TableCell>
                                <TableCell className="text-right">-</TableCell>
                                <TableCell className="text-right">{summary.ytd.localSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                <TableCell className="text-right">{summary.month.localSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                <TableCell className="text-right">{summary.ytd.localSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                            </TableRow>
                        </TableBody>
                        <TableFooter>
                            <TableRow className="font-bold text-base">
                                <TableCell colSpan={4}>Grand Total</TableCell>
                                <TableCell className="text-right">₱{grandTotalMonth.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                <TableCell className="text-right">₱{grandTotalYtd.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </div>
                <div>
                    <h3 className="text-lg font-semibold mb-2">By Customer (客先別)</h3>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Customer</TableHead>
                                <TableHead className="text-right">Sales (JPY)</TableHead>
                                <TableHead className="text-right">Rates</TableHead>
                                <TableHead className="text-right">Converted (PHP)</TableHead>
                                <TableHead className="text-right">Total</TableHead>
                                <TableHead className="text-right">Year-to-Date</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {Object.entries(byCustomer.ytd).map(([customerName, sales]) => {
                                const currency = MOCK_CUSTOMER_CURRENCY[customerName] || 'PHP';
                                if (currency !== 'JPY') return null;

                                const rate = MOCK_RATES[currency as keyof typeof MOCK_RATES] || 1;
                                const monthTotal = byCustomer.month[customerName]?.[currency] || 0;
                                const ytdTotal = sales[currency];
                                return (
                                    <TableRow key={customerName}>
                                        <TableCell>{customerName}</TableCell>
                                        <TableCell className="text-right">{ytdTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell className="text-right">{(currency as any) !== 'PHP' ? rate : '-'}</TableCell>
                                        <TableCell className="text-right">{(ytdTotal * rate).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell className="text-right">{(monthTotal * rate).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        <TableCell className="text-right">{(ytdTotal * rate).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
        </Card>
    );
};

const SalesAndBalanceReport = ({ salesOrders }: ReportProps) => {
    const [yearFilter, setYearFilter] = useState<string>(new Date().getFullYear().toString());

    const { tableData, chartData } = useMemo(() => {
        if (!salesOrders) return { tableData: [], chartData: [] };

        const year = parseInt(yearFilter, 10);
        const monthlySales: { [month: number]: number } = {};

        salesOrders.forEach(order => {
            const orderDate = parseISO(order.orderDate);
            if (getYear(orderDate) === year) {
                const month = getMonth(orderDate);
                monthlySales[month] = (monthlySales[month] || 0) + order.totalAmount;
            }
        });

        let balance = 0;
        const historicalData = Array.from({ length: 12 }, (_, month) => {
            const sales = monthlySales[month] || 0;
            balance += sales;
            return { month: format(new Date(year, month), 'MMM'), sales, balance, forecast: null };
        });

        // Forecasting Logic (Simple Moving Average of last 6 months)
        const lastSixMonthsSales = historicalData
            .map(d => d.sales)
            .slice(-6)
            .filter(s => s > 0);

        const forecastValue = lastSixMonthsSales.length > 0
            ? lastSixMonthsSales.reduce((a, b) => a + b, 0) / lastSixMonthsSales.length
            : 0;

        const forecastData = [];
        let forecastBalance = balance;
        if (forecastValue > 0) {
            for (let i = 1; i <= 3; i++) {
                const forecastMonthDate = addMonths(new Date(year, 11), i);
                forecastBalance += forecastValue;
                forecastData.push({
                    month: format(forecastMonthDate, 'MMM'),
                    sales: null,
                    balance: forecastBalance,
                    forecast: forecastValue
                });
            }
        }

        const combinedTableData = [...historicalData, ...forecastData];
        const combinedChartData = combinedTableData.map(d => ({ ...d, sales: d.sales ?? d.forecast }));

        return { tableData: combinedTableData, chartData: combinedChartData };
    }, [salesOrders, yearFilter]);

    const availableYears = useMemo(() => {
        const currentYear = new Date().getFullYear();
        return Array.from({ length: 5 }, (_, i) => (currentYear - i).toString());
    }, []);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Sales and Balance Report</CardTitle>
                <CardDescription>
                    Monthly sales, cumulative balance, and a 3-month forecast.
                </CardDescription>
                <div className="flex items-center gap-2 pt-2">
                    <Label>Year:</Label>
                    <Select value={yearFilter} onValueChange={setYearFilter}>
                        <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
                        <SelectContent>{availableYears.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
                    </Select>
                </div>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <ChartContainer config={{}} className="h-[300px] w-full">
                        <ComposedChart data={chartData}>
                            <CartesianGrid vertical={false} />
                            <XAxis dataKey="month" />
                            <YAxis yAxisId="left" orientation="left" stroke="#8884d8" />
                            <YAxis yAxisId="right" orientation="right" stroke="#82ca9d" />
                            <Tooltip content={<ChartTooltipContent formatter={(value) => `₱${Number(value).toLocaleString()}`} />} />
                            <Legend />
                            <Bar yAxisId="left" dataKey="sales" fill="#8884d8" name="Sales/Forecast" />
                            <Line yAxisId="right" type="monotone" dataKey="balance" stroke="#82ca9d" name="Balance" />
                        </ComposedChart>
                    </ChartContainer>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Month / Year</TableHead>
                                <TableHead className="text-right">Sales</TableHead>
                                <TableHead className="text-right">Balance</TableHead>
                                <TableHead className="text-right">Forecast</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {tableData.map((row, index) => (
                                <TableRow key={index} className={cn(row.forecast !== null && "text-muted-foreground italic")}>
                                    <TableCell>{row.month} {yearFilter}</TableCell>
                                    <TableCell className="text-right">{row.sales !== null ? formatCurrency(row.sales) : '—'}</TableCell>
                                    <TableCell className="text-right">{formatCurrency(row.balance)}</TableCell>
                                    <TableCell className="text-right">{row.forecast !== null ? formatCurrency(row.forecast) : '—'}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
        </Card>
    );
};

const MOCK_MONTHLY_TREND = [
    { name: 'Jan', totalCost: 850000 }, { name: 'Feb', totalCost: 875000 }, { name: 'Mar', totalCost: 910000 },
    { name: 'Apr', totalCost: 890000 }, { name: 'May', totalCost: 930000 }, { name: 'Jun', totalCost: 951000 },
];
const CostOfSalesReport = ({ accounts, journalEntries, dateRange, displayType, loadingAccounts, loadingJournal }: ReportProps) => {
    const [year, setYear] = useState(dateRange?.from ? new Date(dateRange.from).getFullYear().toString() : new Date().getFullYear().toString());
    const [month, setMonth] = useState(dateRange?.from ? new Date(dateRange.from).getMonth().toString() : new Date().getMonth().toString());
    const [department, setDepartment] = useState('all');

    const { reportData, allCostOfSalesAccounts } = useMemo(() => {
        if (loadingAccounts || loadingJournal) return { reportData: null, allCostOfSalesAccounts: [] };

        const currentMonthDate = new Date(parseInt(year), parseInt(month));
        const periodStart = startOfMonth(currentMonthDate);
        const periodEnd = endOfMonth(currentMonthDate);

        const lastMonthDate = subMonths(currentMonthDate, 1);
        const lastMonthStart = startOfMonth(lastMonthDate);
        const lastMonthEnd = endOfMonth(lastMonthDate);

        const yearStart = startOfYear(currentMonthDate);

        const allCostOfSalesAccounts = (accounts || []).filter(acc => acc.type === 'Cost of Sales' || acc.type === 'General & Admin Expenses');

        const calculatePeriodBalances = (start: Date, end: Date) => {
            const balances = new Map<string, { change: number, endBalance: number }>();
            allCostOfSalesAccounts.forEach(acc => {
                let change = 0;
                (journalEntries || []).filter(j => isWithinInterval(parseISO(j.date), { start, end })).forEach(j => {
                    j.splits.forEach(s => {
                        if (s.accountId === acc.id) {
                            change += (s.debit || 0) - (s.credit || 0);
                        }
                    })
                });
                balances.set(acc.id, { change, endBalance: 0 }); // endBalance not needed for this report
            });
            return balances;
        };

        return {
            reportData: {
                periodData: calculatePeriodBalances(periodStart, periodEnd),
                lastMonthData: calculatePeriodBalances(lastMonthStart, lastMonthEnd),
                ytdData: calculatePeriodBalances(yearStart, periodEnd),
            },
            allCostOfSalesAccounts,
        }
    }, [year, month, accounts, journalEntries, loadingAccounts, loadingJournal]);

    const getAccountValue = useCallback((data: Map<string, { change: number }> | undefined, accountName: string) => {
        if (!data) return 0;
        const account = allCostOfSalesAccounts.find(a => a.name === accountName);
        return account ? (data.get(account.id)?.change || 0) : 0;
    }, [allCostOfSalesAccounts]);


    const salaryAccounts = useMemo(() => {
        const SALARY_CODES = ['8101', '8102'];
        return allCostOfSalesAccounts.filter(acc => SALARY_CODES.includes(acc.code));
    }, [allCostOfSalesAccounts]);


    const otherExpenseAccounts = useMemo(() => {
        if (!accounts) return [];
        const otherExpensesParent = accounts.find(acc => acc.code === '7400');
        if (!otherExpensesParent) return [];

        if (displayType === 'summary') {
            return accounts.filter(acc => acc.parentId === otherExpensesParent.id);
        }

        const descendants: Account[] = [];
        const findChildren = (parentId: string) => {
            const children = accounts.filter(acc => acc.parentId === parentId);
            children.forEach(child => {
                descendants.push(child);
                findChildren(child.id);
            });
        };
        findChildren(otherExpensesParent.id);

        const uniqueDescendants = Array.from(new Map(descendants.map(item => [item['name'], item])).values());

        return uniqueDescendants.sort((a, b) => a.name.localeCompare(b.name));
    }, [accounts, displayType]);


    const computedData = useMemo(() => {
        // Defaults if data missing
        const defaults = {
            rmUsed: 0, psUsed: 0, swTotal: 0, oeTotal: 0, summaryTotal: 0,
            rmBeginning: 0, rmEnding: 0, rmPurchase: 0, psBeginning: 0, psEnding: 0, psPurchase: 0,
            ytd: { rmUsed: 0, psUsed: 0, swTotal: 0, oeTotal: 0, summaryTotal: 0, rmBeginning: 0, rmPurchase: 0, psBeginning: 0, psPurchase: 0 },
            lastMonth: { rm: 0, ps: 0, sw: 0, oe: 0, total: 0 },
            diff: { rm: { amount: 0, percent: 0 }, ps: { amount: 0, percent: 0 }, sw: { amount: 0, percent: 0 }, oe: { amount: 0, percent: 0 }, total: { amount: 0, percent: 0 } }
        };

        if (!reportData) return defaults;

        // Helper to get total change for a group of accounts (by code or name)
        const getGroupTotal = (data: Map<string, { change: number }> | undefined, filterFn: (acc: Account) => boolean) => {
            if (!data) return 0;
            const accounts = allCostOfSalesAccounts.filter(filterFn);
            return accounts.reduce((sum, acc) => sum + (data.get(acc.id)?.change || 0), 0);
        };

        // RM: Raw Materials (7100 and children)
        const rmFilter = (acc: Account) => acc.code.startsWith('71');
        const rmUsed = getGroupTotal(reportData?.periodData, rmFilter);
        const ytd_rmUsed = getGroupTotal(reportData?.ytdData, rmFilter);
        const last_rm = getGroupTotal(reportData?.lastMonthData, rmFilter);

        // PS: Production Supplies (73xx or name match)
        const psFilter = (acc: Account) => acc.code.startsWith('73') || acc.name.includes('Production Supplies');
        const psUsed = getGroupTotal(reportData?.periodData, psFilter);
        const ytd_psUsed = getGroupTotal(reportData?.ytdData, psFilter);
        const last_ps = getGroupTotal(reportData?.lastMonthData, psFilter);

        // Inventory Asset Helpers (for Beginning/Ending/Purchase derivation)
        // Try to find Asset accounts for Raw Materials (11xx)
        // If not found, default to 0 for balances, and Purchase = Used (Cash basis assumption for report)
        const getAssetBalance = (accNamePart: string) => {
            const asset = accounts?.find(a => (a.code.startsWith('11') || a.code.startsWith('1')) && a.name.includes(accNamePart));
            return asset ? (asset.balance || 0) : 0; // Note: accounts array has current balance. For historical, we'd need more complex logic.
            // Simplification: Use current balance as Ending. Beginning = Ending - Change. 
            // But reportData provides Change. 
        };

        // We don't have historical "Balance" snapshots in reportData, only "Change".
        // Use current account balance as "Ending" for Period End.
        // Beginning = Ending - Period Change.

        // RM Assets
        const rmAssetAccounts = accounts?.filter(a => (a.code.startsWith('11') || a.code.startsWith('1')) && a.name.includes('Raw Materials')) || [];
        const rmAssetEnding = rmAssetAccounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);
        // Calculate change in RM Assets during period (Asset Increase = Purchase - Usage. But we have usage separately).
        // Actually, let's use the usage equation: Purchase = Usage + (Ending - Beginning).
        // Beginning = Ending - (Total Asset Change in Period).
        // We need Asset Change from reportData.
        const rmAssetChange = rmAssetAccounts.reduce((sum, acc) => sum + (reportData.periodData.get(acc.id)?.change || 0), 0);
        const rmAssetBeginning = rmAssetEnding - rmAssetChange;
        const rmPurchase = rmUsed + (rmAssetEnding - rmAssetBeginning); // Purchase = Used + Change in Inventory

        // PS Assets
        const psAssetAccounts = accounts?.filter(a => (a.code.startsWith('11') || a.code.startsWith('1')) && a.name.includes('Production Supplies')) || [];
        // If no PS Asset found, assume 0 inventory logic (Direct Expense)
        const psAssetEnding = psAssetAccounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);
        const psAssetChange = psAssetAccounts.reduce((sum, acc) => sum + (reportData.periodData.get(acc.id)?.change || 0), 0);
        const psAssetBeginning = psAssetEnding - psAssetChange;
        const psPurchase = psUsed + (psAssetEnding - psAssetBeginning);


        // YTD Logic
        const rmAssetChangeYTD = rmAssetAccounts.reduce((sum, acc) => sum + (reportData.ytdData.get(acc.id)?.change || 0), 0);
        const rmAssetBeginningYTD = rmAssetEnding - rmAssetChangeYTD; // Beginning of Year
        const rmPurchaseYTD = ytd_rmUsed + (rmAssetEnding - rmAssetBeginningYTD);

        const psAssetChangeYTD = psAssetAccounts.reduce((sum, acc) => sum + (reportData.ytdData.get(acc.id)?.change || 0), 0);
        const psAssetBeginningYTD = psAssetEnding - psAssetChangeYTD;
        const psPurchaseYTD = ytd_psUsed + (psAssetEnding - psAssetBeginningYTD);


        // SW: Salaries & Wages
        const swTotal = salaryAccounts.reduce((sum, acc) => sum + getAccountValue(reportData?.periodData, acc.name), 0);
        const ytd_swTotal = salaryAccounts.reduce((sum, acc) => sum + getAccountValue(reportData?.ytdData, acc.name), 0);
        const last_sw = salaryAccounts.reduce((sum, acc) => sum + getAccountValue(reportData?.lastMonthData, acc.name), 0);

        // OE: Other Expenses
        const oeTotal = otherExpenseAccounts.reduce((sum, acc) => sum + getAccountValue(reportData?.periodData, acc.name), 0);
        const ytd_oeTotal = otherExpenseAccounts.reduce((sum, acc) => sum + getAccountValue(reportData?.ytdData, acc.name), 0);
        const last_oe = otherExpenseAccounts.reduce((sum, acc) => sum + getAccountValue(reportData?.lastMonthData, acc.name), 0);

        const summaryTotal = rmUsed + psUsed + swTotal + oeTotal;
        const ytd_summaryTotal = ytd_rmUsed + ytd_psUsed + ytd_swTotal + ytd_oeTotal;
        const last_total = last_rm + last_ps + last_sw + last_oe;

        const diffRm = rmUsed - last_rm;
        const diffPs = psUsed - last_ps;
        const diffSw = swTotal - last_sw;
        const diffOe = oeTotal - last_oe;
        const diffTotal = summaryTotal - last_total;

        return {
            rmUsed, psUsed, swTotal, oeTotal, summaryTotal,
            rmBeginning: rmAssetBeginning, rmEnding: rmAssetEnding, rmPurchase,
            psBeginning: psAssetBeginning, psEnding: psAssetEnding, psPurchase,
            ytd: {
                rmUsed: ytd_rmUsed, psUsed: ytd_psUsed, swTotal: ytd_swTotal, oeTotal: ytd_oeTotal, summaryTotal: ytd_summaryTotal,
                rmBeginning: rmAssetBeginningYTD, rmPurchase: rmPurchaseYTD, psBeginning: psAssetBeginningYTD, psPurchase: psPurchaseYTD
            },
            lastMonth: { rm: last_rm, ps: last_ps, sw: last_sw, oe: last_oe, total: last_total },
            diff: {
                rm: { amount: diffRm, percent: last_rm !== 0 ? (diffRm / last_rm) * 100 : 0 },
                ps: { amount: diffPs, percent: last_ps !== 0 ? (diffPs / last_ps) * 100 : 0 },
                sw: { amount: diffSw, percent: last_sw !== 0 ? (diffSw / last_sw) * 100 : 0 },
                oe: { amount: diffOe, percent: last_oe !== 0 ? (diffOe / last_oe) * 100 : 0 },
                total: { amount: diffTotal, percent: last_total !== 0 ? (diffTotal / last_total) * 100 : 0 },
            }
        };
    }, [reportData, salaryAccounts, otherExpenseAccounts, getAccountValue, allCostOfSalesAccounts, accounts]);

    const pieChartData = [
        { name: 'Raw Materials & Supplies', value: computedData.rmUsed + computedData.psUsed, fill: 'hsl(var(--chart-1))' },
        { name: 'Salaries & Wages', value: computedData.swTotal, fill: 'hsl(var(--chart-2))' },
        { name: 'Other Expenses', value: computedData.oeTotal, fill: 'hsl(var(--chart-3))' },
    ];

    if (loadingAccounts || loadingJournal) {
        return <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin" /></div>;
    }

    return (
        <div className="space-y-6">
            <div className="mb-6 print:mb-1 text-left">
                <h2 className="font-bold text-navy text-base print:text-sm">Cost of Sales Report (原価計算書)</h2>
                <p className="text-sm text-muted-foreground print:text-[10px]">
                    For the period of {dateRange?.from ? format(dateRange.from, 'PPP') : '...'} to {dateRange?.to ? format(dateRange.to, 'PPP') : '...'}
                </p>
            </div>
            <div className="print:p-0">
                <ReportSection title="" className="print:text-[9px] print:my-0">
                    <Table className="print:text-[9px] print:leading-none">
                        <TableHeader>
                            <TableRow className="print:h-auto">
                                <TableHead colSpan={5} className="text-base font-bold p-3 print:text-[9px] print:p-0 print:h-auto print:leading-none">
                                    Raw Materials & Production Supplies (原材料 & 消耗品)
                                </TableHead>
                            </TableRow>
                            <TableRow className="print:h-auto">
                                <TableHead className="py-2 print:py-0 print:h-auto print:leading-none"></TableHead>
                                <TableHead colSpan={2} className="text-center border-l font-semibold py-2 print:py-0 print:h-auto print:leading-none">Raw Materials (原材料)</TableHead>
                                <TableHead colSpan={2} className="text-center border-l font-semibold py-2 print:py-0 print:h-auto print:leading-none">Production Supplies (消耗品)</TableHead>
                            </TableRow>
                            <TableRow className="print:h-auto">
                                <TableHead className="text-xs py-2 print:py-0 print:h-auto print:leading-none">Item (項目)</TableHead>
                                <TableHead className="text-right border-l text-xs py-2 print:py-0 print:h-auto print:leading-none">This month</TableHead>
                                <TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">Year to date</TableHead>
                                <TableHead className="text-right border-l text-xs py-2 print:py-0 print:h-auto print:leading-none">This month</TableHead>
                                <TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">Year to date</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            <TableRow className="text-xs print:text-[9px] print:h-auto">
                                <TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Beginning Balance (前月残高)</TableCell>
                                <TableCell className="text-right border-l py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.rmBeginning)}</TableCell>
                                <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.rmBeginning)}</TableCell>
                                <TableCell className="text-right border-l py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.psBeginning)}</TableCell>
                                <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.psBeginning)}</TableCell>
                            </TableRow>
                            <TableRow className="text-xs print:text-[9px] print:h-auto">
                                <TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Purchase (当月購入額)</TableCell>
                                <TableCell className="text-right border-l py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.rmPurchase)}</TableCell>
                                <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.rmPurchase)}</TableCell>
                                <TableCell className="text-right border-l py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.psPurchase)}</TableCell>
                                <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.psPurchase)}</TableCell>
                            </TableRow>
                            <TableRow className="text-xs print:text-[9px] print:h-auto">
                                <TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Ending Balance (当月残高)</TableCell>
                                <TableCell className="text-right border-l py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.rmEnding)}</TableCell>
                                <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.rmEnding)}</TableCell> {/* YTD Ending is same as Current Ending */}
                                <TableCell className="text-right border-l py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.psEnding)}</TableCell>
                                <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.psEnding)}</TableCell>
                            </TableRow>
                            <TableRow className="font-bold bg-muted/50 text-xs print:text-[9px] print:h-auto">
                                <TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Used (当月使用分)</TableCell>
                                <TableCell className="text-right border-l py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.rmUsed)}</TableCell>
                                <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.rmUsed)}</TableCell>
                                <TableCell className="text-right border-l py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.psUsed)}</TableCell>
                                <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.psUsed)}</TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </ReportSection>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start print:grid-cols-2 print:gap-1 print:mt-1">
                    <div className="space-y-6 print:space-y-1 print:col-span-1">
                        <ReportSection title="Other Expenses (その他経費)">
                            <Table className="print:text-[9px] print:leading-none">
                                <TableHeader><TableRow className="print:h-auto"><TableHead className="text-xs py-2 print:py-0 print:h-auto print:leading-none">Expense Type</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">This Month</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">Year to Date</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    {otherExpenseAccounts.map(acc =>
                                        <TableRow key={acc.id} className="text-xs print:text-[9px] print:h-auto">
                                            <TableCell className="py-2 print:py-0 print:h-auto print:leading-none">{acc.name}</TableCell>
                                            <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(getAccountValue(reportData?.periodData, acc.name))}</TableCell>
                                            <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(getAccountValue(reportData?.ytdData, acc.name))}</TableCell>
                                        </TableRow>
                                    )}
                                    <TableRow className="font-bold bg-muted/50 text-xs print:text-[9px] print:h-auto">
                                        <TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Total</TableCell>
                                        <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.oeTotal)}</TableCell>
                                        <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.oeTotal)}</TableCell>
                                    </TableRow>
                                </TableBody>
                            </Table>
                        </ReportSection>
                    </div>

                    <div className="space-y-6 print:space-y-1 print:col-span-1">
                        <ReportSection title="Salaries & Wages (給料)">
                            <Table className="print:text-[9px] print:leading-none">
                                <TableHeader><TableRow className="print:h-auto"><TableHead className="text-xs py-2 print:py-0 print:h-auto print:leading-none">Item</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">This Month</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">Year to Date</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    {salaryAccounts.map(acc => (
                                        <TableRow key={acc.id} className="text-xs print:text-[9px] print:h-auto"><TableCell className="py-2 print:py-0 print:h-auto print:leading-none">{acc.name}</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(getAccountValue(reportData?.periodData, acc.name))}</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(getAccountValue(reportData?.ytdData, acc.name))}</TableCell></TableRow>
                                    ))}
                                    <TableRow className="font-bold bg-muted/50 text-xs print:text-[9px] print:h-auto"><TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Total</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.swTotal)}</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.swTotal)}</TableCell></TableRow>
                                </TableBody>
                            </Table>
                        </ReportSection>

                        <ReportSection title="SUMMARY (総集計)">
                            <Table className="print:text-[9px] print:leading-none">
                                <TableHeader><TableRow className="print:h-auto"><TableHead className="text-xs py-2 print:py-0 print:h-auto print:leading-none">Account</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">This Month</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">Year to Date</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    <TableRow className="text-xs print:text-[9px] print:h-auto"><TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Raw Materials</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.rmUsed)}</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.rmUsed)}</TableCell></TableRow>
                                    <TableRow className="text-xs print:text-[9px] print:h-auto"><TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Production Supplies</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.psUsed)}</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.psUsed)}</TableCell></TableRow>
                                    <TableRow className="text-xs print:text-[9px] print:h-auto"><TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Salaries & Wages</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.swTotal)}</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.swTotal)}</TableCell></TableRow>
                                    <TableRow className="text-xs print:text-[9px] print:h-auto"><TableCell className="py-2 print:py-0 print:h-auto print:leading-none">Other Expenses</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.oeTotal)}</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.oeTotal)}</TableCell></TableRow>
                                    <TableRow className="font-bold bg-primary/10 text-primary text-xs print:text-[9px] print:h-auto"><TableCell className="py-2 print:py-0 print:h-auto print:leading-none">TOTAL</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.summaryTotal)}</TableCell><TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(computedData.ytd.summaryTotal)}</TableCell></TableRow>
                                </TableBody>
                            </Table>
                        </ReportSection>

                        <ReportSection title="Comparison (比較)">
                            <Table className="print:text-[9px] print:leading-none">
                                <TableHeader><TableRow className="print:h-auto"><TableHead className="text-xs py-2 print:py-0 print:h-auto print:leading-none">Account</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">Last Month</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">Difference (₱)</TableHead><TableHead className="text-right text-xs py-2 print:py-0 print:h-auto print:leading-none">Difference (%)</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    <ComparisonRow label="RM" value={computedData.lastMonth.rm} diff={computedData.diff.rm} />
                                    <ComparisonRow label="PS" value={computedData.lastMonth.ps} diff={computedData.diff.ps} />
                                    <ComparisonRow label="SW" value={computedData.lastMonth.sw} diff={computedData.diff.sw} />
                                    <ComparisonRow label="OE" value={computedData.lastMonth.oe} diff={computedData.diff.oe} />
                                    <ComparisonRow label="TOTAL" value={computedData.lastMonth.total} diff={computedData.diff.total} isTotal />
                                </TableBody>
                            </Table>
                        </ReportSection>
                    </div>
                </div>

                <div className="no-print grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <ReportSection title="Cost Distribution">
                        <ChartContainer config={{}} className="min-h-[250px] w-full">
                            <PieChart>
                                <ChartTooltip content={<ChartTooltipContent nameKey="name" />} />
                                <Pie data={pieChartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} labelLine={false} label={({ cx, cy, midAngle, innerRadius, outerRadius, percent }) => {
                                    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
                                    const x = cx + radius * Math.cos(-midAngle * (Math.PI / 180));
                                    const y = cy + radius * Math.sin(-midAngle * (Math.PI / 180));
                                    return <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" className="text-sm font-bold">{(percent * 100).toFixed(0)}%</text>;
                                }}>
                                    {pieChartData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.fill} />)}
                                </Pie>
                                <ChartLegend content={({ payload }) => (
                                    <ul className="flex flex-wrap gap-x-4 justify-center mt-4">
                                        {payload?.map((entry, index) => (
                                            <li key={`item-${index}`} className="flex items-center gap-2 text-xs">
                                                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                                                {entry.value}
                                            </li>
                                        ))}
                                    </ul>
                                )} />
                            </PieChart>
                        </ChartContainer>
                    </ReportSection>
                    <ReportSection title="Month-to-Month Comparison">
                        <ChartContainer config={{}} className="min-h-[300px] w-full">
                            <LineChart data={MOCK_MONTHLY_TREND} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis dataKey="name" />
                                <YAxis tickFormatter={(value) => `₱${Number(value) / 1000}k`} />
                                <Tooltip content={<ChartTooltipContent formatter={(value) => formatCurrency(Number(value))} />} />
                                <Legend />
                                <Line type="monotone" dataKey="totalCost" stroke="hsl(var(--primary))" strokeWidth={2} name="Total Cost" />
                            </LineChart>
                        </ChartContainer>
                    </ReportSection>
                </div>
            </div>
        </div>
    );
}
function ReportSection({ title, children, className }: { title: string, children: React.ReactNode, className?: string }) {
    return (
        <Card className={cn("shadow-md", className)}>
            {title && (
                <CardHeader className="py-2 px-4 print:py-0.5 print:px-2 print:min-h-0">
                    <CardTitle className="flex items-center gap-2 text-base print:text-xs">
                        <ChevronsRight className="h-5 w-5 text-primary print:h-3 print:w-3" />
                        {title}
                    </CardTitle>
                </CardHeader>
            )}
            <CardContent className="p-0">
                {children}
            </CardContent>
        </Card>
    );
}

function ComparisonRow({ label, value, diff, isTotal = false }: { label: string, value: number, diff: { amount: number, percent: number }, isTotal?: boolean }) {
    const isIncrease = diff.amount > 0;
    const rowClass = isTotal ? "font-bold bg-muted/50 text-xs" : "text-xs";
    const diffColorClass = isIncrease ? "text-red-600" : "text-green-600";

    return (
        <TableRow className={rowClass + (isTotal ? " print:text-[9px] print:h-auto" : " print:text-[9px] print:h-auto")}>
            <TableCell className="py-2 print:py-0 print:h-auto print:leading-none">{label}</TableCell>
            <TableCell className="text-right py-2 print:py-0 print:h-auto print:leading-none">{formatCurrency(value)}</TableCell>
            <TableCell className={cn("text-right py-2 print:py-0 print:h-auto print:leading-none", diffColorClass)}>
                <div className="flex items-center justify-end gap-1">
                    {isIncrease ? <ArrowUp className="h-3 w-3 print:h-2 print:w-2" /> : <ArrowDown className="h-3 w-3 print:h-2 print:w-2" />}
                    {formatCurrency(Math.abs(diff.amount))}
                </div>
            </TableCell>
            <TableCell className={cn("text-right py-2 print:py-0 print:h-auto print:leading-none", diffColorClass)}>{diff.percent.toFixed(2)}%</TableCell>
        </TableRow>
    );
}














