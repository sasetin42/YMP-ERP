'use client';

import React from 'react';
import { DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import QRCode from 'react-qr-code';
import {
    Upload,
    Trash2,
    Calendar,
    PlusCircle,
    DollarSign,
    TrendingUp,
    TrendingDown,
    University,
    Building2,
    User,
    Mail,
    Phone,
    Home,
    Heart,
    Flag,
    Briefcase,
    Clock,
    FileText,
    Info,
    Lock,
    Hash,
    Save,
    QrCode,
    ArrowRight,
    RotateCcw,
    AlertCircle,
} from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { useEmployeeForm, type EmployeeFormData } from '@/hooks/useEmployeeForm';
import { useToast } from '@/hooks/use-toast';
import { useCollection } from '@/lib/firestore';
import { getEmployeeQrValue } from '@/lib/employee-qr';
import { resolveShiftWindow, shiftWindowLabel } from '@/lib/attendance-logic';
import { Popover, PopoverTrigger, PopoverContent } from './ui/popover';
import { TimePicker24h } from '@/components/ui/time-picker-24h';
import { Calendar as CalendarPicker } from './ui/calendar';
import { format, parseISO } from 'date-fns';
import { holidayTypeShortLabel, resolveHolidayKind, type Holiday } from '@/lib/holidayData';
import { getHolidayCalendar } from '@/lib/philippine-holidays';
import { formatCurrency, formatEmployeeName } from '@/lib/utils';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';

interface EmployeeFormProps {
    mode: 'add' | 'edit';
    formData: EmployeeFormData;
    setFormData: React.Dispatch<React.SetStateAction<EmployeeFormData>>;
    onSave: () => void;
    onClose: () => void;
    canManage: boolean;
}

const RequiredLabel = ({
    children,
    htmlFor,
    icon,
}: {
    children: React.ReactNode;
    htmlFor?: string;
    icon?: React.ElementType;
}) => (
    <Label htmlFor={htmlFor} icon={icon}>
        {children}{' '}
        <span className="text-red-500" aria-hidden="true">
            *
        </span>
    </Label>
);

export function EmployeeForm({ mode, formData, setFormData, onSave, onClose, canManage }: EmployeeFormProps) {
    const { data: roles } = useCollection<any>('roles');
    const { data: departments } = useCollection<any>('departments');
    const { data: designations } = useCollection<any>('designations');
    const { data: shifts } = useCollection<any>('shifts');
    const { data: leaveTypes } = useCollection<any>('leaveTypes');
    const { data: allowanceOptions } = useCollection<any>('allowances');
    const { data: deductionOptions } = useCollection<any>('deductions');
    const { data: loanOptions } = useCollection<any>('loans');
    const { data: salaryConfigData } = useCollection<any>('salaryConfig');
    const { data: holidays } = useCollection<Holiday>('holidays');

    const fileInputRef = React.useRef<HTMLInputElement>(null);
    const { toast } = useToast();
    const qrValue = getEmployeeQrValue(formData);

    const {
        handleFormChange,
        handleSelectChange,
        handleImageUpload,
        handleAddLeaveBalance,
        handleRemoveLeaveBalance,
        handleAddItem,
        handleRemoveItem,
        handleAddLoan,
        handleRemoveLoan,
        filteredDesignations,
        newLeaveTypeId,
        setNewLeaveTypeId,
        newAllowance,
        setNewAllowance,
        newDeduction,
        setNewDeduction,
        newLoan,
        setNewLoan,
        calculatedRates,
        salaryConfig,
    } = useEmployeeForm({
        formData,
        setFormData,
        departments: departments || [],
        designations: designations || [],
        leaveTypes: leaveTypes || [],
        allowanceOptions: allowanceOptions || [],
        deductionOptions: deductionOptions || [],
        loanOptions: loanOptions || [],
        salaryConfigData: salaryConfigData || [],
        toast,
    });

    const defaultShiftWindowLabel = React.useMemo(() => {
        const selectedShiftTemplate = (shifts || []).find((s) => s.name === formData.shift);
        const resolved = resolveShiftWindow(formData.shift, selectedShiftTemplate, salaryConfig);
        return shiftWindowLabel(resolved);
    }, [formData.shift, shifts, salaryConfig]);

    // Holidays behind the salary preview: saved company rows plus the statutory
    // Philippine presets for the current month.
    const previewHolidays = React.useMemo(() => {
        const now = new Date();
        const monthKey = format(now, 'yyyy-MM');
        return getHolidayCalendar(holidays, [now.getFullYear()]).filter((holiday) =>
            holiday.date.startsWith(monthKey)
        );
    }, [holidays]);

    const holidayPremiumFor = (type?: string) => {
        const kind = resolveHolidayKind(type);
        if (kind === 'regular') return calculatedRates.regularHolidayDailyRate;
        if (kind === 'company') return calculatedRates.companyHolidayDailyRate;
        return calculatedRates.specialHolidayDailyRate;
    };

    const hasCustomStart = Boolean(formData.shiftStartTime);
    const hasCustomEnd = Boolean(formData.shiftEndTime);
    const hasAnyCustomShift = hasCustomStart || hasCustomEnd;
    const hasCompleteCustomShift = hasCustomStart && hasCustomEnd;
    const isOvernightCustomShift =
        hasCompleteCustomShift && (formData.shiftStartTime || '') > (formData.shiftEndTime || '');

    const handleResetCustomShift = () => {
        setFormData((prev) => ({
            ...prev,
            shiftStartTime: '',
            shiftEndTime: '',
        }));
    };

    const initials = (formData.name || '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase();

    return (
        <>
            <DialogHeader className="shrink-0 pb-0.5">
                <DialogTitle className="text-base sm:text-[17px]">
                    {mode === 'add' ? 'Add New Employee' : `Edit Employee: ${formData.name}`}
                </DialogTitle>
                <DialogDescription className="text-[12px]">
                    Manage employee information. Fields marked with <span className="text-red-500">*</span> are required.
                </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1 py-2 pr-2">
                <div className="rounded-xl border border-border/60 bg-muted/40 px-4 py-3">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-3.5">
                            <Avatar className="h-16 w-16 shrink-0 ring-2 ring-background shadow-sm">
                                <AvatarImage src={formData.profilePicture} />
                                <AvatarFallback className="font-semibold">{initials || 'EM'}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="truncate text-sm font-semibold text-foreground">
                                        {formData.name || 'New Employee'}
                                    </p>
                                    {formData.empNo && (
                                        <span className="inline-flex items-center rounded-md border border-border/70 bg-background px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                                            #{formData.empNo}
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        onClick={() => fileInputRef.current?.click()}
                                    >
                                        <Upload className="h-3.5 w-3.5" />
                                        Upload Photo
                                    </Button>
                                    <Input
                                        type="file"
                                        ref={fileInputRef}
                                        className="hidden"
                                        accept="image/*"
                                        onChange={(e) => handleImageUpload(e)}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-center gap-1">
                            <div className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
                                {qrValue ? (
                                    <QRCode
                                        value={qrValue}
                                        size={60}
                                        level="M"
                                        bgColor="#ffffff"
                                        fgColor="#071426"
                                    />
                                ) : (
                                    <div className="grid h-[60px] w-[60px] place-items-center bg-slate-100 text-slate-400">
                                        <QrCode className="h-6 w-6" />
                                    </div>
                                )}
                            </div>
                            <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                                Scan badge
                            </span>
                        </div>
                    </div>
                </div>

                <Tabs defaultValue="personal">
                    <TabsList className="grid w-full grid-cols-4 gap-1 rounded-xl border border-border/60 bg-muted/60 p-1 sm:grid sm:w-full sm:grid-cols-7">
                        <TabsTrigger value="personal" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5">
                            <User />
                            Personal
                        </TabsTrigger>
                        <TabsTrigger value="company" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5">
                            <Building2 />
                            Company
                        </TabsTrigger>
                        <TabsTrigger value="salary" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5">
                            <DollarSign />
                            Salary
                        </TabsTrigger>
                        <TabsTrigger value="allowances" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5">
                            <TrendingUp />
                            Allowances
                        </TabsTrigger>
                        <TabsTrigger value="deductions" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5">
                            <TrendingDown />
                            Deductions
                        </TabsTrigger>
                        <TabsTrigger value="loans" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5">
                            <University />
                            Loans
                        </TabsTrigger>
                        <TabsTrigger value="documents" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5">
                            <FileText />
                            Documents
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="personal" className="mt-0 space-y-4 pt-3">
                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-semibold">Basic Information</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-12">
                                <div className="space-y-2 lg:col-span-2">
                                    <Label htmlFor="empNo" icon={Hash}>
                                        Emp. No.
                                    </Label>
                                    <Input
                                        id="empNo"
                                        value={formData.empNo || ''}
                                        readOnly
                                        disabled
                                        className="bg-muted/70 font-mono font-semibold"
                                    />
                                    <p className="text-[11px] text-muted-foreground">
                                        Auto-generated unique reference.
                                    </p>
                                </div>
                                <div className="space-y-2 lg:col-span-4">
                                    <RequiredLabel htmlFor="name" icon={User}>
                                        Full Name
                                    </RequiredLabel>
                                    <Input
                                        id="name"
                                        value={formData.name || ''}
                                        onChange={(e) => handleFormChange(e, 'name')}
                                        onBlur={() => {
                                            if (formData.name) {
                                                const normalized = formatEmployeeName(formData.name);
                                                if (normalized !== formData.name) {
                                                    handleSelectChange('name', normalized);
                                                }
                                            }
                                        }}
                                        placeholder="e.g., Juan Dela Cruz"
                                    />
                                </div>
                                <div className="space-y-2 lg:col-span-3">
                                    <RequiredLabel htmlFor="email" icon={Mail}>
                                        Email
                                    </RequiredLabel>
                                    <Input
                                        id="email"
                                        type="email"
                                        value={formData.email || ''}
                                        onChange={(e) => handleFormChange(e, 'email')}
                                        placeholder="e.g., juan.delacruz@example.com"
                                    />
                                </div>
                                <div className="space-y-2 lg:col-span-3">
                                    <Label htmlFor="phone" icon={Phone}>
                                        Phone
                                    </Label>
                                    <Input
                                        id="phone"
                                        value={formData.phone || ''}
                                        onChange={(e) => handleFormChange(e, 'phone')}
                                        placeholder="e.g., 09171234567"
                                    />
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-semibold">Personal Details</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-6">
                                <div className="space-y-2 md:col-span-2">
                                    <Label htmlFor="dob" icon={Calendar}>
                                        Date of Birth
                                    </Label>
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button
                                                id="dob"
                                                type="button"
                                                variant="outline"
                                                className="h-10 w-full justify-start text-left font-normal"
                                            >
                                                <Calendar className="h-4 w-4 text-muted-foreground" />
                                                {formData.dob ? (
                                                    format(new Date(formData.dob), 'PPP')
                                                ) : (
                                                    <span className="text-muted-foreground">Pick a date</span>
                                                )}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0" align="start">
                                            <CalendarPicker
                                                mode="single"
                                                selected={formData.dob ? new Date(formData.dob) : undefined}
                                                onSelect={(date) =>
                                                    handleSelectChange('dob', date ? format(date, 'yyyy-MM-dd') : '')
                                                }
                                                captionLayout="dropdown-buttons"
                                                fromYear={1950}
                                                toYear={new Date().getFullYear()}
                                                initialFocus
                                            />
                                        </PopoverContent>
                                    </Popover>
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                    <Label htmlFor="gender" icon={User}>
                                        Gender
                                    </Label>
                                    <Select
                                        value={formData.gender}
                                        onValueChange={(v) => handleSelectChange('gender', v)}
                                    >
                                        <SelectTrigger id="gender">
                                            <SelectValue placeholder="Select gender" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Male">Male</SelectItem>
                                            <SelectItem value="Female">Female</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                    <Label htmlFor="maritalStatus" icon={Heart}>
                                        Marital Status
                                    </Label>
                                    <Select
                                        value={formData.maritalStatus}
                                        onValueChange={(v) => handleSelectChange('maritalStatus', v)}
                                    >
                                        <SelectTrigger id="maritalStatus">
                                            <SelectValue placeholder="Select marital status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Single">Single</SelectItem>
                                            <SelectItem value="Married">Married</SelectItem>
                                            <SelectItem value="Widowed">Widowed</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2 md:col-span-6">
                                    <Label htmlFor="address" icon={Home}>
                                        Address
                                    </Label>
                                    <Textarea
                                        id="address"
                                        rows={2}
                                        value={formData.address || ''}
                                        onChange={(e) => handleFormChange(e, 'address')}
                                        placeholder="e.g., 123 Main St, Brgy. San Juan, Manila"
                                    />
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-semibold">Emergency Contact</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="emergencyContactName" icon={User}>
                                        Contact Name
                                    </Label>
                                    <Input
                                        id="emergencyContactName"
                                        value={formData.emergencyContactName || ''}
                                        onChange={(e) => handleFormChange(e, 'emergencyContactName')}
                                        placeholder="e.g., Maria Dela Cruz"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="emergencyContactPhone" icon={Phone}>
                                        Contact Phone
                                    </Label>
                                    <Input
                                        id="emergencyContactPhone"
                                        value={formData.emergencyContactPhone || ''}
                                        onChange={(e) => handleFormChange(e, 'emergencyContactPhone')}
                                        placeholder="e.g., 09187654321"
                                    />
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-semibold">Government IDs</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                <div className="space-y-2">
                                    <Label htmlFor="tin" icon={Flag}>
                                        TIN
                                    </Label>
                                    <Input
                                        id="tin"
                                        value={formData.tin || ''}
                                        onChange={(e) => handleFormChange(e, 'tin')}
                                        placeholder="e.g., 123-456-789-000"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="sss" icon={Flag}>
                                        SSS Number
                                    </Label>
                                    <Input
                                        id="sss"
                                        value={formData.sss || ''}
                                        onChange={(e) => handleFormChange(e, 'sss')}
                                        placeholder="e.g., 34-1234567-8"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="philhealth" icon={Flag}>
                                        PhilHealth Number
                                    </Label>
                                    <Input
                                        id="philhealth"
                                        value={formData.philhealth || ''}
                                        onChange={(e) => handleFormChange(e, 'philhealth')}
                                        placeholder="e.g., 12-345678901-2"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="pagibig" icon={Flag}>
                                        Pag-IBIG Number
                                    </Label>
                                    <Input
                                        id="pagibig"
                                        value={formData.pagibig || ''}
                                        onChange={(e) => handleFormChange(e, 'pagibig')}
                                        placeholder="e.g., 1234-5678-9012"
                                    />
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="company" className="mt-0 space-y-4 pt-3">
                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-semibold">Job Information</CardTitle>
                                <CardDescription className="text-xs">
                                    Role assignment, employment status, and working schedule.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                    <div className="space-y-2">
                                        <RequiredLabel htmlFor="job-section" icon={Building2}>
                                            Section
                                        </RequiredLabel>
                                        <Select
                                            value={formData.departmentId}
                                            onValueChange={(v) => {
                                                handleSelectChange('departmentId', v);
                                                handleSelectChange('designationId', '');
                                            }}
                                        >
                                            <SelectTrigger id="job-section">
                                                <SelectValue placeholder="Select section" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(departments || []).map((d) => (
                                                    <SelectItem key={d.id} value={d.id}>
                                                        {d.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2">
                                        <RequiredLabel htmlFor="job-designation" icon={Briefcase}>
                                            Designation
                                        </RequiredLabel>
                                        <Select
                                            value={formData.designationId}
                                            onValueChange={(v) => handleSelectChange('designationId', v)}
                                            disabled={!formData.departmentId}
                                        >
                                            <SelectTrigger id="job-designation">
                                                <SelectValue placeholder="Select designation" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {filteredDesignations.map((d) => (
                                                    <SelectItem key={d.id} value={d.id}>
                                                        {d.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2">
                                        <RequiredLabel htmlFor="job-date-joining" icon={Calendar}>
                                            Date of Joining
                                        </RequiredLabel>
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <Button
                                                    id="job-date-joining"
                                                    type="button"
                                                    variant="outline"
                                                    className="h-10 w-full justify-start text-left font-normal"
                                                >
                                                    <Calendar className="h-4 w-4 text-muted-foreground" />
                                                    {formData.dateOfJoining ? (
                                                        format(new Date(formData.dateOfJoining), 'PPP')
                                                    ) : (
                                                        <span className="text-muted-foreground">Pick a date</span>
                                                    )}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-auto p-0" align="start">
                                                <CalendarPicker
                                                    mode="single"
                                                    selected={
                                                        formData.dateOfJoining
                                                            ? new Date(formData.dateOfJoining)
                                                            : undefined
                                                    }
                                                    onSelect={(date) =>
                                                        handleSelectChange(
                                                            'dateOfJoining',
                                                            date ? format(date, 'yyyy-MM-dd') : ''
                                                        )
                                                    }
                                                    initialFocus
                                                />
                                            </PopoverContent>
                                        </Popover>
                                    </div>

                                    <div className="space-y-2">
                                        <Label htmlFor="job-employment-type" icon={FileText}>
                                            Employment Type
                                        </Label>
                                        <Select
                                            value={formData.employmentType}
                                            onValueChange={(v) => handleSelectChange('employmentType', v)}
                                        >
                                            <SelectTrigger id="job-employment-type">
                                                <SelectValue placeholder="Select type" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Regular">Regular</SelectItem>
                                                <SelectItem value="Proby">Probationary</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2">
                                        <RequiredLabel htmlFor="job-work-shift" icon={Clock}>
                                            Work Shift
                                        </RequiredLabel>
                                        <Select
                                            value={formData.shift}
                                            onValueChange={(v) => handleSelectChange('shift', v)}
                                        >
                                            <SelectTrigger id="job-work-shift">
                                                <SelectValue placeholder="Select shift" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(shifts || []).map((s) => (
                                                    <SelectItem key={s.id} value={s.name}>
                                                        {s.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2">
                                        <Label htmlFor="job-user-role" icon={Lock}>
                                            User Role
                                        </Label>
                                        <Select
                                            value={formData.roleId}
                                            onValueChange={(v) => handleSelectChange('roleId', v)}
                                            disabled
                                        >
                                            <SelectTrigger id="job-user-role" className="bg-muted/50">
                                                <SelectValue placeholder="Role" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(roles || []).map((r) => (
                                                    <SelectItem key={r.id} value={r.id}>
                                                        {r.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="rounded-xl border border-border/70 bg-muted/30 p-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Label icon={Clock} className="text-sm font-medium">
                                                Custom Shift Window
                                                <span className="font-normal text-muted-foreground">(Optional)</span>
                                            </Label>

                                            {hasCompleteCustomShift ? (
                                                <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-primary">
                                                    Custom: {formData.shiftStartTime}–{formData.shiftEndTime}
                                                    {isOvernightCustomShift ? ' · Overnight' : ''}
                                                </span>
                                            ) : hasAnyCustomShift ? (
                                                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                                    <AlertCircle className="h-3 w-3" />
                                                    Set both Start &amp; End
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center rounded-md bg-background/80 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-muted-foreground ring-1 ring-inset ring-border/70">
                                                    Default: {defaultShiftWindowLabel}
                                                </span>
                                            )}
                                        </div>

                                        {hasAnyCustomShift && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="xs"
                                                onClick={handleResetCustomShift}
                                                className="text-muted-foreground hover:text-foreground"
                                            >
                                                <RotateCcw className="h-3.5 w-3.5" />
                                                Reset to default
                                            </Button>
                                        )}
                                    </div>

                                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <label
                                                    htmlFor="custom-shift-start"
                                                    className="text-xs font-medium text-foreground/85"
                                                >
                                                    Start Time
                                                </label>
                                                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                                                    HH : MM (24h)
                                                </span>
                                            </div>
                                            <TimePicker24h
                                                id="custom-shift-start"
                                                ariaLabelPrefix="Custom shift start"
                                                value={formData.shiftStartTime || ''}
                                                onChange={(val) => handleSelectChange('shiftStartTime', val)}
                                                className="w-full"
                                            />
                                        </div>

                                        <div
                                            aria-hidden="true"
                                            className="hidden h-10 items-center justify-center px-1 text-muted-foreground/60 sm:flex"
                                        >
                                            <ArrowRight className="h-4 w-4" />
                                        </div>

                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <label
                                                    htmlFor="custom-shift-end"
                                                    className="text-xs font-medium text-foreground/85"
                                                >
                                                    End Time
                                                </label>
                                                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                                                    HH : MM (24h)
                                                </span>
                                            </div>
                                            <TimePicker24h
                                                id="custom-shift-end"
                                                ariaLabelPrefix="Custom shift end"
                                                value={formData.shiftEndTime || ''}
                                                onChange={(val) => handleSelectChange('shiftEndTime', val)}
                                                className="w-full"
                                            />
                                        </div>
                                    </div>

                                    <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                                        Overrides the company {formData.shift || 'shift'} window (
                                        <span className="font-mono tabular-nums text-foreground/80">
                                            {defaultShiftWindowLabel}
                                        </span>
                                        ) for this employee only. Leave blank to use the default.
                                    </p>
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-semibold">Leave Balances</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="space-y-3 rounded-xl border border-border/70 p-4">
                                    <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                        Assigned Leave Types
                                    </Label>
                                    <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                                        {Object.entries(formData.leaveBalances || {}).length > 0 ? (
                                            Object.entries(formData.leaveBalances || {}).map(([leaveTypeId, days]) => (
                                                <div
                                                    key={leaveTypeId}
                                                    className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2"
                                                >
                                                    <div>
                                                        <p className="text-sm font-medium">
                                                            {(leaveTypes || []).find((lt) => lt.id === leaveTypeId)?.name}
                                                        </p>
                                                        <p className="text-xs tabular-nums text-muted-foreground">
                                                            {days as number} days
                                                        </p>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon-sm"
                                                        aria-label="Remove leave type"
                                                        onClick={() => handleRemoveLeaveBalance(leaveTypeId)}
                                                    >
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </div>
                                            ))
                                        ) : (
                                            <p className="py-6 text-center text-xs text-muted-foreground">
                                                No leave types assigned.
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-col justify-between gap-4 rounded-xl border border-border/70 p-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="add-leave-type">Add Leave Type</Label>
                                        <Select value={newLeaveTypeId} onValueChange={setNewLeaveTypeId}>
                                            <SelectTrigger id="add-leave-type">
                                                <SelectValue placeholder="Select leave type to add" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(leaveTypes || [])
                                                    .filter(
                                                        (lt) => !(formData.leaveBalances || {}).hasOwnProperty(lt.id)
                                                    )
                                                    .map((lt) => (
                                                        <SelectItem key={lt.id} value={lt.id}>
                                                            {lt.name} ({lt.days} days)
                                                        </SelectItem>
                                                    ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <Button
                                        type="button"
                                        onClick={handleAddLeaveBalance}
                                        disabled={!newLeaveTypeId}
                                        className="w-full sm:w-auto sm:self-start"
                                    >
                                        <PlusCircle className="h-4 w-4" />
                                        Add to Employee
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="salary" className="mt-0 space-y-4 pt-3">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <Card className="flex flex-col">
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-sm font-semibold">Salary Details</CardTitle>
                                    <CardDescription className="text-xs">
                                        Computed live using HRM Setup divisors &amp; premium rates.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div className="space-y-2">
                                            <Label htmlFor="salaryType" icon={FileText}>
                                                Salary Type
                                            </Label>
                                            <Select
                                                value={formData.salaryType}
                                                onValueChange={(v) => handleSelectChange('salaryType', v)}
                                            >
                                                <SelectTrigger id="salaryType">
                                                    <SelectValue placeholder="Select type" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Monthly">Monthly</SelectItem>
                                                    <SelectItem value="Semi-Monthly">Semi-Monthly</SelectItem>
                                                    <SelectItem value="Weekly">Weekly</SelectItem>
                                                    <SelectItem value="Daily">Daily</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="salaryAmount" icon={DollarSign}>
                                                {formData.salaryType === 'Monthly'
                                                    ? 'Monthly Salary'
                                                    : formData.salaryType === 'Weekly'
                                                        ? 'Weekly Salary'
                                                        : formData.salaryType === 'Daily'
                                                            ? 'Daily Salary'
                                                            : 'Salary per Cutoff'}
                                            </Label>
                                            <CurrencyInput
                                                id="salaryAmount"
                                                value={formData.salary}
                                                onValueChange={(numericValue) =>
                                                    setFormData((prev) => ({ ...prev, salary: numericValue }))
                                                }
                                            />
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
                                        <span className="font-mono tabular-nums">
                                            Divisor {calculatedRates.monthlyDivisor}d · {calculatedRates.workHoursPerDay}h/day · OT +{calculatedRates.overtimePercent}% · ND +{calculatedRates.nightShiftPercent}%
                                        </span>
                                        <Link
                                            href="/dashboard/hrm-settings"
                                            className="font-medium text-primary hover:underline"
                                        >
                                            Customize in HRM Setup
                                        </Link>
                                    </div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-sm font-semibold">Payslip Preview</CardTitle>
                                </CardHeader>
                                <CardContent className="divide-y divide-border/50 text-sm">
                                    <div className="flex items-center justify-between py-1.5 font-medium">
                                        <span>Monthly Basic Salary</span>
                                        <span className="font-mono tabular-nums">
                                            ₱{calculatedRates.monthlyBasicSalary.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-1.5 text-muted-foreground">
                                        <span>Semi-Monthly Cutoff Pay</span>
                                        <span className="font-mono tabular-nums text-foreground">
                                            ₱{calculatedRates.semiMonthlyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-1.5 text-muted-foreground">
                                        <span>Daily Rate (÷ {calculatedRates.monthlyDivisor}d)</span>
                                        <span className="font-mono tabular-nums text-foreground">
                                            ₱{calculatedRates.dailyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-1.5 text-muted-foreground">
                                        <span>Hourly Rate (÷ {calculatedRates.workHoursPerDay}h)</span>
                                        <span className="font-mono tabular-nums text-foreground">
                                            ₱{calculatedRates.hourlyRate.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-1.5 text-muted-foreground">
                                        <span>Overtime Rate (+{calculatedRates.overtimePercent}%)</span>
                                        <span className="font-mono tabular-nums text-foreground">
                                            ₱{calculatedRates.overtimePay.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} / hr
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-1.5 text-muted-foreground">
                                        <span>Night Differential (+{calculatedRates.nightShiftPercent}%)</span>
                                        <span className="font-mono tabular-nums text-foreground">
                                            ₱{calculatedRates.nightDifferentialRate.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} / hr
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-1.5 text-muted-foreground">
                                        <span>Regular / Special / Company Holiday</span>
                                        <span className="font-mono text-xs tabular-nums text-foreground">
                                            ₱{calculatedRates.regularHolidayDailyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ₱{calculatedRates.specialHolidayDailyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ₱{calculatedRates.companyHolidayDailyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between pt-1.5 text-muted-foreground">
                                        <span>Late / Early Rate (per min)</span>
                                        <span className="font-mono text-xs tabular-nums text-foreground">
                                            ₱{calculatedRates.latePerMinuteRate.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} / ₱{calculatedRates.earlyLeavingPerMinuteRate.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}
                                        </span>
                                    </div>

                                    <div className="mt-3 rounded-lg border border-border/70 bg-muted/25 p-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                Company Calendar &amp; Holidays
                                            </span>
                                            <span className="text-[10px] text-muted-foreground">{format(new Date(), 'MMMM yyyy')}</span>
                                        </div>
                                        {previewHolidays.length === 0 ? (
                                            <p className="mt-1.5 text-[11px] text-muted-foreground">
                                                No holidays this month.
                                            </p>
                                        ) : (
                                            <ul className="mt-1.5 space-y-1">
                                                {previewHolidays.map((holiday) => (
                                                    <li
                                                        key={holiday.id}
                                                        className="flex items-center justify-between gap-2 text-[11px]"
                                                    >
                                                        <span className="min-w-0 truncate text-foreground">
                                                            <span className="font-mono text-muted-foreground">
                                                                {format(parseISO(holiday.date), 'MMM dd')}
                                                            </span>
                                                            {' · '}
                                                            {holiday.name}
                                                            <span className="ml-1.5 rounded border border-border/70 bg-background px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                                {holidayTypeShortLabel(holiday.type)}
                                                            </span>
                                                        </span>
                                                        <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                                                            {holidayPremiumFor(holiday.type) > 0
                                                                ? `+₱${holidayPremiumFor(holiday.type).toFixed(2)}/day if worked`
                                                                : 'paid day off'}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        <p className="mt-1.5 text-[10px] leading-snug text-muted-foreground">
                                            Regular holidays pay {100 + calculatedRates.holidayPercent}% for work rendered;
                                            special non-working days pay {100 + calculatedRates.specialHolidayPercent}%.{' '}
                                            {calculatedRates.companyHolidayPercent > 0
                                                ? `Company holidays pay ${100 + calculatedRates.companyHolidayPercent}%.`
                                                : 'Company holidays are a paid day off with no work premium.'}{' '}
                                            Unworked holidays stay paid and are never an absence.
                                        </p>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>

                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-semibold">Bank Details</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                <div className="space-y-2">
                                    <Label htmlFor="bankName" icon={Briefcase}>
                                        Bank Name
                                    </Label>
                                    <Input
                                        id="bankName"
                                        value={formData.bankName || ''}
                                        onChange={(e) => handleFormChange(e, 'bankName')}
                                        placeholder="e.g., BDO Unibank"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="accountHolderName" icon={User}>
                                        Account Holder Name
                                    </Label>
                                    <Input
                                        id="accountHolderName"
                                        value={formData.accountHolderName || ''}
                                        onChange={(e) => handleFormChange(e, 'accountHolderName')}
                                        placeholder="As it appears on the account"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="accountNumber" icon={Info}>
                                        Account Number
                                    </Label>
                                    <Input
                                        id="accountNumber"
                                        value={formData.accountNumber || ''}
                                        onChange={(e) => handleFormChange(e, 'accountNumber')}
                                        placeholder="e.g., 001234567890"
                                        className="font-mono tabular-nums"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="accountType" icon={FileText}>
                                        Account Type
                                    </Label>
                                    <Select
                                        value={formData.accountType}
                                        onValueChange={(v) => handleSelectChange('accountType', v)}
                                    >
                                        <SelectTrigger id="accountType">
                                            <SelectValue placeholder="Select account type" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Savings">Savings</SelectItem>
                                            <SelectItem value="Checking">Checking</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="allowances" className="mt-0 pt-3">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                                        <TrendingUp className="h-4 w-4 text-primary" />
                                        Add Allowance
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="allowance-type">Allowance Type</Label>
                                        <Select
                                            value={newAllowance.typeId}
                                            onValueChange={(v) => setNewAllowance((p) => ({ ...p, typeId: v }))}
                                        >
                                            <SelectTrigger id="allowance-type">
                                                <SelectValue placeholder="Select allowance" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(allowanceOptions || []).map((o) => (
                                                    <SelectItem key={o.id} value={o.id}>
                                                        {o.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-2">
                                            <Label htmlFor="allowance-amount">Amount</Label>
                                            {newAllowance.kind === 'Fixed' ? (
                                                <CurrencyInput
                                                    id="allowance-amount"
                                                    value={newAllowance.amount}
                                                    onValueChange={(_, clean) =>
                                                        setNewAllowance((p) => ({ ...p, amount: clean }))
                                                    }
                                                />
                                            ) : (
                                                <Input
                                                    id="allowance-amount"
                                                    type="number"
                                                    value={newAllowance.amount}
                                                    onChange={(e) =>
                                                        setNewAllowance((p) => ({ ...p, amount: e.target.value }))
                                                    }
                                                    placeholder="0"
                                                    className="font-mono tabular-nums"
                                                />
                                            )}
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="allowance-kind">Kind</Label>
                                            <Select
                                                value={newAllowance.kind}
                                                onValueChange={(v) =>
                                                    setNewAllowance((p) => ({ ...p, kind: v as 'Fixed' | 'Percentage' }))
                                                }
                                            >
                                                <SelectTrigger id="allowance-kind">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Fixed">Fixed</SelectItem>
                                                    <SelectItem value="Percentage">Percentage</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        onClick={() =>
                                            handleAddItem(
                                                'assignedAllowances',
                                                newAllowance.typeId,
                                                newAllowance.amount,
                                                newAllowance.kind
                                            )
                                        }
                                        className="w-full sm:w-auto"
                                    >
                                        <PlusCircle className="h-4 w-4" />
                                        Add Allowance
                                    </Button>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-sm font-semibold">Assigned Allowances</CardTitle>
                                </CardHeader>
                                <CardContent className="max-h-64 space-y-2 overflow-y-auto">
                                    {(formData.assignedAllowances || []).map((item) => (
                                        <div
                                            key={item.id}
                                            className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2"
                                        >
                                            <div>
                                                <p className="text-sm font-semibold">{item.name}</p>
                                                <p className="font-mono text-xs tabular-nums text-muted-foreground">
                                                    {item.type === 'Fixed' ? formatCurrency(Number(item.amount) || 0) : `${item.amount}%`}
                                                </p>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon-sm"
                                                aria-label={`Remove ${item.name}`}
                                                onClick={() => handleRemoveItem('assignedAllowances', item.id)}
                                            >
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                        </div>
                                    ))}
                                    {(formData.assignedAllowances?.length === 0 || !formData.assignedAllowances) && (
                                        <p className="py-8 text-center text-xs text-muted-foreground">
                                            No allowances assigned.
                                        </p>
                                    )}
                                </CardContent>
                            </Card>
                        </div>
                    </TabsContent>

                    <TabsContent value="deductions" className="mt-0 pt-3">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                                        <TrendingDown className="h-4 w-4 text-primary" />
                                        Add Deduction
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="deduction-type">Deduction Type</Label>
                                        <Select
                                            value={newDeduction.typeId}
                                            onValueChange={(v) => setNewDeduction((p) => ({ ...p, typeId: v }))}
                                        >
                                            <SelectTrigger id="deduction-type">
                                                <SelectValue placeholder="Select deduction" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(deductionOptions || []).map((o) => (
                                                    <SelectItem key={o.id} value={o.id}>
                                                        {o.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-2">
                                            <Label htmlFor="deduction-amount">Amount</Label>
                                            {newDeduction.kind === 'Fixed' ? (
                                                <CurrencyInput
                                                    id="deduction-amount"
                                                    value={newDeduction.amount}
                                                    onValueChange={(_, clean) =>
                                                        setNewDeduction((p) => ({ ...p, amount: clean }))
                                                    }
                                                />
                                            ) : (
                                                <Input
                                                    id="deduction-amount"
                                                    type="number"
                                                    value={newDeduction.amount}
                                                    onChange={(e) =>
                                                        setNewDeduction((p) => ({ ...p, amount: e.target.value }))
                                                    }
                                                    placeholder="0"
                                                    className="font-mono tabular-nums"
                                                />
                                            )}
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="deduction-kind">Kind</Label>
                                            <Select
                                                value={newDeduction.kind}
                                                onValueChange={(v) =>
                                                    setNewDeduction((p) => ({ ...p, kind: v as 'Fixed' | 'Percentage' }))
                                                }
                                            >
                                                <SelectTrigger id="deduction-kind">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Fixed">Fixed</SelectItem>
                                                    <SelectItem value="Percentage">Percentage</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        onClick={() =>
                                            handleAddItem(
                                                'assignedDeductions',
                                                newDeduction.typeId,
                                                newDeduction.amount,
                                                newDeduction.kind
                                            )
                                        }
                                        className="w-full sm:w-auto"
                                    >
                                        <PlusCircle className="h-4 w-4" />
                                        Add Deduction
                                    </Button>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-sm font-semibold">Assigned Deductions</CardTitle>
                                </CardHeader>
                                <CardContent className="max-h-64 space-y-2 overflow-y-auto">
                                    {(formData.assignedDeductions || []).map((item) => (
                                        <div
                                            key={item.id}
                                            className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2"
                                        >
                                            <div>
                                                <p className="text-sm font-semibold">{item.name}</p>
                                                <p className="font-mono text-xs tabular-nums text-muted-foreground">
                                                    {item.type === 'Fixed' ? formatCurrency(Number(item.amount) || 0) : `${item.amount}%`}
                                                </p>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon-sm"
                                                aria-label={`Remove ${item.name}`}
                                                onClick={() => handleRemoveItem('assignedDeductions', item.id)}
                                            >
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                        </div>
                                    ))}
                                    {(formData.assignedDeductions?.length === 0 || !formData.assignedDeductions) && (
                                        <p className="py-8 text-center text-xs text-muted-foreground">
                                            No deductions assigned.
                                        </p>
                                    )}
                                </CardContent>
                            </Card>
                        </div>
                    </TabsContent>

                    <TabsContent value="loans" className="mt-0 pt-3">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                                        <University className="h-4 w-4 text-primary" />
                                        Add Loan
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="loan-type">Loan Type</Label>
                                        <Select
                                            value={newLoan.typeId}
                                            onValueChange={(v) => setNewLoan((p) => ({ ...p, typeId: v }))}
                                        >
                                            <SelectTrigger id="loan-type">
                                                <SelectValue placeholder="Select loan type" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(loanOptions || []).map((o) => (
                                                    <SelectItem key={o.id} value={o.id}>
                                                        {o.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-2">
                                            <Label htmlFor="loan-principal">Principal Amount</Label>
                                            <CurrencyInput
                                                id="loan-principal"
                                                value={newLoan.principal}
                                                onValueChange={(_, clean) =>
                                                    setNewLoan((p) => ({ ...p, principal: clean }))
                                                }
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="loan-term">Loan Term (months)</Label>
                                            <Input
                                                id="loan-term"
                                                type="number"
                                                value={newLoan.term}
                                                onChange={(e) => setNewLoan((p) => ({ ...p, term: e.target.value }))}
                                                placeholder="e.g., 12"
                                                className="font-mono tabular-nums"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="loan-start-date">Start Date</Label>
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <Button
                                                    id="loan-start-date"
                                                    type="button"
                                                    variant="outline"
                                                    className="h-10 w-full justify-start text-left font-normal"
                                                >
                                                    <Calendar className="h-4 w-4 text-muted-foreground" />
                                                    {newLoan.startDate ? (
                                                        format(new Date(newLoan.startDate), 'PPP')
                                                    ) : (
                                                        <span className="text-muted-foreground">Pick a date</span>
                                                    )}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-auto p-0" align="start">
                                                <CalendarPicker
                                                    mode="single"
                                                    selected={newLoan.startDate ? new Date(newLoan.startDate) : undefined}
                                                    onSelect={(date) =>
                                                        setNewLoan((p) => ({
                                                            ...p,
                                                            startDate: date ? format(date, 'yyyy-MM-dd') : '',
                                                        }))
                                                    }
                                                    initialFocus
                                                />
                                            </PopoverContent>
                                        </Popover>
                                    </div>
                                    <Button
                                        type="button"
                                        onClick={() =>
                                            handleAddLoan(newLoan.typeId, newLoan.principal, newLoan.term, newLoan.startDate)
                                        }
                                        className="w-full sm:w-auto"
                                    >
                                        <PlusCircle className="h-4 w-4" />
                                        Add Loan
                                    </Button>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-sm font-semibold">Assigned Loans</CardTitle>
                                </CardHeader>
                                <CardContent className="max-h-80 space-y-3 overflow-y-auto">
                                    {(formData.assignedLoans || []).map((loan) => (
                                        <div key={loan.id} className="space-y-2 rounded-lg bg-muted/60 p-3 text-sm">
                                            <div className="flex items-center justify-between">
                                                <p className="font-semibold">{loan.name}</p>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    aria-label={`Remove ${loan.name}`}
                                                    onClick={() => handleRemoveLoan(loan.id)}
                                                >
                                                    <Trash2 className="h-4 w-4 text-destructive" />
                                                </Button>
                                            </div>
                                            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                                                <p className="tabular-nums">
                                                    <span className="text-muted-foreground">Principal:</span>{' '}
                                                    {formatCurrency(loan.principalAmount)}
                                                </p>
                                                <p className="tabular-nums">
                                                    <span className="text-muted-foreground">Term:</span> {loan.loanTerm}{' '}
                                                    mos.
                                                </p>
                                                <p className="tabular-nums">
                                                    <span className="text-muted-foreground">Amortization:</span>{' '}
                                                    {formatCurrency(loan.monthlyAmortization)}
                                                </p>
                                                <p>
                                                    <span className="text-muted-foreground">Start:</span>{' '}
                                                    {format(new Date(loan.startDate), 'MMM yyyy')}
                                                </p>
                                                <p className="tabular-nums">
                                                    <span className="text-muted-foreground">Paid:</span>{' '}
                                                    {formatCurrency(loan.paidAmount)}
                                                </p>
                                                <p className="font-semibold tabular-nums">
                                                    <span className="font-normal text-muted-foreground">Balance:</span>{' '}
                                                    {formatCurrency(loan.principalAmount - loan.paidAmount)}
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                    {(formData.assignedLoans?.length === 0 || !formData.assignedLoans) && (
                                        <p className="py-8 text-center text-xs text-muted-foreground">
                                            No loans assigned.
                                        </p>
                                    )}
                                </CardContent>
                            </Card>
                        </div>
                    </TabsContent>

                    <TabsContent value="documents" className="mt-0 pt-3">
                        <Card>
                            <CardContent className="p-6">
                                <div className="rounded-xl border-2 border-dashed border-border/70 p-8 text-center">
                                    <FileText className="mx-auto mb-2 h-6 w-6 text-muted-foreground/60" />
                                    <p className="text-sm text-muted-foreground">
                                        Document management for this employee will be available here.
                                    </p>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>

            {canManage && (
                <DialogFooter className="shrink-0 gap-2 border-t bg-background/95 pt-3 pb-1 sm:items-center">
                    <p className="mr-auto hidden text-[11px] text-muted-foreground sm:block">
                        Emp. No. is generated automatically.
                    </p>
                    <Button
                        type="button"
                        variant="destructive"
                        className="rounded-xl bg-destructive text-white hover:bg-destructive/90"
                        onClick={onClose}
                    >
                        Cancel
                    </Button>
                    <Button type="button" onClick={onSave} className="rounded-xl">
                        <Save className="h-4 w-4" />
                        Save Employee
                    </Button>
                </DialogFooter>
            )}
        </>
    );
}
