

'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input"
import { TimePicker24h } from "@/components/ui/time-picker-24h";
import { Button } from "@/components/ui/button";
import { PlusCircle, Trash2, Loader2, CheckCircle, Edit } from "lucide-react";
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

interface BreakTime {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
}

interface PayslipSettings {
    showCompanyLogo: boolean;
    showYtdTotals: boolean;
    showLeaveBalances: boolean;
    footerMessage: string;
}

const initialSalaryConfig = {
    id: 'main',
    divisors: { Monthly: 21.67, Weekly: 5 },
    premiums: { overtime: 25, nightShift: 10, holiday: 100 },
    workHoursPerDay: 8,
    lateDeductionPerMinute: 0,
    earlyLeavingDeductionPerMinute: 0,
    gracePeriodInMinutes: 15,
    schedules: {
        day: { startTime: '08:00', endTime: '17:00' },
        night: { startTime: '20:00', endTime: '05:00' },
    },
    breakTimes: [
        { id: 'day_shift_lunch_main', name: 'Day Shift Lunch', startTime: '12:00', endTime: '13:00' },
        { id: 'night_shift_break_main', name: 'Night Shift Break', startTime: '00:00', endTime: '01:00' },
    ],
    semiMonthlyCutoff: 15,
    deductOnSecondCutoff: true,
    deductLoanEveryCutoff: false,
};

interface SalaryConfig {
    id: string;
    divisors: {
        'Monthly': number;
        'Weekly': number;
    };
    premiums: {
        overtime: number;
        nightShift: number;
        holiday: number;
    };
    workHoursPerDay: number;
    lateDeductionPerMinute: number;
    earlyLeavingDeductionPerMinute: number;
    gracePeriodInMinutes: number;
    schedules: {
        day: { startTime: string, endTime: string };
        night: { startTime: string, endTime: string };
    };
    breakTimes: BreakTime[];
    semiMonthlyCutoff: number;
    deductOnSecondCutoff: boolean;
    deductLoanEveryCutoff: boolean;
}



const initialPayslipSettings: PayslipSettings & { id: string } = {
    id: 'main',
    showCompanyLogo: true,
    showYtdTotals: true,
    showLeaveBalances: false,
    footerMessage: 'Thank you for your hard work!',
};

const usePersistentSingleDocState = <T extends { id: string }>(collectionName: string, docId: string, defaultValue: T) => {
    const [state, setState] = useState<T>(defaultValue);
    const [isInitialized, setIsInitialized] = useState(false);
    const { data, loading } = useCollection<T>(collectionName);

    useEffect(() => {
        if (!loading && !isInitialized) {
            const docData = data.find(d => d.id === docId);
            if (docData) {
                setState(prev => ({ ...defaultValue, ...prev, ...docData }));
            } else if (data.length === 0) {
                setDocument(collectionName, docId, defaultValue);
            }
            setIsInitialized(true);
        }
    }, [collectionName, docId, loading, data, isInitialized, defaultValue]);

    const handleSave = useCallback(() => {
        if (isInitialized) {
            const { id, ...dataToSave } = state;
            updateDocument(collectionName, docId, dataToSave);
        }
    }, [state, collectionName, docId, isInitialized]);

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

    const [salaryConfig, setSalaryConfig, saveSalaryConfig] = usePersistentSingleDocState<SalaryConfig>('salaryConfig', 'main', initialSalaryConfig);

    const [newBreakName, setNewBreakName] = useState('');
    const [newBreakStartTime, setNewBreakStartTime] = useState('');
    const [newBreakEndTime, setNewBreakEndTime] = useState('');

    const [payslipSettings, setPayslipSettings, savePayslipSettings] = usePersistentSingleDocState<PayslipSettings & { id: string }>('payslipSettings', 'main', initialPayslipSettings);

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

    const handleSalaryConfigChange = (category: 'divisors' | 'premiums', key: string, value: string) => {
        const numValue = Number(value);
        if (!isNaN(numValue)) {
            setSalaryConfig(prev => ({
                ...prev,
                [category]: {
                    ...prev[category],
                    [key]: numValue
                }
            }));
        }
    };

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

    const handleSaveAllSettings = (section: string) => {
        if (['Salary', 'Payroll', 'Schedules'].includes(section)) saveSalaryConfig();
        if (section === 'Payslip') savePayslipSettings();

        const { id, update } = toast({
            title: (
                <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Saving {section} Settings...</span></div>
            ),
            description: "Your changes are being updated.",
        });

        setTimeout(() => {
            update({
                id,
                title: (<div className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" /><span>Settings Saved</span></div>
                ),
                description: `Your ${section.toLowerCase()} configurations have been successfully updated.`,
            });
        }, 1500);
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
                    <Card>
                        <CardHeader>
                            <CardTitle>Payslip Configuration</CardTitle>
                            <CardDescription>Customize the appearance and content of employee payslips.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="flex items-center space-x-4 rounded-md border p-4">
                                <div className="flex-1 space-y-1">
                                    <p className="text-sm font-medium leading-none">Company Logo</p>
                                    <p className="text-sm text-muted-foreground">Display the company logo at the top of the payslip.</p>
                                </div>
                                <Switch checked={payslipSettings.showCompanyLogo} onCheckedChange={(checked) => handlePayslipSettingChange('showCompanyLogo', checked)} />
                            </div>
                            <div className="flex items-center space-x-4 rounded-md border p-4">
                                <div className="flex-1 space-y-1">
                                    <p className="text-sm font-medium leading-none">YTD Totals</p>
                                    <p className="text-sm text-muted-foreground">Include Year-to-Date earnings and deductions.</p>
                                </div>
                                <Switch checked={payslipSettings.showYtdTotals} onCheckedChange={(checked) => handlePayslipSettingChange('showYtdTotals', checked)} />
                            </div>
                            <div className="flex items-center space-x-4 rounded-md border p-4">
                                <div className="flex-1 space-y-1">
                                    <p className="text-sm font-medium leading-none">Leave Balances</p>
                                    <p className="text-sm text-muted-foreground">Show remaining leave balances on the payslip.</p>
                                </div>
                                <Switch checked={payslipSettings.showLeaveBalances} onCheckedChange={(checked) => handlePayslipSettingChange('showLeaveBalances', checked)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="payslip-footer">Payslip Footer Message</Label>
                                <Textarea id="payslip-footer" value={payslipSettings.footerMessage || ''} onChange={(e) => handlePayslipSettingChange('footerMessage', e.target.value)} placeholder="e.g., Thank you for your hard work!" />
                            </div>
                        </CardContent>
                        <CardFooter>
                            <Button onClick={() => handleSaveAllSettings('Payslip')}>Save Payslip Settings</Button>
                        </CardFooter>
                    </Card>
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
