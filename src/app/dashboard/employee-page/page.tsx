
'use client';

import { useMemo, useState, useRef, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getEmployeePermalink } from '@/lib/employeePermalink';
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
import { Timer,  FileText, Clock, User, Download, Printer, HandCoins, Calendar as CalendarIcon, Loader2, KeyRound, ShieldCheck } from 'lucide-react';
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


export default function EmployeePage() {
    const router = useRouter();
    const { user } = useAuthSession();
    const { data: employees, loading: loadingEmployees } = useCollection<any>('employees');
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

    // Self-service tabs follow the role permissions; a role with no
    // self-service features yet keeps the classic employee workspace.
    const canAccess = useCallback(
        (permission: string) => userPermissions.size === 0 || hasPermission(permission),
        [hasPermission, userPermissions]
    );

    const systemSettings = useMemo(() => systemSettingsData?.[0] || {}, [systemSettingsData]);
    const payslipSettings = useMemo(() => payslipSettingsData?.[0] || {}, [payslipSettingsData]);

    const currentUserEmployeeData: Employee | null = useMemo(() => {
        if (!user || !employees) return null;
        return employees.find(e => e.email === user.email);
    }, [user, employees]);

    // Automatically route employee to their custom permalink (/dashboard/employees/[name-slug])
    useEffect(() => {
        if (!loadingEmployees && currentUserEmployeeData) {
            const permalink = getEmployeePermalink(currentUserEmployeeData);
            if (permalink && permalink !== '/dashboard/employee-page') {
                router.replace(permalink);
            }
        }
    }, [loadingEmployees, currentUserEmployeeData, router]);

    const userLeaveRequests = useMemo(() => {
        if (!currentUserEmployeeData || !leaveRequests) return [];
        return leaveRequests
            .filter(req => req.employeeName === currentUserEmployeeData.name)
            .sort((a, b) => new Date(b.dateApplied).getTime() - new Date(a.dateApplied).getTime())
            .slice(0, 5);
    }, [currentUserEmployeeData, leaveRequests]);
    
    const userPayslips = useMemo(() => {
        if (!currentUserEmployeeData || !payrollHistory) return [];
        return payrollHistory
            .flatMap(run => run.payslips.map((p: any) => ({ ...p, runId: run.id, runPeriod: run.period, runDate: run.runDate, cutoff: run.cutoff })))
            .filter(p => p.employeeId === currentUserEmployeeData.employeeId)
            .sort((a, b) => new Date(b.runDate).getTime() - new Date(a.runDate).getTime())
            .slice(0, 5);
    }, [currentUserEmployeeData, payrollHistory]);
    
    const recentAttendance = useMemo(() => {
        if (!currentUserEmployeeData || !dailyAttendance) return [];
        const today = new Date();
        const records = [];
        for(let i=0; i < 7; i++) {
            const date = new Date(today);
            date.setDate(today.getDate() - i);
            const dateKey = format(date, 'yyyy-MM-dd');
            const dayRecord = dailyAttendance.find(d => d.id === dateKey);
            const attendance = dayRecord ? dayRecord[currentUserEmployeeData.id] : null;
            records.push({
                date: dateKey,
                status: attendance?.status || 'Absent',
                clockIn: attendance?.clockIn || 'N/A',
                clockOut: attendance?.clockOut || 'N/A',
            });
        }
        return records;
    }, [currentUserEmployeeData, dailyAttendance]);

    const activeLoans = useMemo(() => {
        if (!currentUserEmployeeData) return [];
        return (currentUserEmployeeData.assignedLoans || []).filter((loan: any) => loan.status === 'Active');
    }, [currentUserEmployeeData]);

    const { availableLeaveTypes, requestedDays, availableBalance, hasSufficientBalance } = useMemo(() => {
        if (!currentUserEmployeeData) {
            return { availableLeaveTypes: [], requestedDays: 0, availableBalance: 0, hasSufficientBalance: true };
        }
        
        const assignedLeaveTypeIds = Object.keys(currentUserEmployeeData.leaveBalances || {});
        const filteredLeaveTypes = (leaveTypes || []).filter(lt => assignedLeaveTypeIds.includes(lt.id));

        let days = 0;
        const { dateRange, leaveTypeId } = newRequestData;
        if (dateRange?.from && dateRange?.to) {
            days = calculateWorkDays(dateRange.from, dateRange.to);
        }
        
        const balance = (currentUserEmployeeData.leaveBalances && leaveTypeId) ? currentUserEmployeeData.leaveBalances[leaveTypeId] || 0 : 0;
        const sufficient = balance >= days;

        return { availableLeaveTypes: filteredLeaveTypes, requestedDays: days, availableBalance: balance, hasSufficientBalance: sufficient };
    }, [currentUserEmployeeData, leaveTypes, newRequestData]);

    const handleViewPayslip = (payslip: any) => {
        const run = (payrollHistory || []).find(r => r.id === payslip.runId);
        setSelectedPayslip({ ...payslip, cutoff: run?.cutoff });
        setIsPayslipModalOpen(true);
    };
    
    const handleDownloadPayslip = () => {
        if (!payslipRef.current) return;
        
        const filename = `Payslip_${selectedPayslip?.employeeName.replace(/ /g, '_')}_${selectedPayslip?.runDate}.jpg`;

        htmlToImage.toJpeg(payslipRef.current, { 
            quality: 0.95, 
            backgroundColor: '#ffffff',
            skipFonts: true,
        })
            .then(function (dataUrl) {
                const link = document.createElement('a');
                link.download = filename;
                link.href = dataUrl;
                link.click();
            })
            .catch(function (error) {
                console.error('oops, something went wrong!', error);
                toast({
                    variant: "destructive",
                    title: "Download Failed",
                    description: "Could not generate payslip image. Please try again.",
                });
            });
    };

    const handleCreateLeaveRequest = async () => {
        if (!currentUserEmployeeData || !newRequestData.leaveTypeId || !newRequestData.dateRange?.from || !newRequestData.dateRange?.to) {
          toast({ variant: "destructive", title: "Incomplete Information", description: "Please select a leave type and date range." });
          return;
        }

        if (!hasSufficientBalance) {
          toast({ variant: "destructive", title: "Insufficient Balance", description: "You do not have enough leave credits for the selected dates." });
          return;
        }

        setIsSubmittingLeave(true);
        const leaveType = leaveTypes.find(lt => lt.id === newRequestData.leaveTypeId);
        if (!leaveType) {
            setIsSubmittingLeave(false);
            return;
        };

        const newRequest = {
          employeeName: currentUserEmployeeData.name,
          leaveType: leaveType.name,
          dateApplied: format(new Date(), 'yyyy-MM-dd'),
          startDate: format(newRequestData.dateRange.from, 'yyyy-MM-dd'),
          endDate: format(newRequestData.dateRange.to, 'yyyy-MM-dd'),
          reason: newRequestData.reason,
          status: 'Pending'
        };
        
        try {
            await addDocument('leaveRequests', newRequest);
            
            addNotification({
                user: currentUserEmployeeData.name,
                action: `submitted a new leave request.`,
                avatar: currentUserEmployeeData.name.split(' ').map((n: string) => n[0]).join(''),
                userId: 'all', // Or a specific manager's ID
                profilePicture: currentUserEmployeeData.profilePicture
            });
            
            setIsLeaveDialogOpen(false);
            setNewRequestData({ leaveTypeId: '', dateRange: undefined, reason: '' });
            toast({title: "Success", description: "Your leave request has been submitted."});
        } catch (err) {
            toast({ variant: "destructive", title: "Submission Failed", description: "Could not submit your leave request." });
        } finally {
            setIsSubmittingLeave(false);
        }
    };

    const monthAttendance = useMemo(() => {
        if (!currentUserEmployeeData || !dailyAttendance) return { present: 0, late: 0 };
        const monthKey = format(new Date(), 'yyyy-MM');
        let present = 0;
        let late = 0;
        dailyAttendance.forEach((day: any) => {
            if (!String(day.id || '').startsWith(monthKey)) return;
            const record = day[currentUserEmployeeData.id];
            const timeIn = record?.clockIn || record?.dayShift?.clockIn || record?.nightShift?.clockIn;
            if (!timeIn) return;
            present += 1;
            const [hours, minutes] = String(timeIn).split(':').map(Number);
            if ((hours || 0) * 60 + (minutes || 0) > 8 * 60 + 15) late += 1;
        });
        return { present, late };
    }, [currentUserEmployeeData, dailyAttendance]);

    const totalLeaveBalance = useMemo(
        () => Object.values(currentUserEmployeeData?.leaveBalances || {}).reduce((sum: number, days: any) => sum + (Number(days) || 0), 0),
        [currentUserEmployeeData]
    );

    const pendingLeaveCount = useMemo(
        () => userLeaveRequests.filter((request: any) => String(request.status).toLowerCase() === 'pending').length,
        [userLeaveRequests]
    );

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
        if (!currentUserEmployeeData) return 'Incomplete';
        return getAlphalistStatus(currentUserEmployeeData);
    }, [currentUserEmployeeData]);

    const loading = loadingEmployees || loadingLeaveRequests || loadingPayroll || loadingAttendance || loadingLeaveTypes;

    if (loading) {
        return (
             <div className="flex items-center justify-center h-full">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        )
    }

    if (!currentUserEmployeeData) {
        return (
             <Card>
                <CardHeader>
                    <CardTitle>Employee Not Found</CardTitle>
                </CardHeader>
                <CardContent>
                    <p>Your employee data could not be found. Please contact an administrator.</p>
                </CardContent>
            </Card>
        )
    }

    return (
        <>
            <div className="space-y-6">
                <Card>
                    <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <Avatar className="h-20 w-20 border">
                                <AvatarImage src={currentUserEmployeeData.profilePicture} alt={currentUserEmployeeData.name} data-ai-hint="person face" />
                                <AvatarFallback>{currentUserEmployeeData.name?.split(' ').map((n:string)=>n[0]).join('')}</AvatarFallback>
                            </Avatar>
                            <div>
                                <CardTitle className="text-2xl">Welcome, {currentUserEmployeeData.name}!</CardTitle>
                                <CardDescription>
                                    This is your personal dashboard. View your records and manage your requests.
                                </CardDescription>
                            </div>
                        </div>
                        <Button onClick={() => setIsLeaveDialogOpen(true)}>
                            Apply for Leave
                        </Button>
                    </CardHeader>
                </Card>

                {currentUserAccount?.mustChangePassword && (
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
                            <p className="text-xs text-muted-foreground">days across {Object.keys(currentUserEmployeeData.leaveBalances || {}).length} leave types</p>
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
                        <TabsTrigger value="profile"><User className="mr-2 h-4 w-4"/>My Profile</TabsTrigger>
                        {canAccess('attendance:read:self') && (
                            <TabsTrigger value="attendance"><Clock className="mr-2 h-4 w-4"/>My Attendance</TabsTrigger>
                        )}
                        {canAccess('leave:read:self') && (
                            <TabsTrigger value="leaves"><CalendarIcon className="mr-2 h-4 w-4"/>My Leaves</TabsTrigger>
                        )}
                        {(canAccess('overtime:read:self') || canAccess('leave:read:self')) && (
                            <TabsTrigger value="overtime" className="whitespace-nowrap shrink-0 px-3 py-1.5 text-xs sm:text-sm"><Timer className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4"/>My Overtime</TabsTrigger>
                        )}
                        {canAccess('payslip:read:self') && (
                            <TabsTrigger value="payslips"><FileText className="mr-2 h-4 w-4"/>My Payslips</TabsTrigger>
                        )}
                        {canAccess('loans:read:self') && (
                            <TabsTrigger value="loans"><HandCoins className="mr-2 h-4 w-4"/>Active Loans</TabsTrigger>
                        )}
                        <TabsTrigger value="account"><ShieldCheck className="mr-2 h-4 w-4"/>Account</TabsTrigger>
                    </TabsList>
                    <TabsContent value="profile" className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Personal Information</CardTitle>
                                <CardDescription>
                                    Your personal employee record. Please contact HR for any corrections.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 text-sm">
                                <InfoField label="Email" value={currentUserEmployeeData.email} />
                                <InfoField label="Phone" value={currentUserEmployeeData.phone} />
                                <InfoField label="SSS" value={currentUserEmployeeData.sss} />
                                <InfoField label="TIN" value={currentUserEmployeeData.tin} />
                                <InfoField label="PhilHealth" value={currentUserEmployeeData.philhealth} />
                                <InfoField label="Pag-IBIG" value={currentUserEmployeeData.pagibig} />
                            </CardContent>
                        </Card>
                         <Card>
                            <CardHeader>
                                <CardTitle>Company Information</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 text-sm">
                                <InfoField label="Employee ID" value={currentUserEmployeeData.employeeId} />
                                <InfoField label="Department" value={currentUserEmployeeData.department} />
                                <InfoField label="Designation" value={currentUserEmployeeData.designation} />
                                <InfoField label="Date Hired" value={currentUserEmployeeData.dateOfJoining ? format(parseISO(currentUserEmployeeData.dateOfJoining), 'MMM dd, yyyy') : 'N/A'} />
                                <div>
                                    <p className="text-sm text-muted-foreground">Employee Status</p>
                                    <Badge variant={currentUserEmployeeData.status === "Active" ? "secondary" : "outline"} className={cn('font-medium mt-1', currentUserEmployeeData.status === 'Active' ? 'bg-green-100 text-green-800' : currentUserEmployeeData.status === 'On Leave' ? 'bg-yellow-100 text-yellow-800' : '')}>
                                        {currentUserEmployeeData.status}
                                    </Badge>
                                </div>
                                <div>
                                    <p className="text-sm text-muted-foreground">Alphalist Status</p>
                                    <Badge variant="outline" className={cn('font-medium mt-1', alphalistStatus === 'Complete' ? 'text-green-700 border-green-300' : 'text-warning border-warning/30')}>
                                        {alphalistStatus}
                                    </Badge>
                                </div>
                            </CardContent>
                         </Card>
                         <Card>
                            <CardHeader>
                                <CardTitle>Salary & Compensation</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 text-sm">
                                <InfoField label="Monthly Basic Salary" value={`₱${(currentUserEmployeeData.monthlyBasicSalary || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`} />
                                <InfoField label="Salary Type" value={currentUserEmployeeData.salaryType} />
                                <InfoField label="Salary per Cut off" value={`₱${((currentUserEmployeeData.salary) || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`} />
                                <div className="col-span-1 sm:col-span-2 md:col-span-4 grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <p className="font-semibold">Allowances</p>
                                        <ul className="list-disc list-inside text-muted-foreground">
                                            {(currentUserEmployeeData.assignedAllowances || []).map((item: any) => <li key={item.id}>{item.name}</li>)}
                                        </ul>
                                    </div>
                                    <div className="space-y-2">
                                        <p className="font-semibold">Deductions</p>
                                        <ul className="list-disc list-inside text-muted-foreground">
                                            {(currentUserEmployeeData.assignedDeductions || []).map((item: any) => <li key={item.id}>{item.name}</li>)}
                                        </ul>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="attendance">
                        <Card>
                            <CardHeader><CardTitle>Recent Attendance</CardTitle><CardDescription>Your attendance log for the last 7 days.</CardDescription></CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Date</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead>Clock In</TableHead>
                                            <TableHead>Clock Out</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {recentAttendance.map(rec => (
                                            <TableRow key={rec.date}>
                                                <TableCell>{format(parseISO(rec.date), 'EEEE, MMM dd')}</TableCell>
                                                <TableCell><Badge className={getAttendanceBadgeClass(rec.status)}>{rec.status}</Badge></TableCell>
                                                <TableCell>{rec.clockIn}</TableCell>
                                                <TableCell>{rec.clockOut}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="leaves" className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>My Leave Balances</CardTitle>
                                <CardDescription>Your current available leave credits.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                                    {Object.entries(currentUserEmployeeData.leaveBalances || {}).map(([id, days]) => {
                                        const leaveType = (leaveTypes || []).find(lt => lt.id === id);
                                        return (
                                            <div key={id} className="p-4 border rounded-lg">
                                                <p className="font-semibold">{leaveType?.name || 'Unknown Leave'}</p>
                                                <p className="text-2xl font-bold">{days as number} <span className="text-sm font-normal text-muted-foreground">days</span></p>
                                            </div>
                                        )
                                    })}
                                </div>
                                {Object.keys(currentUserEmployeeData.leaveBalances || {}).length === 0 && (
                                    <p className="text-center text-muted-foreground py-8">You have no leave credits assigned.</p>
                                )}
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader><CardTitle>Recent Leave Requests</CardTitle><CardDescription>Your last 5 leave applications.</CardDescription></CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Date Applied</TableHead><TableHead>Type</TableHead><TableHead>Start Date</TableHead><TableHead>End Date</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {userLeaveRequests.map(req => (
                                            <TableRow key={req.id}>
                                                <TableCell>{req.dateApplied ? format(parseISO(req.dateApplied), 'yyyy-MM-dd') : 'N/A'}</TableCell>
                                                <TableCell>{req.leaveType}</TableCell>
                                                <TableCell>{req.startDate ? format(parseISO(req.startDate), 'yyyy-MM-dd') : 'N/A'}</TableCell>
                                                <TableCell>{req.endDate ? format(parseISO(req.endDate), 'yyyy-MM-dd') : 'N/A'}</TableCell>
                                                <TableCell><Badge className={getStatusBadgeClass(req.status)}>{req.status}</Badge></TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="overtime" className="space-y-6">
                        <OvertimeRequestPanel
                            employee={currentUserEmployeeData}
                            requests={overtimeRequests || []}
                        />
                    </TabsContent>
                    <TabsContent value="payslips">
                        <Card>
                            <CardHeader><CardTitle>Recent Payslips</CardTitle><CardDescription>Your last 5 payslips.</CardDescription></CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Pay Period</TableHead><TableHead>Run Date</TableHead><TableHead className="text-right">Net Pay</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {userPayslips.map(p => (
                                            <TableRow key={`${p.runId}-${p.numericId}`}>
                                                <TableCell>{p.runPeriod}</TableCell>
                                                <TableCell>{format(parseISO(p.runDate), 'yyyy-MM-dd')}</TableCell>
                                                <TableCell className="text-right font-semibold">₱{p.netPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="outline" size="sm" onClick={() => handleViewPayslip(p)}>View My Payslip</Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                     <TabsContent value="loans">
                         <Card>
                            <CardHeader>
                                <CardTitle>Active Loans</CardTitle>
                                <CardDescription>A summary of your ongoing loans and repayment status.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Loan Type</TableHead>
                                            <TableHead>Start Date</TableHead>
                                            <TableHead className="text-right">Principal Amount</TableHead>
                                            <TableHead className="text-right">Monthly Amortization</TableHead>
                                            <TableHead className="text-right">Amount Paid</TableHead>
                                            <TableHead className="text-right">Remaining Balance</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {activeLoans.length > 0 ? activeLoans.map((loan: any) => (
                                            <TableRow key={loan.id}>
                                                <TableCell className="font-medium">{loan.name}</TableCell>
                                                <TableCell>{format(parseISO(loan.startDate), 'MMM dd, yyyy')}</TableCell>
                                                <TableCell className="text-right">₱{loan.principalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right">₱{loan.monthlyAmortization.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right">₱{loan.paidAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right font-semibold">₱{(loan.principalAmount - loan.paidAmount).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                            </TableRow>
                                        )) : (
                                            <TableRow>
                                                <TableCell colSpan={6} className="h-24 text-center">You have no active loans.</TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="account" className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Account &amp; Security</CardTitle>
                                <CardDescription>The sign-in details tied to your employee record.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="grid grid-cols-1 gap-6 text-sm sm:grid-cols-2 lg:grid-cols-4">
                                    <InfoField label="Sign-in email" value={user?.email || currentUserEmployeeData.email} />
                                    <InfoField
                                        label="Account status"
                                        value={
                                            <Badge variant="secondary" className={cn(currentUserAccount?.status === 'inactive' ? 'bg-muted text-foreground/80' : 'bg-green-100 text-green-800')}>
                                                {currentUserAccount?.status === 'inactive' ? 'Inactive' : 'Active'}
                                            </Badge>
                                        }
                                    />
                                    <InfoField label="Role" value={currentUserAccount?.role || currentUserEmployeeData.role || 'Employee'} />
                                    <InfoField
                                        label="Password"
                                        value={currentUserAccount?.mustChangePassword ? 'Default password — change it now' : 'Updated by you'}
                                    />
                                </div>

                                <Separator />

                                <div className="max-w-md space-y-3">
                                    <div>
                                        <p className="text-sm font-semibold">Change password</p>
                                        <p className="text-xs text-muted-foreground">Use at least 6 characters. Your current password is required.</p>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="current-password">Current password</Label>
                                        <Input
                                            id="current-password"
                                            type="password"
                                            autoComplete="current-password"
                                            value={passwordForm.currentPassword}
                                            onChange={(e) => setPasswordForm(prev => ({ ...prev, currentPassword: e.target.value }))}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="new-password">New password</Label>
                                        <Input
                                            id="new-password"
                                            type="password"
                                            autoComplete="new-password"
                                            value={passwordForm.newPassword}
                                            onChange={(e) => setPasswordForm(prev => ({ ...prev, newPassword: e.target.value }))}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="confirm-new-password">Confirm new password</Label>
                                        <Input
                                            id="confirm-new-password"
                                            type="password"
                                            autoComplete="new-password"
                                            value={passwordForm.confirmPassword}
                                            onChange={(e) => setPasswordForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                                        />
                                    </div>
                                    <Button onClick={handleChangePassword} disabled={changingPassword}>
                                        {changingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        Update password
                                    </Button>
                                </div>

                                <p className="text-xs text-muted-foreground">
                                    Forgot your password? Ask HR to reset your account to the default password, then set a new one here.
                                </p>
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>

            <Dialog open={isPayslipModalOpen} onOpenChange={setIsPayslipModalOpen}>
                <DialogContent className="sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>Payslip for {selectedPayslip?.employeeName}</DialogTitle>
                    </DialogHeader>
                    <div className="max-h-[70vh] overflow-y-auto pr-4">
                        <PayslipView 
                            ref={payslipRef}
                            payslip={selectedPayslip}
                            employee={currentUserEmployeeData}
                            leaveTypes={leaveTypes}
                            payslipSettings={payslipSettings}
                            systemSettings={systemSettings}
                        />
                    </div>
                    <DialogFooter className="mt-4 no-print flex-col sm:flex-row sm:justify-end gap-2">
                        <Button variant="outline" onClick={() => setIsPayslipModalOpen(false)}>Close</Button>
                        <Button onClick={handleDownloadPayslip}>
                            <Download className="mr-2 h-4 w-4" />
                            Download Payslip (JPG)
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            
            <Dialog open={isLeaveDialogOpen} onOpenChange={setIsLeaveDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Apply for Leave</DialogTitle>
                        <DialogDescription>Submit a new leave application for approval.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4 max-h-[60vh] overflow-y-auto pr-2">
                        <div className="space-y-2">
                            <Label htmlFor="create-leave-type">Leave Type</Label>
                            <Select
                                value={newRequestData.leaveTypeId}
                                onValueChange={(value) => setNewRequestData(prev => ({ ...prev, leaveTypeId: value }))}
                            >
                                <SelectTrigger id="create-leave-type"><SelectValue placeholder="Select leave type" /></SelectTrigger>
                                <SelectContent>
                                    {availableLeaveTypes.map(lt => <SelectItem key={lt.id} value={lt.id}>{lt.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                         <div className="space-y-2">
                            <Label>Date Range</Label>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button
                                        id="create-date-range"
                                        variant={"outline"}
                                        className={cn( "w-full justify-start text-left font-normal", !newRequestData.dateRange && "text-muted-foreground")}
                                        disabled={!newRequestData.leaveTypeId}
                                    >
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {newRequestData.dateRange?.from ? (
                                            newRequestData.dateRange.to ? (
                                                <>{format(newRequestData.dateRange.from, "LLL dd, y")} - {format(newRequestData.dateRange.to, "LLL dd, y")}</>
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
                                        onSelect={(range) => setNewRequestData(prev => ({...prev, dateRange: range as DateRange | undefined}))}
                                        
                                    />
                                </PopoverContent>
                            </Popover>
                        </div>
                        {newRequestData.leaveTypeId && newRequestData.dateRange?.from && (
                            <div className={cn("text-sm p-3 rounded-md", hasSufficientBalance ? "bg-info/10 text-info" : "bg-red-50 text-red-800")}>
                                <p>Requested: <span className="font-semibold">{requestedDays} day(s)</span></p>
                                <p>Remaining Balance: <span className="font-semibold">{availableBalance} day(s)</span></p>
                                {!hasSufficientBalance && <p className="font-bold mt-1">Not enough leave credits.</p>}
                            </div>
                        )}
                        <div className="space-y-2">
                            <Label htmlFor="create-reason">Reason (Optional)</Label>
                            <Textarea id="create-reason" value={newRequestData.reason} onChange={(e) => setNewRequestData(prev => ({...prev, reason: e.target.value}))} placeholder="Enter reason for leave..."/>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsLeaveDialogOpen(false)}>Cancel</Button>
                        <Button onClick={handleCreateLeaveRequest} disabled={!hasSufficientBalance || requestedDays <= 0 || isSubmittingLeave}>
                            {isSubmittingLeave && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Submit Request
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
