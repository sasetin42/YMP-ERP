'use client';

import { StatCard } from '@/components/stat-card';

import { useState, useEffect, useMemo, useCallback } from 'react';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { MoreHorizontal, PlayCircle, Calendar as CalendarIcon, FileDown, Eye, Download, Search, Trash2, DollarSign, AlertCircle, CheckCircle, Users, Loader2, Link as LinkIcon } from "lucide-react";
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, parseISO, isWithinInterval, subMonths, setDate, differenceInMilliseconds, parse, isSameDay, isAfter, differenceInMinutes, lastDayOfMonth } from 'date-fns';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PayrollReportTab } from '@/components/payroll-report-tab';
import { PayrollPayslipTab } from '@/components/payroll-payslip-tab';
import { useCollection, setDocument, deleteDocument, updateDocument, addDocument, writeBatchOperation } from '@/lib/firestore';
import type { PayrollRun } from '@/lib/payrollData';
import type { Holiday } from '@/lib/holidayData';
import Link from 'next/link';


import { formatMinutes, calculateBreakHours, calculateShiftMetrics } from '@/lib/attendance-logic';
import { approvedOvertimeMinutesByDate, creditedOvertimeMinutes } from '@/lib/overtime-requests';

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

    const { data: salaryConfigData, loading: loadingSalaryConfig } = useCollection<any>('salaryConfig');
    const { data: payrollHistory, loading: loadingHistory } = useCollection<PayrollRun>('payrollHistory');
    const { data: employees, loading: loadingEmployees } = useCollection<any>('employees');
    const { data: shiftTemplates, loading: loadingShifts } = useCollection<any>('shifts');
    const { data: leaveRequests, loading: loadingLeaves } = useCollection<any>('leaveRequests');
    const { data: chartOfAccounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: dailyAttendance, loading: loadingAttendance } = useCollection<any>('dailyAttendance');
    const { data: sssContributionTable } = useCollection<any>('sssContributions');
    const { data: philhealthContributionConfigData } = useCollection<any>('philhealthContributions');
    const { data: pagibigContributionConfigData } = useCollection<any>('pagibigContributions');
    const { data: withholdingTaxTable } = useCollection<any>('withholdingTaxBrackets');
    const { data: holidays } = useCollection<Holiday>('holidays');

    const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
    const [selectedPayrollRun, setSelectedPayrollRun] = useState<any | null>(null);
    const [modalSearchTerm, setModalSearchTerm] = useState('');

    const [searchTerm, setSearchTerm] = useState('');
    const [runDateFilter, setRunDateFilter] = useState<DateRange | undefined>();
    const [isClearLogDialogOpen, setIsClearLogDialogOpen] = useState(false);
    const [runToDelete, setRunToDelete] = useState<any | null>(null);

    const { toast } = useToast();
    const { data: overtimeRequests } = useCollection<any>('overtimeRequests');

    const salaryConfig = useMemo(() => salaryConfigData?.[0] || {}, [salaryConfigData]);
    const philhealthContributionConfig = useMemo(() => philhealthContributionConfigData?.[0] || {}, [philhealthContributionConfigData]);
    const pagibigContributionConfig = useMemo(() => pagibigContributionConfigData?.[0] || {}, [pagibigContributionConfigData]);

    const cashAccountId = useMemo(() => {
        if (!chartOfAccounts) return null;
        const cashAccount = chartOfAccounts.find(acc => acc.code === SYSTEM_ACCOUNTS.CASH);
        return cashAccount ? cashAccount.id : null;
    }, [chartOfAccounts]);


    const latestRunAnalytics = useMemo(() => {
        if (!payrollHistory || payrollHistory.length === 0) {
            return { totalBasicPay: 0, totalDeductions: 0, totalNetPay: 0, totalEmployees: 0 };
        }
        const latestRun = [...payrollHistory].sort((a, b) => new Date(b.runDate).getTime() - new Date(a.runDate).getTime())[0];
        const payslips = latestRun.payslips || [];

        const totalBasicPay = payslips.reduce((acc: number, p: any) => acc + p.basePay, 0);
        const totalDeductions = payslips.reduce((acc: number, p: any) => acc + p.totalDeductions, 0);
        const totalNetPay = payslips.reduce((acc: number, p: any) => acc + p.netPay, 0);
        const totalEmployees = payslips.length;

        return { totalBasicPay, totalDeductions, totalNetPay, totalEmployees };

    }, [payrollHistory]);

    const kpiData = [
        { title: "Total Basic Pay", value: `₱${latestRunAnalytics.totalBasicPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, icon: DollarSign, description: "Basic pay in the latest payroll run.", color: "text-primary" },
        { title: "Total Deductions", value: `₱${latestRunAnalytics.totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, icon: AlertCircle, description: "Statutory and company deductions.", color: "text-warning" },
        { title: "Total Net Pay", value: `₱${latestRunAnalytics.totalNetPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, icon: CheckCircle, description: "Take-home pay for the latest run.", color: "text-success" },
        { title: "Total Employees", value: latestRunAnalytics.totalEmployees.toString(), icon: Users, description: "Payslips included in the latest run.", color: "text-primary" },
    ];


    const handleGeneratePayroll = useCallback(async () => {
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
                    startDate = setDate(selectedMonth, 1);
                    endDate = setDate(selectedMonth, 15);
                    cutoffType = '1st Cutoff';
                } else {
                    startDate = setDate(selectedMonth, 16);
                    endDate = lastDayOfMonth(selectedMonth);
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
        const existingRun = (payrollHistory || []).find(run => {
            const runMonth = format(parseISO(run.runDate), 'yyyy-MM');
            if (cutoffType === 'Monthly' && run.cutoff === 'Monthly' && runMonth === format(selectedMonth, 'yyyy-MM')) {
                return true;
            }
            if (cutoffType === '1st Cutoff' && run.cutoff === '1st Cutoff' && runMonth === format(selectedMonth, 'yyyy-MM')) {
                return true;
            }
            if (cutoffType === '2nd Cutoff' && run.cutoff === '2nd Cutoff' && runMonth === format(selectedMonth, 'yyyy-MM')) {
                return true;
            }
            return false;
        });

        if (existingRun) {
            toast({
                variant: 'destructive',
                title: "Duplicate Payroll Run",
                description: `A payroll for ${format(selectedMonth, 'MMMM yyyy')} (${cutoffType}) has already been generated.`,
            });
            return;
        }

        const activeEmployees = (employees || []).filter(e => e.status === 'Active' || e.status === 'On Leave');

        const periodDays = eachDayOfInterval({ start: startDate, end: endDate });
        const totalWorkDaysInPeriod = periodDays.filter(day => getDay(day) !== 0).length; // Excluding Sundays

        const attendanceMap = new Map((dailyAttendance || []).map(rec => [rec.id, rec]));
        const holidayMap = new Map((holidays || []).map(h => [format(parseISO(h.date), 'yyyy-MM-dd'), h]));

        const payslips = activeEmployees.map(employee => {
            const {
                monthlyBasicSalary = 0,
                dailyRate = 0,
                hourlyRate = 0,
                overtimePay: overtimeRate = 0
            } = employee;

            let totalLateMinutes = 0;
            let totalEarlyLeavingMinutes = 0;
            let totalOvertimeMinutes = 0;
            let daysWorked = 0;
            let totalWorkHours = 0;
            let paidLeaveDays = 0;
            let holidayPay = 0;
            let totalNightShifts = 0;

            const employeeApprovedLeaves = (leaveRequests || []).filter(
                (req: any) => req.employeeName === employee.name && req.status === 'Approved'
            );

            periodDays.forEach(day => {
                if (getDay(day) === 0) return;

                const dateKey = format(day, 'yyyy-MM-dd');
                const dayAttendanceData = attendanceMap.get(dateKey);
                const attendance = dayAttendanceData?.[employee.id];
                const holidayInfo = holidayMap.get(dateKey);

                const isOnLeave = employeeApprovedLeaves.some((leave: any) =>
                    isWithinInterval(day, { start: parseISO(leave.startDate), end: parseISO(leave.endDate) })
                );

                if (isOnLeave) {
                    paidLeaveDays++;
                    daysWorked++;
                    totalWorkHours += salaryConfig.workHoursPerDay || 8;
                    return;
                }

                if (holidayInfo && !attendance?.clockIn) {
                    // Paid holiday, not worked
                    if (holidayInfo.type === 'Regular') {
                        daysWorked++;
                        totalWorkHours += salaryConfig.workHoursPerDay || 8;
                    }
                    return; // No work, no further calcs
                }

                // Resolve Shifts
                const dayShift = attendance?.dayShift || (attendance?.clockIn ? { clockIn: attendance.clockIn, clockOut: attendance.clockOut } : null);
                const nightShift = attendance?.nightShift;

                if (!dayShift && !nightShift) return;

                const shiftTemplate = (shiftTemplates || []).find((s: any) => s.name === employee.shift);

                // Metrics
                const dayMetrics = calculateShiftMetrics(dayShift?.clockIn, dayShift?.clockOut, dateKey, shiftTemplate, salaryConfig);
                const nightMetrics = calculateShiftMetrics(nightShift?.clockIn, nightShift?.clockOut, dateKey, null, salaryConfig);
                // Approved Overtime Requests for this employee, indexed by work date.
                const approvedOvertimeByDate = approvedOvertimeMinutesByDate(overtimeRequests, employee);

                // Accumulate Days Worked (1 shift = 1 day credit logic?)
                if (dayMetrics.clockIn) daysWorked++;
                if (nightMetrics.clockIn) {
                    daysWorked++;
                    totalNightShifts++;
                }

                const dailyTotalMins = (dayMetrics.netWorkMinutes || 0) + (nightMetrics.netWorkMinutes || 0);
                const dailyTotalHours = dailyTotalMins / 60;

                totalWorkHours += dailyTotalHours;

                // Holiday Pay Calculation
                if (holidayInfo) {
                    const shiftsCount = (dayMetrics.clockIn ? 1 : 0) + (nightMetrics.clockIn ? 1 : 0);
                    const premiumRate = holidayInfo.type === 'Regular' ? (salaryConfig.premiums?.holiday || 100) / 100 : 0.30;
                    holidayPay += (dailyRate * premiumRate) * shiftsCount;
                }

                // Deductions / OT Summation
                totalLateMinutes += (dayMetrics.lateMinutes || 0) + (nightMetrics.lateMinutes || 0);
                totalEarlyLeavingMinutes += (dayMetrics.earlyLeavingMinutes || 0) + (nightMetrics.earlyLeavingMinutes || 0);
                totalOvertimeMinutes += creditedOvertimeMinutes(dayMetrics.overtimeMinutes || 0, approvedOvertimeByDate.get(dateKey) || 0);
            });
            const daysAbsent = totalWorkDaysInPeriod - daysWorked;
            const absentHours = daysAbsent * (salaryConfig.workHoursPerDay || 8);

            const basePayForPeriod = (employee.salaryType === 'Semi-Monthly' || employee.salaryType === 'Monthly') ? monthlyBasicSalary / 2 : dailyRate * daysWorked;

            const lateDeductions = totalLateMinutes * (salaryConfig.lateDeductionPerMinute || 0);
            const earlyLeavingDeductions = totalEarlyLeavingMinutes * (salaryConfig.earlyLeavingDeductionPerMinute || 0);
            const overtimePay = (totalOvertimeMinutes / 60) * overtimeRate;

            // --- MANUAL ADJUSTMENTS CALCULATION ---
            let totalRgotMinutes = 0;
            let totalRdotMinutes = 0;
            let totalRdnotMinutes = 0;
            let totalHdotMinutes = 0;

            periodDays.forEach(day => {
                const dateKey = format(day, 'yyyy-MM-dd');
                const rec = attendanceMap.get(dateKey)?.[employee.id];
                if (rec) {
                    if (rec.manualRgot) totalRgotMinutes += (rec.manualRgot || 0);
                    if (rec.manualRdot) totalRdotMinutes += (rec.manualRdot || 0);
                    if (rec.manualRdnot) totalRdnotMinutes += (rec.manualRdnot || 0);
                    if (rec.manualHdot) totalHdotMinutes += (rec.manualHdot || 0);
                }
            });

            // Calculate Pay for Manual Adjustments (Using standard PH rates if not configured)
            // RGOT: 125% of Hourly Rate
            const rgotPay = (totalRgotMinutes / 60) * hourlyRate * 1.25;
            // RDOT: 130% of Hourly Rate (Assuming just RD work). If strictly RD OT on top of 8hrs, it's 169%. 
            // User prompt says "Rest Day / Rest Day Overtime". We'll use 130% as base for "Rest Day Work" usually recorded here.
            const rdotPay = (totalRdotMinutes / 60) * hourlyRate * 1.30;
            // RDNOT: Rest Day Night OT. 130% * 1.1 = 143%? Or 169% * 1.1? 
            // Let's assume Rest Day Night Diff = 130% * 1.1 = 1.43 multiplier.
            const rdnotPay = (totalRdnotMinutes / 60) * hourlyRate * 1.43;
            // HDOT: Holiday OT. Regular Holiday OT is 260%. Special is 169%. 
            // We'll treat generic HDOT as Regular Holiday OT (High Value) = 260% or at least 200%. Let's go with 200% (Double Pay) for safety, or 2.6 if confirmed OT.
            // Let's use 2.0 (Double Pay) as safe default for "Holiday Work".
            const hdotPay = (totalHdotMinutes / 60) * hourlyRate * 2.0;

            const totalManualAdjustmentPay = rgotPay + rdotPay + rdnotPay + hdotPay;

            // Night Differential: Based on actual Night Shifts worked (Double Shift support)
            // Assuming Night Diff Premium applies to the whole night shift daily rate
            const nightDiffPremiumRate = (salaryConfig.premiums?.nightShift || 10) / 100;
            const nightDifferential = totalNightShifts * dailyRate * nightDiffPremiumRate;

            const deductionDivisor = (payrollType === 'semi-monthly') ? 2 : 1;

            const allowances = (employee.assignedAllowances || []).map((item: any) => ({
                name: item.name,
                amount: item.type === 'Percentage' ? basePayForPeriod * (item.amount / 100) : item.amount / deductionDivisor,
            }));
            const totalAllowances = allowances.reduce((sum: number, item: any) => sum + item.amount, 0);

            // Add Manual Adjustment Pay to Gross
            const grossPay = basePayForPeriod + overtimePay + holidayPay + nightDifferential + totalAllowances + totalManualAdjustmentPay;

            // SSS Calculation
            const sssBracket = (sssContributionTable || []).find(r => monthlyBasicSalary >= r.from && monthlyBasicSalary < r.to);
            const sssContribution = sssBracket ? (sssBracket.employeeShare || 0) / deductionDivisor : 0;

            // PhilHealth Calculation
            let philhealthContribution = 0;
            if (philhealthContributionConfig?.rate && philhealthContributionConfig.employeeShareRatio) {
                const minSalary = philhealthContributionConfig.minSalary || 0;
                const maxSalary = philhealthContributionConfig.maxSalary || Infinity;
                const philhealthBase = Math.max(minSalary, Math.min(monthlyBasicSalary, maxSalary));
                const totalPremium = philhealthBase * (philhealthContributionConfig.rate || 0);
                philhealthContribution = (totalPremium * (philhealthContributionConfig.employeeShareRatio || 0)) / deductionDivisor;
            }

            // Pag-IBIG Calculation
            let pagibigContribution = 0;
            if (pagibigContributionConfig?.brackets) {
                const bracket = pagibigContributionConfig.brackets.find((b: any) => monthlyBasicSalary >= b.from && monthlyBasicSalary <= b.to);
                if (bracket) {
                    const salaryBase = bracket.cap ? Math.min(monthlyBasicSalary, bracket.cap) : monthlyBasicSalary;
                    pagibigContribution = (salaryBase * (bracket.employeeRate || 0)) / deductionDivisor;
                }
            }

            // Withholding Tax Calculation
            const statutoryDeductionsForMonth = (sssBracket ? (sssBracket.employeeShare || 0) : 0) + philhealthContribution * 2 + pagibigContribution * 2;
            const taxableIncomeForMonth = monthlyBasicSalary - statutoryDeductionsForMonth;
            const taxBracket = (withholdingTaxTable || []).find(b => taxableIncomeForMonth >= b.from && taxableIncomeForMonth < b.to);
            let withholdingTax = 0;
            if (taxBracket) {
                const taxForMonth = (taxBracket.fixed + ((taxableIncomeForMonth - taxBracket.excessOver) * taxBracket.rate));
                withholdingTax = taxForMonth / deductionDivisor;
            }

            const totalStatutoryDeductions = sssContribution + philhealthContribution + pagibigContribution;
            const otherDeductions = (employee.assignedDeductions || []).map((item: any) => ({
                name: item.name, amount: (item.type === 'Percentage' ? basePayForPeriod * (item.amount / 100) : item.amount) / (payrollType === 'monthly' ? 1 : deductionDivisor),
            }));
            const totalOtherDeductions = otherDeductions.reduce((sum: number, item: any) => sum + item.amount, 0);

            let loanDeductionDivisor = 1;
            if (payrollType === 'semi-monthly' && salaryConfig.deductLoanEveryCutoff) {
                loanDeductionDivisor = 2;
            }
            const isLoanDeductionPeriod = (payrollType !== 'semi-monthly') || (salaryConfig.deductLoanEveryCutoff) || (selectedPeriod === '2' && !salaryConfig.deductLoanEveryCutoff);

            const loanPayments = isLoanDeductionPeriod ? (employee.assignedLoans || [])
                .filter((loan: any) => loan.status === 'Active')
                .map((loan: any) => ({
                    name: loan.name,
                    amount: (loan.monthlyAmortization || 0) / loanDeductionDivisor,
                })) : [];

            const totalLoanPayments = loanPayments.reduce((sum: number, item: any) => sum + item.amount, 0);
            const totalDeductions = totalStatutoryDeductions + Math.max(0, withholdingTax) + totalOtherDeductions + totalLoanPayments + lateDeductions + earlyLeavingDeductions;
            const netPay = grossPay - totalDeductions;

            return {
                numericId: employee.id, employeeId: employee.employeeId, employeeName: employee.name, employeeEmail: employee.email,
                employeeRole: employee.role, monthlySalary: monthlyBasicSalary, basePay: basePayForPeriod, allowances, totalAllowances,
                overtimePay, holidayPay, nightDifferential, grossPay, sssContribution, philhealthContribution, pagibigContribution,
                withholdingTax: Math.max(0, withholdingTax), lateDeductions, earlyLeavingDeductions, otherDeductions, totalOtherDeductions,
                loanPayments, totalLoanPayments, totalDeductions, netPay, daysWorked, totalWorkHours, paidLeaveDays,
                totalLateMinutes, totalEarlyLeavingMinutes, totalOvertimeMinutes,
                // Add new fields
                totalRgotMinutes, totalRdotMinutes, totalRdnotMinutes, totalHdotMinutes,
                rgotPay, rdotPay, rdnotPay, hdotPay,
                daysAbsent, absentHours, profilePicture: employee.profilePicture
            };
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

        const newPayrollRun: Omit<PayrollRun, 'id'> & { id: string } = {
            id: newPayrollId,
            period: `${format(startDate, 'MMM d, yyyy')} - ${format(endDate, 'MMM d, yyyy')}`,
            runDate: format(new Date(), 'yyyy-MM-dd'),
            totalPayout: totalPayout,
            status: "Pending",
            payslips: payslips,
            cutoff: cutoffType,
        };

        await setDocument('payrollHistory', newPayrollId, newPayrollRun);

        const totalGrossPay = payslips.reduce((sum, p) => sum + p.grossPay, 0);
        const totalSSS = payslips.reduce((sum, p) => sum + p.sssContribution, 0);
        const totalPhilHealth = payslips.reduce((sum, p) => sum + p.philhealthContribution, 0);
        const totalPagIBIG = payslips.reduce((sum, p) => sum + p.pagibigContribution, 0);
        const totalTax = payslips.reduce((sum, p) => sum + p.withholdingTax, 0);

        for (const acc of chartOfAccounts || []) {
            let change = 0;
            switch (acc.code) {
                case SYSTEM_ACCOUNTS.SALARIES_EXPENSE: change = totalGrossPay; break;
                case SYSTEM_ACCOUNTS.SSS_PAYABLE: change = totalSSS; break;
                case SYSTEM_ACCOUNTS.PHILHEALTH_PAYABLE: change = totalPhilHealth; break;
                case SYSTEM_ACCOUNTS.PAGIBIG_PAYABLE: change = totalPagIBIG; break;
                case SYSTEM_ACCOUNTS.TAX_PAYABLE: change = totalTax; break;
                case SYSTEM_ACCOUNTS.CASH: change = -totalPayout; break;
            }
            if (change !== 0) {
                const currentBalance = (acc.balance || 0);
                const newBalance = acc.type === 'Asset' || acc.type === 'General & Admin Expenses'
                    ? currentBalance + change
                    : currentBalance - change;

                await updateDocument('accounts', acc.id, { balance: (acc.balance || 0) + change });
            }
        }

        toast({
            title: "Payroll Generated",
            description: `Successfully ran payroll for ${newPayrollRun.period}. Chart of Accounts updated.`,
        });
    }, [payrollType, selectedMonth, selectedPeriod, customDateRange, salaryConfig, employees, toast, shiftTemplates, leaveRequests, overtimeRequests, chartOfAccounts, payrollHistory, dailyAttendance, sssContributionTable, philhealthContributionConfig, pagibigContributionConfig, withholdingTaxTable, holidays]);


    const generateButtonText = useMemo(() => {
        switch (payrollType) {
            case 'monthly':
                return `Generate Payroll for ${format(selectedMonth, 'MMMM yyyy')}`;
            case 'semi-monthly':
                const periodText = selectedPeriod === '1' ? `1st - 15th` : `16th - ${format(lastDayOfMonth(selectedMonth), 'do')}`;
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
        if (!run || run.status === 'Completed' || !employees) return;

        await writeBatchOperation(async (batch) => {
            // 1. Update Payroll Run Status
            updateDocument('payrollHistory', run.id, { status: 'Completed' }, batch);

            // 2. Update Employee Loan Balances
            for (const payslip of run.payslips) {
                if (payslip.totalLoanPayments > 0) {
                    const employee = (employees || []).find(e => e.id === payslip.numericId);
                    if (employee && employee.assignedLoans) {
                        const updatedLoans = [...employee.assignedLoans];

                        for (const payment of payslip.loanPayments) {
                            const loanIndex = updatedLoans.findIndex(l => l.name === payment.name && l.status === 'Active');
                            if (loanIndex > -1) {
                                const loan = updatedLoans[loanIndex];
                                const newPaidAmount = loan.paidAmount + payment.amount;
                                updatedLoans[loanIndex] = {
                                    ...loan,
                                    paidAmount: newPaidAmount,
                                    status: newPaidAmount >= loan.principalAmount ? 'Paid' : 'Active',
                                };
                            }
                        }
                        updateDocument('employees', employee.id, { assignedLoans: updatedLoans }, batch);
                    }
                }
            }
        });

        toast({
            title: 'Payment Processed',
            description: `Payroll run ${run.id} has been marked as completed and loans have been updated.`
        });
    };

    const handleClearLogs = async () => {
        if (!payrollHistory) return;
        for (const run of payrollHistory) {
            await deleteDocument('payrollHistory', run.id);
        }
        toast({
            title: "Payroll History Cleared",
            description: "All payroll logs have been deleted.",
        });
        setIsClearLogDialogOpen(false);
    };

    const handleDeleteRun = async () => {
        if (!runToDelete) return;
        await deleteDocument('payrollHistory', runToDelete.id);
        toast({
            title: "Payroll Run Deleted",
            description: `Payroll run ${runToDelete.id} has been removed. Accounting entries were not reversed.`,
            variant: "destructive"
        });
        setRunToDelete(null);
    };

    const sortedPayrollHistory = useMemo(() => {
        return [...(payrollHistory || [])].sort((a, b) => new Date(b.runDate).getTime() - new Date(a.runDate).getTime());
    }, [payrollHistory]);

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

    const filteredPayslipsInModal = useMemo(() => {
        if (!selectedPayrollRun?.payslips) return [];

        const payslipsToSort = [...selectedPayrollRun.payslips];

        payslipsToSort.sort((a: any, b: any) =>
            (a.employeeId || '').localeCompare(b.employeeId || '', undefined, { numeric: true })
        );

        if (!modalSearchTerm) return payslipsToSort;

        return payslipsToSort.filter((p: any) =>
            p.employeeName.toLowerCase().includes(modalSearchTerm.toLowerCase())
        );
    }, [selectedPayrollRun, modalSearchTerm]);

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
                <div className="space-y-1.5">
                    <h1 className="page-title">Payroll</h1>
                    <p className="page-subtitle">Semi-monthly payroll system: 1st cutoff (1st – 15th) · 2nd cutoff (16th – end of month)</p>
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

                <Tabs defaultValue="payroll">
                    <TabsList className="mb-4 h-auto flex-wrap justify-start">
                        <TabsTrigger value="payroll">Payroll</TabsTrigger>
                        <TabsTrigger value="payslip">Payslip</TabsTrigger>
                        <TabsTrigger value="report">Report</TabsTrigger>
                    </TabsList>

                    <TabsContent value="payroll" className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>New Payroll Run</CardTitle>
                                <CardDescription>Select a payroll period and generate payslips. Deductions will be calculated automatically based on your settings.</CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                                <div className="space-y-2">
                                    <Label>Payroll Type</Label>
                                    <Select value={payrollType} onValueChange={setPayrollType}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="monthly">Monthly</SelectItem>
                                            <SelectItem value="semi-monthly">Semi-Monthly</SelectItem>
                                            <SelectItem value="custom">Custom Range</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className='md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 items-end'>
                                    {payrollType === 'monthly' && (
                                        <div className="space-y-2">
                                            <Label>Select Month</Label>
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                                        {format(selectedMonth, 'MMMM yyyy')}
                                                    </Button>
                                                </PopoverTrigger>
                                                <PopoverContent className="w-auto p-0">
                                                    <Calendar mode="single" selected={selectedMonth} onSelect={(day) => setSelectedMonth(day || new Date())} initialFocus />
                                                </PopoverContent>
                                            </Popover>
                                        </div>
                                    )}

                                    {payrollType === 'semi-monthly' && (
                                        <>
                                            <div className="space-y-2">
                                                <Label>Select Month</Label>
                                                <Popover>
                                                    <PopoverTrigger asChild>
                                                        <Button variant="outline" className="w-full justify-start text-left font-normal">
                                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                                            {format(selectedMonth, 'MMMM yyyy')}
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
                                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="1">1st Cutoff (1st - 15th)</SelectItem>
                                                        <SelectItem value="2">2nd Cutoff (16th - EOM)</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        </>
                                    )}

                                    {payrollType === 'custom' && (
                                        <div className="sm:col-span-2 space-y-2">
                                            <Label>Select Date Range</Label>
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <Button id="date" variant={"outline"} className={cn("w-full justify-start text-left font-normal", !customDateRange && "text-muted-foreground")}>
                                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                                        {customDateRange?.from ? (customDateRange.to ? (<>{format(customDateRange.from, "LLL dd, y")} - {format(customDateRange.to, "LLL dd, y")}</>) : (format(customDateRange.from, "LLL dd, y"))) : (<span>Pick a date range</span>)}
                                                    </Button>
                                                </PopoverTrigger>
                                                <PopoverContent className="w-auto p-0" align="start">
                                                    <Calendar initialFocus mode="range" defaultMonth={customDateRange?.from} selected={customDateRange} onSelect={setCustomDateRange} numberOfMonths={2} />
                                                </PopoverContent>
                                            </Popover>
                                        </div>
                                    )}
                                </div>

                                <div className="md:col-span-3">
                                    <Button size="lg" className="w-full md:w-auto" disabled={payrollType === 'custom' && (!customDateRange?.from || !customDateRange?.to)} onClick={handleGeneratePayroll}>
                                        <PlayCircle className="mr-2 h-5 w-5" />
                                        {generateButtonText}
                                    </Button>
                                </div>

                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                                <div>
                                    <CardTitle>Payroll History</CardTitle>
                                    <CardDescription>Review past payroll runs and access reports.</CardDescription>
                                </div>
                                <div className="flex items-center gap-2 w-full md:w-auto">
                                    <div className="relative flex-1 md:flex-initial">
                                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            placeholder="Filter by Payroll ID..."
                                            className="pl-8"
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                        />
                                    </div>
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
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Payrun ID</TableHead>
                                            <TableHead>Pay Period</TableHead>
                                            <TableHead className="hidden md:table-cell">Run Date</TableHead>
                                            <TableHead className="text-right">Total Payout</TableHead>
                                            <TableHead>Payment Status</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredPayrollHistory.map((run) => (
                                            <TableRow key={run.id}>
                                                <TableCell className="font-medium">{run.id}</TableCell>
                                                <TableCell>
                                                    <div className="font-medium">{run.cutoff}</div>
                                                    <div className="text-sm text-muted-foreground">{run.period}</div>
                                                </TableCell>
                                                <TableCell className="hidden md:table-cell">{run.runDate}</TableCell>
                                                <TableCell className="text-right">
                                                    {cashAccountId ? (
                                                        <Link href={`/dashboard/accounting/ledger-summary?accountId=${cashAccountId}`}>
                                                            <Button variant="link" className="p-0 h-auto font-semibold">
                                                                ₱{run.totalPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                <LinkIcon className="h-3 w-3 ml-1" />
                                                            </Button>
                                                        </Link>
                                                    ) : (
                                                        <span>
                                                            ₱{run.totalPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                    )}
                                                </TableCell>
                                                <TableCell>
                                                    <Badge variant="outline" className={cn('font-semibold', getStatusBadgeVariant(run.status))}>
                                                        {run.status}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                                                            <DropdownMenuItem onClick={() => handleViewDetails(run)}>
                                                                <Eye className="mr-2 h-4 w-4" /> View Details
                                                            </DropdownMenuItem>
                                                            <DropdownMenuItem
                                                                onClick={() => handleProcessPayment(run)}
                                                                disabled={run.status === 'Completed'}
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
                                        ))}
                                        {filteredPayrollHistory.length === 0 && (
                                            <TableRow>
                                                <TableCell colSpan={6} className="h-24 text-center">
                                                    {searchTerm ? 'No results found for your search.' : 'No payroll history found.'}
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="payslip">
                        <PayrollPayslipTab payrollHistory={payrollHistory || []} employees={employees || []} />
                    </TabsContent>

                    <TabsContent value="report">
                        <PayrollReportTab payrollHistory={payrollHistory || []} />
                    </TabsContent>

                </Tabs>
            </div>
            <Toaster />
            <Dialog open={isDetailsModalOpen} onOpenChange={setIsDetailsModalOpen}>
                <DialogContent className="sm:max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>Payroll Details: {selectedPayrollRun?.id}</DialogTitle>
                        <DialogDescription>
                            For pay period: {selectedPayrollRun?.period}.
                            A total of {selectedPayrollRun?.payslips?.length || 0} employees were processed.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="relative mt-4">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Search employee in this run..."
                            className="pl-9"
                            value={modalSearchTerm}
                            onChange={(e) => setModalSearchTerm(e.target.value)}
                        />
                    </div>
                    <div className='max-h-[60vh] overflow-y-auto pr-2 mt-4 space-y-4'>
                        {filteredPayslipsInModal.map((p: any) => (
                            <div key={`${selectedPayrollRun.id}-${p.employeeId}`} className='mb-4'>
                                <div className="grid grid-cols-[1fr_auto] items-center p-3 bg-muted/50 rounded-t-lg">
                                    <div className='flex items-center gap-3'>
                                        <Avatar className="h-10 w-10">
                                            <AvatarImage src={p.profilePicture || `https://placehold.co/40x40.png`} data-ai-hint="person face" />
                                            <AvatarFallback>{p.employeeName.split(' ').map((n: string) => n[0]).join('')}</AvatarFallback>
                                        </Avatar>
                                        <div>
                                            <div className="font-semibold">{p.employeeName}</div>
                                            <div className="text-sm text-muted-foreground">{p.employeeId} | {p.employeeEmail}</div>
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
                                            <div className='flex justify-between'><span>Holiday Pay:</span> <span>₱{p.holidayPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                            <div className='flex justify-between'><span>Night Differential:</span> <span>₱{p.nightDifferential.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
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
                                            <div className='flex justify-between'><span>Days Present:</span> <span className='font-medium'>{p.daysWorked} ({formatTotalWorkTime(p.totalWorkHours)})</span></div>
                                            <div className='flex justify-between'><span>Days Absent:</span> <span className='font-medium'>{p.daysAbsent} ({formatTotalWorkTime(p.absentHours)})</span></div>
                                            <div className='flex justify-between'><span>Paid Leaves:</span> <span className='font-medium'>{p.paidLeaveDays} day(s)</span></div>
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
            <AlertDialog open={isClearLogDialogOpen} onOpenChange={setIsClearLogDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. This will permanently delete all payroll history logs.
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
                            This action cannot be undone. This will permanently delete the payroll run <span className="font-semibold">{runToDelete?.id}</span>.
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

