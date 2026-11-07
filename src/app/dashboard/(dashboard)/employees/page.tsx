
'use client';

import { StatCard } from '@/components/stat-card';

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { MoreHorizontal, PlusCircle, Trash2, Search, Printer, FileText, Calendar, WalletCards, Upload, Building2, Download, Users, UserCheck, Loader2, CheckCircle, Edit, UserX, Briefcase, Info, TrendingUp, TrendingDown, DollarSign, University, Link as LinkIcon, Mail, Phone, Home, Heart, Flag, FileUp, FileDown, Edit2, Eye, UserMinus, UserPlus } from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { useCollection, updateDocument, deleteDocument, writeBatchOperation } from '@/lib/firestore';
import { useAuthPermission } from '@/hooks/useAuthPermission';
import { useEmployeeForm, type EmployeeFormData, type Employee } from '@/hooks/useEmployeeForm';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import { EmployeeView } from '@/components/employee-view';
import { EmployeeForm } from '@/components/employee-form';
import { Separator } from '@/components/ui/separator';
import { format } from 'date-fns';
import Link from 'next/link';
import { getEmployeePermalink } from '@/lib/employeePermalink';
import { DEFAULT_EMPLOYEE_PASSWORD } from '@/lib/data';

export default function EmployeesPage() {
    const { hasPermission } = useAuthPermission();
    const canManageEmployees = hasPermission('employees:write');
    const { data: employees, loading: loadingEmployees } = useCollection<Employee>('employees');
    const { data: users } = useCollection<any>('users');
    const { data: roles } = useCollection<any>('roles');
    const { data: departments } = useCollection<any>('departments');
    const { data: designations } = useCollection<any>('designations');
    const { data: shifts } = useCollection<any>('shifts');
    const { data: leaveTypes } = useCollection<any>('leaveTypes');
    const { data: allowanceOptions } = useCollection<any>('allowances');
    const { data: deductionOptions } = useCollection<any>('deductions');
    const { data: loanOptions } = useCollection<any>('loans');
    const { data: salaryConfigData } = useCollection<any>('salaryConfig');
    const { data: systemSettingsData } = useCollection<any>('settings');
    const { data: dailyAttendance } = useCollection<any>('dailyAttendance');
    const { signup } = useAuth();
    const [formData, setFormData] = useState<EmployeeFormData>({});

    // Filters and search state
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState('all');
    const [filterShift, setFilterShift] = useState('all');
    const [filterDepartment, setFilterDepartment] = useState('all');

    // Bulk action state
    const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
    const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);
    const [newBulkShift, setNewBulkShift] = useState('');

    const { toast } = useToast();

    const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
    const [dialogMode, setDialogMode] = useState<'add' | 'edit' | 'view' | 'deactivate' | null>(null);
    const [employeeToDelete, setEmployeeToDelete] = useState<Employee | null>(null);

    const systemSettings = useMemo(() => systemSettingsData?.find(s => s.id === 'main') || {}, [systemSettingsData]);

    const {
        salaryConfig,
    } = useEmployeeForm({
        formData: formData,
        setFormData: setFormData,
        departments: departments || [],
        designations: designations || [],
        leaveTypes: leaveTypes || [],
        allowanceOptions: allowanceOptions || [],
        deductionOptions: deductionOptions || [],
        loanOptions: loanOptions || [],
        salaryConfigData: salaryConfigData || [],
        toast,
    });

    const filteredEmployees = useMemo(() => {
        if (!employees) return [];
        return employees.filter(emp => {
            const searchMatch = (emp.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                (emp.employeeId || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                (emp.empNo || '').toLowerCase().includes(searchTerm.toLowerCase());
            const statusMatch = filterStatus === 'all' || emp.status === filterStatus;
            const shiftMatch = filterShift === 'all' || emp.shift === filterShift;
            const departmentMatch = filterDepartment === 'all' || emp.departmentId === filterDepartment;
            return searchMatch && statusMatch && shiftMatch && departmentMatch;
        }).sort((a, b) => {
            const numA = parseInt((a.employeeId || '0').replace(/[^0-9]/g, ''), 10);
            const numB = parseInt((b.employeeId || '0').replace(/[^0-9]/g, ''), 10);
            return numA - numB;
        });
    }, [employees, searchTerm, filterStatus, filterShift, filterDepartment]);

    const getAlphalistStatus = (employee: Employee): 'Completed' | 'Incomplete' => {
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
            return 'Completed';
        }
        return 'Incomplete';
    };

    const handleSelectRow = (employeeId: string) => {
        setSelectedEmployeeIds(prev =>
            prev.includes(employeeId)
                ? prev.filter(id => id !== employeeId)
                : [...prev, employeeId]
        );
    }

    const handleSelectAll = (checked: boolean | 'indeterminate') => {
        if (checked === true) {
            setSelectedEmployeeIds(filteredEmployees.map((emp: any) => emp.id));
        } else {
            setSelectedEmployeeIds([]);
        }
    }

    const isAllFilteredSelected = filteredEmployees.length > 0 && selectedEmployeeIds.length === filteredEmployees.length && filteredEmployees.every(emp => selectedEmployeeIds.includes(emp.id));
    const isSomeFilteredSelected = selectedEmployeeIds.length > 0 && !isAllFilteredSelected;

    const handleBulkSaveChanges = () => {
        if (selectedEmployeeIds.length === 0 || !newBulkShift) return;

        const { id: toastId, update } = toast({
            title: <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Updating Shifts...</span></div>,
            description: `Applying new shift to ${selectedEmployeeIds.length} employees.`
        });

        const updatePromises = selectedEmployeeIds.map(id => {
            const currentEmployee = employees.find(emp => emp.id === id);
            if (currentEmployee) {
                return updateDocument('employees', id, { previousShift: currentEmployee.shift, shift: newBulkShift });
            }
            return Promise.resolve();
        });

        Promise.all(updatePromises).then(() => {
            setTimeout(() => {
                update({
                    id: toastId,
                    title: <div className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" /><span>Shifts Updated</span></div>,
                    description: `Shift updated for ${selectedEmployeeIds.length} employees.`
                });
                setIsBulkDialogOpen(false);
                setSelectedEmployeeIds([]);
                setNewBulkShift('');
            }, 1000)
        }).catch(error => {
            update({ id: toastId, title: 'Error', description: 'Failed to update shifts.', variant: 'destructive' });
        });
    }

    const handleShiftChange = useCallback(async (employeeId: string, newShift: string) => {
        const employee = employees.find(emp => emp.id === employeeId);
        if (!employee) return;

        const { id: toastId, update } = toast({
            title: <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Updating Shift...</span></div>,
            description: `Changing shift for ${employee.name}.`,
        });

        try {
            await updateDocument('employees', employeeId, { shift: newShift, previousShift: employee.shift });
            setTimeout(() => {
                update({
                    id: toastId,
                    title: <div className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" /><span>Shift Updated</span></div>,
                    description: `${employee.name}'s shift is now ${newShift}.`,
                });
            }, 1000);
        } catch (error) {
            update({ id: toastId, variant: 'destructive', title: 'Error', description: 'Could not update shift.' });
        }
    }, [employees, toast]);

    const generateNewEmployeeId = () => {
        if (!employees) return '';
        const prefix = systemSettings.employeePrefix || 'YMP-EMP-';
        const lastEmployeeIdNumber = employees.reduce((maxId, emp) => {
            if (emp && emp.employeeId && emp.employeeId.startsWith(prefix)) {
                const numPart = emp.employeeId.substring(prefix.length).replace('-', '');
                const idNumber = parseInt(numPart, 10);
                if (!isNaN(idNumber)) {
                    return Math.max(maxId, idNumber);
                }
            }
            return maxId;
        }, 0);
        return `${prefix}${String(lastEmployeeIdNumber + 1).padStart(3, '0')}`;
    };

    const handleOpenDialog = (mode: 'add' | 'edit' | 'view' | 'deactivate', employee?: Employee) => {
        setDialogMode(mode);
        setSelectedEmployee(employee || null);
        if (mode === 'add') {
            const newId = generateNewEmployeeId();
            const employeeRole = roles?.find(r => r.name === 'Employee');
            setFormData({
                employeeId: newId,
                status: 'Active',
                salaryType: "Semi-Monthly",
                shift: "Not Assigned",
                assignedAllowances: [],
                assignedDeductions: [],
                assignedLoans: [],
                roleId: employeeRole ? employeeRole.id : '',
                leaveBalances: {},
                employmentType: 'Regular',
                profilePicture: '',
                dob: '',
            });
        } else if ((mode === 'edit' || mode === 'view') && employee) {
            setFormData({
                ...employee,
                assignedAllowances: JSON.parse(JSON.stringify(employee.assignedAllowances || [])),
                assignedDeductions: JSON.parse(JSON.stringify(employee.assignedDeductions || [])),
                assignedLoans: JSON.parse(JSON.stringify(employee.assignedLoans || [])),
            });
        }
    };

    const handleCloseDialog = () => {
        setDialogMode(null);
        setSelectedEmployee(null);
    };

    const handleSaveEmployee = async () => {
        const { id: toastId, update } = toast({
            title: (
                <div className="flex items-center gap-2">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Saving Employee...</span>
                </div>
            ),
            description: `Saving information for ${formData.name}.`,
        });

        try {
            const selectedDepartment = departments?.find(d => d.id === formData.departmentId);
            const selectedDesignation = designations?.find(d => d.id === formData.designationId);
            const employeeRole = roles?.find(r => r.id === formData.roleId);

            const employeeData = {
                ...formData,
                role: employeeRole ? employeeRole.name : 'Employee',
                department: selectedDepartment ? selectedDepartment.name : '',
                designation: selectedDesignation ? selectedDesignation.name : '',
            };

            if (dialogMode === 'add') {
                if (!employeeData.email || !employeeData.name) {
                    throw new Error('Email and Name are required.');
                }

                const normalizedEmail = employeeData.email.trim().toLowerCase();
                employeeData.email = normalizedEmail;
                const signupResult = await signup(normalizedEmail, DEFAULT_EMPLOYEE_PASSWORD, employeeData.name, {
                    ...employeeData,
                    mustChangePassword: true,
                });

                if (signupResult?.error) {
                    throw new Error(signupResult.error);
                }

            } else if (dialogMode === 'edit' && selectedEmployee) {
                const { id, ...dataToUpdate } = employeeData;
                await updateDocument('employees', selectedEmployee.id, dataToUpdate as any);

                const userToUpdate = users?.find(u => u.email === selectedEmployee.email);
                if (userToUpdate) {
                    await updateDocument('users', userToUpdate.id, {
                        name: employeeData.name,
                        email: employeeData.email,
                        roleId: employeeData.roleId,
                        dob: employeeData.dob,
                        profilePicture: employeeData.profilePicture
                    });
                }
            }

            setTimeout(() => {
                update({
                    id: toastId,
                    title: (
                        <div className="flex items-center gap-2">
                            <CheckCircle className="h-5 w-5 text-green-600" />
                            <span>Employee Saved</span>
                        </div>
                    ),
                    description: dialogMode === 'add'
                        ? `${formData.name} can now sign in with ${employeeData.email} and the default password ${DEFAULT_EMPLOYEE_PASSWORD}. They will be prompted to change it.`
                        : `${formData.name}'s information has been saved.`,
                });
                handleCloseDialog();
            }, 1000);
        } catch (error: any) {
            update({
                id: toastId,
                variant: 'destructive',
                title: 'Error',
                description: error instanceof Error ? error.message : 'An unexpected error occurred.',
            });
        }
    };

    const handleDeactivateToggle = async () => {
        if (!selectedEmployee) return;
        const newStatus = (selectedEmployee.status === 'Active' || selectedEmployee.status === 'On Leave') ? 'Inactive' : 'Active';

        try {
            await updateDocument('employees', selectedEmployee.id, { status: newStatus });

            const userToUpdate = users?.find(u => u.email === selectedEmployee.email);
            if (userToUpdate) {
                const newUserStatus = newStatus === 'Active' ? 'active' : 'inactive';
                await updateDocument('users', userToUpdate.id, { status: newUserStatus });
            }

            toast({ title: 'Status Updated', description: `${selectedEmployee.name} is now ${newStatus}.` });
            handleCloseDialog();
        } catch (e) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not update status.' });
        }
    };

    const handleDeleteEmployee = async () => {
        if (!employeeToDelete) return;
        try {
            await deleteDocument('employees', employeeToDelete.id);

            const userToDelete = users?.find(u => u.email === employeeToDelete.email);
            if (userToDelete) {
                await deleteDocument('users', userToDelete.id);
            }

            toast({
                variant: 'destructive',
                title: "Employee Removed",
                description: `${employeeToDelete.name} has been permanently removed from the system.`
            });
            setEmployeeToDelete(null);
        } catch (e) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not delete employee.' });
        }
    }

    const kpiData = useMemo(() => {
        if (!employees) return { active: 0, inactive: 0, onLeave: 0, present: 0, absent: 0 };
        const active = employees.filter(e => e.status === 'Active').length;
        const inactive = employees.filter(e => e.status === 'Inactive').length;
        const onLeave = employees.filter(e => e.status === 'On Leave').length;

        const todayKey = format(new Date(), 'yyyy-MM-dd');
        const todaysRecords = dailyAttendance?.find((rec: any) => rec.id === todayKey) || {};
        const present = Object.keys(todaysRecords).filter(key => key !== 'id' && todaysRecords[key]?.clockIn).length;

        const relevantEmployees = employees.filter(e => e.status !== 'Inactive');
        const absent = relevantEmployees.length - present;

        return { active, inactive, onLeave, present, absent };
    }, [employees, dailyAttendance]);

    return (
        <>
            <div className="space-y-6">
                <Card className="bg-gradient-to-br from-card to-card/60">
                    <CardHeader className="space-y-4">
                        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                            <div>
                                <CardTitle className="text-2xl">Employee Database</CardTitle>
                                <CardDescription>Manage your company's employee data.</CardDescription>
                            </div>
                            {canManageEmployees && (
                                <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 md:flex md:w-auto">
                                    <Button asChild className='w-full rounded-full bg-primary text-white shadow-sm transition-shadow hover:bg-primary/90 hover:shadow-md md:w-auto'>
                                        <Link href="/dashboard/alphalist">
                                            <FileText className="mr-2 h-4 w-4" /> Alphalist Report
                                        </Link>
                                    </Button>
                                    <Button onClick={() => handleOpenDialog('add')} className='w-full rounded-full bg-success text-white shadow-sm transition-shadow hover:bg-success/90 hover:shadow-md md:w-auto'>
                                        <PlusCircle className="mr-2 h-4 w-4" /> Add Employee
                                    </Button>
                                </div>
                            )}
                        </div>
                        <div className="grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-5 pt-4">
                            <StatCard title="Active" value={<>{kpiData.active}</>} icon={UserPlus} color="text-success" />
                            <StatCard title="Inactive" value={<>{kpiData.inactive}</>} icon={UserMinus} color="text-destructive" />
                            <StatCard title="Present" value={<>{kpiData.present}</>} icon={UserCheck} color="text-info" />
                            <StatCard title="Absent" value={<>{kpiData.absent}</>} icon={UserX} color="text-primary" />
                            <StatCard title="On Leave" value={<>{kpiData.onLeave}</>} icon={Calendar} color="text-warning" />
                        </div>
                        <div className='flex flex-col items-stretch gap-2 pt-4 md:flex-row md:items-center'>
                            <div className="relative w-full md:flex-grow">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                                <Input
                                    placeholder="Search by name, Employee ID, or Emp. No..."
                                    className="pl-10 text-sm rounded-full"
                                    value={searchTerm}
                                    onChange={e => setSearchTerm(e.target.value)}
                                />
                            </div>
                            <Select value={filterStatus} onValueChange={setFilterStatus}>
                                <SelectTrigger className="w-full md:w-[180px] rounded-full text-sm"><SelectValue placeholder="Filter by status" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Statuses</SelectItem>
                                    <SelectItem value="Active">Active</SelectItem>
                                    <SelectItem value="Inactive">Inactive</SelectItem>
                                    <SelectItem value="On Leave">On Leave</SelectItem>
                                </SelectContent>
                            </Select>
                            <Select value={filterShift} onValueChange={setFilterShift}>
                                <SelectTrigger className="w-full md:w-[180px] rounded-full text-sm"><SelectValue placeholder="Filter by shift" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Shifts</SelectItem>
                                    {(shifts || []).map(s => <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            <Select value={filterDepartment} onValueChange={setFilterDepartment}>
                                <SelectTrigger className="w-full md:w-[180px] rounded-full text-sm"><SelectValue placeholder="Filter by section" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Sections</SelectItem>
                                    {(departments || []).map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            {selectedEmployeeIds.length > 0 && (
                                <Button variant="outline" onClick={() => setIsBulkDialogOpen(true)} className="rounded-full text-sm">
                                    <Edit2 className="mr-2 h-4 w-4" />
                                    Change Shift ({selectedEmployeeIds.length})
                                </Button>
                            )}
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    {canManageEmployees && (
                                        <TableHead className="w-[50px] uppercase text-[14px] text-primary font-medium">
                                            <Checkbox
                                                checked={isAllFilteredSelected ? true : (isSomeFilteredSelected ? "indeterminate" : false)}
                                                onCheckedChange={(checked) => handleSelectAll(checked)}
                                                aria-label="Select all"
                                            />
                                        </TableHead>
                                    )}
                                    <TableHead className="uppercase text-[14px] text-primary font-medium">Name</TableHead>
                                    <TableHead className="uppercase text-[14px] text-primary font-medium">Position</TableHead>
                                    <TableHead className="uppercase text-[14px] text-primary font-medium">Date Hired</TableHead>
                                    <TableHead className="uppercase text-[14px] text-primary font-medium">Work Shift</TableHead>
                                    <TableHead className="uppercase text-[14px] text-primary font-medium">Status</TableHead>
                                    <TableHead className="uppercase text-[14px] text-primary font-medium">Alphalist</TableHead>
                                    <TableHead className="text-right uppercase text-[14px] text-primary font-medium">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredEmployees.map((employee) => {
                                    const alphalistStatus = getAlphalistStatus(employee);
                                    return (
                                        <TableRow key={employee.id} data-state={selectedEmployeeIds.includes(employee.id) && "selected"}>
                                            {canManageEmployees && (
                                                <TableCell>
                                                    <Checkbox
                                                        checked={selectedEmployeeIds.includes(employee.id)}
                                                        onCheckedChange={() => handleSelectRow(employee.id)}
                                                        aria-label={`Select ${employee.name}`}
                                                    />
                                                </TableCell>
                                            )}
                                            <TableCell>
                                                <div className="flex items-center gap-3">
                                                    <Avatar className="rounded-lg">
                                                        <AvatarImage src={employee.profilePicture} alt={employee.name || ''} data-ai-hint="person face" />
                                                        <AvatarFallback className="rounded-lg">{(employee.name || '').split(' ').map(n => n[0]).join('')}</AvatarFallback>
                                                    </Avatar>
                                                    <div>
                                                        <Link 
                                                            href={getEmployeePermalink(employee)}
                                                            className="font-medium hover:underline hover:text-primary transition-colors cursor-pointer"
                                                        >
                                                            {employee.name}
                                                        </Link>
                                                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                            <span>{employee.employeeId}</span>
                                                            <Separator orientation="vertical" className="h-3" />
                                                            <span>Emp. No. {employee.empNo || 'N/A'}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="capitalize text-xs">{employee.designation}</div>
                                                <div className="capitalize text-xs text-muted-foreground">{employee.department}</div>
                                            </TableCell>
                                            <TableCell>
                                                {employee.dateOfJoining ? format(new Date(employee.dateOfJoining), 'MMM dd, yyyy') : 'N/A'}
                                            </TableCell>
                                            <TableCell>
                                                <Select value={employee.shift} onValueChange={(newShift) => handleShiftChange(employee.id, newShift)}>
                                                    <SelectTrigger
                                                        className={cn(
                                                            "h-9 font-medium text-xs w-auto rounded-full shadow-sm text-white",
                                                        )}
                                                        style={{
                                                            backgroundColor: employee.shift === 'Day Shift' ? 'hsl(var(--primary))' : employee.shift === 'Night Shift' ? 'hsl(var(--accent))' : undefined
                                                        }}
                                                    >
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {(shifts || []).map(s => <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant={employee.status === 'Active' ? 'secondary' : 'outline'} className={cn('font-normal rounded-full', employee.status === 'Active' ? 'bg-green-100 text-green-800' : employee.status === 'On Leave' ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-700')}>
                                                    {employee.status}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline" className={cn('rounded-full', alphalistStatus === 'Completed' ? 'text-green-700 border-green-300' : 'text-warning border-warning/30')}>
                                                    {alphalistStatus}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end">
                                                        <DropdownMenuItem asChild>
                                                            <Link href={getEmployeePermalink(employee)} className="flex items-center cursor-pointer">
                                                                <LinkIcon className="mr-2 h-4 w-4" /> Personal Account Page
                                                            </Link>
                                                        </DropdownMenuItem>
                                                        <DropdownMenuItem onClick={() => handleOpenDialog('view', employee)}>
                                                            <Eye className="mr-2 h-4 w-4" /> View Details
                                                        </DropdownMenuItem>
                                                        <DropdownMenuItem onClick={() => handleOpenDialog('edit', employee)}>
                                                            <Edit className="mr-2 h-4 w-4" /> Edit
                                                        </DropdownMenuItem>
                                                        <DropdownMenuItem onClick={() => handleOpenDialog('deactivate', employee)}>
                                                            <UserX className="mr-2 h-4 w-4" /> {employee.status === 'Active' ? 'Deactivate' : 'Activate'}
                                                        </DropdownMenuItem>
                                                        <DropdownMenuSeparator />
                                                        <DropdownMenuItem onClick={() => setEmployeeToDelete(employee)} className="text-destructive focus:text-destructive">
                                                            <Trash2 className="mr-2 h-4 w-4" /> Delete
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                                {filteredEmployees.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={8} className="h-24 text-center">
                                            No employees found.
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>

            <Dialog open={dialogMode !== null && dialogMode !== 'deactivate'} onOpenChange={handleCloseDialog}>
                <DialogContent className="max-w-[950px]">
                    {dialogMode === 'view' && selectedEmployee ? (
                        <EmployeeView
                            employee={selectedEmployee}
                            leaveTypes={leaveTypes || []}
                            onEdit={() => handleOpenDialog('edit', selectedEmployee)}
                            onDeactivate={() => handleOpenDialog('deactivate', selectedEmployee)}
                            onDelete={() => {
                                handleCloseDialog();
                                setEmployeeToDelete(selectedEmployee);
                            }}
                        />
                    ) : (
                        <EmployeeForm
                            mode={dialogMode as 'add' | 'edit'}
                            formData={formData}
                            setFormData={setFormData}
                            onSave={handleSaveEmployee}
                            onClose={handleCloseDialog}
                            canManage={canManageEmployees}
                        />
                    )}
                </DialogContent>
            </Dialog>

            <AlertDialog open={dialogMode === 'deactivate'} onOpenChange={handleCloseDialog}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will {selectedEmployee?.status === 'Active' ? 'deactivate' : 'activate'} the employee: <span className="font-semibold">{selectedEmployee?.name}</span>.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogAction onClick={handleDeactivateToggle} className={selectedEmployee?.status !== 'Active' ? 'bg-green-600 hover:bg-green-700' : 'bg-destructive hover:bg-destructive/90'}>
                            {selectedEmployee?.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </AlertDialogAction>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={!!employeeToDelete} onOpenChange={() => setEmployeeToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. This will permanently remove <span className="font-semibold">{employeeToDelete?.name}</span> from the system.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogAction onClick={handleDeleteEmployee} className="bg-destructive hover:bg-destructive/90">
                            Delete
                        </AlertDialogAction>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={isBulkDialogOpen} onOpenChange={setIsBulkDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Bulk Change Shift</DialogTitle>
                        <DialogDescription>
                            Assign a new shift to all {selectedEmployeeIds.length} selected employees.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="p-4 space-y-2">
                        <Select value={newBulkShift} onValueChange={setNewBulkShift}>
                            <SelectTrigger id="bulk-shift"><SelectValue placeholder="Select a new shift" /></SelectTrigger>
                            <SelectContent>
                                {(shifts || []).map(s => <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <DialogFooter>
                        <Button onClick={handleBulkSaveChanges}>
                            Save Changes
                        </Button>
                        <Button variant="destructive" className="bg-destructive text-white hover:bg-destructive/90" onClick={() => setIsBulkDialogOpen(false)}>Cancel</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}


