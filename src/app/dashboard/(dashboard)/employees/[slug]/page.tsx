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
import { format, parseISO, eachDayOfInterval, getDay, isValid } from 'date-fns';
import { Button } from '@/components/ui/button';
import { 
    FileText, Clock, User, Download, Printer, HandCoins, 
    Calendar as CalendarIcon, Loader2, KeyRound, ShieldCheck, 
    ArrowLeft, ExternalLink, Copy, Check,
    Timer,
} from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import * as htmlToImage from 'html-to-image';
import { useToast } from '@/hooks/use-toast';
import { PayslipView } from '@/components/payslip-view';
import { Separator } from '@/components/ui/separator';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useNotification } from '@/context/NotificationContext';
import { OvertimeRequestPanel } from '@/components/overtime-request-panel';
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

const getAttendanceBadgeClass = (status?: string) => {
    if (!status) return 'bg-muted text-foreground/80';
    switch (status.toLowerCase()) {
      case 'present': return 'bg-green-100 text-green-800';
      case 'absent': return 'bg-red-100 text-red-800';
      default: return 'bg-muted text-foreground/80';
    }
};

const InfoField = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <div>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="font-medium">{value || 'N/A'}</p>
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
    const { data: payslipSettingsData } = useCollection<any>('payslipSettings');
    const { data: systemSettingsData } = useCollection<any>('systemSettings');

    const [isPayslipModalOpen, setIsPayslipModalOpen] = useState(false);
    const [selectedPayslip, setSelectedPayslip] = useState<any | null>(null);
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

    const systemSettings = useMemo(() => systemSettingsData?.[0] || {}, [systemSettingsData]);
    const payslipSettings = useMemo(() => payslipSettingsData?.[0] || {}, [payslipSettingsData]);

    const userLeaveRequests = useMemo(() => {
        if (!targetEmployee || !leaveRequests) return [];
        return leaveRequests
            .filter(req => req.employeeName === targetEmployee.name || req.employeeId === targetEmployee.employeeId)
            .sort((a, b) => new Date(b.dateApplied).getTime() - new Date(a.dateApplied).getTime())
            .slice(0, 10);
    }, [targetEmployee, leaveRequests]);
    
    const userPayslips = useMemo(() => {
        if (!targetEmployee || !payrollHistory) return [];
        return payrollHistory
            .flatMap(run => run.payslips.map((p: any) => ({ ...p, runId: run.id, runPeriod: run.period, runDate: run.runDate, cutoff: run.cutoff })))
            .filter(p => p.employeeId === targetEmployee.employeeId)
            .sort((a, b) => new Date(b.runDate).getTime() - new Date(a.runDate).getTime())
            .slice(0, 10);
    }, [targetEmployee, payrollHistory]);
    
    const recentAttendance = useMemo(() => {
        if (!targetEmployee || !dailyAttendance) return [];
        const today = new Date();
        const records = [];
        for(let i=0; i < 7; i++) {
            const date = new Date(today);
            date.setDate(today.getDate() - i);
            const dateKey = format(date, 'yyyy-MM-dd');
            const dayRecord = dailyAttendance.find((att: any) => att.id === dateKey);
            const employeeRecord = dayRecord?.records?.find((r: any) => r.employeeId === targetEmployee.employeeId);
            records.push({
                date: dateKey,
                dayName: format(date, 'EEEE'),
                status: employeeRecord?.status || 'N/A',
                clockIn: employeeRecord?.clockIn || 'N/A',
                clockOut: employeeRecord?.clockOut || 'N/A',
                workHours: employeeRecord?.workHours || 'N/A'
            });
        }
        return records;
    }, [targetEmployee, dailyAttendance]);

    const monthAttendance = useMemo(() => {
        if (!targetEmployee || !dailyAttendance) return { present: 0, late: 0 };
        const now = new Date();
        const currentMonthKey = format(now, 'yyyy-MM');
        let present = 0;
        let late = 0;

        dailyAttendance.forEach((day: any) => {
            if (typeof day.id === 'string' && day.id.startsWith(currentMonthKey)) {
                const rec = day.records?.find((r: any) => r.employeeId === targetEmployee.employeeId);
                if (rec) {
                    if (rec.status?.toLowerCase() === 'present') present++;
                    if (rec.clockIn && rec.clockIn > '08:30') late++;
                }
            }
        });

        return { present, late };
    }, [targetEmployee, dailyAttendance]);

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
                {/* Header breadcrumb & permalink banner */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-2 text-xs">
                    <div className="flex items-center gap-2 text-muted-foreground">
                        <Link href="/dashboard/employees" className="hover:text-foreground transition-colors">
                            Employees
                        </Link>
                        <span>/</span>
                        <span className="font-semibold text-foreground">{targetEmployee.name}</span>
                        {!isOwnAccount && (
                            <Badge variant="outline" className="ml-2 text-[10px] uppercase tracking-wider bg-primary/10 text-primary border-primary/30">
                                Admin View
                            </Badge>
                        )}
                        {isOwnAccount && (
                            <Badge variant="outline" className="ml-2 text-[10px] uppercase tracking-wider bg-emerald-50 text-emerald-700 border-emerald-300">
                                My Account
                            </Badge>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="ghost" size="sm" className="h-7 text-xs gap-1.5" onClick={handleCopyPermalink}>
                            {copiedPermalink ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                            <span>{copiedPermalink ? 'Copied Link' : 'Copy Permalink'}</span>
                        </Button>
                    </div>
                </div>

                <Card>
                    <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <Avatar className="h-20 w-20 border">
                                <AvatarImage src={targetEmployee.profilePicture} alt={targetEmployee.name} data-ai-hint="person face" />
                                <AvatarFallback>{targetEmployee.name?.split(' ').map((n: string) => n[0]).join('')}</AvatarFallback>
                            </Avatar>
                            <div>
                                <CardTitle className="text-2xl">
                                    {isOwnAccount ? `Welcome, ${targetEmployee.name}!` : targetEmployee.name}
                                </CardTitle>
                                <CardDescription>
                                    {isOwnAccount 
                                        ? "This is your personal dashboard. View your records and manage your requests."
                                        : `${targetEmployee.designation || 'Staff'} • ${targetEmployee.department || 'Yamashita ERP'} • Emp. No. ${targetEmployee.empNo || '—'}`}
                                </CardDescription>
                            </div>
                        </div>
                        {isOwnAccount && (
                            <Button onClick={() => setIsLeaveDialogOpen(true)}>
                                Apply for Leave
                            </Button>
                        )}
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

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Card>
                        <CardHeader className="pb-2"><CardDescription>Present this month</CardDescription></CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{monthAttendance.present}</p>
                            <p className="text-xs text-muted-foreground">{monthAttendance.late} late arrival{monthAttendance.late === 1 ? '' : 's'}</p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2"><CardDescription>Leave credits</CardDescription></CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{totalLeaveBalance}</p>
                            <p className="text-xs text-muted-foreground">days across {Object.keys(targetEmployee.leaveBalances || {}).length} leave types</p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2"><CardDescription>Pending leave requests</CardDescription></CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{pendingLeaveCount}</p>
                            <p className="text-xs text-muted-foreground">awaiting approval</p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2"><CardDescription>Latest net pay</CardDescription></CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">
                                {userPayslips[0]?.netPay != null
                                    ? `₱${Number(userPayslips[0].netPay).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                                    : '—'}
                            </p>
                            <p className="text-xs text-muted-foreground">{userPayslips[0]?.runPeriod || 'No payslip released yet'}</p>
                        </CardContent>
                    </Card>
                </div>

                <Tabs value={activeTab} onValueChange={setActiveTab}>
                    <TabsList className="grid w-full grid-cols-2 sm:grid-cols-3 md:grid-cols-6">
                        <TabsTrigger value="profile"><User className="mr-2 h-4 w-4"/>Profile</TabsTrigger>
                        {canAccessSelfService('attendance:read:self') && (
                            <TabsTrigger value="attendance"><Clock className="mr-2 h-4 w-4"/>Attendance</TabsTrigger>
                        )}
                        {canAccessSelfService('leave:read:self') && (
                            <TabsTrigger value="leaves"><CalendarIcon className="mr-2 h-4 w-4"/>Leaves</TabsTrigger>
                        )}
                        {canAccessSelfService('leave:read:self') && (
                            <TabsTrigger value="overtime" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm"><Timer className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>Overtime</TabsTrigger>
                        )}
                        {canAccessSelfService('payslip:read:self') && (
                            <TabsTrigger value="payslips"><FileText className="mr-2 h-4 w-4"/>Payslips</TabsTrigger>
                        )}
                        {canAccessSelfService('loans:read:self') && (
                            <TabsTrigger value="loans"><HandCoins className="mr-2 h-4 w-4"/>Loans</TabsTrigger>
                        )}
                        {isOwnAccount && (
                            <TabsTrigger value="account"><ShieldCheck className="mr-2 h-4 w-4"/>Account</TabsTrigger>
                        )}
                    </TabsList>

                    <TabsContent value="profile" className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Personal Information</CardTitle>
                                <CardDescription>
                                    Personal employee record. Please contact HR for any corrections.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 text-sm">
                                <InfoField label="Email" value={targetEmployee.email} />
                                <InfoField label="Phone" value={targetEmployee.phone} />
                                <InfoField label="SSS" value={targetEmployee.sss} />
                                <InfoField label="TIN" value={targetEmployee.tin} />
                                <InfoField label="PhilHealth" value={targetEmployee.philhealth} />
                                <InfoField label="Pag-IBIG" value={targetEmployee.pagibig} />
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Company Information</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 text-sm">
                                <InfoField label="Emp. No." value={targetEmployee.empNo} />
                                <InfoField label="Department" value={targetEmployee.department} />
                                <InfoField label="Designation" value={targetEmployee.designation} />
                                <InfoField label="Date Hired" value={targetEmployee.dateOfJoining ? format(parseISO(targetEmployee.dateOfJoining), 'MMM dd, yyyy') : 'N/A'} />
                                <div>
                                    <p className="text-sm text-muted-foreground">Employee Status</p>
                                    <Badge variant={targetEmployee.status === "Active" ? "secondary" : "outline"} className={cn('font-medium mt-1', targetEmployee.status === 'Active' ? 'bg-green-100 text-green-800' : targetEmployee.status === 'On Leave' ? 'bg-yellow-100 text-yellow-800' : '')}>
                                        {targetEmployee.status}
                                    </Badge>
                                </div>
                                <InfoField label="Employment Type" value={targetEmployee.employmentType} />
                                <InfoField label="Shift" value={targetEmployee.shift} />
                                <div>
                                    <p className="text-sm text-muted-foreground">Alphalist Status</p>
                                    <Badge variant={alphalistStatus === "Complete" ? "secondary" : "outline"} className={cn('font-medium mt-1', alphalistStatus === 'Complete' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800')}>
                                        {alphalistStatus}
                                    </Badge>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="attendance">
                        <Card>
                            <CardHeader>
                                <CardTitle>Recent Attendance History</CardTitle>
                                <CardDescription>Attendance log for the last 7 days.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Date</TableHead>
                                            <TableHead>Day</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead>Clock In</TableHead>
                                            <TableHead>Clock Out</TableHead>
                                            <TableHead>Work Hours</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {recentAttendance.map((rec, i) => (
                                            <TableRow key={i}>
                                                <TableCell>{rec.date}</TableCell>
                                                <TableCell>{rec.dayName}</TableCell>
                                                <TableCell><Badge className={getAttendanceBadgeClass(rec.status)}>{rec.status}</Badge></TableCell>
                                                <TableCell>{rec.clockIn}</TableCell>
                                                <TableCell>{rec.clockOut}</TableCell>
                                                <TableCell>{rec.workHours}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="leaves">
                        <Card>
                            <CardHeader>
                                <CardTitle>Leave Balances & Recent Requests</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div>
                                    <h4 className="font-semibold mb-2">Balances</h4>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        {Object.entries(targetEmployee.leaveBalances || {}).map(([key, value]) => (
                                            <Card key={key} className="p-4">
                                                <p className="text-sm text-muted-foreground">{key}</p>
                                                <p className="text-xl font-bold">{value as number} days</p>
                                            </Card>
                                        ))}
                                    </div>
                                </div>
                                <Separator />
                                <div>
                                    <h4 className="font-semibold mb-2">Recent Requests</h4>
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Type</TableHead>
                                                <TableHead>Start Date</TableHead>
                                                <TableHead>End Date</TableHead>
                                                <TableHead>Days</TableHead>
                                                <TableHead>Status</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {userLeaveRequests.map((req, i) => (
                                                <TableRow key={i}>
                                                    <TableCell>{req.leaveTypeName}</TableCell>
                                                    <TableCell>{req.startDate}</TableCell>
                                                    <TableCell>{req.endDate}</TableCell>
                                                    <TableCell>{req.numberOfDays}</TableCell>
                                                    <TableCell><Badge className={getStatusBadgeClass(req.status)}>{req.status}</Badge></TableCell>
                                                </TableRow>
                                            ))}
                                            {userLeaveRequests.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={5} className="text-center py-4 text-muted-foreground">
                                                        No recent leave requests.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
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
                                <CardDescription>Review and download recent payslips.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Pay Period</TableHead>
                                            <TableHead>Run Date</TableHead>
                                            <TableHead>Net Pay</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {userPayslips.map((p, i) => (
                                            <TableRow key={i}>
                                                <TableCell className="font-medium">{p.runPeriod}</TableCell>
                                                <TableCell>{p.runDate ? format(new Date(p.runDate), 'MMM dd, yyyy') : 'N/A'}</TableCell>
                                                <TableCell>₱{Number(p.netPay || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="outline" size="sm" onClick={() => { setSelectedPayslip(p); setIsPayslipModalOpen(true); }}>
                                                        <FileText className="mr-1.5 h-3.5 w-3.5" /> View Payslip
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                        {userPayslips.length === 0 && (
                                            <TableRow>
                                                <TableCell colSpan={4} className="text-center py-4 text-muted-foreground">
                                                    No payslips available.
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="loans">
                        <Card>
                            <CardHeader>
                                <CardTitle>Active Loans & Advances</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Type</TableHead>
                                            <TableHead>Principal</TableHead>
                                            <TableHead>Balance</TableHead>
                                            <TableHead>Per Cutoff</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(targetEmployee.assignedLoans || []).map((loan: any, i: number) => (
                                            <TableRow key={i}>
                                                <TableCell className="font-medium">{loan.name}</TableCell>
                                                <TableCell>₱{Number(loan.totalAmount || 0).toLocaleString()}</TableCell>
                                                <TableCell>₱{Number(loan.remainingBalance || 0).toLocaleString()}</TableCell>
                                                <TableCell>₱{Number(loan.deductionPerCutoff || 0).toLocaleString()}</TableCell>
                                            </TableRow>
                                        ))}
                                        {(!targetEmployee.assignedLoans || targetEmployee.assignedLoans.length === 0) && (
                                            <TableRow>
                                                <TableCell colSpan={4} className="text-center py-4 text-muted-foreground">
                                                    No active loans recorded.
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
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
                <DialogContent className="sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>Payslip for {selectedPayslip?.employeeName || targetEmployee.name}</DialogTitle>
                    </DialogHeader>
                    <div className="max-h-[70vh] overflow-y-auto pr-4">
                        {selectedPayslip && (
                            <PayslipView
                                ref={payslipRef}
                                payslip={selectedPayslip}
                                employee={targetEmployee}
                                leaveTypes={leaveTypes}
                                payslipSettings={payslipSettings}
                                systemSettings={systemSettings}
                            />
                        )}
                    </div>
                    <DialogFooter className="mt-4 no-print flex-col sm:flex-row sm:justify-end gap-2">
                        <Button variant="outline" onClick={() => setIsPayslipModalOpen(false)}>Close</Button>
                        <Button variant="outline" onClick={handlePrintPayslip}>
                            <Printer className="mr-2 h-4 w-4" /> Print
                        </Button>
                        <Button onClick={handleDownloadPayslip}>
                            <Download className="mr-2 h-4 w-4" /> Download Payslip
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Leave Dialog */}
            <Dialog open={isLeaveDialogOpen} onOpenChange={setIsLeaveDialogOpen}>
                <DialogContent className="max-w-md">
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
                                        numberOfMonths={2}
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
