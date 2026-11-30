

'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input"
import { CurrencyInput } from "@/components/ui/currency-input";
import { TimePicker24h } from "@/components/ui/time-picker-24h";
import { Button } from "@/components/ui/button";
import {
    PlusCircle,
    Trash2,
    Loader2,
    CheckCircle,
    Edit,
    Calculator,
    Zap,
    Clock,
    Coins,
    RotateCcw,
    Receipt,
    Palette,
    FileSignature,
} from "lucide-react";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@/components/ui/tabs"
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';
import { StatutorySettings } from '@/components/statutory-settings';
import { MAX_EARLY_TIME_IN_MINUTES } from '@/lib/attendance-logic';
import {
    DEFAULT_PAYSLIP_SETTINGS,
    DEFAULT_SALARY_CONFIG,
    calculateSalaryRates,
    resolvePayslipSettings,
    resolveSalaryConfig,
    type BreakTimeConfig,
    type PayslipSettings,
    type SalaryConfig,
    type SalaryPremiumsConfig,
} from '@/lib/salary-rates';
import { useCollection, setDocument, addDocument, deleteDocument, updateDocument, writeBatchOperation } from '@/lib/firestore';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";

interface ShiftTemplate {
    id: string;
    name: string;
    startTime: string | null;
    endTime: string | null;
    type: string;
}

interface LeaveType {
    id: string;
    name: string;
    description: string;
    days?: number;
}

interface Department {
    id: string;
    name: string;
    description: string;
}

interface Designation {
    id: string;
    name: string;
    description: string;
    departmentId: string;
    departmentName: string;
}

interface Allowance {
    id: string;
    name: string;
}

interface Loan {
    id: string;
    name: string;
}

interface Deduction {
    id: string;
    name: string;
}

type BreakTime = BreakTimeConfig;

const PAYSLIP_ACCENT_PRESETS = [
    { label: 'Corporate Blue', value: '#0b44a8' },
    { label: 'Executive Slate', value: '#1e293b' },
    { label: 'Deep Teal', value: '#0f766e' },
    { label: 'Forest Green', value: '#15803d' },
    { label: 'Signal Crimson', value: '#b91c1c' },
];

const usePersistentSingleDocState = <T extends { id: string }>(
    collectionName: string,
    docId: string,
    defaultValue: T,
    normalize?: (raw?: Partial<T> | null) => T
) => {
    const [state, setState] = useState<T>(defaultValue);
    const [isInitialized, setIsInitialized] = useState(false);
    const { data, loading } = useCollection<T>(collectionName);

    useEffect(() => {
        if (!loading && !isInitialized) {
            const docData = data.find(d => d.id === docId) || data[0];
            if (docData) {
                setState(normalize ? normalize(docData) : ({ ...defaultValue, ...docData }));
            } else if (data.length === 0) {
                setDocument(collectionName, docId, defaultValue);
            }
            setIsInitialized(true);
        }
    }, [collectionName, docId, loading, data, isInitialized, defaultValue, normalize]);

    const handleSave = useCallback(async () => {
        const { id: _id, ...dataToSave } = state;
        await setDocument(collectionName, docId, dataToSave);
    }, [state, collectionName, docId]);

    return [state, setState, handleSave] as const;
};

function InlineEditCell({ value, onSave }: { value: string, onSave: (newValue: string) => void }) {
    const [isEditing, setIsEditing] = useState(false);
    const [text, setText] = useState(value);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (isEditing) {
            inputRef.current?.focus();
            inputRef.current?.select();
        }
    }, [isEditing]);

    const handleSave = () => {
        if (text.trim() && text.trim() !== value) {
            onSave(text.trim());
        }
        setIsEditing(false);
    };

    if (isEditing) {
        return (
            <Input
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onBlur={handleSave}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSave();
                    if (e.key === 'Escape') {
                        setText(value);
                        setIsEditing(false);
                    }
                }}
                className="h-8"
            />
        );
    }

    return (
        <Button variant="ghost" className="h-8" onClick={() => setIsEditing(true)}>
            <Edit className="h-4 w-4" />
        </Button>
    );
}

export default function HrmSettingsPage() {
    const { data: shifts, loading: loadingShifts } = useCollection<ShiftTemplate>('shifts');
    const [isShiftFormOpen, setIsShiftFormOpen] = useState(false);
    const [shiftFormMode, setShiftFormMode] = useState<'add' | 'edit'>('add');
    const [shiftFormData, setShiftFormData] = useState<Partial<ShiftTemplate>>({});

    const { data: leaveTypes, loading: loadingLeaveTypes } = useCollection<LeaveType>('leaveTypes');
    const [newLeaveTypeName, setNewLeaveTypeName] = useState('');
    const [newLeaveTypeDays, setNewLeaveTypeDays] = useState('');
    const [isLeaveTypeFormOpen, setIsLeaveTypeFormOpen] = useState(false);
    const [leaveTypeFormData, setLeaveTypeFormData] = useState<Partial<LeaveType>>({});
    const [leaveTypeFormMode, setLeaveTypeFormMode] = useState<'add' | 'edit'>('add');


    const { data: departments, loading: loadingDepartments } = useCollection<Department>('departments');
    const [newDepartmentName, setNewDepartmentName] = useState('');

    const { data: designations, loading: loadingDesignations } = useCollection<Designation>('designations');
    const { data: employees } = useCollection<any>('employees');
    const [newDesignationName, setNewDesignationName] = useState('');
    const [newDesignationDepartment, setNewDesignationDepartment] = useState<string>('');

    const { data: allowances, loading: loadingAllowances } = useCollection<Allowance>('allowances');
    const [newAllowanceName, setNewAllowanceName] = useState('');
    const [isAllowanceFormOpen, setIsAllowanceFormOpen] = useState(false);
    const [allowanceFormMode, setAllowanceFormMode] = useState<'add' | 'edit'>('add');
    const [allowanceFormData, setAllowanceFormData] = useState<Partial<Allowance>>({});

    const { data: loans, loading: loadingLoans } = useCollection<Loan>('loans');
    const [newLoanName, setNewLoanName] = useState('');
    const [isLoanFormOpen, setIsLoanFormOpen] = useState(false);
    const [loanFormMode, setLoanFormMode] = useState<'add' | 'edit'>('add');
    const [loanFormData, setLoanFormData] = useState<Partial<Loan>>({});

    const { data: deductions, loading: loadingDeductions } = useCollection<Deduction>('deductions');
    const [newDeductionName, setNewDeductionName] = useState('');
    const [isDeductionFormOpen, setIsDeductionFormOpen] = useState(false);
    const [deductionFormMode, setDeductionFormMode] = useState<'add' | 'edit'>('add');
    const [deductionFormData, setDeductionFormData] = useState<Partial<Deduction>>({});

    const [salaryConfig, setSalaryConfig, saveSalaryConfig] = usePersistentSingleDocState<SalaryConfig>(
        'salaryConfig',
        'main',
        DEFAULT_SALARY_CONFIG,
        resolveSalaryConfig
    );

    const [newBreakName, setNewBreakName] = useState('');
    const [newBreakStartTime, setNewBreakStartTime] = useState('');
    const [newBreakEndTime, setNewBreakEndTime] = useState('');

    const [payslipSettings, setPayslipSettings, savePayslipSettings] = usePersistentSingleDocState<PayslipSettings>(
        'payslipSettings',
        'main',
        DEFAULT_PAYSLIP_SETTINGS,
        resolvePayslipSettings
    );

    const [previewSalaryType, setPreviewSalaryType] = useState<'Monthly' | 'Semi-Monthly' | 'Weekly' | 'Daily'>('Monthly');
    const [previewSalaryAmount, setPreviewSalaryAmount] = useState<string>('15000');

    const previewRates = useMemo(
        () => calculateSalaryRates(parseFloat(previewSalaryAmount) || 0, previewSalaryType, salaryConfig),
        [previewSalaryAmount, previewSalaryType, salaryConfig]
    );

    const { toast } = useToast();

    const handleOpenShiftForm = (mode: 'add' | 'edit', shift?: ShiftTemplate) => {
        setShiftFormMode(mode);
        if (mode === 'edit' && shift) {
            setShiftFormData(shift);
        } else {
            setShiftFormData({ name: '', startTime: '', endTime: '', type: 'Custom' });
        }
        setIsShiftFormOpen(true);
    }

    const handleSaveShift = async () => {
        if (!shiftFormData.name || !shiftFormData.startTime || !shiftFormData.endTime) {
            alert("Please fill out all fields to add a new shift.");
            return;
        }

        if (shiftFormMode === 'add') {
            await addDocument('shifts', { ...shiftFormData, type: 'Custom' });
        } else {
            if (!shiftFormData.id) return;
            const { id, ...dataToUpdate } = shiftFormData;
            await updateDocument('shifts', id, dataToUpdate);
        }
        setIsShiftFormOpen(false);
    };
    const handleDeleteShift = (id: string) => deleteDocument('shifts', id);

    const handleOpenLeaveTypeForm = (mode: 'add' | 'edit', leaveType?: LeaveType) => {
        setLeaveTypeFormMode(mode);
        if (mode === 'edit' && leaveType) {
            setLeaveTypeFormData(leaveType);
        } else {
            setLeaveTypeFormData({ name: '', days: undefined, description: 'Custom Leave Type' });
        }
        setIsLeaveTypeFormOpen(true);
    };

    const handleAddLeaveType = async () => {
        if (!newLeaveTypeName.trim() || !newLeaveTypeDays.trim()) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please provide both leave name and days.' });
            return;
        }
        const days = Number(newLeaveTypeDays);
        if (isNaN(days) || days <= 0) {
            toast({ variant: 'destructive', title: 'Invalid Days', description: 'Please enter a valid positive number of days.' });
            return;
        }

        await addDocument('leaveTypes', { name: newLeaveTypeName.trim(), days, description: 'Custom Leave Type' });
        setNewLeaveTypeName('');
        setNewLeaveTypeDays('');
        toast({ title: 'Success', description: 'New leave type created.' });
    };

    const handleSaveLeaveType = async () => {
        if (!leaveTypeFormData.name || !leaveTypeFormData.days) {
            toast({ variant: 'destructive', title: 'Invalid Data', description: 'Please provide a name and number of days.' });
            return;
        }
        const days = Number(leaveTypeFormData.days);
        if (isNaN(days) || days <= 0) {
            toast({ variant: 'destructive', title: 'Invalid Days', description: 'Please enter a valid positive number of days.' });
            return;
        }
        const dataToSave = { ...leaveTypeFormData, days };

        if (leaveTypeFormMode === 'add') {
            const { id, ...addData } = dataToSave;
            await addDocument('leaveTypes', addData);
            toast({ title: 'Success', description: 'New leave type created.' });
        } else {
            if (!dataToSave.id) return;
            const { id, ...updateData } = dataToSave;
            await updateDocument('leaveTypes', id, updateData);
            toast({ title: 'Success', description: 'Leave type updated.' });
        }
        setIsLeaveTypeFormOpen(false);
    }
    const handleDeleteLeaveType = (id: string) => deleteDocument('leaveTypes', id);

    const handleAddDepartment = async () => {
        if (!newDepartmentName) return;
        await addDocument('departments', { name: newDepartmentName, description: 'User-defined department' });
        setNewDepartmentName('');
    }
    const handleDeleteDepartment = (id: string) => deleteDocument('departments', id);

    const handleAddDesignation = async () => {
        if (!newDesignationName || !newDesignationDepartment) return;
        const selectedDept = departments?.find(d => d.id === newDesignationDepartment);
        if (!selectedDept) return;
        const newDesig = {
            name: newDesignationName,
            description: 'User-defined designation',
            departmentId: selectedDept.id,
            departmentName: selectedDept.name
        };
        await addDocument('designations', newDesig);
        setNewDesignationName('');
        setNewDesignationDepartment('');
    }
    const handleDeleteDesignation = async (id: string) => {
        const designationToDelete = designations?.find(d => d.id === id);
        if (!designationToDelete) return;

        const employeesWithDesignation = (employees || []).filter(emp => emp.designationId === id);
        if (employeesWithDesignation.length > 0) {
            toast({
                variant: "destructive",
                title: "Cannot Delete Position",
                description: `This position is assigned to ${employeesWithDesignation.length} employee(s). Please reassign them first.`,
            });
            return;
        }
        await deleteDocument('designations', id);
        toast({
            variant: "destructive",
            title: "Position Deleted",
            description: `"${designationToDelete.name}" has been removed.`,
        });
    }

    const handleUpdateDesignation = async (designation: Designation, newName: string) => {
        if (!newName.trim() || newName.trim() === designation.name) return;

        await writeBatchOperation(async (batch) => {
            updateDocument('designations', designation.id, { name: newName.trim() }, batch);

            const employeesToUpdate = (employees || []).filter(emp => emp.designationId === designation.id);
            employeesToUpdate.forEach(emp => {
                updateDocument('employees', emp.id, { role: newName.trim(), designation: newName.trim() }, batch);
            });
        });

        toast({
            title: "Position Updated",
            description: `"${designation.name}" was renamed to "${newName.trim()}" and all associated employee roles were updated.`,
        });
    };

    const handleUpdateDepartment = async (department: Department, newName: string) => {
        if (!newName.trim() || newName.trim() === department.name) return;

        await writeBatchOperation(async (batch) => {
            updateDocument('departments', department.id, { name: newName.trim() }, batch);
            const employeesToUpdate = (employees || []).filter(emp => emp.departmentId === department.id);
            employeesToUpdate.forEach(emp => {
                updateDocument('employees', emp.id, { department: newName.trim() }, batch);
            });
        });
        toast({
            title: "Section Updated",
            description: `"${department.name}" was renamed to "${newName.trim()}" and all associated employees were updated.`,
        });
    };

    const handleOpenAllowanceForm = (mode: 'add' | 'edit', item?: Allowance) => {
        setAllowanceFormMode(mode);
        setAllowanceFormData(mode === 'add' ? {} : (item || {}));
        setIsAllowanceFormOpen(true);
    }

    const handleAddAllowance = async () => {
        if (!newAllowanceName.trim()) return;
        await addDocument('allowances', { name: newAllowanceName.trim() });
        setNewAllowanceName('');
        toast({ title: 'Success', description: 'New allowance added.' });
    };

    const handleSaveAllowance = async () => {
        if (!allowanceFormData.name) return;
        if (allowanceFormMode === 'add') {
            await addDocument('allowances', { name: allowanceFormData.name });
        } else {
            if (!allowanceFormData.id) return;
            await updateDocument('allowances', allowanceFormData.id, { name: allowanceFormData.name });
        }
        setIsAllowanceFormOpen(false);
    }
    const handleDeleteAllowance = (id: string) => deleteDocument('allowances', id);

    const handleOpenLoanForm = (mode: 'add' | 'edit', item?: Loan) => {
        setLoanFormMode(mode);
        setLoanFormData(mode === 'add' ? {} : (item || {}));
        setIsLoanFormOpen(true);
    }

    const handleAddLoan = async () => {
        if (!newLoanName.trim()) return;
        await addDocument('loans', { name: newLoanName.trim() });
        setNewLoanName('');
        toast({ title: 'Success', description: 'New loan type added.' });
    };

    const handleSaveLoan = async () => {
        if (!loanFormData.name) return;
        if (loanFormMode === 'add') {
            await addDocument('loans', { name: loanFormData.name });
        } else {
            if (!loanFormData.id) return;
            await updateDocument('loans', loanFormData.id, { name: loanFormData.name });
        }
        setIsLoanFormOpen(false);
    }
    const handleDeleteLoan = (id: string) => deleteDocument('loans', id);

    const handleOpenDeductionForm = (mode: 'add' | 'edit', item?: Deduction) => {
        setDeductionFormMode(mode);
        setDeductionFormData(mode === 'add' ? {} : (item || {}));
        setIsDeductionFormOpen(true);
    }

    const handleAddDeduction = async () => {
        if (!newDeductionName.trim()) return;
        await addDocument('deductions', { name: newDeductionName.trim() });
        setNewDeductionName('');
        toast({ title: 'Success', description: 'New deduction type added.' });
    };

    const handleSaveDeduction = async () => {
        if (!deductionFormData.name) return;
        if (deductionFormMode === 'add') {
            await addDocument('deductions', { name: deductionFormData.name });
        } else {
            if (!deductionFormData.id) return;
            await updateDocument('deductions', deductionFormData.id, { name: deductionFormData.name });
        }
        setIsDeductionFormOpen(false);
    }
    const handleDeleteDeduction = (id: string) => deleteDocument('deductions', id);

    const handleWorkHoursChange = (value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue)) {
            setSalaryConfig(prev => ({ ...prev, workHoursPerDay: numValue }));
        }
    };

    const handleLateDeductionChange = (value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue)) {
            setSalaryConfig(prev => ({ ...prev, lateDeductionPerMinute: numValue }));
        }
    };

    const handleCutoffChange = (value: string) => {
        const numValue = parseInt(value, 10);
        if (!isNaN(numValue) && numValue > 0 && numValue <= 28) {
            setSalaryConfig(prev => ({ ...prev, semiMonthlyCutoff: numValue }));
        }
    }

    const handleEarlyLeavingDeductionChange = (value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue)) {
            setSalaryConfig(prev => ({ ...prev, earlyLeavingDeductionPerMinute: numValue }));
        }
    };

    const handleGracePeriodChange = (value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue)) {
            setSalaryConfig(prev => ({ ...prev, gracePeriodInMinutes: numValue }));
        }
    };

    const handleEarlyTimeInChange = (value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue)) {
            setSalaryConfig(prev => ({
                ...prev,
                earlyTimeInMinutes: Math.min(MAX_EARLY_TIME_IN_MINUTES, Math.max(0, numValue)),
            }));
        }
    };

    const handleMonthlyDivisorChange = (value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue) && numValue > 0) {
            setSalaryConfig(prev => ({
                ...prev,
                divisors: { ...prev.divisors, Monthly: numValue },
                workDaysPerMonth: numValue,
            }));
        }
    };

    const handleWeeklyDivisorChange = (value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue) && numValue > 0 && numValue <= 7) {
            setSalaryConfig(prev => ({
                ...prev,
                divisors: { ...prev.divisors, Weekly: numValue },
                workDaysPerWeek: numValue,
            }));
        }
    };

    const handlePremiumChange = (key: keyof SalaryPremiumsConfig, value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue) && numValue >= 0) {
            setSalaryConfig(prev => ({
                ...prev,
                premiums: {
                    ...prev.premiums,
                    [key]: numValue,
                },
            }));
        }
    };

    const handleSaveAllSettings = async (section: string) => {
        const { id, update } = toast({
            title: (
                <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Saving {section} Settings...</span></div>
            ),
            description: "Your changes are being updated.",
        });

        try {
            if (['Salary', 'Payroll', 'Schedules'].includes(section)) await saveSalaryConfig();
            if (section === 'Payslip') await savePayslipSettings();

            update({
                id,
                title: (
                    <div className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" /><span>Settings Saved</span></div>
                ),
                description: `Your ${section.toLowerCase()} configurations have been saved and synced live across employees, payroll, and payslips.`,
            });
        } catch (error: any) {
            update({
                id,
                variant: 'destructive',
                title: 'Save Failed',
                description: error?.message || `Could not save ${section.toLowerCase()} settings.`,
            });
        }
    };

    const handleScheduleChange = (type: 'day' | 'night', field: 'startTime' | 'endTime', value: string) => {
        setSalaryConfig(prev => ({
            ...prev,
            schedules: {
                ...prev.schedules,
                [type]: {
                    ...prev.schedules[type],
                    [field]: value,
                }
            }
        }))
    };

    const handleAddBreakTime = () => {
        if (!newBreakName || !newBreakStartTime || !newBreakEndTime) {
            alert("Please fill out all fields for the break time.");
            return;
        }
        const newBreak: BreakTime = {
            id: Math.random().toString(36).substring(2, 9),
            name: newBreakName,
            startTime: newBreakStartTime,
            endTime: newBreakEndTime,
        };
        setSalaryConfig(prev => ({
            ...prev,
            breakTimes: [...(prev.breakTimes || []), newBreak]
        }));
        setNewBreakName('');
        setNewBreakStartTime('');
        setNewBreakEndTime('');
    };

    const handleDeleteBreakTime = (id: string) => {
        setSalaryConfig(prev => ({
            ...prev,
            breakTimes: (prev.breakTimes || []).filter(bt => bt.id !== id)
        }));
    };

    const handlePayslipSettingChange = (key: keyof PayslipSettings, value: string | boolean) => {
        setPayslipSettings(prev => ({ ...prev, [key]: value }));
    }

    return (
        <>
            <Tabs defaultValue="company-schedule" className="space-y-4">
                <TabsList className='h-auto flex-wrap'>
                    <TabsTrigger value="company-schedule">Company Schedule</TabsTrigger>
                    <TabsTrigger value="department">Section</TabsTrigger>
                    <TabsTrigger value="designation">Position</TabsTrigger>
                    <TabsTrigger value="shift">Shift</TabsTrigger>
                    <TabsTrigger value="leave">Leave</TabsTrigger>
                    <TabsTrigger value="allowance">Allowance</TabsTrigger>
                    <TabsTrigger value="loan">Loan</TabsTrigger>
                    <TabsTrigger value="deduction">Deduction</TabsTrigger>
                    <TabsTrigger value="statutory">Statutory</TabsTrigger>
                    <TabsTrigger value="salary-computation">Salary &amp; Computation</TabsTrigger>
                    <TabsTrigger value="payroll">Payroll</TabsTrigger>
                    <TabsTrigger value="payslip">Payslip</TabsTrigger>
                </TabsList>
                <TabsContent value="company-schedule">
                    <div className="grid gap-6 md:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle>Work Schedules</CardTitle>
                                <CardDescription>
                                    Define the standard working hours for day and night shifts across the company.
                                    These windows are the defaults used by the QR Attendance terminal, attendance reports and payroll;
                                    a custom shift template overrides them for an individual employee.
                                    <span className="block text-xs text-muted-foreground mt-1">
                                        ⏰ Times are in 24-hour military format (HH:mm) · cross-midnight windows such as 20:00–05:00 are supported
                                    </span>
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div>
                                    <h3 className="text-lg font-medium">Day Schedule</h3>
                                    <div className="grid grid-cols-2 gap-4 mt-2">
                                        <div className="space-y-3">
                                            <Label htmlFor="day-start-time">Start Time</Label>
                                            <TimePicker24h
                                                value={salaryConfig.schedules?.day?.startTime || ''}
                                                onChange={(val) => handleScheduleChange('day', 'startTime', val)}
                                            />
                                        </div>
                                        <div className="space-y-3">
                                            <Label htmlFor="day-end-time">End Time</Label>
                                            <TimePicker24h
                                                value={salaryConfig.schedules?.day?.endTime || ''}
                                                onChange={(val) => handleScheduleChange('day', 'endTime', val)}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div>
                                    <h3 className="text-lg font-medium">Night Schedule</h3>
                                    <div className="grid grid-cols-2 gap-4 mt-2">
                                        <div className="space-y-3">
                                            <Label htmlFor="night-start-time">Start Time</Label>
                                            <TimePicker24h
                                                value={salaryConfig.schedules?.night?.startTime || ''}
                                                onChange={(val) => handleScheduleChange('night', 'startTime', val)}
                                            />
                                        </div>
                                        <div className="space-y-3">
                                            <Label htmlFor="night-end-time">End Time</Label>
                                            <TimePicker24h
                                                value={salaryConfig.schedules?.night?.endTime || ''}
                                                onChange={(val) => handleScheduleChange('night', 'endTime', val)}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-2 border-t pt-4">
                                    <Label htmlFor="early-time-in-allowance">Early Time-In Allowance (minutes)</Label>
                                    <Input
                                        id="early-time-in-allowance"
                                        type="number"
                                        min={0}
                                        max={MAX_EARLY_TIME_IN_MINUTES}
                                        step={15}
                                        value={salaryConfig.earlyTimeInMinutes}
                                        onChange={(e) => handleEarlyTimeInChange(e.target.value)}
                                        className="max-w-[160px]"
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        How early before the shift start a QR clock-in is accepted and counted (default 180 minutes).
                                        This covers night-shift staff who time in at 17:00 or 18:00 for a 20:00–05:00 shift: the punch stays
                                        on that shift day, the early hours count toward the day, and everything past the required hours is overtime.
                                    </p>
                                </div>
                                <div className="space-y-2 border-t pt-4">
                                    <Label htmlFor="required-daily-hours">Required Daily Hours</Label>
                                    <Input
                                        id="required-daily-hours"
                                        type="number"
                                        min={1}
                                        max={24}
                                        step={0.5}
                                        value={salaryConfig.workHoursPerDay}
                                        onChange={(e) => handleWorkHoursChange(e.target.value)}
                                        className="max-w-[160px]"
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        Hours an employee must render to complete a day (default 8). Everything past this is overtime;
                                        shorter days are never marked late or undertime.
                                    </p>
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button onClick={() => handleSaveAllSettings('Schedules')}>Save Schedules</Button>
                            </CardFooter>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Break Times</CardTitle>
                                <CardDescription>Define mandatory break periods. These will be deducted from total work hours.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label>Add New Break</Label>
                                    <div className="flex items-end gap-2">
                                        <div className="flex-grow space-y-1">
                                            <Label htmlFor="break-name" className="text-xs">Name</Label>
                                            <Input id="break-name" placeholder="e.g., Lunch" value={newBreakName} onChange={e => setNewBreakName(e.target.value)} />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="break-start" className="text-xs">Start</Label>
                                            <TimePicker24h
                                                value={newBreakStartTime}
                                                onChange={setNewBreakStartTime}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="break-end" className="text-xs">End</Label>
                                            <TimePicker24h
                                                value={newBreakEndTime}
                                                onChange={setNewBreakEndTime}
                                            />
                                        </div>
                                        <Button onClick={handleAddBreakTime} size="icon"><PlusCircle className="h-4 w-4" /></Button>
                                    </div>
                                </div>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Name</TableHead>
                                            <TableHead>Time</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(salaryConfig.breakTimes || []).map((breakTime) => (
                                            <TableRow key={breakTime.id}>
                                                <TableCell className="font-medium">{breakTime.name}</TableCell>
                                                <TableCell>{breakTime.startTime} - {breakTime.endTime}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteBreakTime(breakTime.id)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                        {(!salaryConfig.breakTimes || salaryConfig.breakTimes.length === 0) && (
                                            <TableRow>
                                                <TableCell colSpan={3} className="text-center h-24">No break times defined.</TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
                <TabsContent value="department">
                    <div className="grid gap-6 md:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle>Add Section</CardTitle>
                                <CardDescription>Create a new section for your organization.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="dept-name">Section Name</Label>
                                    <Input id="dept-name" placeholder="e.g., Marketing" value={newDepartmentName} onChange={e => setNewDepartmentName(e.target.value)} />
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button onClick={handleAddDepartment}>
                                    <PlusCircle className="mr-2 h-4 w-4" />
                                    Add Section
                                </Button>
                            </CardFooter>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Sections</CardTitle>
                                <CardDescription>List of all available sections.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Name</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(departments || []).map((dept) => (
                                            <TableRow key={dept.id}>
                                                <TableCell className="font-medium">{dept.name}</TableCell>
                                                <TableCell className="text-right">
                                                    <InlineEditCell value={dept.name} onSave={(newValue) => handleUpdateDepartment(dept, newValue)} />
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteDepartment(dept.id)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
                <TabsContent value="designation">
                    <div className="grid gap-6 md:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle>Add Position</CardTitle>
                                <CardDescription>Create a new job title or position.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="desig-dept">Section</Label>
                                    <Select value={newDesignationDepartment} onValueChange={setNewDesignationDepartment}>
                                        <SelectTrigger id="desig-dept">
                                            <SelectValue placeholder="Select a section" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {(departments || []).map((dept) => (
                                                <SelectItem key={dept.id} value={dept.id}>{dept.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="desig-name">Position Name</Label>
                                    <Input id="desig-name" placeholder="e.g., Senior Developer" value={newDesignationName} onChange={e => setNewDesignationName(e.target.value)} />
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button onClick={handleAddDesignation}>
                                    <PlusCircle className="mr-2 h-4 w-4" />
                                    Add Position
                                </Button>
                            </CardFooter>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Positions</CardTitle>
                                <CardDescription>List of all available job positions.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Name</TableHead>
                                            <TableHead>Section</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(designations || []).map((desig) => (
                                            <TableRow key={desig.id}>
                                                <TableCell className="font-medium">{desig.name}</TableCell>
                                                <TableCell>{desig.departmentName}</TableCell>
                                                <TableCell className="text-right">
                                                    <InlineEditCell
                                                        value={desig.name}
                                                        onSave={(newValue) => handleUpdateDesignation(desig, newValue)}
                                                    />
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteDesignation(desig.id)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
                <TabsContent value="shift">
                    <div className="grid gap-6">
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between">
                                <div>
                                    <CardTitle>Shift Templates</CardTitle>
                                    <CardDescription>
                                        List of all available standard and custom shift schedules.
                                    </CardDescription>
                                </div>
                                <Button onClick={() => handleOpenShiftForm('add')}>
                                    <PlusCircle className="mr-2 h-4 w-4" />
                                    Add Shift Template
                                </Button>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Name</TableHead>
                                            <TableHead>Time</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(shifts || []).map((shift) => (
                                            <TableRow key={shift.id}>
                                                <TableCell className="font-medium">{shift.name}</TableCell>
                                                <TableCell>{shift.startTime ? `${shift.startTime} - ${shift.endTime}` : shift.type}</TableCell>
                                                <TableCell className="text-right space-x-2">
                                                    <Button variant="ghost" size="icon" onClick={() => handleOpenShiftForm('edit', shift)}>
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteShift(shift.id)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
                <TabsContent value="leave">
                    <div className="grid gap-6 md:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle>Create Leave Type</CardTitle>
                                <CardDescription>Define a new type of leave available to employees.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="leave-type-name">Leave Name</Label>
                                        <Input id="leave-type-name" placeholder="e.g., Sick Leave" value={newLeaveTypeName} onChange={e => setNewLeaveTypeName(e.target.value)} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="leave-type-days">Number of Days</Label>
                                        <Input id="leave-type-days" type="number" placeholder="e.g., 15" value={newLeaveTypeDays} onChange={e => setNewLeaveTypeDays(e.target.value)} />
                                    </div>
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button onClick={handleAddLeaveType}>
                                    <PlusCircle className="mr-2 h-4 w-4" />
                                    Add Leave Type
                                </Button>
                            </CardFooter>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Leave Types</CardTitle>
                                <CardDescription>List of all available leave types in the company.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Name</TableHead>
                                            <TableHead>Days</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(leaveTypes || []).map((lt) => (
                                            <TableRow key={lt.id}>
                                                <TableCell className="font-medium">{lt.name}</TableCell>
                                                <TableCell>{lt.days}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" onClick={() => handleOpenLeaveTypeForm('edit', lt)}>
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteLeaveType(lt.id)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
                <TabsContent value="allowance">
                    <div className="grid gap-6 md:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle>Add Allowance</CardTitle>
                                <CardDescription>Define a new employee allowance.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="allow-name">Allowance Name</Label>
                                    <Input id="allow-name" placeholder="e.g., Meal Allowance" value={newAllowanceName} onChange={e => setNewAllowanceName(e.target.value)} />
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button onClick={handleAddAllowance}>
                                    <PlusCircle className="mr-2 h-4 w-4" />
                                    Add Allowance
                                </Button>
                            </CardFooter>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Allowances</CardTitle>
                                <CardDescription>List of all available employee allowances.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Name</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(allowances || []).map((allow) => (
                                            <TableRow key={allow.id}>
                                                <TableCell className="font-medium">{allow.name}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" onClick={() => handleOpenAllowanceForm('edit', allow)}>
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteAllowance(allow.id)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
                <TabsContent value="loan">
                    <div className="grid gap-6 md:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle>Add Loan Type</CardTitle>
                                <CardDescription>Create a new type of loan that can be issued.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="loan-name">Loan Name</Label>
                                    <Input id="loan-name" placeholder="e.g., Calamity Loan" value={newLoanName} onChange={e => setNewLoanName(e.target.value)} />
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button onClick={handleAddLoan}>
                                    <PlusCircle className="mr-2 h-4 w-4" />
                                    Add Loan Type
                                </Button>
                            </CardFooter>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Loan Types</CardTitle>
                                <CardDescription>List of all available loan programs.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Name</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(loans || []).map((loan) => (
                                            <TableRow key={loan.id}>
                                                <TableCell className="font-medium">{loan.name}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" onClick={() => handleOpenLoanForm('edit', loan)}>
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteLoan(loan.id)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
                <TabsContent value="deduction">
                    <div className="grid gap-6 md:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle>Add Deduction Type</CardTitle>
                                <CardDescription>Create a new type of payroll deduction.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="ded-name">Deduction Name</Label>
                                    <Input id="ded-name" placeholder="e.g., Company ID Replacement" value={newDeductionName} onChange={e => setNewDeductionName(e.target.value)} />
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button onClick={handleAddDeduction}>
                                    <PlusCircle className="mr-2 h-4 w-4" />
                                    Add Deduction
                                </Button>
                            </CardFooter>
                        </Card>
                        <Card>
                            <CardHeader>
                                <CardTitle>Deduction Types</CardTitle>
                                <CardDescription>List of all available non-statutory deductions.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Name</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(deductions || []).map((ded) => (
                                            <TableRow key={ded.id}>
                                                <TableCell className="font-medium">{ded.name}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" onClick={() => handleOpenDeductionForm('edit', ded)}>
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                    <Button variant="ghost" size="icon" onClick={() => handleDeleteDeduction(ded.id)}>
                                                        <Trash2 className="h-4 w-4 text-destructive" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
                <TabsContent value="statutory">
                    <StatutorySettings />
                </TabsContent>
                <TabsContent value="salary-computation">
                    <div className="grid gap-6 lg:grid-cols-12">
                        <div className="space-y-6 lg:col-span-7">
                            <Card>
                                <CardHeader>
                                    <CardTitle className="flex items-center gap-2 text-base">
                                        <Calculator className="h-4 w-4 text-primary" />
                                        Salary Divisors &amp; Working Schedule
                                    </CardTitle>
                                    <CardDescription>
                                        Controls how Monthly, Semi-Monthly, Weekly, and Daily salaries convert into Daily, Hourly, and Per-Minute rates across Employee Profiles, Payroll, and Payslips.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-5">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                        <div className="space-y-2">
                                            <Label htmlFor="monthly-divisor">Monthly Divisor (days)</Label>
                                            <Input
                                                id="monthly-divisor"
                                                type="number"
                                                min={1}
                                                max={31}
                                                step={0.01}
                                                value={salaryConfig.divisors?.Monthly ?? 21.67}
                                                onChange={(e) => handleMonthlyDivisorChange(e.target.value)}
                                                className="font-mono tabular-nums"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Daily Rate = Monthly ÷ Divisor
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="weekly-divisor">Work Days / Week</Label>
                                            <Select
                                                value={String(salaryConfig.divisors?.Weekly ?? 5)}
                                                onValueChange={handleWeeklyDivisorChange}
                                            >
                                                <SelectTrigger id="weekly-divisor">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="5">5 days (Mon–Fri)</SelectItem>
                                                    <SelectItem value="6">6 days (Mon–Sat)</SelectItem>
                                                    <SelectItem value="7">7 days (Mon–Sun)</SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <p className="text-[11px] text-muted-foreground">
                                                Sets scheduled workdays &amp; weekly divisor
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="salary-work-hours">Work Hours / Day</Label>
                                            <Input
                                                id="salary-work-hours"
                                                type="number"
                                                min={1}
                                                max={24}
                                                step={0.5}
                                                value={salaryConfig.workHoursPerDay}
                                                onChange={(e) => handleWorkHoursChange(e.target.value)}
                                                className="font-mono tabular-nums"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Hourly Rate = Daily ÷ Hours
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
                                        <span className="text-xs font-medium text-muted-foreground">Quick Presets:</span>
                                        {[
                                            { label: '21.67d · 5-day wk', monthly: 21.67, weekly: 5 },
                                            { label: '22d · 5-day wk', monthly: 22, weekly: 5 },
                                            { label: '26d · 6-day wk', monthly: 26, weekly: 6 },
                                        ].map((preset) => (
                                            <Button
                                                key={preset.label}
                                                type="button"
                                                variant="outline"
                                                size="xs"
                                                onClick={() =>
                                                    setSalaryConfig((prev) => ({
                                                        ...prev,
                                                        divisors: { Monthly: preset.monthly, Weekly: preset.weekly },
                                                        workDaysPerMonth: preset.monthly,
                                                        workDaysPerWeek: preset.weekly,
                                                    }))
                                                }
                                            >
                                                {preset.label}
                                            </Button>
                                        ))}
                                    </div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader>
                                    <CardTitle className="flex items-center gap-2 text-base">
                                        <Zap className="h-4 w-4 text-amber-500" />
                                        Overtime, Night Differential &amp; Holiday Premiums
                                    </CardTitle>
                                    <CardDescription>
                                        Configure premium percentages applied to hourly and daily rates in Payroll &amp; Payslip computations.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-5">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div className="space-y-2">
                                            <Label htmlFor="ot-premium">Overtime Premium (%)</Label>
                                            <Input
                                                id="ot-premium"
                                                type="number"
                                                min={0}
                                                step={1}
                                                value={salaryConfig.premiums?.overtime ?? 25}
                                                onChange={(e) => handlePremiumChange('overtime', e.target.value)}
                                                className="font-mono tabular-nums"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Added on top of hourly rate (25% = 1.25× hourly).
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="night-premium">Night Differential (%)</Label>
                                            <Input
                                                id="night-premium"
                                                type="number"
                                                min={0}
                                                step={1}
                                                value={salaryConfig.premiums?.nightShift ?? 10}
                                                onChange={(e) => handlePremiumChange('nightShift', e.target.value)}
                                                className="font-mono tabular-nums"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Applied to hours rendered between 22:00 and 06:00.
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="regular-holiday-premium">Regular Holiday Premium (%)</Label>
                                            <Input
                                                id="regular-holiday-premium"
                                                type="number"
                                                min={0}
                                                step={5}
                                                value={salaryConfig.premiums?.holiday ?? 100}
                                                onChange={(e) => handlePremiumChange('holiday', e.target.value)}
                                                className="font-mono tabular-nums"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Additional pay when working a Regular Holiday (100% = +100% daily).
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="special-holiday-premium">Special Non-Working Holiday (%)</Label>
                                            <Input
                                                id="special-holiday-premium"
                                                type="number"
                                                min={0}
                                                step={5}
                                                value={salaryConfig.premiums?.specialHoliday ?? 30}
                                                onChange={(e) => handlePremiumChange('specialHoliday', e.target.value)}
                                                className="font-mono tabular-nums"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Additional pay when working a Special Holiday (default 30%).
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="company-holiday-premium">Company Holiday (%)</Label>
                                            <Input
                                                id="company-holiday-premium"
                                                type="number"
                                                min={0}
                                                step={5}
                                                value={salaryConfig.premiums?.companyHoliday ?? 30}
                                                onChange={(e) => handlePremiumChange('companyHoliday', e.target.value)}
                                                className="font-mono tabular-nums"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Premium when working a Company Holiday. Keep 30% to match a special
                                                non-working day, or set 0 so it is only a paid day off.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="space-y-3 border-t pt-4">
                                        <div>
                                            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                                Manual OT Adjustment Multipliers (% of Hourly Rate)
                                            </p>
                                        </div>
                                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="rgot-rate" className="text-xs">RGOT (%)</Label>
                                                <Input
                                                    id="rgot-rate"
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    value={salaryConfig.premiums?.rgot ?? 125}
                                                    onChange={(e) => handlePremiumChange('rgot', e.target.value)}
                                                    className="font-mono text-xs tabular-nums"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="rdot-rate" className="text-xs">RDOT (%)</Label>
                                                <Input
                                                    id="rdot-rate"
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    value={salaryConfig.premiums?.rdot ?? 130}
                                                    onChange={(e) => handlePremiumChange('rdot', e.target.value)}
                                                    className="font-mono text-xs tabular-nums"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="rdnot-rate" className="text-xs">RDNOT (%)</Label>
                                                <Input
                                                    id="rdnot-rate"
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    value={salaryConfig.premiums?.rdnot ?? 143}
                                                    onChange={(e) => handlePremiumChange('rdnot', e.target.value)}
                                                    className="font-mono text-xs tabular-nums"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="hdot-rate" className="text-xs">HDOT (%)</Label>
                                                <Input
                                                    id="hdot-rate"
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    value={salaryConfig.premiums?.hdot ?? 200}
                                                    onChange={(e) => handlePremiumChange('hdot', e.target.value)}
                                                    className="font-mono text-xs tabular-nums"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader>
                                    <CardTitle className="flex items-center gap-2 text-base">
                                        <Clock className="h-4 w-4 text-rose-500" />
                                        Tardiness, Undertime &amp; Grace Period
                                    </CardTitle>
                                    <CardDescription>
                                        Leave per-minute deduction rates at 0 to automatically calculate from each employee&apos;s Hourly Rate ÷ 60.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                    <div className="space-y-2">
                                        <Label htmlFor="grace-period">Late Grace Period (min)</Label>
                                        <Input
                                            id="grace-period"
                                            type="number"
                                            min={0}
                                            max={120}
                                            value={salaryConfig.gracePeriodInMinutes ?? 15}
                                            onChange={(e) => handleGracePeriodChange(e.target.value)}
                                            className="font-mono tabular-nums"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="late-deduction-rate">Late Rate (₱ / min)</Label>
                                        <Input
                                            id="late-deduction-rate"
                                            type="number"
                                            min={0}
                                            step={0.01}
                                            value={salaryConfig.lateDeductionPerMinute ?? 0}
                                            onChange={(e) => handleLateDeductionChange(e.target.value)}
                                            className="font-mono tabular-nums"
                                        />
                                        <p className="text-[11px] text-muted-foreground">0 = Auto (Hourly ÷ 60)</p>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="early-deduction-rate">Early Leaving (₱ / min)</Label>
                                        <Input
                                            id="early-deduction-rate"
                                            type="number"
                                            min={0}
                                            step={0.01}
                                            value={salaryConfig.earlyLeavingDeductionPerMinute ?? 0}
                                            onChange={(e) => handleEarlyLeavingDeductionChange(e.target.value)}
                                            className="font-mono tabular-nums"
                                        />
                                        <p className="text-[11px] text-muted-foreground">0 = Auto (Hourly ÷ 60)</p>
                                    </div>
                                </CardContent>
                                <CardFooter className="flex flex-wrap items-center justify-between gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                            setSalaryConfig((prev) => ({
                                                ...prev,
                                                divisors: { ...DEFAULT_SALARY_CONFIG.divisors },
                                                workDaysPerMonth: DEFAULT_SALARY_CONFIG.workDaysPerMonth,
                                                workDaysPerWeek: DEFAULT_SALARY_CONFIG.workDaysPerWeek,
                                                workHoursPerDay: DEFAULT_SALARY_CONFIG.workHoursPerDay,
                                                premiums: { ...DEFAULT_SALARY_CONFIG.premiums },
                                                gracePeriodInMinutes: DEFAULT_SALARY_CONFIG.gracePeriodInMinutes,
                                                lateDeductionPerMinute: DEFAULT_SALARY_CONFIG.lateDeductionPerMinute,
                                                earlyLeavingDeductionPerMinute:
                                                    DEFAULT_SALARY_CONFIG.earlyLeavingDeductionPerMinute,
                                            }))
                                        }
                                    >
                                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                                        Reset Defaults
                                    </Button>
                                    <Button type="button" onClick={() => handleSaveAllSettings('Salary')}>
                                        Save Salary &amp; Computation Settings
                                    </Button>
                                </CardFooter>
                            </Card>
                        </div>

                        <div className="lg:col-span-5">
                            <Card className="lg:sticky lg:top-6">
                                <CardHeader>
                                    <CardTitle className="flex items-center gap-2 text-base">
                                        <Coins className="h-4 w-4 text-emerald-600" />
                                        Live Salary &amp; Payslip Rate Preview
                                    </CardTitle>
                                    <CardDescription>
                                        Test any sample salary to verify exact rates before saving. All employee forms and live payslips use these formulas.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="sim-salary-type" className="text-xs">Sample Salary Type</Label>
                                            <Select
                                                value={previewSalaryType}
                                                onValueChange={(v) => setPreviewSalaryType(v as any)}
                                            >
                                                <SelectTrigger id="sim-salary-type">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Monthly">Monthly</SelectItem>
                                                    <SelectItem value="Semi-Monthly">Semi-Monthly</SelectItem>
                                                    <SelectItem value="Weekly">Weekly</SelectItem>
                                                    <SelectItem value="Daily">Daily</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="sim-salary-amount" className="text-xs">Sample Amount (₱)</Label>
                                            <CurrencyInput
                                                id="sim-salary-amount"
                                                value={previewSalaryAmount}
                                                onValueChange={(_, clean) => setPreviewSalaryAmount(clean || '0')}
                                            />
                                        </div>
                                    </div>

                                    <div className="divide-y divide-border/60 rounded-xl border border-border/70 bg-muted/25 px-4 text-sm">
                                        <div className="flex items-center justify-between py-2.5 font-semibold">
                                            <span>Monthly Basic Salary</span>
                                            <span className="font-mono tabular-nums">
                                                ₱{previewRates.monthlyBasicSalary.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>Semi-Monthly Cutoff Pay</span>
                                            <span className="font-mono tabular-nums text-foreground">
                                                ₱{previewRates.semiMonthlyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>Daily Rate (÷ {previewRates.monthlyDivisor}d)</span>
                                            <span className="font-mono tabular-nums text-foreground">
                                                ₱{previewRates.dailyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>Hourly Rate (÷ {previewRates.workHoursPerDay}h)</span>
                                            <span className="font-mono tabular-nums text-foreground">
                                                ₱{previewRates.hourlyRate.toFixed(3)}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>Overtime Rate (+{previewRates.overtimePercent}%)</span>
                                            <span className="font-mono font-medium tabular-nums text-amber-700 dark:text-amber-400">
                                                ₱{previewRates.overtimePay.toFixed(3)} / hr
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>Night Differential (+{previewRates.nightShiftPercent}%)</span>
                                            <span className="font-mono tabular-nums text-foreground">
                                                ₱{previewRates.nightDifferentialRate.toFixed(3)} / hr
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>Regular Holiday (+{previewRates.holidayPercent}%)</span>
                                            <span className="font-mono tabular-nums text-foreground">
                                                ₱{previewRates.regularHolidayDailyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / day
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>Special Holiday (+{previewRates.specialHolidayPercent}%)</span>
                                            <span className="font-mono tabular-nums text-foreground">
                                                ₱{previewRates.specialHolidayDailyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / day
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>
                                                Company Holiday{' '}
                                                {previewRates.companyHolidayPercent > 0
                                                    ? `(+${previewRates.companyHolidayPercent}%)`
                                                    : '(paid day off)'}
                                            </span>
                                            <span className="font-mono tabular-nums text-foreground">
                                                ₱{previewRates.companyHolidayDailyRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / day
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>
                                                Late Deduction ({salaryConfig.lateDeductionPerMinute > 0 ? 'Custom' : 'Auto'})
                                            </span>
                                            <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                                                ₱{previewRates.latePerMinuteRate.toFixed(3)} / min
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 text-muted-foreground">
                                            <span>
                                                Early Leaving ({salaryConfig.earlyLeavingDeductionPerMinute > 0 ? 'Custom' : 'Auto'})
                                            </span>
                                            <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                                                ₱{previewRates.earlyLeavingPerMinuteRate.toFixed(3)} / min
                                            </span>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </TabsContent>
                <TabsContent value="payroll">
                    <Card>
                        <CardHeader>
                            <CardTitle>Payroll Schedule Settings</CardTitle>
                            <CardDescription>
                                Configure payroll periods and deduction policies for your company.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-4 p-4 border rounded-md">
                                <h3 className="font-medium text-lg">Semi-Monthly Payroll</h3>
                                <div className="space-y-2 max-w-xs">
                                    <Label htmlFor="semi-monthly-cutoff">First Period Cutoff Day</Label>
                                    <Input
                                        id="semi-monthly-cutoff"
                                        type="number"
                                        min="1"
                                        max="28"
                                        value={salaryConfig.semiMonthlyCutoff || 0}
                                        onChange={(e) => handleCutoffChange(e.target.value)}
                                        placeholder="e.g., 10 / 25"
                                    />
                                    <p className="text-sm text-muted-foreground">First Cutoff runs from 26th (previous month) to 10th. Second Cutoff runs from 11th to 25th.</p>
                                </div>
                            </div>
                            <div className="flex items-center space-x-4 rounded-md border p-4">
                                <div className="flex-1 space-y-1">
                                    <Label htmlFor="deduct-loan" className="font-medium">Deduct Loan Every Cutoff</Label>
                                    <p className="text-sm text-muted-foreground">
                                        If activated, the monthly loan amortization will be divided into two and deducted every cutoff. If deactivated, the full amount will be deducted on the 2nd cutoff.
                                    </p>
                                </div>
                                <Switch id="deduct-loan" checked={salaryConfig.deductLoanEveryCutoff} onCheckedChange={(checked) => setSalaryConfig(prev => ({ ...prev, deductLoanEveryCutoff: checked }))} />
                            </div>
                        </CardContent>
                        <CardFooter>
                            <Button onClick={() => handleSaveAllSettings('Payroll')}>Save Payroll Settings</Button>
                        </CardFooter>
                    </Card>
                </TabsContent>
                <TabsContent value="payslip">
                    <div className="grid gap-6 lg:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <Receipt className="h-4 w-4 text-primary" />
                                    Payslip Layout &amp; Sections
                                </CardTitle>
                                <CardDescription>
                                    Customize colors and choose exactly which data sections appear on employee payslips, previews, and exports.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2.5 rounded-lg border p-4">
                                    <div className="flex items-center gap-2">
                                        <Palette className="h-4 w-4 text-primary" />
                                        <Label htmlFor="payslip-accent-color" className="text-sm font-medium">
                                            Accent Color
                                        </Label>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <input
                                            id="payslip-accent-color"
                                            type="color"
                                            value={payslipSettings.accentColor || '#0b44a8'}
                                            onChange={(e) => handlePayslipSettingChange('accentColor', e.target.value)}
                                            className="h-9 w-12 cursor-pointer rounded-md border border-input bg-background p-1"
                                        />
                                        <Input
                                            value={payslipSettings.accentColor || '#0b44a8'}
                                            onChange={(e) => handlePayslipSettingChange('accentColor', e.target.value)}
                                            className="w-32 font-mono text-xs"
                                            aria-label="Payslip accent color hex"
                                        />
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {PAYSLIP_ACCENT_PRESETS.map((swatch) => (
                                                <button
                                                    key={swatch.value}
                                                    type="button"
                                                    title={swatch.label}
                                                    aria-label={`Use ${swatch.label}`}
                                                    onClick={() => handlePayslipSettingChange('accentColor', swatch.value)}
                                                    className="h-6 w-6 rounded-full border-2 border-background ring-1 ring-border transition-transform hover:scale-110"
                                                    style={{ backgroundColor: swatch.value }}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {([
                                    {
                                        key: 'showCompanyLogo',
                                        title: 'Company Logo',
                                        desc: 'Display the company logo in the payslip header.',
                                    },
                                    {
                                        key: 'showPayRates',
                                        title: 'Pay Rate Reference Strip',
                                        desc: 'Show Monthly Basic, Daily, Hourly, and Overtime rates on the payslip.',
                                    },
                                    {
                                        key: 'showAttendanceSummary',
                                        title: 'Attendance & Timekeeping Summary',
                                        desc: 'Show Days Present, Hours Rendered, Absences, Overtime, Late/Early, and Leaves/Holidays.',
                                    },
                                    {
                                        key: 'showGovIds',
                                        title: 'Government IDs',
                                        desc: 'Display employee TIN, SSS, PhilHealth, and Pag-IBIG numbers.',
                                    },
                                    {
                                        key: 'showBankDetails',
                                        title: 'Disbursement & Masked Bank Info',
                                        desc: 'Display bank name, account type, and masked account number.',
                                    },
                                    {
                                        key: 'showLeaveBalances',
                                        title: 'Available Leave Credits',
                                        desc: 'Show remaining leave credits snapshot at the bottom of the payslip.',
                                    },
                                    {
                                        key: 'showSignatories',
                                        title: 'Signatories Block',
                                        desc: 'Include Prepared By, Received By, and Verified By signature lines.',
                                    },
                                    {
                                        key: 'showNotes',
                                        title: 'Footer Message / Notes',
                                        desc: 'Display the custom compliance/thank-you message at the bottom.',
                                    },
                                ] as const).map((item) => (
                                    <div key={item.key} className="flex items-center space-x-4 rounded-lg border p-3.5">
                                        <div className="flex-1 space-y-0.5">
                                            <p className="text-sm font-medium leading-none">{item.title}</p>
                                            <p className="text-xs text-muted-foreground">{item.desc}</p>
                                        </div>
                                        <Switch
                                            checked={Boolean(payslipSettings[item.key])}
                                            onCheckedChange={(checked) => handlePayslipSettingChange(item.key, checked)}
                                        />
                                    </div>
                                ))}
                            </CardContent>
                        </Card>

                        <Card className="flex flex-col">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <FileSignature className="h-4 w-4 text-primary" />
                                    Signatories &amp; Footer Message
                                </CardTitle>
                                <CardDescription>
                                    Customize signatory labels, default names, and the footer note printed on all payslips.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="flex-1 space-y-5">
                                <div className="space-y-4 rounded-lg border p-4">
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="prepared-label" className="text-xs">Prepared By Label</Label>
                                            <Input
                                                id="prepared-label"
                                                value={payslipSettings.preparedByLabel || ''}
                                                onChange={(e) => handlePayslipSettingChange('preparedByLabel', e.target.value)}
                                                placeholder="Prepared By"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="prepared-name" className="text-xs">Prepared By Name</Label>
                                            <Input
                                                id="prepared-name"
                                                value={payslipSettings.preparedByName || ''}
                                                onChange={(e) => handlePayslipSettingChange('preparedByName', e.target.value)}
                                                placeholder="e.g., HR / Payroll Officer"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="received-label" className="text-xs">Received By Label</Label>
                                            <Input
                                                id="received-label"
                                                value={payslipSettings.receivedByLabel || ''}
                                                onChange={(e) => handlePayslipSettingChange('receivedByLabel', e.target.value)}
                                                placeholder="Received By"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="received-name" className="text-xs">Received By Name</Label>
                                            <Input
                                                id="received-name"
                                                value={payslipSettings.receivedByName || ''}
                                                onChange={(e) => handlePayslipSettingChange('receivedByName', e.target.value)}
                                                placeholder="Leave blank for employee signature"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="verified-label" className="text-xs">Verified By Label</Label>
                                            <Input
                                                id="verified-label"
                                                value={payslipSettings.verifiedByLabel || ''}
                                                onChange={(e) => handlePayslipSettingChange('verifiedByLabel', e.target.value)}
                                                placeholder="Verified By"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="verified-name" className="text-xs">Verified By Name</Label>
                                            <Input
                                                id="verified-name"
                                                value={payslipSettings.verifiedByName || ''}
                                                onChange={(e) => handlePayslipSettingChange('verifiedByName', e.target.value)}
                                                placeholder="e.g., Finance Manager"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="payslip-footer">Payslip Footer Message</Label>
                                    <Textarea
                                        id="payslip-footer"
                                        rows={4}
                                        value={payslipSettings.footerMessage || ''}
                                        onChange={(e) => handlePayslipSettingChange('footerMessage', e.target.value)}
                                        placeholder="e.g., Thank you for your hard work! Please report discrepancies within 5 working days."
                                    />
                                </div>
                            </CardContent>
                            <CardFooter className="mt-auto flex flex-wrap items-center justify-between gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPayslipSettings({ ...DEFAULT_PAYSLIP_SETTINGS })}
                                >
                                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                                    Reset Defaults
                                </Button>
                                <Button type="button" onClick={() => handleSaveAllSettings('Payslip')}>
                                    Save Payslip Settings
                                </Button>
                            </CardFooter>
                        </Card>
                    </div>
                </TabsContent>
            </Tabs>

            <Dialog open={isShiftFormOpen} onOpenChange={setIsShiftFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{shiftFormMode === 'add' ? 'Create Custom Shift' : 'Edit Shift'}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="shift-name">Shift Name</Label>
                            <Input id="shift-name" placeholder="e.g., Mid-day Support" value={shiftFormData.name || ''} onChange={(e) => setShiftFormData(p => ({ ...p, name: e.target.value }))} />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="start-time">Start Time</Label>
                                <Input id="start-time" type="time" value={shiftFormData.startTime || ''} onChange={(e) => setShiftFormData(p => ({ ...p, startTime: e.target.value }))} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="end-time">End Time</Label>
                                <Input id="end-time" type="time" value={shiftFormData.endTime || ''} onChange={(e) => setShiftFormData(p => ({ ...p, endTime: e.target.value }))} />
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsShiftFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveShift}>Save Shift</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <Dialog open={isLeaveTypeFormOpen} onOpenChange={setIsLeaveTypeFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{leaveTypeFormMode === 'add' ? 'Add Leave Type' : 'Edit Leave Type'}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="leave-type-name">Leave Name</Label>
                            <Input id="leave-type-name" value={leaveTypeFormData.name || ''} onChange={e => setLeaveTypeFormData(p => ({ ...p, name: e.target.value }))} placeholder="e.g., Vacation Leave" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="leave-type-days">Number of Days</Label>
                            <Input id="leave-type-days" type="number" value={leaveTypeFormData.days || ''} onChange={e => setLeaveTypeFormData(p => ({ ...p, days: Number(e.target.value) }))} placeholder="e.g., 15" />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsLeaveTypeFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveLeaveType}>Save</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isAllowanceFormOpen} onOpenChange={setIsAllowanceFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{allowanceFormMode === 'add' ? 'Add Allowance' : 'Edit Allowance'}</DialogTitle>
                    </DialogHeader>
                    <div className="py-4">
                        <Label htmlFor="allowance-name">Allowance Name</Label>
                        <Input id="allowance-name" value={allowanceFormData.name || ''} onChange={e => setAllowanceFormData(p => ({ ...p, name: e.target.value }))} placeholder="e.g., Rice Subsidy" />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsAllowanceFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveAllowance}>Save</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isLoanFormOpen} onOpenChange={setIsLoanFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{loanFormMode === 'add' ? 'Add Loan Type' : 'Edit Loan Type'}</DialogTitle>
                    </DialogHeader>
                    <div className="py-4">
                        <Label htmlFor="loan-name">Loan Name</Label>
                        <Input id="loan-name" value={loanFormData.name || ''} onChange={e => setLoanFormData(p => ({ ...p, name: e.target.value }))} placeholder="e.g., Housing Loan" />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsLoanFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveLoan}>Save</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isDeductionFormOpen} onOpenChange={setIsDeductionFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{deductionFormMode === 'add' ? 'Add Deduction Type' : 'Edit Deduction Type'}</DialogTitle>
                    </DialogHeader>
                    <div className="py-4">
                        <Label htmlFor="deduction-name">Deduction Name</Label>
                        <Input id="deduction-name" value={deductionFormData.name || ''} onChange={e => setDeductionFormData(p => ({ ...p, name: e.target.value }))} placeholder="e.g., Uniform" />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsDeductionFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveDeduction}>Save</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Toaster />
        </>
    );
}
