'use client';

import { StatCard } from '@/components/stat-card';
import { DataFreshnessIndicator } from '@/components/data-freshness-indicator';

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { MoreHorizontal, PlayCircle, Calendar as CalendarIcon, ChevronRight, FileDown, Eye, Download, Search, Trash2, DollarSign, AlertCircle, CheckCircle, Users, Loader2, Link as LinkIcon, Wallet, Landmark, Banknote, ShieldCheck, Receipt, Coins, RefreshCw, Sparkles, Check } from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
    DropdownMenuSub,
    DropdownMenuSubTrigger,
    DropdownMenuSubContent,
    DropdownMenuPortal,
    DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { format, startOfMonth, endOfMonth, parseISO, isWithinInterval, subMonths, setDate, differenceInMilliseconds, isSameDay, isAfter, isValid, lastDayOfMonth } from 'date-fns';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Toaster } from '@/components/ui/toaster';
import { useToast } from '@/hooks/use-toast';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import type { Account } from '@/lib/chartOfAccountsData';
import { SYSTEM_ACCOUNTS } from '@/lib/constants';
import {
    buildPayrollAccrualAdjustment,
    buildPayrollAccrualSplits,
    buildPayrollPaymentSplits,
    canProcessPayrollPayment,
    ensureDefaultPayrollAccounts,
    findDuplicatePayrollRun,
    getJournalAccountDeltas,
    getMissingPayrollAccounts,
    getMissingPayrollPaymentAccounts,
    getPayrollAccountingAccounts,
    roundMoney,
    summarizePayslips,
} from '@/lib/payroll-accounting';
import type { JournalEntry } from '@/lib/journalData';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import dynamic from 'next/dynamic';

// Both tabs carry PDF and image export code; load each one when opened.
const PayrollReportTab = dynamic(() => import('@/components/payroll-report-tab').then((mod) => mod.PayrollReportTab), {
    ssr: false,
    loading: () => <div className="h-64 animate-pulse rounded-xl bg-muted/40" />,
});
const PayrollPayslipTab = dynamic(() => import('@/components/payroll-payslip-tab').then((mod) => mod.PayrollPayslipTab), {
    ssr: false,
    loading: () => <div className="h-64 animate-pulse rounded-xl bg-muted/40" />,
});
import { useCollection, useCollectionsFreshness, useCollectionsLoaded, getDocument, setDocument, deleteDocument, updateDocument, addDocument, writeBatchOperation } from '@/lib/firestore';
import type { PayrollRun } from '@/lib/payrollData';
import { holidayTypeShortLabel, type Holiday } from '@/lib/holidayData';
import Link from 'next/link';


import { formatMinutes } from '@/lib/attendance-logic';
import { computePayslipsForPeriod, parsePayrollPeriod } from '@/lib/payroll-compute';
import { resolveSalaryConfig, selectPrimaryDoc } from '@/lib/salary-rates';

const sanitizeProfilePictureForStorage = (value?: string): string | undefined => {
    if (!value || typeof value !== 'string') return undefined;
    if (value.startsWith('data:') || value.length > 512) return undefined;
    return value;
};

const sanitizePayslipsForStorage = (payslips: any[] = []) =>
    payslips.map((slip: any) => {
        const safePicture = sanitizeProfilePictureForStorage(slip?.profilePicture);
        // attendanceDays and oversized profilePicture data URLs are rebuilt live on open.
        const { profilePicture: _omit, attendanceDays: _attendanceDays, ...rest } = slip || {};
        return safePicture ? { ...rest, profilePicture: safePicture } : rest;
    });

const PAYROLL_DATA_COLLECTIONS = [
    'salaryConfig',
    'payrollHistory',
    'employees',
    'shifts',
    'leaveRequests',
    'overtimeRequests',
    'accounts',
    'dailyAttendance',
    'sssContributions',
    'philhealthContributions',
    'pagibigContributions',
    'withholdingTaxBrackets',
    'holidays',
    'systemSettings',
];

// Exactly the collections `computePayslipsForPeriod` reads. Payment waits for
// every one of them, so no figure can be frozen from a half-loaded snapshot.
const PAYROLL_COMPUTE_COLLECTIONS = [
    'payrollHistory',
    'employees',
    'salaryConfig',
    'shifts',
    'leaveRequests',
    'overtimeRequests',
    'dailyAttendance',
    'holidays',
    'sssContributions',
    'philhealthContributions',
    'pagibigContributions',
    'withholdingTaxBrackets',
];

const getStatusBadgeVariant = (status: 'Completed' | 'Pending') => {
    switch (status) {
        case 'Completed': return 'bg-green-100 text-green-800 border-green-200';
        case 'Pending': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        default: return 'outline';
    }
}


export default function PayrollPage() {
    const [payrollType, setPayrollType] = useState('semi-monthly');
    const [selectedMonth, setSelectedMonth] = useState<Date>(new Date());
    const [selectedPeriod, setSelectedPeriod] = useState('1');
    const [customDateRange, setCustomDateRange] = useState<DateRange | undefined>();

    const { data: salaryConfigData } = useCollection<any>('salaryConfig');
    const { data: payrollHistory } = useCollection<PayrollRun>('payrollHistory');
    const { data: employees } = useCollection<any>('employees');
    const { data: shiftTemplates } = useCollection<any>('shifts');
    const { data: leaveRequests } = useCollection<any>('leaveRequests');
    const { data: overtimeRequests } = useCollection<any>('overtimeRequests');
    const { data: chartOfAccounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: dailyAttendance } = useCollection<any>('dailyAttendance');
    const { data: sssContributionTable } = useCollection<any>('sssContributions');
    const { data: philhealthContributionConfigData } = useCollection<any>('philhealthContributions');
    const { data: pagibigContributionConfigData } = useCollection<any>('pagibigContributions');
    const { data: withholdingTaxTable } = useCollection<any>('withholdingTaxBrackets');
    const { data: holidays } = useCollection<Holiday>('holidays');
    const { data: systemSettingsData } = useCollection<any>('systemSettings');
    const dataFreshness = useCollectionsFreshness(PAYROLL_DATA_COLLECTIONS);
    const payrollInputsCurrent = useCollectionsLoaded(PAYROLL_COMPUTE_COLLECTIONS);

    const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
    const [selectedPayrollRun, setSelectedPayrollRun] = useState<any | null>(null);
    const [modalSearchTerm, setModalSearchTerm] = useState('');
    const [attendanceDetailPayslip, setAttendanceDetailPayslip] = useState<any | null>(null);

    const [searchTerm, setSearchTerm] = useState('');
    const [runDateFilter, setRunDateFilter] = useState<DateRange | undefined>();
    const [isClearLogDialogOpen, setIsClearLogDialogOpen] = useState(false);
    const [runToDelete, setRunToDelete] = useState<any | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [isProvisioningAccounts, setIsProvisioningAccounts] = useState(false);

    const { toast } = useToast();

    const salaryConfig = useMemo(
        () => resolveSalaryConfig(selectPrimaryDoc(salaryConfigData)),
        [salaryConfigData]
    );
    const philhealthContributionConfig = useMemo(() => philhealthContributionConfigData?.[0] || {}, [philhealthContributionConfigData]);
    const pagibigContributionConfig = useMemo(() => pagibigContributionConfigData?.[0] || {}, [pagibigContributionConfigData]);

    const cashAccountId = useMemo(() => {
        if (!chartOfAccounts) return null;
        const cashAccount = chartOfAccounts.find(acc => acc.code === SYSTEM_ACCOUNTS.CASH);
        return cashAccount ? cashAccount.id : null;
    }, [chartOfAccounts]);

    const payrollAccounting = useMemo(
        () => getPayrollAccountingAccounts(chartOfAccounts || []),
        [chartOfAccounts]
    );

    const payrollAccountLinks = useMemo(() => [
        { label: 'Payroll Expense', account: payrollAccounting.salariesExpense, icon: Wallet },
        { label: 'Payroll Payable', account: payrollAccounting.accruedExpenses, icon: Landmark },
        { label: 'Cash Settlement', account: payrollAccounting.cash, icon: Banknote },
        { label: 'SSS Payable', account: payrollAccounting.sssPayable, icon: ShieldCheck },
        { label: 'PhilHealth Payable', account: payrollAccounting.philhealthPayable, icon: ShieldCheck },
        { label: 'Pag-IBIG Payable', account: payrollAccounting.pagibigPayable, icon: ShieldCheck },
        { label: 'Withholding Tax', account: payrollAccounting.taxPayable, icon: Receipt },
        { label: 'Employee Advances', account: payrollAccounting.advances, icon: Coins },
    ], [payrollAccounting]);

    const missingSystemAccounts = useMemo(() => {
        return ensureDefaultPayrollAccounts(chartOfAccounts || []);
    }, [chartOfAccounts]);

    const handleAutoProvisionAccounts = useCallback(async (quiet = false): Promise<Account[] | null> => {
        const missingDefs = ensureDefaultPayrollAccounts(chartOfAccounts || []);
        if (missingDefs.length === 0) {
            if (!quiet) {
                toast({
                    title: 'Accounts Already Synced',
                    description: 'All standard payroll accounts are already connected and ready.',
                });
            }
            return chartOfAccounts || [];
        }

        setIsProvisioningAccounts(true);
        try {
            const addedAccounts: Account[] = [];
            for (const def of missingDefs) {
                const docRef = await addDocument('accounts', def);
                addedAccounts.push({
                    id: docRef.id,
                    ...def,
                } as Account);
            }

            const updatedAccountsList = [...(chartOfAccounts || []), ...addedAccounts];

            toast({
                title: 'Payroll Accounts Linked',
                description: `Successfully provisioned and linked ${missingDefs.length} account(s) in the Chart of Accounts (${missingDefs.map(d => d.name).join(', ')}).`,
            });
            return updatedAccountsList;
        } catch (error) {
            console.error('Failed to auto-provision payroll accounts', error);
            toast({
                variant: 'destructive',
                title: 'Account Provisioning Failed',
                description: error instanceof Error ? error.message : 'Could not create missing payroll accounts.',
            });
            return null;
        } finally {
            setIsProvisioningAccounts(false);
        }
    }, [chartOfAccounts, toast]);


    const livePayrollHistory = useMemo(() => {
        if (!payrollHistory) return [];
        if (!employees || !salaryConfigData) return payrollHistory;

        const hydrateSlip = (slip: any) => {
            if (slip.profilePicture && slip.empNo) return slip;
            const matched = employees.find(
                (e: any) => e.id === slip.numericId || e.employeeId === slip.employeeId
            );
            if (!matched) return slip;
            return {
                ...slip,
                profilePicture: slip.profilePicture || matched.profilePicture,
                empNo: slip.empNo || matched.empNo || '',
            };
        };

        return payrollHistory.map((run) => {
            if (run.status === 'Completed' || run.accountingStatus === 'Paid') {
                return {
                    ...run,
                    payslips: (run.payslips || []).map(hydrateSlip),
                };
            }
            const parsed = parsePayrollPeriod(run);
            if (!parsed) {
                return {
                    ...run,
                    payslips: (run.payslips || []).map(hydrateSlip),
                };
            }

            const livePayslips = computePayslipsForPeriod({
                startDate: parsed.startDate,
                endDate: parsed.endDate,
                payrollType: parsed.payrollType,
                selectedPeriod: parsed.selectedPeriod,
                employees: employees || [],
                dailyAttendance: dailyAttendance || [],
                salaryConfig,
                shiftTemplates: shiftTemplates || [],
                leaveRequests: leaveRequests || [],
                overtimeRequests: overtimeRequests || [],
                holidays: holidays || [],
                sssContributionTable: sssContributionTable || [],
                philhealthContributionConfig,
                pagibigContributionConfig,
                withholdingTaxTable: withholdingTaxTable || [],
            });

            const liveTotalPayout = livePayslips.reduce((acc, slip) => acc + slip.netPay, 0);
            return {
                ...run,
                payslips: livePayslips,
                totalPayout: liveTotalPayout,
            };
        });
    }, [
        payrollHistory,
        employees,
        salaryConfigData,
        dailyAttendance,
        salaryConfig,
        shiftTemplates,
        leaveRequests,
        overtimeRequests,
        holidays,
        sssContributionTable,
        philhealthContributionConfig,
        pagibigContributionConfig,
        withholdingTaxTable,
    ]);

    const latestRunAnalytics = useMemo(() => {
        if (!livePayrollHistory || livePayrollHistory.length === 0) {
            return { totalBasicPay: 0, totalDeductions: 0, totalNetPay: 0, totalEmployees: 0 };
        }
        const latestRun = [...livePayrollHistory].sort((a, b) => new Date(b.runDate).getTime() - new Date(a.runDate).getTime())[0];
        const payslips = latestRun.payslips || [];

        const totalBasicPay = payslips.reduce((acc: number, p: any) => acc + Number(p.basePay || 0), 0);
        const totalDeductions = payslips.reduce((acc: number, p: any) => acc + Number(p.totalDeductions || 0), 0);
        const totalNetPay = payslips.reduce((acc: number, p: any) => acc + Number(p.netPay || 0), 0);
        const totalEmployees = payslips.length;

        return { totalBasicPay, totalDeductions, totalNetPay, totalEmployees };

    }, [livePayrollHistory]);

    const kpiData = [
        { title: "Total Basic Pay", value: `₱${latestRunAnalytics.totalBasicPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, icon: DollarSign, description: "Basic pay in the latest payroll run.", color: "text-primary" },
        { title: "Total Deductions", value: `₱${latestRunAnalytics.totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, icon: AlertCircle, description: "Statutory and company deductions.", color: "text-warning" },
        { title: "Total Net Pay", value: `₱${latestRunAnalytics.totalNetPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, icon: CheckCircle, description: "Take-home pay for the latest run.", color: "text-success" },
        { title: "Total Employees", value: latestRunAnalytics.totalEmployees.toString(), icon: Users, description: "Payslips included in the latest run.", color: "text-primary" },
    ];


    const generatePayrollRun = useCallback(async () => {
        let startDate: Date, endDate: Date;
        let cutoffType: PayrollRun['cutoff'];
        let periodIdentifier: string;

        switch (payrollType) {
            case 'monthly':
                startDate = startOfMonth(selectedMonth);
                endDate = endOfMonth(selectedMonth);
                cutoffType = 'Monthly';
                periodIdentifier = format(selectedMonth, 'yyyy-MM');
                break;
            case 'semi-monthly':
                if (selectedPeriod === '1') {
                    startDate = setDate(subMonths(selectedMonth, 1), 26);
                    endDate = setDate(selectedMonth, 10);
                    cutoffType = '1st Cutoff';
                } else {
                    startDate = setDate(selectedMonth, 11);
                    endDate = setDate(selectedMonth, 25);
                    cutoffType = '2nd Cutoff';
                }
                periodIdentifier = `${format(selectedMonth, 'yyyy-MM')}-${selectedPeriod}`;
                break;
            case 'custom':
                if (!customDateRange?.from || !customDateRange?.to) {
                    toast({ variant: 'destructive', title: "Error", description: "Please select a valid custom date range." });
                    return;
                }
                startDate = customDateRange.from;
                endDate = customDateRange.to;
                cutoffType = 'Custom';
                periodIdentifier = `${format(startDate, 'yyyy-MM-dd')}_${format(endDate, 'yyyy-MM-dd')}`;
                break;
            default:
                toast({ variant: 'destructive', title: "Error", description: "Invalid payroll type selected." });
                return;
        }

        // Check for duplicate payroll run
        const existingRun = findDuplicatePayrollRun(
            payrollHistory || [],
            format(selectedMonth, 'yyyy-MM'),
            cutoffType
        );

        if (existingRun) {
            toast({
                variant: 'destructive',
                title: "Duplicate Payroll Run",
                description: `A payroll for ${format(selectedMonth, 'MMMM yyyy')} (${cutoffType}) has already been generated.`,
            });
            return;
        }

        const activeEmployees = (employees || []).filter(e => e.status === 'Active' || e.status === 'On Leave');

        if (activeEmployees.length === 0) {
            toast({
                variant: 'destructive',
                title: 'No Active Employees',
                description: 'Add or activate employees before generating payroll.',
            });
            return;
        }

        const payslips = computePayslipsForPeriod({
            startDate,
            endDate,
            payrollType,
            selectedPeriod,
            employees: employees || [],
            dailyAttendance: dailyAttendance || [],
            salaryConfig,
            shiftTemplates: shiftTemplates || [],
            leaveRequests: leaveRequests || [],
            overtimeRequests: overtimeRequests || [],
            holidays: holidays || [],
            sssContributionTable: sssContributionTable || [],
            philhealthContributionConfig,
            pagibigContributionConfig,
            withholdingTaxTable: withholdingTaxTable || [],
        });

        const totalPayout = payslips.reduce((acc, slip) => acc + slip.netPay, 0);

        const year = startDate.getFullYear();
        const yearPrefix = `Payroll-${year}-`;

        const runsFromThisYear = (payrollHistory || []).filter(run => run.id && run.id.startsWith(yearPrefix));
        const lastIdNumber = runsFromThisYear.reduce((maxId, run) => {
            if (!run.id) return maxId;
            const numPart = parseInt(run.id.split('-')[2] || '0', 10);
            return Math.max(maxId, numPart);
        }, 0);

        const newPayrollId = `${yearPrefix}${String(lastIdNumber + 1).padStart(3, '0')}`;

        const payrollTotals = summarizePayslips(payslips);

        let currentAccounts = chartOfAccounts || [];
        let currentAccounting = payrollAccounting;

        let missingAccounts = getMissingPayrollAccounts(currentAccounting, payrollTotals);
        if (missingAccounts.length > 0) {
            // Auto-provision missing system accounts on the fly so payroll generation never gets blocked
            const provisioned = await handleAutoProvisionAccounts(true);
            if (provisioned) {
                currentAccounts = provisioned;
                currentAccounting = getPayrollAccountingAccounts(currentAccounts);
                missingAccounts = getMissingPayrollAccounts(currentAccounting, payrollTotals);
            }
        }

        if (missingAccounts.length > 0) {
            toast({
                variant: 'destructive',
                title: 'Chart of Accounts Incomplete',
                description: `Could not automatically link accounts: ${missingAccounts.join(', ')}. Please use "Auto-Link Missing Accounts" or create them in the Chart of Accounts.`,
            });
            return;
        }

        const accrualSplits = buildPayrollAccrualSplits(currentAccounting, payrollTotals);
        const totalDebit = roundMoney(accrualSplits.reduce((sum, split) => sum + split.debit, 0));
        const totalCredit = roundMoney(accrualSplits.reduce((sum, split) => sum + split.credit, 0));
        const hasJournalLines = accrualSplits.length > 0;
        if ((roundMoney(payrollTotals.grossPay) > 0 && !hasJournalLines) || Math.abs(totalDebit - totalCredit) > 0.009) {
            toast({
                variant: 'destructive',
                title: 'Payroll Posting Failed',
                description: 'The payroll journal could not be balanced against the Chart of Accounts.',
            });
            return;
        }

        const journalEntryId = `PAY-ACC-${newPayrollId}`;
        const journalEntry: Omit<JournalEntry, 'id'> = {
            journalNumber: `PAY-${format(startDate, 'yyyyMM')}-${newPayrollId.split('-').pop()}`,
            date: format(new Date(), 'yyyy-MM-dd'),
            reference: newPayrollId,
            description: `Payroll accrual for ${format(startDate, 'MMM d, yyyy')} - ${format(endDate, 'MMM d, yyyy')}`,
            splits: accrualSplits,
        };
        const accountDeltas = hasJournalLines ? getJournalAccountDeltas(accrualSplits, currentAccounts) : [];

        const storablePayslips = sanitizePayslipsForStorage(payslips);

        const newPayrollRun: Omit<PayrollRun, 'id'> & { id: string } = {
            id: newPayrollId,
            period: `${format(startDate, 'MMM d, yyyy')} - ${format(endDate, 'MMM d, yyyy')}`,
            runDate: format(new Date(), 'yyyy-MM-dd'),
            totalPayout: totalPayout,
            status: "Pending",
            payslips: storablePayslips,
            cutoff: cutoffType,
            ...(hasJournalLines ? { journalEntryId, accountingStatus: 'Posted' as const } : {}),
        };

        try {
            await writeBatchOperation(async (batch) => {
                setDocument('payrollHistory', newPayrollId, newPayrollRun, batch);
                if (hasJournalLines) {
                    setDocument('journalEntries', journalEntryId, journalEntry, batch);

                    for (const { account, delta } of accountDeltas) {
                        updateDocument(
                            'accounts',
                            account.id,
                            { balance: roundMoney((account.balance || 0) + delta) },
                            batch
                        );
                    }
                }
            });
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Payroll Was Not Saved',
                description: error instanceof Error
                    ? error.message
                    : 'The payroll and its accounting entry could not be saved.',
            });
            return;
        }

        toast({
            title: "Payroll Generated",
            description: hasJournalLines
                ? `Successfully ran payroll for ${newPayrollRun.period}. Accrual posted to the Chart of Accounts.`
                : `Successfully generated ₱0.00 pending payroll run for ${newPayrollRun.period} (no accrual journal posted yet).`,
        });
    }, [payrollType, selectedMonth, selectedPeriod, customDateRange, salaryConfig, employees, toast, leaveRequests, overtimeRequests, chartOfAccounts, payrollAccounting, payrollHistory, dailyAttendance, shiftTemplates, sssContributionTable, philhealthContributionConfig, pagibigContributionConfig, withholdingTaxTable, holidays, handleAutoProvisionAccounts]);

    // One run at a time: the duplicate check reads history that has not
    // refreshed yet, so a double-click could otherwise create two runs.
    const handleGeneratePayroll = useCallback(async () => {
        if (isGenerating) return;
        setIsGenerating(true);
        try {
            await generatePayrollRun();
        } finally {
            setIsGenerating(false);
        }
    }, [generatePayrollRun, isGenerating]);


    const generateButtonText = useMemo(() => {
        switch (payrollType) {
            case 'monthly':
                return `Generate Payroll for ${format(selectedMonth, 'MMMM yyyy')}`;
            case 'semi-monthly':
                const periodText = selectedPeriod === '1' ? '26th - 10th' : '11th - 25th';
                return `Generate for ${format(selectedMonth, 'MMMM')} (${periodText}), ${format(selectedMonth, 'yyyy')}`;
            case 'custom':
                if (customDateRange?.from && customDateRange?.to) {
                    return `Generate for ${format(customDateRange.from, 'MMM d')} - ${format(customDateRange.to, 'MMM d, yyyy')}`;
                }
                return 'Select a custom date range';
            default:
                return 'Generate Payroll';
        }
    }, [payrollType, selectedMonth, selectedPeriod, customDateRange]);

    const handleViewDetails = (run: any) => {
        setModalSearchTerm('');
        setSelectedPayrollRun(run);
        setIsDetailsModalOpen(true);
    };

    const handleProcessPayment = async (run: PayrollRun) => {
        if (!run || !canProcessPayrollPayment(run) || !employees) return;

        // Paying freezes the run. If any collection the recomputation reads has
        // not delivered a current snapshot, the payslips are still the
        // generation-time copy, so freezing them would pay a stale figure.
        if (!payrollInputsCurrent) {
            toast({
                variant: 'destructive',
                title: 'Payroll Data Not Current',
                description: 'Attendance, employees, overtime, holidays and contributions must finish syncing before this run can be paid.',
            });
            return;
        }

        // Persist what the dialog shows: the payslips recomputed from the
        // current Daily Attendance Record, not the copy captured at generation.
        const liveRun = livePayrollHistory.find((entry) => entry.id === run.id) || run;
        const payslipsToFreeze = sanitizePayslipsForStorage(liveRun.payslips || []);
        if (!payslipsToFreeze.length) return;

        const liveTotals = summarizePayslips(payslipsToFreeze);
        const isPostedAccrual = Boolean(liveRun.journalEntryId);
        const payableAmount = liveTotals.netPay;
        const shouldPostPaymentJournal = isPostedAccrual && payableAmount > 0;
        const paymentJournalEntryId = `PAY-PMT-${run.id}`;
        let paymentSplits: JournalEntry['splits'] = [];
        let paymentDeltas: ReturnType<typeof getJournalAccountDeltas> = [];

        let currentAccounts = chartOfAccounts || [];
        let currentAccounting = payrollAccounting;

        const findMissingAccounts = () => Array.from(new Set([
            ...(isPostedAccrual ? getMissingPayrollAccounts(currentAccounting, liveTotals) : []),
            ...(shouldPostPaymentJournal ? getMissingPayrollPaymentAccounts(currentAccounting) : []),
        ]));

        let missingAccounts = findMissingAccounts();
        if (missingAccounts.length > 0) {
            const provisioned = await handleAutoProvisionAccounts(true);
            if (provisioned) {
                currentAccounts = provisioned;
                currentAccounting = getPayrollAccountingAccounts(currentAccounts);
                missingAccounts = findMissingAccounts();
            }
        }

        if (missingAccounts.length > 0) {
            toast({
                variant: 'destructive',
                title: 'Chart of Accounts Incomplete',
                description: `Link these accounts before releasing payment: ${missingAccounts.join(', ')}.`,
            });
            return;
        }

        // The accrual was posted from the figures captured at generation, and
        // those can move before payment. Post the difference first, or Accrued
        // Expenses keeps a balance the payment can never clear.
        let accrualAdjustment: JournalEntry['splits'] = [];
        let accrualDeltas: ReturnType<typeof getJournalAccountDeltas> = [];

        if (isPostedAccrual) {
            let previousAccrual: JournalEntry['splits'];
            try {
                const storedAccrual = await getDocument('journalEntries', liveRun.journalEntryId!);
                if (!storedAccrual) {
                    toast({
                        variant: 'destructive',
                        title: 'Accrual Entry Missing',
                        description: `The accrual journal ${liveRun.journalEntryId} for this run no longer exists, so the payment was not saved. Regenerate the payroll before releasing payment.`,
                    });
                    return;
                }
                previousAccrual = (storedAccrual.splits || []) as JournalEntry['splits'];
            } catch (error) {
                toast({
                    variant: 'destructive',
                    title: 'Accrual Entry Not Loaded',
                    description: error instanceof Error
                        ? error.message
                        : 'The posted accrual could not be read, so the payment was not saved.',
                });
                return;
            }

            const nextAccrual = buildPayrollAccrualSplits(currentAccounting, liveTotals);
            const nextDebit = roundMoney(nextAccrual.reduce((sum, split) => sum + split.debit, 0));
            const nextCredit = roundMoney(nextAccrual.reduce((sum, split) => sum + split.credit, 0));
            if (nextAccrual.length === 0 || Math.abs(nextDebit - nextCredit) > 0.009) {
                toast({
                    variant: 'destructive',
                    title: 'Payroll Posting Failed',
                    description: 'The current payroll figures could not be balanced against the Chart of Accounts.',
                });
                return;
            }

            accrualAdjustment = buildPayrollAccrualAdjustment(previousAccrual, nextAccrual);
            accrualDeltas = getJournalAccountDeltas(accrualAdjustment, currentAccounts);
        }

        if (shouldPostPaymentJournal) {
            paymentSplits = buildPayrollPaymentSplits(currentAccounting, payableAmount);
            if (paymentSplits.length !== 2) {
                toast({
                    variant: 'destructive',
                    title: 'Payment Posting Failed',
                    description: 'The net payroll payable or cash account could not be found.',
                });
                return;
            }
            paymentDeltas = getJournalAccountDeltas(paymentSplits, currentAccounts);
        }

        // The adjustment and the payment can both touch Accrued Expenses, and
        // both deltas were read from one balance snapshot. Separate writes would
        // keep only the last one, so they are summed per account first.
        const balanceDeltas = new Map<string, { account: Account; delta: number }>();
        for (const { account, delta } of [...accrualDeltas, ...paymentDeltas]) {
            const existing = balanceDeltas.get(account.id);
            if (existing) existing.delta = roundMoney(existing.delta + delta);
            else balanceDeltas.set(account.id, { account, delta });
        }

        try {
            await writeBatchOperation(async (batch) => {
                // 1. Update Payroll Run Status, latest live payslips, and payment journal link
                updateDocument(
                    'payrollHistory',
                    run.id,
                    isPostedAccrual
                        ? {
                            status: 'Completed',
                            accountingStatus: 'Paid',
                            ...(shouldPostPaymentJournal ? { paymentJournalEntryId } : {}),
                            paidAt: format(new Date(), 'yyyy-MM-dd'),
                            payslips: payslipsToFreeze,
                            totalPayout: payableAmount,
                        }
                        : {
                            status: 'Completed',
                            payslips: payslipsToFreeze,
                            totalPayout: payableAmount,
                        },
                    batch
                );

                // 2. Move the posted accrual to the figures being paid
                if (accrualAdjustment.length > 0) {
                    const accrualAdjustmentEntry: Omit<JournalEntry, 'id'> = {
                        journalNumber: `PAY-ADJ-${run.id}`,
                        date: format(new Date(), 'yyyy-MM-dd'),
                        reference: run.id,
                        description: `Payroll accrual adjustment for ${run.period}`,
                        splits: accrualAdjustment,
                    };
                    setDocument('journalEntries', `PAY-ACC-ADJ-${run.id}`, accrualAdjustmentEntry, batch);
                }

                // 3. Settle the net payable against cash when this run has an accrual journal and positive payout
                if (shouldPostPaymentJournal) {
                    const paymentJournalEntry: Omit<JournalEntry, 'id'> = {
                        journalNumber: `PAY-PMT-${run.id}`,
                        date: format(new Date(), 'yyyy-MM-dd'),
                        reference: run.id,
                        description: `Payroll payment for ${run.period}`,
                        splits: paymentSplits,
                    };
                    setDocument('journalEntries', paymentJournalEntryId, paymentJournalEntry, batch);
                }

                // 4. Apply every balance change from the entries above, one write per account
                for (const { account, delta } of balanceDeltas.values()) {
                    if (!delta) continue;
                    updateDocument(
                        'accounts',
                        account.id,
                        { balance: roundMoney((account.balance || 0) + delta) },
                        batch
                    );
                }

                // 5. Update Employee Loan Balances
                for (const payslip of payslipsToFreeze) {
                    if ((payslip.totalLoanPayments || 0) > 0) {
                        const employee = (employees || []).find(e => e.id === payslip.numericId);
                        if (employee && employee.assignedLoans) {
                            const updatedLoans = [...employee.assignedLoans];

                            for (const payment of payslip.loanPayments || []) {
                                const loanIndex = updatedLoans.findIndex(l => l.name === payment.name && l.status === 'Active');
                                if (loanIndex > -1) {
                                    const loan = updatedLoans[loanIndex];
                                    const newPaidAmount = (loan.paidAmount || 0) + (payment.amount || 0);
                                    updatedLoans[loanIndex] = {
                                        ...loan,
                                        paidAmount: newPaidAmount,
                                        status: newPaidAmount >= (loan.principalAmount || 0) ? 'Paid' : 'Active',
                                    };
                                }
                            }
                            updateDocument('employees', employee.id, { assignedLoans: updatedLoans }, batch);
                        }
                    }
                }
            });
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Payment Was Not Saved',
                description: error instanceof Error
                    ? error.message
                    : 'The payroll payment could not be saved.',
            });
            return;
        }

        // Payslips go out as soon as the run is completed. Delivery problems
        // never roll back a payment that has already been saved.
        let payslipEmailNote = '';
        try {
            const { emailPayrollPayslips } = await import('@/lib/payslip-email');
            const emailSummary = await emailPayrollPayslips({
                run: { ...run, payslips: payslipsToFreeze as PayrollRun['payslips'] },
                companyName: systemSettingsData?.[0]?.invoiceHeaderName || 'Yamashita Mold Philippines Corporation',
            });

            if (emailSummary.total === 0) {
                payslipEmailNote = ' No payslips to email.';
            } else {
                payslipEmailNote = ` ${emailSummary.sent}/${emailSummary.total} payslip email(s) sent`;
                if (emailSummary.failed) payslipEmailNote += `, ${emailSummary.failed} failed`;
                if (emailSummary.skipped) payslipEmailNote += `, ${emailSummary.skipped} skipped (no email on file)`;
                payslipEmailNote += '.';
            }
        } catch (error) {
            console.error('Payslip emails could not be sent', error);
            payslipEmailNote = ' Payslip emails could not be sent.';
        }

        toast({
            title: 'Payment Processed',
            description: (isPostedAccrual
                ? `Payroll run ${run.id} was completed, cash settled, and employee loans updated.`
                : `Legacy payroll run ${run.id} was completed. No new accrual journal was created for it.`)
                + payslipEmailNote
        });
    };

    const deletePayrollRunAndJournals = async (run: any): Promise<number> => {
        const candidateJournalIds = Array.from(
            new Set(
                [
                    run.journalEntryId,
                    `PAY-ACC-ADJ-${run.id}`,
                    run.paymentJournalEntryId,
                    `PAY-PMT-${run.id}`,
                ].filter((id): id is string => Boolean(id && typeof id === 'string'))
            )
        );

        const fetchedJournals = await Promise.all(
            candidateJournalIds.map(async (id) => ({
                id,
                entry: await getDocument('journalEntries', id),
            }))
        );
        const existingJournals = fetchedJournals.filter((item) => Boolean(item.entry));

        const reversalDeltas = new Map<string, { account: Account; delta: number }>();
        for (const { entry } of existingJournals) {
            const splits = Array.isArray((entry as any)?.splits) ? (entry as any).splits : [];
            for (const { account, delta } of getJournalAccountDeltas(splits, chartOfAccounts || [])) {
                const current = reversalDeltas.get(account.id);
                reversalDeltas.set(account.id, {
                    account,
                    delta: roundMoney((current?.delta ?? 0) - delta),
                });
            }
        }

        await writeBatchOperation(async (batch) => {
            deleteDocument('payrollHistory', run.id, batch);

            for (const { id } of existingJournals) {
                deleteDocument('journalEntries', id, batch);
            }

            for (const { account, delta } of reversalDeltas.values()) {
                if (!delta) continue;
                updateDocument(
                    'accounts',
                    account.id,
                    { balance: roundMoney((account.balance || 0) + delta) },
                    batch
                );
            }
        });

        return existingJournals.length;
    };

    const handleClearLogs = async () => {
        if (!payrollHistory) return;

        let cleared = 0;
        let removedJournals = 0;
        try {
            for (const run of payrollHistory) {
                removedJournals += await deletePayrollRunAndJournals(run);
                cleared++;
            }
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Clear Failed',
                description: error instanceof Error
                    ? `Deleted ${cleared} of ${payrollHistory.length} runs. ${error.message}`
                    : `Deleted ${cleared} of ${payrollHistory.length} runs.`
            });
            setIsClearLogDialogOpen(false);
            return;
        }

        toast({
            title: "Payroll History Cleared",
            description: `${cleared} payroll log(s) and ${removedJournals} linked ledger journal(s) deleted.`,
        });
        setIsClearLogDialogOpen(false);
    };

    const handleDeleteRun = async () => {
        if (!runToDelete) return;

        try {
            const removedJournals = await deletePayrollRunAndJournals(runToDelete);
            toast({
                title: "Payroll Run Deleted",
                description: removedJournals > 0
                    ? `Payroll run ${runToDelete.id} and ${removedJournals} linked ledger journal(s) were removed and account balances reversed.`
                    : `Payroll run ${runToDelete.id} has been removed.`,
                variant: "destructive"
            });
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Delete Failed',
                description: error instanceof Error ? error.message : 'The payroll run could not be deleted.'
            });
        } finally {
            setRunToDelete(null);
        }
    };

    const sortedPayrollHistory = useMemo(() => {
        return [...(livePayrollHistory || [])].sort((a, b) => new Date(b.runDate).getTime() - new Date(a.runDate).getTime());
    }, [livePayrollHistory]);

    const filteredPayrollHistory = useMemo(() => {
        return sortedPayrollHistory.filter(run => {
            const searchMatch = run.id.toLowerCase().includes(searchTerm.toLowerCase());
            let dateMatch = true;
            if (runDateFilter?.from) {
                const runDate = parseISO(run.runDate);
                dateMatch = isWithinInterval(runDate, { start: runDateFilter.from, end: runDateFilter.to || runDateFilter.from });
            }
            return searchMatch && dateMatch;
        });
    }, [sortedPayrollHistory, searchTerm, runDateFilter]);

    const activeSelectedPayrollRun = useMemo(() => {
        if (!selectedPayrollRun) return null;
        return livePayrollHistory.find((r) => r.id === selectedPayrollRun.id) || selectedPayrollRun;
    }, [livePayrollHistory, selectedPayrollRun]);

    const filteredPayslipsInModal = useMemo(() => {
        if (!activeSelectedPayrollRun?.payslips) return [];

        const payslipsToSort = [...activeSelectedPayrollRun.payslips];

        payslipsToSort.sort((a: any, b: any) => {
            const nameDiff = (a.employeeName || '').trim().localeCompare(
                (b.employeeName || '').trim(),
                undefined,
                { sensitivity: 'base' }
            );
            if (nameDiff !== 0) return nameDiff;
            return (a.empNo || a.employeeId || '').localeCompare(b.empNo || b.employeeId || '', undefined, { numeric: true });
        });

        if (!modalSearchTerm) return payslipsToSort;

        const searchLower = modalSearchTerm.toLowerCase();
        return payslipsToSort.filter((p: any) =>
            (p.employeeName || '').toLowerCase().includes(searchLower) ||
            (p.empNo || '').toLowerCase().includes(searchLower) ||
            (p.employeeEmail || '').toLowerCase().includes(searchLower)
        );
    }, [activeSelectedPayrollRun, modalSearchTerm]);

    // A pending run is recomputed on every attendance change; a paid one is frozen.
    const selectedRunIsLive = Boolean(
        activeSelectedPayrollRun
        && activeSelectedPayrollRun.status !== 'Completed'
        && activeSelectedPayrollRun.accountingStatus !== 'Paid'
    );

    // True once at least one payslip in the open run is backed by a punch.
    const attendanceSynced = useMemo(
        () => (activeSelectedPayrollRun?.payslips || []).some((slip: any) => Number(slip?.daysPresent || 0) > 0),
        [activeSelectedPayrollRun]
    );

    const formatTotalWorkTime = (hours: number) => {
        if (hours <= 0) return '0h 0m';
        const totalMinutes = hours * 60;
        const h = Math.floor(totalMinutes / 60);
        const m = Math.round(totalMinutes % 60);
        return `${h}h ${m}m`;
    };

    return (
        <>
            <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="space-y-1.5">
                        <h1 className="page-title">Payroll</h1>
                        <p className="page-subtitle">Semi-monthly payroll system: 1st cutoff (26th – 10th) · 2nd cutoff (11th – 25th)</p>
                    </div>
                    <DataFreshnessIndicator sources={dataFreshness} />
                </div>
                <div className="grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {kpiData.map((kpi) => (
                        <StatCard
                            key={kpi.title}
                            title={kpi.title}
                            value={kpi.value}
                            icon={kpi.icon}
                            description={kpi.description}
                            color={kpi.color}
                        />
                    ))}
                </div>

                <Tabs defaultValue="payroll" className="space-y-6">
                    <Card>
                        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="space-y-1 min-w-0">
                                <CardTitle>New Payroll Run</CardTitle>
                                <CardDescription>Select a payroll period and generate payslips. Deductions will be calculated automatically based on your settings.</CardDescription>
                            </div>
                            <TabsList className="h-9 shrink-0 p-1 bg-muted/70 rounded-xl w-fit">
                                <TabsTrigger value="payroll" className="px-3 py-1 text-xs sm:text-sm">Payroll</TabsTrigger>
                                <TabsTrigger value="payslip" className="px-3 py-1 text-xs sm:text-sm">Payslip</TabsTrigger>
                                <TabsTrigger value="report" className="px-3 py-1 text-xs sm:text-sm">Report</TabsTrigger>
                            </TabsList>
                        </CardHeader>
                        <CardContent>
                                {payrollType === 'semi-monthly' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                                        <div className="space-y-2">
                                            <Label>Payroll Type</Label>
                                            <Select value={payrollType} onValueChange={setPayrollType}>
                                                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="monthly">Monthly</SelectItem>
                                                    <SelectItem value="semi-monthly">Semi-Monthly</SelectItem>
                                                    <SelectItem value="custom">Custom Range</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="space-y-2">
                                            <Label>Select Month</Label>
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <Button variant="outline" className="h-10 w-full justify-start text-left font-normal">
                                                        <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                                                        <span className="truncate">{format(selectedMonth, 'MMMM yyyy')}</span>
                                                    </Button>
                                                </PopoverTrigger>
                                                <PopoverContent className="w-auto p-0">
                                                    <Calendar mode="single" selected={selectedMonth} onSelect={(day) => setSelectedMonth(day || new Date())} initialFocus />
                                                </PopoverContent>
                                            </Popover>
                                        </div>

                                        <div className="space-y-2">
                                            <Label>Select Period</Label>
                                            <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
                                                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="1">1st Cutoff (26th - 10th)</SelectItem>
                                                    <SelectItem value="2">2nd Cutoff (11th - 25th)</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div>
                                            <Button
                                                className="h-10 w-full"
                                                disabled={isGenerating}
                                                onClick={handleGeneratePayroll}
                                                title={generateButtonText}
                                            >
                                                <PlayCircle className="mr-2 h-4 w-4 shrink-0" />
                                                <span className="truncate">{isGenerating ? 'Generating…' : generateButtonText}</span>
                                            </Button>
                                        </div>
                                    </div>
                                )}

                                {payrollType === 'monthly' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
                                        <div className="space-y-2">
                                            <Label>Payroll Type</Label>
                                            <Select value={payrollType} onValueChange={setPayrollType}>
                                                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="monthly">Monthly</SelectItem>
                                                    <SelectItem value="semi-monthly">Semi-Monthly</SelectItem>
                                                    <SelectItem value="custom">Custom Range</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="space-y-2">
                                            <Label>Select Month</Label>
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <Button variant="outline" className="h-10 w-full justify-start text-left font-normal">
                                                        <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                                                        <span className="truncate">{format(selectedMonth, 'MMMM yyyy')}</span>
                                                    </Button>
                                                </PopoverTrigger>
                                                <PopoverContent className="w-auto p-0">
                                                    <Calendar mode="single" selected={selectedMonth} onSelect={(day) => setSelectedMonth(day || new Date())} initialFocus />
                                                </PopoverContent>
                                            </Popover>
                                        </div>

                                        <div>
                                            <Button
                                                className="h-10 w-full"
                                                disabled={isGenerating}
                                                onClick={handleGeneratePayroll}
                                                title={generateButtonText}
                                            >
                                                <PlayCircle className="mr-2 h-4 w-4 shrink-0" />
                                                <span className="truncate">{isGenerating ? 'Generating…' : generateButtonText}</span>
                                            </Button>
                                        </div>
                                    </div>
                                )}

                                {payrollType === 'custom' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
                                        <div className="space-y-2">
                                            <Label>Payroll Type</Label>
                                            <Select value={payrollType} onValueChange={setPayrollType}>
                                                <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="monthly">Monthly</SelectItem>
                                                    <SelectItem value="semi-monthly">Semi-Monthly</SelectItem>
                                                    <SelectItem value="custom">Custom Range</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="space-y-2">
                                            <Label>Select Date Range</Label>
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <Button id="date" variant={"outline"} className={cn("h-10 w-full justify-start text-left font-normal", !customDateRange && "text-muted-foreground")}>
                                                        <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                                                        <span className="truncate">
                                                            {customDateRange?.from ? (customDateRange.to ? (<>{format(customDateRange.from, "LLL dd, y")} - {format(customDateRange.to, "LLL dd, y")}</>) : (format(customDateRange.from, "LLL dd, y"))) : (<span>Pick a date range</span>)}
                                                        </span>
                                                    </Button>
                                                </PopoverTrigger>
                                                <PopoverContent className="w-auto p-0" align="start">
                                                    <Calendar initialFocus mode="range" defaultMonth={customDateRange?.from} selected={customDateRange} onSelect={setCustomDateRange} numberOfMonths={2} />
                                                </PopoverContent>
                                            </Popover>
                                        </div>

                                        <div>
                                            <Button
                                                className="h-10 w-full"
                                                disabled={isGenerating || !customDateRange?.from || !customDateRange?.to}
                                                onClick={handleGeneratePayroll}
                                                title={generateButtonText}
                                            >
                                                <PlayCircle className="mr-2 h-4 w-4 shrink-0" />
                                                <span className="truncate">{isGenerating ? 'Generating…' : generateButtonText}</span>
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        <TabsContent value="payroll" className="space-y-6 mt-6">
                            <Card className="overflow-hidden">
                            <CardHeader className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <CardTitle className="flex items-center gap-2 text-base">
                                            <Landmark className="h-4 w-4 text-primary" />
                                            Accounting Integration
                                        </CardTitle>
                                        {missingSystemAccounts.length === 0 ? (
                                            <Badge variant="outline" className="gap-1 border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                                <Check className="h-3 w-3" /> All Connected
                                            </Badge>
                                        ) : (
                                            <Badge variant="outline" className="gap-1 border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                                <AlertCircle className="h-3 w-3" /> {missingSystemAccounts.length} Missing
                                            </Badge>
                                        )}
                                    </div>
                                    <CardDescription className="mt-1">
                                        Payroll uses these accounts automatically. Open any account to inspect its ledger.
                                    </CardDescription>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {missingSystemAccounts.length > 0 && (
                                        <Button
                                            size="sm"
                                            variant="default"
                                            className="h-8 gap-1.5 shadow-sm"
                                            disabled={isProvisioningAccounts}
                                            onClick={() => handleAutoProvisionAccounts(false)}
                                        >
                                            {isProvisioningAccounts ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <Sparkles className="h-3.5 w-3.5" />
                                            )}
                                            <span>Auto-Link Missing Accounts</span>
                                        </Button>
                                    )}
                                    <Button asChild size="sm" variant="outline" className="h-8">
                                        <Link href="/dashboard/accounting/chart-of-accounts">
                                            Open Chart of Accounts
                                        </Link>
                                    </Button>
                                </div>
                            </CardHeader>

                            {missingSystemAccounts.length > 0 && (
                                <div className="mx-6 mb-4 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                                    <div className="flex items-start gap-2.5 sm:items-center">
                                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5 sm:mt-0" />
                                        <span>
                                            <strong>{missingSystemAccounts.length} standard account(s)</strong> are not yet in your Chart of Accounts ({missingSystemAccounts.map(a => `${a.code} · ${a.name}`).join(', ')}). Click Auto-Link or simply click Generate Payroll — missing accounts will be automatically created and linked seamlessly.
                                        </span>
                                    </div>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 shrink-0 border-amber-300 bg-white hover:bg-amber-100 hover:text-amber-950 dark:border-amber-700 dark:bg-amber-900/40"
                                        disabled={isProvisioningAccounts}
                                        onClick={() => handleAutoProvisionAccounts(false)}
                                    >
                                        {isProvisioningAccounts ? (
                                            <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                                        ) : (
                                            <Sparkles className="mr-1.5 h-3 w-3 text-amber-600 dark:text-amber-400" />
                                        )}
                                        Provision Now
                                    </Button>
                                </div>
                            )}

                            <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                                {payrollAccountLinks.map(({ label, account, icon: Icon }) => (
                                    <Link
                                        key={label}
                                        href={account
                                            ? `/dashboard/accounting/ledger-summary?accountId=${account.id}`
                                            : '/dashboard/accounting/chart-of-accounts'}
                                        className="group flex min-w-0 items-center gap-2.5 rounded-lg border border-border/70 bg-card px-3 py-2.5 transition-colors hover:border-primary/40 hover:bg-primary/[0.035]"
                                    >
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
                                            <Icon className="h-4 w-4" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[13px] font-semibold">{label}</span>
                                            <span className={cn("block truncate text-[11px]", account ? "text-muted-foreground" : "text-amber-700")}>
                                                {account ? `${account.code} · ${account.name}` : 'Not linked'}
                                            </span>
                                        </span>
                                        {account ? (
                                            <CheckCircle className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                        ) : (
                                            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                                        )}
                                    </Link>
                                ))}
                            </CardContent>
                            <div className="border-t border-border/60 bg-muted/20 px-6 py-3 text-xs text-muted-foreground">
                                Generation posts the gross salary, statutory payables, deductions, loan recovery, and net payable. Processing payment then debits net payable and credits cash.
                            </div>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                                <div>
                                    <CardTitle>Payroll History</CardTitle>
                                    <CardDescription>Review past payroll runs and access reports.</CardDescription>
                                </div>
                                <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center md:w-auto">
                                    <div className="relative w-full flex-1 md:w-[220px] md:flex-initial">
                                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            placeholder="Filter by Payroll ID..."
                                            className="pl-8"
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                        />
                                    </div>
                                    <div className="hidden items-center gap-2 md:flex">
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <Button id="date-filter" variant={"outline"} className={cn("w-full justify-start text-left font-normal md:w-[260px]", !runDateFilter && "text-muted-foreground")}>
                                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                                    {runDateFilter?.from ? (runDateFilter.to ? (<>{format(runDateFilter.from, "LLL dd, y")} - {format(runDateFilter.to, "LLL dd, y")}</>) : (format(runDateFilter.from, "LLL dd, y"))) : (<span>Filter by run date...</span>)}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-auto p-0" align="end">
                                                <Calendar initialFocus mode="range" defaultMonth={runDateFilter?.from} selected={runDateFilter} onSelect={setRunDateFilter} numberOfMonths={2} />
                                            </PopoverContent>
                                        </Popover>
                                        <Button variant="outline" onClick={() => setIsClearLogDialogOpen(true)} disabled={!payrollHistory || payrollHistory.length === 0}>
                                            <Trash2 className="mr-2 h-4 w-4" />
                                            Clear Logs
                                        </Button>
                                    </div>
                                    <div className="flex items-center gap-2 md:hidden">
                                        <div className="min-w-0 flex-1">
                                            <FilterSheet
                                                activeCount={runDateFilter?.from ? 1 : 0}
                                                onClear={() => setRunDateFilter(undefined)}
                                                title="Payroll history filters"
                                                description="Filter runs by their run date."
                                            >
                                                <div className="space-y-2">
                                                    <span className="text-xs font-medium text-muted-foreground">Run date</span>
                                                    <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
                                                        <Calendar
                                                            mode="range"
                                                            defaultMonth={runDateFilter?.from}
                                                            selected={runDateFilter}
                                                            onSelect={setRunDateFilter}
                                                            numberOfMonths={1}
                                                        />
                                                    </div>
                                                </div>
                                            </FilterSheet>
                                        </div>
                                        <Button
                                            variant="outline"
                                            onClick={() => setIsClearLogDialogOpen(true)}
                                            disabled={!payrollHistory || payrollHistory.length === 0}
                                            aria-label="Clear payroll logs"
                                            className="shrink-0"
                                        >
                                            <Trash2 className="h-4 w-4 sm:mr-2" />
                                            <span className="hidden sm:inline">Clear Logs</span>
                                        </Button>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="overflow-hidden rounded-lg border border-border/70">
                                    <Table>
                                        <TableHeader className="bg-muted/50">
                                            <TableRow className="hover:bg-transparent">
                                                <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Payrun ID</TableHead>
                                                <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Pay Period</TableHead>
                                                <TableHead className="hidden h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:table-cell">Employees</TableHead>
                                                <TableHead className="hidden h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground md:table-cell">Run Date</TableHead>
                                                <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total Payout</TableHead>
                                                <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Payment Status</TableHead>
                                                <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {filteredPayrollHistory.map((run) => {
                                                const payslipsList = run.payslips || [];
                                                const presentStaffCount = payslipsList.filter((p: any) => (p.daysPresent ?? p.daysWorked ?? 0) > 0).length;
                                                const totalGross = payslipsList.reduce((sum: number, p: any) => sum + Number(p.grossPay || 0), 0);
                                                const isLiveRun = run.status !== 'Completed' && run.accountingStatus !== 'Paid';
                                                const parsedRunDate = run.runDate ? parseISO(run.runDate) : null;
                                                const formattedRunDate = parsedRunDate && isValid(parsedRunDate)
                                                    ? format(parsedRunDate, 'MMM d, yyyy')
                                                    : run.runDate;

                                                return (
                                                    <TableRow key={run.id} className="group transition-colors hover:bg-muted/35">
                                                        <TableCell className="py-3">
                                                            <div className="flex flex-col gap-1">
                                                                <span className="font-mono text-xs font-semibold text-foreground">{run.id}</span>
                                                                {isLiveRun ? (
                                                                    <span className="inline-flex w-fit items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                                                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                                        Live
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-[11px] text-muted-foreground">Finalized</span>
                                                                )}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="py-3">
                                                            <div className="flex flex-col gap-1">
                                                                <span className="inline-flex w-fit items-center rounded-md border border-border/70 bg-muted/60 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                                                    {run.cutoff || 'Payroll'}
                                                                </span>
                                                                <span className="text-xs text-muted-foreground">{run.period}</span>
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="hidden py-3 sm:table-cell">
                                                            <div className="flex flex-col gap-0.5">
                                                                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground tabular-nums">
                                                                    <Users className="h-3.5 w-3.5 text-muted-foreground" />
                                                                    {payslipsList.length} staff
                                                                </div>
                                                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                                                    {presentStaffCount} with attendance
                                                                </span>
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="hidden py-3 text-xs font-medium text-foreground md:table-cell">
                                                            {formattedRunDate}
                                                        </TableCell>
                                                        <TableCell className="py-3 text-right">
                                                            <div className="flex flex-col items-end gap-0.5">
                                                                {(() => {
                                                                    const ledgerAccountId = run.paymentJournalEntryId
                                                                        ? (payrollAccounting.cash?.id || cashAccountId)
                                                                        : (payrollAccounting.accruedExpenses?.id || payrollAccounting.cash?.id || cashAccountId);
                                                                    const formattedPayout = `₱${run.totalPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                                                                    if (ledgerAccountId) {
                                                                        return (
                                                                            <Link
                                                                                href={`/dashboard/accounting/ledger-summary?accountId=${encodeURIComponent(ledgerAccountId)}`}
                                                                                title={run.paymentJournalEntryId ? 'Open Cash Settlement Ledger' : 'Open Payroll Payable Ledger'}
                                                                                className="inline-flex items-center justify-end gap-1 font-mono text-sm font-bold tabular-nums text-primary hover:underline"
                                                                            >
                                                                                <span>{formattedPayout}</span>
                                                                                <LinkIcon className="h-3.5 w-3.5 shrink-0" />
                                                                            </Link>
                                                                        );
                                                                    }
                                                                    return (
                                                                        <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                                                                            {formattedPayout}
                                                                        </span>
                                                                    );
                                                                })()}
                                                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                                                    Gross ₱{totalGross.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                </span>
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="py-3">
                                                            <div className="flex flex-col gap-1">
                                                                <Badge variant="outline" className={cn('w-fit gap-1.5 font-semibold', getStatusBadgeVariant(run.status))}>
                                                                    <span
                                                                        className={cn(
                                                                            'h-1.5 w-1.5 rounded-full',
                                                                            run.status === 'Completed' ? 'bg-green-600' : 'bg-yellow-600'
                                                                        )}
                                                                    />
                                                                    {run.status}
                                                                </Badge>
                                                                <span className="text-[11px] text-muted-foreground">
                                                                    {run.paymentJournalEntryId
                                                                        ? 'Cash settled'
                                                                        : run.journalEntryId
                                                                            ? 'Accrual posted'
                                                                            : 'Legacy run'}
                                                                </span>
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="py-3 text-right">
                                                            <DropdownMenu>
                                                                <DropdownMenuTrigger asChild>
                                                                    <Button variant="default" size="icon" className="h-8 w-8 bg-primary text-primary-foreground shadow-sm hover:bg-primary/90">
                                                                        <MoreHorizontal className="h-4 w-4" />
                                                                    </Button>
                                                                </DropdownMenuTrigger>
                                                                <DropdownMenuContent align="end">
                                                                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                                                                    <DropdownMenuItem onClick={() => handleViewDetails(run)}>
                                                                        <Eye className="mr-2 h-4 w-4" /> View Details
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuItem
                                                                        onClick={() => handleProcessPayment(run)}
                                                                        disabled={!canProcessPayrollPayment(run)}
                                                                    >
                                                                        <DollarSign className="mr-2 h-4 w-4" /> Process Payment
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuSeparator />
                                                                    <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setRunToDelete(run)}>
                                                                        <Trash2 className="mr-2 h-4 w-4" /> Delete Run
                                                                    </DropdownMenuItem>
                                                                </DropdownMenuContent>
                                                            </DropdownMenu>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                            {filteredPayrollHistory.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                                                        {searchTerm ? 'No results found for your search.' : 'No payroll history found.'}
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="payslip">
                        <PayrollPayslipTab payrollHistory={livePayrollHistory || []} employees={employees || []} />
                    </TabsContent>

                    <TabsContent value="report">
                        <PayrollReportTab payrollHistory={livePayrollHistory || []} />
                    </TabsContent>

                </Tabs>
            </div>
            <Toaster />
            <Dialog open={isDetailsModalOpen} onOpenChange={setIsDetailsModalOpen}>
                <DialogContent className="sm:max-w-4xl">
                    <DialogHeader>
                        <div className="flex flex-wrap items-center gap-2.5 pr-8">
                            <DialogTitle>Payroll Details: {activeSelectedPayrollRun?.id}</DialogTitle>
                            {selectedRunIsLive && (
                                <Badge
                                    variant="outline"
                                    className={attendanceSynced
                                        ? "gap-1.5 border-emerald-500/30 bg-emerald-500/10 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                                        : "gap-1.5 border-amber-500/30 bg-amber-500/10 text-[10px] font-semibold text-amber-700 dark:text-amber-300"}
                                >
                                    <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${attendanceSynced ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                                    {attendanceSynced ? 'Live • Attendance Synced' : 'Live • No Attendance In Period'}
                                </Badge>
                            )}
                        </div>
                        <DialogDescription>
                            For pay period: {activeSelectedPayrollRun?.period}.
                            A total of {activeSelectedPayrollRun?.payslips?.length || 0} employees were processed.
                            Hours, tardiness, absences, overtime, holiday pay and night differential are read live from the Daily Attendance Record.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="relative mt-4">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Search by name, email, or Emp. No...."
                            className="pl-9"
                            value={modalSearchTerm}
                            onChange={(e) => setModalSearchTerm(e.target.value)}
                        />
                    </div>
                    <div className='max-h-[60vh] overflow-y-auto pr-2 mt-4 space-y-4'>
                        {filteredPayslipsInModal.map((p: any) => (
                            <div key={`${activeSelectedPayrollRun?.id}-${p.employeeId}`} className='mb-4'>
                                <div className="grid grid-cols-[1fr_auto] items-center p-3 bg-muted/50 rounded-t-lg">
                                    <div className='flex items-center gap-3'>
                                        <Avatar className="h-10 w-10">
                                            <AvatarImage src={p.profilePicture || `https://placehold.co/40x40.png`} data-ai-hint="person face" />
                                            <AvatarFallback>{p.employeeName.split(' ').map((n: string) => n[0]).join('')}</AvatarFallback>
                                        </Avatar>
                                        <div>
                                            <div className="font-semibold">{p.employeeName}</div>
                                            <div className="text-sm text-muted-foreground">
                                                Emp. No. {(p.empNo || '').trim() || '—'} | {p.employeeEmail}
                                            </div>
                                        </div>
                                    </div>
                                    <div className='text-right text-sm'>
                                        <div className='text-muted-foreground'>Monthly Salary</div>
                                        <div className='font-semibold'>₱{(p.monthlySalary || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                                    </div>
                                </div>
                                <div className='p-4 border rounded-b-lg'>
                                    <div className='grid grid-cols-1 md:grid-cols-3 gap-6 text-sm'>
                                        <div className='space-y-2'>
                                            <h4 className='font-semibold text-base mb-2'>Earnings</h4>
                                            <div className='flex justify-between'><span>Basic Pay:</span> <span>₱{p.basePay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <div className='flex justify-between'>
                                                <span>Overtime ({formatMinutes(p.totalOvertimeMinutes)}):</span>
                                                <span>₱{p.overtimePay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                            </div>
                                            {(p.totalOvertimeMinutes || 0) > 0 && (
                                                <p className='-mt-1 text-[10px] text-muted-foreground'>
                                                    {formatMinutes(p.totalOvertimeMinutes)} beyond {p.workHoursPerDay ?? 8}h/day × ₱{(p.overtimeRate || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/hr ({p.overtimePremiumPercent ?? 25}% premium)
                                                </p>
                                            )}
                                            <div className='flex justify-between'>
                                                <span>Holiday Pay{(p.workedHolidayDays || 0) > 0 ? ` (${p.workedHolidayDays}d)` : ''}:</span>
                                                <span>₱{p.holidayPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                            </div>
                                            {Array.isArray(p.holidayDays) && p.holidayDays.length > 0 ? (
                                                <ul className='-mt-1 space-y-0.5 text-[10px] text-muted-foreground'>
                                                    {p.holidayDays.map((holiday: any, i: number) => (
                                                        <li key={`${holiday.dateKey}-${i}`} className='flex items-start justify-between gap-2'>
                                                            <span className='min-w-0 truncate'>
                                                                {format(parseISO(holiday.dateKey), 'MMM d')} · {holiday.name}{' '}
                                                                <span className='rounded border border-border/70 px-1 text-[9px] font-semibold uppercase tracking-wide'>
                                                                    {holidayTypeShortLabel(holiday.type)}
                                                                </span>
                                                            </span>
                                                            <span className='shrink-0 font-mono'>
                                                                {!holiday.worked
                                                                    ? 'Paid day off'
                                                                    : Number(holiday.amount) > 0
                                                                        ? `+₱${Number(holiday.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                                                        : 'No premium'}
                                                            </span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : (p.workedHolidayDays || 0) > 0 && (
                                                <p className='-mt-1 text-[10px] text-muted-foreground'>
                                                    {(p.attendanceDays || [])
                                                        .filter((day: any) => day.holidayName && day.status === 'Present')
                                                        .map((day: any) => `${format(parseISO(day.dateKey), 'MMM d')} · ${day.holidayName}`)
                                                        .join(', ') || `${p.workedHolidayDays} holiday day(s) worked`}
                                                </p>
                                            )}
                                            <div className='flex justify-between'>
                                                <span>Night Differential ({formatMinutes(p.totalNightMinutes || 0)}):</span>
                                                <span>₱{p.nightDifferential.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                            </div>
                                            {(p.totalNightMinutes || 0) > 0 && (
                                                <p className='-mt-1 text-[10px] text-muted-foreground'>
                                                    {formatMinutes(p.totalNightMinutes)} inside 22:00–06:00 × ₱{(p.nightDifferentialRate || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/hr ({p.nightPremiumPercent ?? 10}% premium)
                                                </p>
                                            )}
                                            {(p.rgotPay || 0) > 0 && (
                                                <div className='flex justify-between'><span>Regular OT ({formatMinutes(p.totalRgotMinutes || 0)}):</span> <span>₱{(p.rgotPay || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            )}
                                            {(p.rdotPay || 0) > 0 && (
                                                <div className='flex justify-between'><span>Rest Day Work ({formatMinutes(p.totalRdotMinutes || 0)}):</span> <span>₱{(p.rdotPay || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            )}
                                            {(p.rdnotPay || 0) > 0 && (
                                                <div className='flex justify-between'><span>Rest Day Night OT ({formatMinutes(p.totalRdnotMinutes || 0)}):</span> <span>₱{(p.rdnotPay || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            )}
                                            {(p.hdotPay || 0) > 0 && (
                                                <div className='flex justify-between'><span>Holiday OT ({formatMinutes(p.totalHdotMinutes || 0)}):</span> <span>₱{(p.hdotPay || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            )}
                                            <Separator className="my-2" />
                                            {p.allowances.map((a: any, i: number) => (
                                                <div key={i} className='flex justify-between'><span>{a.name}:</span> <span>₱{a.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            ))}
                                            <Separator className="my-2" />
                                            <div className='flex justify-between font-bold'><span>Gross Pay:</span> <span>₱{p.grossPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                        </div>
                                        <div className='space-y-2'>
                                            <h4 className='font-semibold text-base mb-2'>Deductions</h4>
                                            <div className='flex justify-between'><span>Withholding Tax:</span> <span>- ₱{p.withholdingTax.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <Separator />
                                            <h5 className='font-medium text-muted-foreground pt-1'>Statutory</h5>
                                            <div className='flex justify-between'><span>SSS Contribution:</span> <span>- ₱{p.sssContribution.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <div className='flex justify-between'><span>PhilHealth:</span> <span>- ₱{p.philhealthContribution.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <div className='flex justify-between'><span>Pag-IBIG:</span> <span>- ₱{p.pagibigContribution.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <Separator />
                                            <h5 className='font-medium text-muted-foreground pt-1'>Attendance-related</h5>
                                            <div className='flex justify-between'><span>Tardiness ({formatMinutes(p.totalLateMinutes)}):</span> <span>- ₱{p.lateDeductions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <div className='flex justify-between'><span>Early Leaving ({formatMinutes(p.totalEarlyLeavingMinutes)}):</span> <span>- ₱{p.earlyLeavingDeductions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <div className='flex justify-between'><span>Absences ({p.daysAbsent || 0}d):</span> <span>- ₱{(p.absenceDeductions || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <Separator />
                                            <h5 className='font-medium text-muted-foreground pt-1'>Other</h5>
                                            {p.otherDeductions.map((d: any, i: number) => (
                                                <div key={i} className='flex justify-between'><span>{d.name}:</span> <span>- ₱{d.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            ))}
                                            {p.loanPayments.map((l: any, i: number) => (
                                                <div key={i} className='flex justify-between'><span>{l.name}:</span> <span>- ₱{l.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            ))}
                                        </div>
                                        <div className='space-y-2 md:pl-6 md:border-l'>
                                            <h4 className='font-semibold text-base mb-2'>Summary</h4>
                                            <div className='flex justify-between'><span>Gross Pay:</span> <span className='font-medium'>₱{p.grossPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <div className='flex justify-between'><span>Total Deductions:</span> <span className='font-medium'>- ₱{p.totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <Separator className='my-2' />
                                            <div className='flex justify-between items-center text-lg'>
                                                <span className='font-bold'>Net Pay:</span>
                                                <span className='font-bold text-primary'>₱{p.netPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                            </div>
                                            <Separator className='my-4' />
                                            <h4 className='font-semibold text-base mb-2'>Attendance</h4>
                                            <div className='flex justify-between'><span>Days Present:</span> <span className='font-medium'>{p.daysPresent ?? p.daysWorked} ({formatTotalWorkTime(p.presentWorkHours ?? p.totalWorkHours)})</span></div>
                                            <div className='flex justify-between'><span>Days Absent:</span> <span className='font-medium'>{p.daysAbsent} ({formatTotalWorkTime(p.absentHours)})</span></div>
                                            <div className='flex justify-between'><span>Scheduled Work Days:</span> <span className='font-medium'>{p.scheduledWorkDays ?? '—'}</span></div>
                                            <div className='flex justify-between'><span>Paid Leaves:</span> <span className='font-medium'>{p.paidLeaveDays} day(s)</span></div>
                                            {(p.paidHolidayDays || 0) > 0 && (
                                                <div className='flex justify-between'><span>Paid Holidays:</span> <span className='font-medium'>{p.paidHolidayDays} day(s)</span></div>
                                            )}
                                            {(p.totalNightMinutes || 0) > 0 && (
                                                <div className='flex justify-between'><span>Night Hours (22:00–06:00):</span> <span className='font-medium'>{formatMinutes(p.totalNightMinutes)}</span></div>
                                            )}
                                            {selectedRunIsLive && (p.daysPresent ?? 0) === 0 && (
                                                <p className='pt-1 text-xs text-amber-600 dark:text-amber-400'>
                                                    No punches on file for this period — absences were computed from the work schedule.
                                                </p>
                                            )}
                                            {Array.isArray(p.attendanceDays) && p.attendanceDays.length > 0 ? (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => setAttendanceDetailPayslip(p)}
                                                    className="mt-2 h-8 w-full justify-between rounded-lg border-border/80 bg-muted/30 px-2.5 text-[11px] font-medium hover:bg-muted/60 hover:border-primary/40"
                                                >
                                                    <span className="flex items-center gap-1.5 truncate">
                                                        <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                                                        <span className="truncate">
                                                            Attendance detail ({p.daysPresent ?? 0} present · {p.attendanceDays.length} day(s))
                                                        </span>
                                                    </span>
                                                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                                </Button>
                                            ) : null}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                        {filteredPayslipsInModal.length === 0 && (
                            <div className="text-center text-muted-foreground py-10">
                                No employees found for "{modalSearchTerm}".
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
            <Dialog open={!!attendanceDetailPayslip} onOpenChange={(open) => { if (!open) setAttendanceDetailPayslip(null); }}>
                <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col gap-3">
                    {(() => {
                        const liveSlip =
                            activeSelectedPayrollRun?.payslips?.find(
                                (s: any) =>
                                    s.employeeId === attendanceDetailPayslip?.employeeId ||
                                    s.numericId === attendanceDetailPayslip?.numericId
                            ) || attendanceDetailPayslip;
                        if (!liveSlip) return null;
                        const days: any[] = Array.isArray(liveSlip.attendanceDays) ? liveSlip.attendanceDays : [];
                        return (
                            <>
                                <DialogHeader className="pb-1">
                                    <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                                        <div className="flex items-center gap-2.5">
                                            <Avatar className="h-9 w-9 border">
                                                <AvatarImage src={liveSlip.profilePicture || `https://picsum.photos/seed/${liveSlip.employeeId}/80/80`} alt={liveSlip.employeeName} />
                                                <AvatarFallback className="text-xs">{liveSlip.employeeName?.charAt(0) || 'E'}</AvatarFallback>
                                            </Avatar>
                                            <div>
                                                <DialogTitle className="text-base leading-tight">{liveSlip.employeeName}</DialogTitle>
                                                <DialogDescription className="text-xs mt-0.5">
                                                    Emp. No. {(liveSlip.empNo || '').trim() || '—'} · Period: {activeSelectedPayrollRun?.period || '—'}
                                                </DialogDescription>
                                            </div>
                                        </div>
                                        <Badge variant="outline" className="text-[11px] font-medium">
                                            {liveSlip.daysPresent ?? 0} present · {days.length} day(s)
                                        </Badge>
                                    </div>
                                </DialogHeader>

                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                    <div className="rounded-lg border bg-muted/25 px-2.5 py-2">
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Present</div>
                                        <div className="text-xs font-semibold tabular-nums mt-0.5">
                                            {liveSlip.daysPresent ?? 0}d ({formatTotalWorkTime(liveSlip.presentWorkHours ?? liveSlip.totalWorkHours ?? 0)})
                                        </div>
                                    </div>
                                    <div className="rounded-lg border bg-muted/25 px-2.5 py-2">
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Absent</div>
                                        <div className="text-xs font-semibold tabular-nums mt-0.5">
                                            {liveSlip.daysAbsent ?? 0}d ({formatTotalWorkTime(liveSlip.absentHours || 0)})
                                        </div>
                                    </div>
                                    <div className="rounded-lg border bg-muted/25 px-2.5 py-2">
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Overtime</div>
                                        <div className="text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                                            {formatMinutes(liveSlip.totalOvertimeMinutes || 0)}
                                        </div>
                                    </div>
                                    <div className="rounded-lg border bg-muted/25 px-2.5 py-2">
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Late / Early</div>
                                        <div className="text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                                            {formatMinutes(liveSlip.totalLateMinutes || 0)} / {formatMinutes(liveSlip.totalEarlyLeavingMinutes || 0)}
                                        </div>
                                    </div>
                                    <div className="rounded-lg border bg-muted/25 px-2.5 py-2">
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Night Diff</div>
                                        <div className="text-xs font-semibold tabular-nums mt-0.5">
                                            {formatMinutes(liveSlip.totalNightMinutes || 0)}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex-1 overflow-auto rounded-lg border border-border/70">
                                    <Table className="w-full border-collapse">
                                        <TableHeader className="sticky top-0 z-10 bg-muted">
                                            <TableRow className="border-b border-border hover:bg-muted">
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider">Date</TableHead>
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider">Status</TableHead>
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider">Shift</TableHead>
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider">In – Out</TableHead>
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider text-right">Hours</TableHead>
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider text-right">OT</TableHead>
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider text-right">Late</TableHead>
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider text-right">Early</TableHead>
                                                <TableHead className="h-8 py-1.5 text-[10px] uppercase tracking-wider text-right">Night</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {days.map((day: any) => (
                                                <TableRow key={day.dateKey} className="border-b border-border/50 text-[11px] hover:bg-muted/30">
                                                    <TableCell className="py-1.5 font-medium tabular-nums whitespace-nowrap">
                                                        {format(parseISO(day.dateKey), 'MMM d')} <span className="text-muted-foreground">({day.dayName})</span>
                                                    </TableCell>
                                                    <TableCell className="py-1.5 whitespace-nowrap">
                                                        <span
                                                            className={cn(
                                                                "inline-flex items-center rounded-sm px-1.5 py-0.5 text-[10px] font-semibold",
                                                                day.status === 'Present'
                                                                    ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                                                                    : day.status === 'Paid Leave' || day.status === 'Holiday'
                                                                        ? "bg-sky-500/10 text-sky-600 border border-sky-500/20"
                                                                        : "bg-rose-500/10 text-rose-600 border border-rose-500/20"
                                                            )}
                                                        >
                                                            {day.status}
                                                        </span>
                                                        {day.holidayName && (
                                                            <span className="ml-1.5 text-[10px] text-muted-foreground">{day.holidayName}</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="py-1.5 text-muted-foreground tabular-nums whitespace-nowrap">{day.shiftWindow || '—'}</TableCell>
                                                    <TableCell className="py-1.5 font-mono tabular-nums whitespace-nowrap">
                                                        {day.clockIn ? `${day.clockIn} – ${day.clockOut || 'running'}` : '—'}
                                                    </TableCell>
                                                    <TableCell className="py-1.5 text-right font-mono tabular-nums font-semibold">
                                                        {day.workedMinutes > 0 ? formatMinutes(day.workedMinutes) : '—'}
                                                    </TableCell>
                                                    <TableCell className="py-1.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                                                        {(day.overtimeMinutes || 0) > 0 ? formatMinutes(day.overtimeMinutes) : '—'}
                                                    </TableCell>
                                                    <TableCell className="py-1.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                                                        {(day.lateMinutes || 0) > 0 ? formatMinutes(day.lateMinutes) : '—'}
                                                    </TableCell>
                                                    <TableCell className="py-1.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                                                        {(day.earlyLeavingMinutes || 0) > 0 ? formatMinutes(day.earlyLeavingMinutes) : '—'}
                                                    </TableCell>
                                                    <TableCell className="py-1.5 text-right font-mono tabular-nums text-muted-foreground">
                                                        {(day.nightMinutes || 0) > 0 ? formatMinutes(day.nightMinutes) : '—'}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </>
                        );
                    })()}
                </DialogContent>
            </Dialog>
            <AlertDialog open={isClearLogDialogOpen} onOpenChange={setIsClearLogDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. This will permanently delete all payroll history logs along with their linked ledger journal entries and reverse affected account balances.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleClearLogs} className="bg-destructive hover:bg-destructive/90">
                            Yes, delete all
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <AlertDialog open={!!runToDelete} onOpenChange={(open) => !open && setRunToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. This will permanently delete the payroll run <span className="font-semibold">{runToDelete?.id}</span>, remove its linked ledger journal entries (including Accrued Expenses), and reverse affected account balances.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteRun} className="bg-destructive hover:bg-destructive/90">
                            Yes, delete it
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}

