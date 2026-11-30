'use client';

import { useMemo, useState, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { DateRange } from 'react-day-picker';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthSession } from "@/hooks/useAuthSession";
import { useCollection, addDocument, updateDocument } from '@/lib/firestore';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { format, parseISO, eachDayOfInterval, getDay, isValid, startOfDay } from 'date-fns';
import { Button } from '@/components/ui/button';
import { 
    FileText, Clock, User, Download, Printer, HandCoins, 
    Calendar as CalendarIcon, Loader2, KeyRound, ShieldCheck, 
    ArrowLeft, Copy, Check, Timer, CalendarPlus,
    CalendarCheck, CalendarDays, Hourglass, Banknote,
    ChevronDown, ChevronLeft, ChevronRight
} from 'lucide-react';
import {
    calculateSessionsMetrics,
    computeLateAndEarlyMinutes,
    employeeShiftWindow,
    formatMinutes,
    resolveEarlyTimeInMinutes,
    sessionsFromRecord,
    shiftWindowLabel,
} from '@/lib/attendance-logic';
import {
    getDefaultAttendanceCutoff,
    getSemiMonthlyCutoffPeriod,
    type SemiMonthlyCutoff,
} from '@/lib/payroll-cutoff';
import { isScheduledWorkday, resolvePayslipSettings, resolveSalaryConfig, selectPrimaryDoc } from '@/lib/salary-rates';
import { Calendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import * as htmlToImage from 'html-to-image';
import { useToast } from '@/hooks/use-toast';
import { PayslipView } from '@/components/payslip-view';
import { OvertimeRequestPanel } from '@/components/overtime-request-panel';
import { computePayslipsForPeriod, parsePayrollPeriod } from '@/lib/payroll-compute';
import { holidayTypeShortLabel, type Holiday } from '@/lib/holidayData';
import { getHolidayCalendar } from '@/lib/philippine-holidays';
import { HolidayCalendar } from '@/components/holiday-calendar';
import { Separator } from '@/components/ui/separator';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn, formatCurrency } from '@/lib/utils';
import { useNotification } from '@/context/NotificationContext';
import type { Employee } from '@/hooks/useEmployeeForm';
import { useAuthPermission } from '@/hooks/useAuthPermission';
import { useCurrentUserDoc } from '@/hooks/useCurrentUserDoc';
import { Input } from '@/components/ui/input';
import { auth } from '@/lib/firebase/config';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { matchEmployeeBySlugOrId, getEmployeePermalink } from '@/lib/employeePermalink';
import Link from 'next/link';

const getStatusBadgeClass = (status: string) => {
  switch (status?.toLowerCase()) {
    case 'approved': return 'bg-green-100 text-green-800';
    case 'pending': return 'bg-yellow-100 text-yellow-800';
    case 'denied': return 'bg-red-100 text-red-800';
    default: return 'bg-muted text-foreground/80';
  }
};

const MONTH_SHORT_NAMES = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const getAttendanceBadgeClass = (status?: string) => {
    if (!status) return 'bg-muted text-muted-foreground border-border/60';
    switch (status.toLowerCase()) {
      case 'present': return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25';
      case 'in session': return 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/25';
      case 'absent': return 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25';
      case 'rest day': return 'bg-muted/70 text-muted-foreground border-border/60';
      case 'holiday': return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25';
      case 'upcoming': return 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20';
      default: return 'bg-muted text-muted-foreground border-border/60';
    }
};

const InfoField = ({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) => (
    <div className="space-y-1">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className={cn('text-sm font-semibold text-foreground break-words', mono && 'font-mono')}>{value || '—'}</p>
    </div>
);

const calculateWorkDays = (start: Date, end: Date): number => {
    if (!isValid(start) || !isValid(end)) return 0;
    const days = eachDayOfInterval({ start, end });
    return days.filter(day => getDay(day) !== 0).length; // 0 is Sunday
};

const getAlphalistStatus = (employee: Employee): 'Complete' | 'Incomplete' => {
    const personalComplete =
        employee.name && employee.email && employee.phone && employee.dob &&
        employee.address && employee.emergencyContactName && employee.emergencyContactPhone &&
        employee.sss && employee.philhealth && employee.pagibig && employee.tin;

    const companyComplete =
        employee.departmentId && employee.designationId && employee.dateOfJoining &&
        employee.employmentType && employee.shift !== 'Not Assigned';

    const salaryComplete =
        (employee.salary || 0) > 0 && employee.salaryType;

    if (personalComplete && companyComplete && salaryComplete) {
        return 'Complete';
    }
    return 'Incomplete';
};

export default function EmployeePermalinkPage() {
    const params = useParams();
    const router = useRouter();
    const slugParam = typeof params?.slug === 'string' ? params.slug : Array.isArray(params?.slug) ? params.slug[0] : '';

    const { user } = useAuthSession();
    const { data: employees, loading: loadingEmployees } = useCollection<Employee>('employees');
    const { data: leaveRequests, loading: loadingLeaveRequests } = useCollection<any>('leaveRequests');
    const { data: payrollHistory, loading: loadingPayroll } = useCollection<any>('payrollHistory');
    const { data: dailyAttendance, loading: loadingAttendance } = useCollection<any>('dailyAttendance');
    const { data: leaveTypes, loading: loadingLeaveTypes } = useCollection<any>('leaveTypes');
    const { data: overtimeRequests } = useCollection<any>('overtimeRequests');
    const { data: holidays } = useCollection<Holiday>('holidays');
    const { data: sssContributionTable } = useCollection<any>('sssContributions');
    const { data: philhealthContributionConfigData } = useCollection<any>('philhealthContributions');
    const { data: pagibigContributionConfigData } = useCollection<any>('pagibigContributions');
    const { data: withholdingTaxTable } = useCollection<any>('withholdingTaxBrackets');
    const { data: shiftTemplates } = useCollection<any>('shifts');
    const { data: salaryConfigDocs } = useCollection<any>('salaryConfig');
    const { data: payslipSettingsData } = useCollection<any>('payslipSettings');
    const { data: settingsData } = useCollection<any>('settings');
    const { data: systemSettingsData } = useCollection<any>('systemSettings');
    const salaryConfig = useMemo(
        () => resolveSalaryConfig(selectPrimaryDoc(salaryConfigDocs)),
        [salaryConfigDocs]
    );
    const philhealthContributionConfig = useMemo(
        () => (philhealthContributionConfigData || [])[0] || {},
        [philhealthContributionConfigData]
    );
    const pagibigContributionConfig = useMemo(
        () => (pagibigContributionConfigData || [])[0] || {},
        [pagibigContributionConfigData]
    );
    const defaultCutoff = useMemo(() => getDefaultAttendanceCutoff(), []);
    const [attendanceCutoff, setAttendanceCutoff] = useState<SemiMonthlyCutoff>(defaultCutoff.cutoff);
    const [attendanceYear, setAttendanceYear] = useState<number>(defaultCutoff.year);
    const [attendanceMonth, setAttendanceMonth] = useState<number>(defaultCutoff.month);
    const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);

    const selectedAttendanceMonthDate = useMemo(
        () => new Date(attendanceYear, attendanceMonth, 1),
        [attendanceYear, attendanceMonth]
    );

    const attendanceCutoffPeriod = useMemo(
        () => getSemiMonthlyCutoffPeriod(selectedAttendanceMonthDate, attendanceCutoff),
        [selectedAttendanceMonthDate, attendanceCutoff]
    );

    const availableAttendanceYears = useMemo(() => {
        const currentYear = new Date().getFullYear();
        const yearSet = new Set<number>([attendanceYear, defaultCutoff.year]);
        for (let y = currentYear - 4; y <= currentYear + 2; y++) {
            yearSet.add(y);
        }
        (dailyAttendance || []).forEach((doc: any) => {
            if (typeof doc?.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(doc.id)) {
                const parsedYear = Number(doc.id.slice(0, 4));
                if (Number.isFinite(parsedYear)) yearSet.add(parsedYear);
            }
        });
        return Array.from(yearSet).sort((a, b) => b - a);
    }, [dailyAttendance, attendanceYear, defaultCutoff.year]);

    const handleResetAttendanceCutoff = useCallback(() => {
        const current = getDefaultAttendanceCutoff();
        setAttendanceYear(current.year);
        setAttendanceMonth(current.month);
        setAttendanceCutoff(current.cutoff);
        setIsMonthPickerOpen(false);
    }, []);

    const [isPayslipModalOpen, setIsPayslipModalOpen] = useState(false);
    const [selectedPayslipRunId, setSelectedPayslipRunId] = useState<string | null>(null);
    const [isLeaveDialogOpen, setIsLeaveDialogOpen] = useState(false);
    const [isSubmittingLeave, setIsSubmittingLeave] = useState(false);
    const [copiedPermalink, setCopiedPermalink] = useState(false);
    const [newRequestData, setNewRequestData] = useState<{
        leaveTypeId: string;
        dateRange: DateRange | undefined;
        reason: string;
    }>({ leaveTypeId: '', dateRange: undefined, reason: '' });

    const payslipRef = useRef<HTMLDivElement>(null);
    const { toast } = useToast();
    const { addNotification } = useNotification();
    const { data: currentUserAccount } = useCurrentUserDoc<any>();
    const { hasPermission, userPermissions } = useAuthPermission();

    const [activeTab, setActiveTab] = useState('profile');
    const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
    const [changingPassword, setChangingPassword] = useState(false);

    // Identify the target employee for this permalink
    const targetEmployee: Employee | null = useMemo(() => {
        if (!employees || !slugParam) return null;
        return matchEmployeeBySlugOrId(employees, slugParam);
    }, [employees, slugParam]);

    const resolvedShiftWindow = useMemo(
        () =>
            targetEmployee
                ? employeeShiftWindow(targetEmployee, shiftTemplates || [], salaryConfig)
                : { start: '08:00', end: '17:00', isNight: false },
        [targetEmployee, shiftTemplates, salaryConfig]
    );
    const shiftWindowText = useMemo(
        () => shiftWindowLabel(resolvedShiftWindow),
        [resolvedShiftWindow]
    );
    const requiredWorkHours = salaryConfig?.workHoursPerDay || 8;

    // Check if the logged-in user is viewing their OWN account
    const isOwnAccount = useMemo(() => {
        if (!user || !targetEmployee) return false;
        return (
            (user.email && targetEmployee.email && user.email.toLowerCase() === targetEmployee.email.toLowerCase()) ||
            (currentUserAccount?.employeeId && targetEmployee.employeeId && currentUserAccount.employeeId === targetEmployee.employeeId)
        );
    }, [user, targetEmployee, currentUserAccount]);

    // Admin / Manager check
    const canViewAnyEmployee = useMemo(() => {
        return (
            hasPermission('employees:read') ||
            hasPermission('payroll:read') ||
            hasPermission('attendance:read:all') ||
            hasPermission('leaves:read:all') ||
            currentUserAccount?.role === 'Admin' ||
            currentUserAccount?.role === 'Super Admin'
        );
    }, [hasPermission, currentUserAccount]);

    const canAccessSelfService = useCallback(
        (permission: string) => {
            if (isOwnAccount) {
                return userPermissions.size === 0 || hasPermission(permission);
            }
            // Admin viewing another employee
            return canViewAnyEmployee;
        },
        [isOwnAccount, userPermissions, hasPermission, canViewAnyEmployee]
    );

    const systemSettings = useMemo(
        () =>
            (settingsData || []).find((d: any) => d.id === 'main') ||
            settingsData?.[0] ||
            systemSettingsData?.[0] ||
            {},
        [settingsData, systemSettingsData]
    );
    const payslipSettings = useMemo(
        () => resolvePayslipSettings(selectPrimaryDoc(payslipSettingsData)),
        [payslipSettingsData]
    );

    const userLeaveRequests = useMemo(() => {
        if (!targetEmployee || !leaveRequests) return [];
        return leaveRequests
            .filter(
                (req) =>
                    req.employeeId === targetEmployee.id ||
                    req.employeeId === targetEmployee.employeeId ||
                    req.employeeName === targetEmployee.name
            )
            .sort((a, b) => new Date(b.dateApplied || 0).getTime() - new Date(a.dateApplied || 0).getTime())
            .slice(0, 20);
    }, [targetEmployee, leaveRequests]);

    const userPayslips = useMemo(() => {
        if (!targetEmployee || !payrollHistory) return [];

        const matchesEmployee = (p: any) =>
            p.numericId === targetEmployee.id ||
            p.employeeId === targetEmployee.id ||
            (targetEmployee.employeeId && p.employeeId === targetEmployee.employeeId) ||
            p.employeeName === targetEmployee.name;

        return payrollHistory
            .flatMap((run) => {
                const isFrozen = run.status === 'Completed' || run.accountingStatus === 'Paid';
                const storedSlips = Array.isArray(run.payslips) ? run.payslips : [];
                const storedMatch = storedSlips.find(matchesEmployee);
                const parsed = !isFrozen ? parsePayrollPeriod(run) : null;

                if (parsed) {
                    const liveSlips = computePayslipsForPeriod({
                        startDate: parsed.startDate,
                        endDate: parsed.endDate,
                        payrollType: parsed.payrollType,
                        selectedPeriod: parsed.selectedPeriod,
                        employees: [targetEmployee],
                        dailyAttendance: dailyAttendance || [],
                        salaryConfig: salaryConfig || {},
                        shiftTemplates: shiftTemplates || [],
                        leaveRequests: leaveRequests || [],
                        overtimeRequests: overtimeRequests || [],
                        holidays: holidays || [],
                        sssContributionTable: sssContributionTable || [],
                        philhealthContributionConfig,
                        pagibigContributionConfig,
                        withholdingTaxTable: withholdingTaxTable || [],
                    });
                    if (liveSlips.length > 0) {
                        return liveSlips.map((p: any) => ({
                            ...p,
                            runId: run.id,
                            runPeriod: run.period,
                            runDate: run.runDate,
                            cutoff: run.cutoff,
                            runStatus: run.status,
                            accountingStatus: run.accountingStatus,
                            paymentStatus: storedMatch?.paymentStatus || 'Pending',
                            isLive: true,
                        }));
                    }
                }

                return storedSlips
                    .filter(matchesEmployee)
                    .map((p: any) => ({
                        ...p,
                        empNo: p.empNo || targetEmployee.empNo || '',
                        runId: run.id,
                        runPeriod: run.period,
                        runDate: run.runDate,
                        cutoff: run.cutoff,
                        runStatus: run.status,
                        accountingStatus: run.accountingStatus,
                        paymentStatus: p.paymentStatus || (isFrozen ? 'Paid' : 'Pending'),
                        isLive: !isFrozen,
                    }));
            })
            .sort((a, b) => new Date(b.runDate || 0).getTime() - new Date(a.runDate || 0).getTime())
            .slice(0, 20);
    }, [
        targetEmployee,
        payrollHistory,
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

    const selectedPayslip = useMemo(
        () => (selectedPayslipRunId ? userPayslips.find((p) => p.runId === selectedPayslipRunId) || null : null),
        [selectedPayslipRunId, userPayslips]
    );

    const resolveEmployeeDayRecord = useCallback(
        (dayDoc: any, emp: Employee) => {
            if (!dayDoc) return null;
            return (
                dayDoc[emp.id] ||
                (emp.employeeId ? dayDoc[emp.employeeId] : null) ||
                dayDoc.records?.find(
                    (r: any) => r.employeeId === emp.id || r.employeeId === emp.employeeId
                ) ||
                null
            );
        },
        []
    );

    const dailyAttendanceByDate = useMemo(() => {
        const map = new Map<string, any>();
        (dailyAttendance || []).forEach((att: any) => {
            if (typeof att?.id === 'string') map.set(att.id, att);
        });
        return map;
    }, [dailyAttendance]);

    // Company holidays + Philippine presets that fall inside the cut-off, so the
    // attendance table and the calendar below it always agree.
    const attendanceHolidayByDate = useMemo(() => {
        const years = Array.from(new Set(attendanceCutoffPeriod.periodDays.map((day) => day.getFullYear())));
        return new Map(getHolidayCalendar(holidays, years).map((holiday) => [holiday.date, holiday]));
    }, [attendanceCutoffPeriod, holidays]);

    const recentAttendance = useMemo(() => {
        if (!targetEmployee) return [];
        const todayStart = startOfDay(new Date());
        const empShift = targetEmployee.shift || '';

        return attendanceCutoffPeriod.periodDays.map((date) => {
            const dateKey = format(date, 'yyyy-MM-dd');
            const dayDoc = dailyAttendanceByDate.get(dateKey);
            const employeeRecord = resolveEmployeeDayRecord(dayDoc, targetEmployee);
            const sessions = employeeRecord
                ? sessionsFromRecord(employeeRecord, empShift, salaryConfig)
                : [];
            const metrics = sessions.length
                ? calculateSessionsMetrics(sessions, salaryConfig, empShift)
                : null;
            const openSession = sessions.find((s) => !s.clockOut) || null;
            const clockIn = sessions[0]?.clockIn || employeeRecord?.clockIn || null;
            const clockOut = openSession ? null : metrics?.clockOut || employeeRecord?.clockOut || null;
            const isRestDay = !isScheduledWorkday(date, salaryConfig);
            const isFutureDay = startOfDay(date).getTime() > todayStart.getTime();
            const holiday = attendanceHolidayByDate.get(dateKey);

            let status = 'Absent';
            if (openSession) status = 'In Session';
            else if (clockIn || employeeRecord?.status?.toLowerCase() === 'present') status = 'Present';
            else if (holiday) status = 'Holiday';
            else if (isFutureDay) status = 'Upcoming';
            else if (isRestDay) status = 'Rest Day';

            const workedMins = metrics?.netWorkMinutes ?? employeeRecord?.workedMinutes ?? 0;
            const overtimeMins = metrics?.overtimeMinutes ?? 0;
            const workHours = workedMins > 0 ? formatMinutes(workedMins) : openSession ? 'In progress' : '—';
            const shiftLabel = employeeRecord?.nightShift?.clockIn
                ? 'Night Shift'
                : employeeRecord?.dayShift?.clockIn
                    ? 'Day Shift'
                    : targetEmployee.shift || 'Regular Shift';

            const { lateMinutes: lateMins, earlyLeavingMinutes: earlyMins } = computeLateAndEarlyMinutes(
                clockIn,
                clockOut,
                resolvedShiftWindow,
                salaryConfig?.gracePeriodInMinutes || 0,
                resolveEarlyTimeInMinutes(salaryConfig)
            );

            return {
                date: dateKey,
                dayName: format(date, 'EEEE'),
                status,
                holidayName: holiday?.name,
                holidayType: holiday?.type,
                shiftLabel,
                shiftWindow: shiftWindowText,
                clockIn: clockIn || '—',
                clockOut: clockOut || '—',
                workHours,
                workedMins,
                overtimeMins,
                overtime: overtimeMins > 0 ? formatMinutes(overtimeMins) : '—',
                late: lateMins > 0 ? formatMinutes(lateMins) : '—',
                early: earlyMins > 0 ? formatMinutes(earlyMins) : '—',
            };
        });
    }, [
        targetEmployee,
        attendanceCutoffPeriod,
        attendanceHolidayByDate,
        dailyAttendanceByDate,
        resolveEmployeeDayRecord,
        salaryConfig,
        shiftWindowText,
        resolvedShiftWindow,
    ]);

    const cutoffSummary = useMemo(() => {
        let present = 0;
        let absent = 0;
        let holidayCount = 0;
        let workedMinutes = 0;
        let overtimeMinutes = 0;
        recentAttendance.forEach((rec) => {
            if (rec.status === 'Present' || rec.status === 'In Session') present++;
            else if (rec.status === 'Absent') absent++;
            // Counted separately: a holiday the employee worked is still a holiday in this cutoff.
            if (rec.holidayName) holidayCount++;
            workedMinutes += rec.workedMins;
            overtimeMinutes += rec.overtimeMins;
        });
        return { present, absent, holidayCount, workedMinutes, overtimeMinutes };
    }, [recentAttendance]);

    const monthAttendance = useMemo(() => {
        if (!targetEmployee || !dailyAttendance) return { present: 0, totalMinutes: 0 };
        const now = new Date();
        const currentMonthKey = format(now, 'yyyy-MM');
        const empShift = targetEmployee.shift || '';
        let present = 0;
        let totalMinutes = 0;

        dailyAttendance.forEach((day: any) => {
            if (typeof day.id === 'string' && day.id.startsWith(currentMonthKey)) {
                const rec = resolveEmployeeDayRecord(day, targetEmployee);
                if (rec) {
                    const sessions = sessionsFromRecord(rec, empShift, salaryConfig);
                    const hasPunch = sessions.length > 0 || Boolean(rec.clockIn) || rec.status?.toLowerCase() === 'present';
                    if (hasPunch) {
                        present++;
                        const metrics = sessions.length
                            ? calculateSessionsMetrics(sessions, salaryConfig, empShift)
                            : null;
                        totalMinutes += metrics?.netWorkMinutes ?? rec.workedMinutes ?? 0;
                    }
                }
            }
        });

        return { present, totalMinutes };
    }, [targetEmployee, dailyAttendance, resolveEmployeeDayRecord, salaryConfig]);

    const userOvertimeCount = useMemo(() => {
        if (!targetEmployee || !overtimeRequests) return 0;
        return overtimeRequests.filter(
            (r: any) =>
                r.employeeId === targetEmployee.id ||
                r.employeeId === targetEmployee.employeeId ||
                r.employeeName === targetEmployee.name
        ).length;
    }, [targetEmployee, overtimeRequests]);

    const totalLeaveBalance = useMemo(() => {
        if (!targetEmployee?.leaveBalances) return 0;
        return Object.values(targetEmployee.leaveBalances).reduce((acc: number, val: any) => acc + (Number(val) || 0), 0);
    }, [targetEmployee]);

    const pendingLeaveCount = useMemo(() => {
        return userLeaveRequests.filter(r => r.status?.toLowerCase() === 'pending').length;
    }, [userLeaveRequests]);

    const handleApplyLeave = async () => {
        if (!targetEmployee) return;
        if (!newRequestData.leaveTypeId || !newRequestData.dateRange?.from || !newRequestData.dateRange?.to || !newRequestData.reason) {
            toast({
                variant: 'destructive',
                title: 'Missing Information',
                description: 'Please select a leave type, date range, and provide a reason.',
            });
            return;
        }

        const selectedLeaveType = leaveTypes?.find(lt => lt.id === newRequestData.leaveTypeId);
        if (!selectedLeaveType) {
            toast({ variant: 'destructive', title: 'Invalid Leave Type' });
            return;
        }

        const currentBalance = targetEmployee.leaveBalances?.[selectedLeaveType.name] || 0;
        const requestedDays = calculateWorkDays(newRequestData.dateRange.from, newRequestData.dateRange.to);

        if (requestedDays <= 0) {
            toast({
                variant: 'destructive',
                title: 'Invalid Date Range',
                description: 'The selected date range does not contain any work days.',
            });
            return;
        }

        if (currentBalance < requestedDays) {
            toast({
                variant: 'destructive',
                title: 'Insufficient Leave Balance',
                description: `You only have ${currentBalance} days available for ${selectedLeaveType.name}, but requested ${requestedDays} days.`,
            });
            return;
        }

        setIsSubmittingLeave(true);
        try {
            await addDocument('leaveRequests', {
                employeeId: targetEmployee.employeeId,
                employeeName: targetEmployee.name,
                leaveTypeId: selectedLeaveType.id,
                leaveTypeName: selectedLeaveType.name,
                startDate: format(newRequestData.dateRange.from, 'yyyy-MM-dd'),
                endDate: format(newRequestData.dateRange.to, 'yyyy-MM-dd'),
                reason: newRequestData.reason,
                status: 'Pending',
                dateApplied: new Date().toISOString(),
                numberOfDays: requestedDays,
            });

            addNotification({
                user: targetEmployee.name,
                action: `applied for ${requestedDays} day(s) of ${selectedLeaveType.name}`,
                avatar: (targetEmployee.name || '').split(' ').map((n: string) => n[0]).join(''),
                userId: 'all',
                profilePicture: targetEmployee.profilePicture || ''
            });

            toast({
                title: 'Leave Request Submitted',
                description: `Your request for ${requestedDays} day(s) has been sent for approval.`,
            });
            setIsLeaveDialogOpen(false);
            setNewRequestData({ leaveTypeId: '', dateRange: undefined, reason: '' });
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Error Submitting Request',
                description: error.message || 'Please try again later.',
            });
        } finally {
            setIsSubmittingLeave(false);
        }
    };

    const handlePrintPayslip = useCallback(() => {
        window.print();
    }, []);

    const handleDownloadPayslip = useCallback(async () => {
        if (!payslipRef.current) return;
        try {
            const dataUrl = await htmlToImage.toPng(payslipRef.current, {
                quality: 0.95,
                pixelRatio: 2,
                backgroundColor: '#ffffff',
                skipFonts: true,
            });
            const link = document.createElement('a');
            link.download = `Payslip-${targetEmployee?.name?.replace(/\s+/g, '_')}-${selectedPayslip?.runPeriod || 'record'}.png`;
            link.href = dataUrl;
            link.click();
        } catch {
            toast({
                variant: 'destructive',
                title: 'Download Failed',
                description: 'Could not generate payslip image. Please try the Print option.',
            });
        }
    }, [targetEmployee, selectedPayslip, toast]);

    const handleCopyPermalink = () => {
        if (typeof window === 'undefined') return;
        navigator.clipboard.writeText(window.location.href);
        setCopiedPermalink(true);
        toast({
            title: 'Permalink Copied',
            description: 'The unique employee permalink has been copied to your clipboard.',
        });
        setTimeout(() => setCopiedPermalink(false), 2000);
    };

    const handleChangePassword = async () => {
        const firebaseUser = auth.currentUser;
        if (!firebaseUser) {
            toast({ variant: 'destructive', title: 'Not signed in', description: 'Please sign in again to change your password.' });
            return;
        }
        if (!passwordForm.currentPassword || !passwordForm.newPassword) {
            toast({ variant: 'destructive', title: 'Missing information', description: 'Enter your current and new password.' });
            return;
        }
        if (passwordForm.newPassword.length < 6) {
            toast({ variant: 'destructive', title: 'Password too short', description: 'Use at least 6 characters.' });
            return;
        }
        if (passwordForm.newPassword !== passwordForm.confirmPassword) {
            toast({ variant: 'destructive', title: 'Passwords do not match', description: 'Re-type the new password to confirm it.' });
            return;
        }
        if (passwordForm.newPassword === passwordForm.currentPassword) {
            toast({ variant: 'destructive', title: 'Choose a new password', description: 'Your new password must differ from the current one.' });
            return;
        }

        setChangingPassword(true);
        try {
            const credential = EmailAuthProvider.credential(firebaseUser.email || '', passwordForm.currentPassword);
            await reauthenticateWithCredential(firebaseUser, credential);
            await updatePassword(firebaseUser, passwordForm.newPassword);

            if (currentUserAccount?.id) {
                await updateDocument('users', currentUserAccount.id, {
                    mustChangePassword: false,
                    passwordChangedAt: new Date().toISOString(),
                });
            }

            setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
            toast({ title: 'Password updated', description: 'Use your new password the next time you sign in.' });
        } catch (error: any) {
            const message = error?.code === 'auth/wrong-password' || error?.code === 'auth/invalid-credential'
                ? 'Your current password is incorrect.'
                : error?.code === 'auth/too-many-requests'
                    ? 'Too many attempts. Please try again later.'
                    : error?.message || 'Could not update your password.';
            toast({ variant: 'destructive', title: 'Password not changed', description: message });
        } finally {
            setChangingPassword(false);
        }
    };

    const alphalistStatus = useMemo(() => {
        if (!targetEmployee) return 'Incomplete';
        return getAlphalistStatus(targetEmployee);
    }, [targetEmployee]);

    const loading = loadingEmployees || loadingLeaveRequests || loadingPayroll || loadingAttendance || loadingLeaveTypes;

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    if (!targetEmployee) {
        return (
            <Card className="m-6">
                <CardHeader>
                    <CardTitle className="text-xl">Employee Not Found</CardTitle>
                    <CardDescription>
                        No employee was found matching permalink: <span className="font-mono text-foreground font-semibold">"{slugParam}"</span>
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                        The employee record may have been renamed, removed, or the link may be incorrect.
                    </p>
                    <div className="flex items-center gap-3">
                        <Button variant="outline" onClick={() => router.push('/dashboard/employees')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Go to Employees Directory
                        </Button>
                    </div>
                </CardContent>
            </Card>
        );
    }

    // Permission check: if neither own account nor privileged user
    if (!isOwnAccount && !canViewAnyEmployee) {
        return (
            <Card className="m-6 border-destructive/50">
                <CardHeader>
                    <CardTitle className="text-xl text-destructive">Access Restricted</CardTitle>
                    <CardDescription>
                        You do not have permission to view other employees' personal accounts.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                        To view your own personal account, access your Personal Dashboard.
                    </p>
                    <Button onClick={() => router.push('/dashboard/employee-page')}>
                        Go to My Personal Dashboard
                    </Button>
                </CardContent>
            </Card>
        );
    }

    return (
        <>
            <div className="space-y-6">
                <Card className="overflow-hidden border-border/70 shadow-sm">
                    <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 sm:p-6">
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                            <Avatar className="h-14 w-14 sm:h-20 sm:w-20 border-2 border-primary/15 shadow-sm shrink-0">
                                <AvatarImage src={targetEmployee.profilePicture} alt={targetEmployee.name} data-ai-hint="person face" className="object-cover" />
                                <AvatarFallback className="text-lg font-bold bg-primary/10 text-primary">
                                    {targetEmployee.name?.split(' ').map((n: string) => n[0]).join('')}
                                </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <CardTitle className="text-lg sm:text-2xl font-bold tracking-tight leading-tight break-words">
                                        {isOwnAccount ? `Welcome, ${targetEmployee.name}!` : targetEmployee.name}
                                    </CardTitle>
                                    <Badge
                                        variant="outline"
                                        className={cn(
                                            'text-[10px] font-semibold uppercase tracking-wider',
                                            targetEmployee.status === 'Active'
                                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                                : targetEmployee.status === 'On Leave'
                                                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                                                    : 'border-border bg-muted text-muted-foreground'
                                        )}
                                    >
                                        {targetEmployee.status || 'Active'}
                                    </Badge>
                                </div>
                                <CardDescription className="text-xs sm:text-sm text-muted-foreground">
                                    {isOwnAccount
                                        ? "Personal dashboard — realtime attendance, leaves, overtime, payslips & loans."
                                        : `${targetEmployee.designation || 'Staff'} • ${targetEmployee.department || 'Yamashita ERP'} • Emp. No. ${targetEmployee.empNo || '—'}`}
                                </CardDescription>
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    {targetEmployee.shift && (
                                        <span className="inline-flex items-center rounded-md border border-border/70 bg-muted/50 px-2 py-0.5 text-[10px] font-semibold text-foreground/80">
                                            {targetEmployee.shift}
                                        </span>
                                    )}
                                    {targetEmployee.employmentType && (
                                        <span className="inline-flex items-center rounded-md border border-border/70 bg-muted/50 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                            {targetEmployee.employmentType}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                            {!isOwnAccount && (
                                <Button variant="outline" size="sm" asChild className="h-9 gap-1.5 text-xs">
                                    <Link href="/dashboard/employees">
                                        <ArrowLeft className="h-3.5 w-3.5" />
                                        Directory
                                    </Link>
                                </Button>
                            )}
                            <Button variant="outline" size="sm" onClick={handleCopyPermalink} className="h-9 gap-1.5 text-xs">
                                {copiedPermalink ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                                {copiedPermalink ? 'Copied' : 'Copy Link'}
                            </Button>
                            {isOwnAccount && (
                                <Button onClick={() => setIsLeaveDialogOpen(true)} className="gap-1.5 h-9 text-xs sm:text-sm">
                                    <CalendarPlus className="h-4 w-4" />
                                    Apply for Leave
                                </Button>
                            )}
                        </div>
                    </CardHeader>
                </Card>

                {isOwnAccount && currentUserAccount?.mustChangePassword && (
                    <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                            <div>
                                <p className="text-sm font-semibold text-amber-900">You are still using the default password</p>
                                <p className="text-xs text-amber-800">Set a private password so only you can open your payslips, leave credits and personal records.</p>
                            </div>
                        </div>
                        <Button size="sm" variant="outline" className="shrink-0" onClick={() => setActiveTab('account')}>
                            Change password
                        </Button>
                    </div>
                )}

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    {/* Card 1: Attendance */}
                    <Card className="p-3.5 sm:p-4 lg:p-5 relative overflow-hidden transition-all duration-200 hover:shadow-md hover:border-emerald-500/30">
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
                                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">Present this month</span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-emerald-600 dark:text-emerald-400 w-fit">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live
                                </span>
                            </div>
                            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                                <CalendarCheck className="h-4 w-4 sm:h-5 sm:w-5" />
                            </div>
                        </div>
                        <div className="mt-2.5 sm:mt-3">
                            <p className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight">{monthAttendance.present}</p>
                            <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1 leading-snug line-clamp-2">
                                {monthAttendance.totalMinutes > 0
                                    ? `${formatMinutes(monthAttendance.totalMinutes)} rendered this month`
                                    : 'No attendance recorded this month'}
                            </p>
                        </div>
                    </Card>

                    {/* Card 2: Leave Credits */}
                    <Card className="p-3.5 sm:p-4 lg:p-5 relative overflow-hidden transition-all duration-200 hover:shadow-md hover:border-sky-500/30">
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
                                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">Leave credits</span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-emerald-600 dark:text-emerald-400 w-fit">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live
                                </span>
                            </div>
                            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
                                <CalendarDays className="h-4 w-4 sm:h-5 sm:w-5" />
                            </div>
                        </div>
                        <div className="mt-2.5 sm:mt-3">
                            <p className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight">{totalLeaveBalance}</p>
                            <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1 leading-snug line-clamp-2">
                                Available days across {Object.keys(targetEmployee.leaveBalances || {}).length} types
                            </p>
                        </div>
                    </Card>

                    {/* Card 3: Pending Leave */}
                    <Card className="p-3.5 sm:p-4 lg:p-5 relative overflow-hidden transition-all duration-200 hover:shadow-md hover:border-amber-500/30">
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
                                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">Pending leave</span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-emerald-600 dark:text-emerald-400 w-fit">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live
                                </span>
                            </div>
                            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                                <Hourglass className="h-4 w-4 sm:h-5 sm:w-5" />
                            </div>
                        </div>
                        <div className="mt-2.5 sm:mt-3">
                            <p className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight">{pendingLeaveCount}</p>
                            <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1 leading-snug line-clamp-2">
                                {pendingLeaveCount === 1 ? '1 application' : `${pendingLeaveCount} applications`} awaiting
                            </p>
                        </div>
                    </Card>

                    {/* Card 4: Latest Net Pay */}
                    <Card className="p-3.5 sm:p-4 lg:p-5 relative overflow-hidden transition-all duration-200 hover:shadow-md hover:border-indigo-500/30">
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
                                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">Latest net pay</span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-emerald-600 dark:text-emerald-400 w-fit">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live
                                </span>
                            </div>
                            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shrink-0">
                                <Banknote className="h-4 w-4 sm:h-5 sm:w-5" />
                            </div>
                        </div>
                        <div className="mt-2.5 sm:mt-3">
                            <p className="text-lg sm:text-2xl lg:text-3xl font-bold tracking-tight truncate">
                                {userPayslips[0]?.netPay != null
                                    ? `₱${Number(userPayslips[0].netPay).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                                    : '—'}
                            </p>
                            <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1 leading-snug line-clamp-2">
                                {userPayslips[0]?.runPeriod ? `Period: ${userPayslips[0].runPeriod}` : 'No released payslip yet'}
                            </p>
                        </div>
                    </Card>
                </div>

                <Tabs value={activeTab} onValueChange={setActiveTab}>
                    <TabsList className="flex w-full overflow-x-auto no-scrollbar items-center justify-start gap-1 p-1 bg-muted/60 rounded-xl">
                        <TabsTrigger value="profile" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm"><User className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>Profile</TabsTrigger>
                        {canAccessSelfService('attendance:read:self') && (
                            <TabsTrigger value="attendance" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm">
                                <Clock className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>Attendance
                                <span className="ml-1.5 rounded-full bg-muted-foreground/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">{monthAttendance.present}</span>
                            </TabsTrigger>
                        )}
                        {canAccessSelfService('leave:read:self') && (
                            <TabsTrigger value="leaves" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm">
                                <CalendarIcon className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>Leaves
                                {userLeaveRequests.length > 0 && (
                                    <span className="ml-1.5 rounded-full bg-muted-foreground/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">{userLeaveRequests.length}</span>
                                )}
                            </TabsTrigger>
                        )}
                        {canAccessSelfService('leave:read:self') && (
                            <TabsTrigger value="overtime" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm">
                                <Timer className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>Overtime
                                {userOvertimeCount > 0 && (
                                    <span className="ml-1.5 rounded-full bg-muted-foreground/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">{userOvertimeCount}</span>
                                )}
                            </TabsTrigger>
                        )}
                        {canAccessSelfService('payslip:read:self') && (
                            <TabsTrigger value="payslips" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm">
                                <FileText className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>Payslips
                                {userPayslips.length > 0 && (
                                    <span className="ml-1.5 rounded-full bg-muted-foreground/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">{userPayslips.length}</span>
                                )}
                            </TabsTrigger>
                        )}
                        {canAccessSelfService('loans:read:self') && (
                            <TabsTrigger value="loans" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm">
                                <HandCoins className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>Loans
                                {(targetEmployee.assignedLoans || []).length > 0 && (
                                    <span className="ml-1.5 rounded-full bg-muted-foreground/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">{targetEmployee.assignedLoans.length}</span>
                                )}
                            </TabsTrigger>
                        )}
                        {isOwnAccount && (
                            <TabsTrigger value="account" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm"><ShieldCheck className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>Account</TabsTrigger>
                        )}
                    </TabsList>

                    <TabsContent value="profile" className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Personal &amp; Contact Information</CardTitle>
                                <CardDescription>
                                    Employee contact and identification details synced in realtime. Contact HR for updates.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
                                <InfoField label="Email" value={targetEmployee.email} />
                                <InfoField label="Phone" value={targetEmployee.phone} />
                                <InfoField label="Date of Birth" value={targetEmployee.dob ? format(parseISO(targetEmployee.dob), 'MMM dd, yyyy') : '—'} />
                                <InfoField label="Address" value={targetEmployee.address} />
                                <InfoField label="Emergency Contact" value={targetEmployee.emergencyContactName} />
                                <InfoField label="Emergency Phone" value={targetEmployee.emergencyContactPhone} />
                                <InfoField label="SSS" value={targetEmployee.sss} mono />
                                <InfoField label="TIN" value={targetEmployee.tin} mono />
                                <InfoField label="PhilHealth" value={targetEmployee.philhealth} mono />
                                <InfoField label="Pag-IBIG" value={targetEmployee.pagibig} mono />
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Company &amp; Schedule Information</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                                <InfoField label="Emp. No." value={targetEmployee.empNo} mono />
                                <InfoField label="Department" value={targetEmployee.department} />
                                <InfoField label="Designation" value={targetEmployee.designation} />
                                <InfoField label="Date Hired" value={targetEmployee.dateOfJoining ? format(parseISO(targetEmployee.dateOfJoining), 'MMM dd, yyyy') : '—'} />
                                <div className="space-y-1">
                                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Employee Status</p>
                                    <Badge variant={targetEmployee.status === "Active" ? "secondary" : "outline"} className={cn('font-medium', targetEmployee.status === 'Active' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25' : targetEmployee.status === 'On Leave' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25' : '')}>
                                        {targetEmployee.status || 'Active'}
                                    </Badge>
                                </div>
                                <InfoField label="Employment Type" value={targetEmployee.employmentType} />
                                <InfoField label="Assigned Shift" value={targetEmployee.shift} />
                                <InfoField label="Shift Schedule" value={shiftWindowText} mono />
                                <div className="space-y-1">
                                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Alphalist Status</p>
                                    <Badge variant={alphalistStatus === "Complete" ? "secondary" : "outline"} className={cn('font-medium', alphalistStatus === 'Complete' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25' : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25')}>
                                        {alphalistStatus}
                                    </Badge>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="attendance">
                        <Card>
                            <CardHeader className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <CardTitle>Recent Attendance History</CardTitle>
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                            Live
                                        </span>
                                    </div>
                                    <CardDescription>
                                        {attendanceCutoff === '1' ? '1st Cut off' : '2nd Cut off'} ·{' '}
                                        {format(attendanceCutoffPeriod.startDate, 'MMM dd, yyyy')} –{' '}
                                        {format(attendanceCutoffPeriod.endDate, 'MMM dd, yyyy')} (
                                        {attendanceCutoffPeriod.periodDays.length} days)
                                    </CardDescription>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <Popover open={isMonthPickerOpen} onOpenChange={setIsMonthPickerOpen}>
                                        <PopoverTrigger asChild>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-9 gap-2 px-3 text-xs font-semibold"
                                                aria-label="Select month and year"
                                            >
                                                <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                                                <span>{format(selectedAttendanceMonthDate, 'MMMM yyyy')}</span>
                                                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[272px] p-3" align="end">
                                            <div className="mb-3 flex items-center justify-between gap-1.5">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    className="h-8 w-8 shrink-0"
                                                    aria-label="Previous year"
                                                    onClick={() => setAttendanceYear((y) => y - 1)}
                                                >
                                                    <ChevronLeft className="h-4 w-4" />
                                                </Button>
                                                <Select
                                                    value={String(attendanceYear)}
                                                    onValueChange={(val) => setAttendanceYear(Number(val))}
                                                >
                                                    <SelectTrigger
                                                        aria-label="Select year"
                                                        className="h-8 flex-1 justify-center gap-1.5 px-2.5 text-xs font-semibold"
                                                    >
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent className="max-h-56">
                                                        {availableAttendanceYears.map((yr) => (
                                                            <SelectItem key={yr} value={String(yr)}>
                                                                {yr}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    className="h-8 w-8 shrink-0"
                                                    aria-label="Next year"
                                                    onClick={() => setAttendanceYear((y) => y + 1)}
                                                >
                                                    <ChevronRight className="h-4 w-4" />
                                                </Button>
                                            </div>
                                            <div className="grid grid-cols-3 gap-1.5">
                                                {MONTH_SHORT_NAMES.map((label, monthIndex) => {
                                                    const isSelected = monthIndex === attendanceMonth;
                                                    const isCurrentCutoffMonth =
                                                        attendanceYear === defaultCutoff.year &&
                                                        monthIndex === defaultCutoff.month;
                                                    return (
                                                        <button
                                                            key={label}
                                                            type="button"
                                                            onClick={() => {
                                                                setAttendanceMonth(monthIndex);
                                                                setIsMonthPickerOpen(false);
                                                            }}
                                                            className={cn(
                                                                'h-8 rounded-md text-xs font-medium transition-colors',
                                                                isSelected
                                                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                                                    : 'text-foreground hover:bg-muted',
                                                                !isSelected &&
                                                                    isCurrentCutoffMonth &&
                                                                    'ring-1 ring-inset ring-primary/40 text-primary font-semibold'
                                                            )}
                                                        >
                                                            {label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5">
                                                <span className="text-[11px] text-muted-foreground">
                                                    {attendanceCutoff === '1' ? '26th prev – 10th' : '11th – 25th'}
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="xs"
                                                    onClick={handleResetAttendanceCutoff}
                                                    className="text-primary hover:text-primary"
                                                >
                                                    Current Cut off
                                                </Button>
                                            </div>
                                        </PopoverContent>
                                    </Popover>

                                    <div
                                        role="group"
                                        aria-label="Cut off period"
                                        className="inline-flex h-9 items-center rounded-lg border border-border/70 bg-muted/40 p-0.5 shrink-0"
                                    >
                                        {([
                                            { value: '1', label: '1st Cut off' },
                                            { value: '2', label: '2nd Cut off' },
                                        ] as const).map((option) => (
                                            <button
                                                key={option.value}
                                                type="button"
                                                onClick={() => setAttendanceCutoff(option.value)}
                                                className={cn(
                                                    'h-8 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap',
                                                    attendanceCutoff === option.value
                                                        ? 'bg-card text-foreground shadow-sm'
                                                        : 'text-muted-foreground hover:text-foreground'
                                                )}
                                            >
                                                {option.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 rounded-xl border border-border/70 bg-muted/25 p-3.5">
                                    <InfoField label="Assigned Shift" value={targetEmployee.shift || 'Regular Shift'} />
                                    <InfoField label="Shift Schedule" value={shiftWindowText} mono />
                                    <InfoField
                                        label="Work Week"
                                        value={
                                            salaryConfig.workDaysPerWeek >= 7
                                                ? '7 days (Daily)'
                                                : salaryConfig.workDaysPerWeek >= 6
                                                    ? '6 days (Mon–Sat)'
                                                    : '5 days (Mon–Fri)'
                                        }
                                    />
                                    <InfoField label="Required Hours" value={`${requiredWorkHours}h / day`} mono />
                                    <InfoField label="Grace Period" value={`${salaryConfig.gracePeriodInMinutes ?? 0} mins`} mono />
                                </div>
                                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-border/60 bg-background px-3.5 py-2 text-xs">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-muted-foreground">Present:</span>
                                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                            {cutoffSummary.present}d
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-muted-foreground">Absent:</span>
                                        <span className="font-mono font-semibold text-red-600 dark:text-red-400 tabular-nums">
                                            {cutoffSummary.absent}d
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-muted-foreground">Holidays:</span>
                                        <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                                            {cutoffSummary.holidayCount}d
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-muted-foreground">Rendered:</span>
                                        <span className="font-mono font-semibold text-foreground tabular-nums">
                                            {cutoffSummary.workedMinutes > 0 ? formatMinutes(cutoffSummary.workedMinutes) : '0h 0m'}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-muted-foreground">Overtime:</span>
                                        <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                                            {cutoffSummary.overtimeMinutes > 0 ? formatMinutes(cutoffSummary.overtimeMinutes) : '—'}
                                        </span>
                                    </div>
                                </div>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Date</TableHead>
                                                <TableHead>Day</TableHead>
                                                <TableHead>Shift Schedule</TableHead>
                                                <TableHead>Status</TableHead>
                                                <TableHead>Clock In</TableHead>
                                                <TableHead>Clock Out</TableHead>
                                                <TableHead>Work Hours</TableHead>
                                                <TableHead>Overtime</TableHead>
                                                <TableHead>Late</TableHead>
                                                <TableHead>Early</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {recentAttendance.map((rec) => (
                                                <TableRow key={rec.date}>
                                                    <TableCell className="font-mono text-xs">{rec.date}</TableCell>
                                                    <TableCell className="text-sm">{rec.dayName}</TableCell>
                                                    <TableCell>
                                                        <div className="flex flex-col">
                                                            <span className="text-xs font-semibold text-foreground">{rec.shiftLabel}</span>
                                                            <span className="font-mono text-[11px] text-muted-foreground">{rec.shiftWindow}</span>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        <Badge variant="outline" className={cn('font-medium', getAttendanceBadgeClass(rec.status))}>
                                                            {rec.status}
                                                        </Badge>
                                                        {rec.holidayName && (
                                                            <p className="mt-1 max-w-[170px] truncate text-[10px] text-muted-foreground">
                                                                {rec.holidayName} · {holidayTypeShortLabel(rec.holidayType)}
                                                            </p>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="font-mono text-xs">{rec.clockIn}</TableCell>
                                                    <TableCell className="font-mono text-xs">{rec.clockOut}</TableCell>
                                                    <TableCell className="font-mono text-xs font-semibold">{rec.workHours}</TableCell>
                                                    <TableCell className="font-mono text-xs text-amber-600 dark:text-amber-400">{rec.overtime}</TableCell>
                                                    <TableCell className="font-mono text-xs text-red-600 dark:text-red-400">{rec.late}</TableCell>
                                                    <TableCell className="font-mono text-xs text-orange-600 dark:text-orange-400">{rec.early}</TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-base">Company Calendar &amp; Holidays</CardTitle>
                                <CardDescription>
                                    Regular, special non-working and company holidays behind this cut-off&apos;s attendance and payroll.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="min-w-0">
                                <HolidayCalendar variant="panel" />
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="leaves">
                        <Card>
                            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <CardTitle>Leave Balances &amp; Recent Requests</CardTitle>
                                    <CardDescription>Live leave credits and application status.</CardDescription>
                                </div>
                                {isOwnAccount && (
                                    <Button size="sm" onClick={() => setIsLeaveDialogOpen(true)} className="gap-1.5">
                                        <CalendarPlus className="h-4 w-4" />
                                        Apply for Leave
                                    </Button>
                                )}
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div>
                                    <h4 className="text-sm font-semibold mb-3">Available Balances</h4>
                                    {Object.keys(targetEmployee.leaveBalances || {}).length > 0 ? (
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                            {Object.entries(targetEmployee.leaveBalances || {}).map(([key, value]) => (
                                                <Card key={key} className="p-4 border-border/70 bg-muted/20">
                                                    <p className="text-xs font-medium text-muted-foreground">{key}</p>
                                                    <p className="text-2xl font-bold mt-1 tabular-nums">{value as number} <span className="text-xs font-normal text-muted-foreground">days</span></p>
                                                </Card>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-4 text-center">
                                            No leave credits configured for this employee yet.
                                        </p>
                                    )}
                                </div>
                                <Separator />
                                <div>
                                    <h4 className="text-sm font-semibold mb-3">Recent Requests</h4>
                                    <div className="overflow-x-auto">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Type</TableHead>
                                                    <TableHead>Start Date</TableHead>
                                                    <TableHead>End Date</TableHead>
                                                    <TableHead>Days</TableHead>
                                                    <TableHead>Reason</TableHead>
                                                    <TableHead>Status</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {userLeaveRequests.map((req, i) => (
                                                    <TableRow key={i}>
                                                        <TableCell className="font-medium">{req.leaveTypeName}</TableCell>
                                                        <TableCell className="font-mono text-xs">{req.startDate}</TableCell>
                                                        <TableCell className="font-mono text-xs">{req.endDate}</TableCell>
                                                        <TableCell className="tabular-nums">{req.numberOfDays}</TableCell>
                                                        <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">{req.reason || '—'}</TableCell>
                                                        <TableCell><Badge className={getStatusBadgeClass(req.status)}>{req.status}</Badge></TableCell>
                                                    </TableRow>
                                                ))}
                                                {userLeaveRequests.length === 0 && (
                                                    <TableRow>
                                                        <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                                                            No recent leave requests.
                                                        </TableCell>
                                                    </TableRow>
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="overtime" className="space-y-6">
                        <OvertimeRequestPanel
                            employee={targetEmployee}
                            requests={overtimeRequests || []}
                            description={isOwnAccount
                                ? 'Ask for approval before working past your scheduled shift.'
                                : `Overtime requests filed by ${targetEmployee?.name || 'this employee'}.`}
                        />
                    </TabsContent>

                    <TabsContent value="payslips">
                        <Card>
                            <CardHeader>
                                <CardTitle>Payslips</CardTitle>
                                <CardDescription>Review, print, and download released payroll payslips.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Pay Period</TableHead>
                                                <TableHead>Run Date</TableHead>
                                                <TableHead>Gross Pay</TableHead>
                                                <TableHead>Deductions</TableHead>
                                                <TableHead>Net Pay</TableHead>
                                                <TableHead className="text-right">Action</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {userPayslips.map((p, i) => (
                                                <TableRow key={i}>
                                                    <TableCell className="font-medium">{p.runPeriod}</TableCell>
                                                    <TableCell className="text-xs text-muted-foreground">{p.runDate ? format(new Date(p.runDate), 'MMM dd, yyyy') : '—'}</TableCell>
                                                    <TableCell className="font-mono text-xs">{formatCurrency(Number(p.grossPay || 0))}</TableCell>
                                                    <TableCell className="font-mono text-xs text-muted-foreground">{formatCurrency(Number(p.totalDeductions || 0))}</TableCell>
                                                    <TableCell className="font-mono text-sm font-semibold text-foreground">{formatCurrency(Number(p.netPay || 0))}</TableCell>
                                                    <TableCell className="text-right">
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => {
                                                                setSelectedPayslipRunId(p.runId);
                                                                setIsPayslipModalOpen(true);
                                                            }}
                                                        >
                                                            <FileText className="mr-1.5 h-3.5 w-3.5" /> View Payslip
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                            {userPayslips.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                                                        No payslips available yet.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="loans">
                        <Card>
                            <CardHeader>
                                <CardTitle>Active Loans &amp; Advances</CardTitle>
                                <CardDescription>Live loan balances and per-cutoff payroll deductions.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                {(targetEmployee.assignedLoans || []).length > 0 && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        <Card className="p-4 bg-muted/20 border-border/70">
                                            <p className="text-xs text-muted-foreground">Active Loans</p>
                                            <p className="text-2xl font-bold mt-1 tabular-nums">{targetEmployee.assignedLoans.length}</p>
                                        </Card>
                                        <Card className="p-4 bg-muted/20 border-border/70">
                                            <p className="text-xs text-muted-foreground">Total Remaining Balance</p>
                                            <p className="text-2xl font-bold mt-1 tabular-nums">
                                                {formatCurrency(
                                                    targetEmployee.assignedLoans.reduce((sum: number, l: any) => sum + (Number(l.remainingBalance) || 0), 0)
                                                )}
                                            </p>
                                        </Card>
                                        <Card className="p-4 bg-muted/20 border-border/70">
                                            <p className="text-xs text-muted-foreground">Total Per Cutoff</p>
                                            <p className="text-2xl font-bold mt-1 tabular-nums">
                                                {formatCurrency(
                                                    targetEmployee.assignedLoans.reduce((sum: number, l: any) => sum + (Number(l.deductionPerCutoff) || 0), 0)
                                                )}
                                            </p>
                                        </Card>
                                    </div>
                                )}
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Type</TableHead>
                                                <TableHead>Principal</TableHead>
                                                <TableHead>Remaining Balance</TableHead>
                                                <TableHead>Per Cutoff</TableHead>
                                                <TableHead className="w-[140px]">Repayment</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {(targetEmployee.assignedLoans || []).map((loan: any, i: number) => {
                                                const total = Number(loan.totalAmount || 0);
                                                const remaining = Number(loan.remainingBalance || 0);
                                                const paidPct = total > 0 ? Math.min(100, Math.max(0, Math.round(((total - remaining) / total) * 100))) : 0;
                                                return (
                                                    <TableRow key={i}>
                                                        <TableCell className="font-medium">{loan.name}</TableCell>
                                                        <TableCell className="font-mono text-xs">{formatCurrency(total)}</TableCell>
                                                        <TableCell className="font-mono text-xs font-semibold">{formatCurrency(remaining)}</TableCell>
                                                        <TableCell className="font-mono text-xs">{formatCurrency(loan.deductionPerCutoff || 0)}</TableCell>
                                                        <TableCell>
                                                            <div className="flex items-center gap-2">
                                                                <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden">
                                                                    <div className="h-full bg-primary rounded-full" style={{ width: `${paidPct}%` }} />
                                                                </div>
                                                                <span className="text-[11px] font-mono text-muted-foreground tabular-nums">{paidPct}%</span>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                            {(!targetEmployee.assignedLoans || targetEmployee.assignedLoans.length === 0) && (
                                                <TableRow>
                                                    <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">
                                                        No active loans recorded.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    {isOwnAccount && (
                        <TabsContent value="account">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Account & Security</CardTitle>
                                    <CardDescription>Update your personal account password.</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4 max-w-md">
                                    <div className="space-y-2">
                                        <Label htmlFor="curr-pass">Current Password</Label>
                                        <Input
                                            id="curr-pass"
                                            type="password"
                                            value={passwordForm.currentPassword}
                                            onChange={e => setPasswordForm(p => ({ ...p, currentPassword: e.target.value }))}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="new-pass">New Password</Label>
                                        <Input
                                            id="new-pass"
                                            type="password"
                                            value={passwordForm.newPassword}
                                            onChange={e => setPasswordForm(p => ({ ...p, newPassword: e.target.value }))}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="conf-pass">Confirm New Password</Label>
                                        <Input
                                            id="conf-pass"
                                            type="password"
                                            value={passwordForm.confirmPassword}
                                            onChange={e => setPasswordForm(p => ({ ...p, confirmPassword: e.target.value }))}
                                        />
                                    </div>
                                    <Button onClick={handleChangePassword} disabled={changingPassword}>
                                        {changingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        Update Password
                                    </Button>
                                </CardContent>
                            </Card>
                        </TabsContent>
                    )}
                </Tabs>
            </div>

            {/* Payslip Modal */}
            <Dialog open={isPayslipModalOpen} onOpenChange={setIsPayslipModalOpen}>
                <DialogContent className="flex max-h-[92vh] w-[96vw] max-w-[1060px] flex-col overflow-hidden">
                    <DialogHeader className="shrink-0 pr-8">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <DialogTitle className="flex items-center gap-2">
                                <FileText className="h-5 w-5 text-primary" />
                                <span>Payslip for {selectedPayslip?.employeeName || targetEmployee.name}</span>
                            </DialogTitle>
                            {selectedPayslip?.isLive ? (
                                <Badge
                                    variant="outline"
                                    className="gap-1.5 border-emerald-500/30 bg-emerald-500/10 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                                >
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live • Realtime Synced
                                </Badge>
                            ) : selectedPayslip ? (
                                <Badge
                                    variant="outline"
                                    className="border-primary/30 bg-primary/10 text-[10px] font-semibold text-primary"
                                >
                                    Finalized • {selectedPayslip.paymentStatus || 'Paid'}
                                </Badge>
                            ) : null}
                        </div>
                        {selectedPayslip && (
                            <DialogDescription>
                                Run ID: {selectedPayslip.runId} · Period: {selectedPayslip.runPeriod}
                                {selectedPayslip.cutoff ? ` · ${selectedPayslip.cutoff}` : ''}
                            </DialogDescription>
                        )}
                    </DialogHeader>
                    <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                        {selectedPayslip && (
                            <div className="rounded-xl border border-border/70 bg-muted/20 p-2 sm:p-3">
                                <PayslipView
                                    ref={payslipRef}
                                    payslip={selectedPayslip}
                                    employee={targetEmployee}
                                    leaveTypes={leaveTypes || []}
                                    payslipSettings={payslipSettings}
                                    systemSettings={systemSettings}
                                />
                            </div>
                        )}
                    </div>
                    <DialogFooter className="no-print shrink-0 flex-col gap-2 border-t pt-3 sm:flex-row sm:justify-end">
                        <Button type="button" variant="outline" onClick={() => setIsPayslipModalOpen(false)}>
                            Close
                        </Button>
                        <Button type="button" variant="outline" onClick={handlePrintPayslip}>
                            <Printer className="mr-2 h-4 w-4" /> Print
                        </Button>
                        <Button type="button" onClick={handleDownloadPayslip}>
                            <Download className="mr-2 h-4 w-4" /> Download Payslip
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Leave Dialog */}
            <Dialog open={isLeaveDialogOpen} onOpenChange={setIsLeaveDialogOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto w-[calc(100vw-2rem)] sm:max-w-lg p-4 sm:p-6">
                    <DialogHeader>
                        <DialogTitle>Apply for Leave</DialogTitle>
                        <DialogDescription>Submit a new leave request for review.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="space-y-2">
                            <Label>Leave Type</Label>
                            <Select
                                value={newRequestData.leaveTypeId}
                                onValueChange={(val) => setNewRequestData(p => ({ ...p, leaveTypeId: val }))}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Select leave type" />
                                </SelectTrigger>
                                <SelectContent>
                                    {(leaveTypes || []).map(lt => (
                                        <SelectItem key={lt.id} value={lt.id}>{lt.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Date Range</Label>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button variant="outline" className="w-full justify-start text-left font-normal">
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {newRequestData.dateRange?.from ? (
                                            newRequestData.dateRange.to ? (
                                                <>
                                                    {format(newRequestData.dateRange.from, "LLL dd, y")} -{" "}
                                                    {format(newRequestData.dateRange.to, "LLL dd, y")}
                                                </>
                                            ) : (
                                                format(newRequestData.dateRange.from, "LLL dd, y")
                                            )
                                        ) : (
                                            <span>Pick a date range</span>
                                        )}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar
                                        mode="range"
                                        selected={newRequestData.dateRange}
                                        onSelect={(range) => setNewRequestData(p => ({ ...p, dateRange: range }))}
                                        numberOfMonths={1}
                                    />
                                </PopoverContent>
                            </Popover>
                        </div>
                        <div className="space-y-2">
                            <Label>Reason</Label>
                            <Textarea
                                placeholder="State the reason for your leave request"
                                value={newRequestData.reason}
                                onChange={e => setNewRequestData(p => ({ ...p, reason: e.target.value }))}
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsLeaveDialogOpen(false)}>
                            Cancel
                        </Button>
                        <Button onClick={handleApplyLeave} disabled={isSubmittingLeave}>
                            {isSubmittingLeave && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Submit Request
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

        </>
    );
}
