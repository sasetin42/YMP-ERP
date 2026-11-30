
'use client';

import { useState, useMemo, useCallback, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';

// Define types based on their usage in the employees page component
export interface Employee {
    id: string;
    employeeId: string;
    empNo?: string;
    name: string;
    email: string;
    phone: string;
    dob: string;
    address: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    sss: string;
    philhealth: string;
    pagibig: string;
    tin: string;
    departmentId: string;
    department?: string;
    designationId: string;
    designation?: string;
    dateOfJoining: string;
    employmentType: 'Regular' | 'Proby';
    shift: string;
    /** Optional per-employee window that overrides the shift template and company defaults. */
    shiftStartTime?: string;
    shiftEndTime?: string;
    salary: number;
    salaryType: 'Monthly' | 'Semi-Monthly' | 'Weekly' | 'Daily';
    bankName: string;
    accountNumber: string;
    status: 'Active' | 'Inactive' | 'On Leave';
    role: string;
    roleId: string;
    leaveBalances: Record<string, number>;
    assignedAllowances: any[];
    assignedDeductions: any[];
    assignedLoans: AssignedLoan[];
    profilePicture?: string;
    isSystemAccount?: boolean;
    gender?: 'Male' | 'Female';
    maritalStatus?: 'Single' | 'Married' | 'Widowed';
    accountHolderName?: string;
    accountType?: 'Savings' | 'Checking';
    weeklySalary?: number;
    dailyRate?: number;
    hourlyRate?: number;
    monthlyBasicSalary?: number;
    overtimePay?: number;
}

export interface AssignedLoan {
    id: number; // Unique within the BOM, e.g., timestamp
    loanTypeId: string;
    principalAmount: number;
    loanTerm: number; // in months
    monthlyAmortization: number;
    startDate: string; // YYYY-MM-DD
    paidAmount: number;
    status: 'Active' | 'Paid';
    name: string; // Denormalized
}


export type EmployeeFormData = Partial<Employee>;

interface UseEmployeeFormProps {
    formData: EmployeeFormData | null;
    setFormData: React.Dispatch<React.SetStateAction<EmployeeFormData>>;
    departments: any[];
    designations: any[];
    leaveTypes: any[];
    allowanceOptions: any[];
    deductionOptions: any[];
    loanOptions: any[];
    salaryConfigData: any[];
    toast: ReturnType<typeof useToast>['toast'];
}

export const useEmployeeForm = ({
    formData,
    setFormData,
    departments,
    designations,
    leaveTypes,
    allowanceOptions,
    deductionOptions,
    loanOptions,
    salaryConfigData,
    toast
}: UseEmployeeFormProps) => {
    const [newLeaveTypeId, setNewLeaveTypeId] = useState('');
    const [newAllowance, setNewAllowance] = useState<{ typeId: string; amount: string; kind: 'Fixed' | 'Percentage' }>({ typeId: '', amount: '', kind: 'Fixed' });
    const [newDeduction, setNewDeduction] = useState<{ typeId: string; amount: string; kind: 'Fixed' | 'Percentage' }>({ typeId: '', amount: '', kind: 'Fixed' });
    const [newLoan, setNewLoan] = useState({ typeId: '', principal: '', term: '', startDate: '' });

    const salaryConfig = useMemo(() => salaryConfigData?.[0] || {
        divisors: { Monthly: 21.67, Weekly: 5 },
        premiums: { overtime: 25 },
        workHoursPerDay: 8
    }, [salaryConfigData]);

    const calculatedRates = useMemo(() => {
        if (!formData) return { monthlyBasicSalary: 0, dailyRate: 0, hourlyRate: 0, overtimePay: 0 };
        const salary = formData.salary || 0;
        if (!salaryConfig?.divisors || !formData.salaryType) return { monthlyBasicSalary: 0, dailyRate: 0, hourlyRate: 0, overtimePay: 0 };
        
        let monthlyBasicSalary = 0;
        switch (formData.salaryType) {
            case 'Monthly': monthlyBasicSalary = salary; break;
            case 'Semi-Monthly': monthlyBasicSalary = salary * 2; break;
            case 'Weekly': monthlyBasicSalary = (salary / salaryConfig.divisors.Weekly) * salaryConfig.divisors.Monthly; break;
            case 'Daily': monthlyBasicSalary = salary * salaryConfig.divisors.Monthly; break;
        }

        const dailyRate = monthlyBasicSalary / salaryConfig.divisors.Monthly;
        const hourlyRate = dailyRate / (salaryConfig.workHoursPerDay || 8);
        const overtimePay = hourlyRate * (1 + ((salaryConfig.premiums?.overtime || 0) / 100));

        return { monthlyBasicSalary, dailyRate, hourlyRate, overtimePay };
    }, [formData, salaryConfig]);
    
    useEffect(() => {
        if(formData){
            // Only update the calculated fields, preserving the rest of the form data
            setFormData(prev => ({
                ...prev,
                monthlyBasicSalary: calculatedRates.monthlyBasicSalary,
                dailyRate: calculatedRates.dailyRate,
                hourlyRate: calculatedRates.hourlyRate,
                overtimePay: calculatedRates.overtimePay
            }));
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [calculatedRates.monthlyBasicSalary, calculatedRates.dailyRate, calculatedRates.hourlyRate, calculatedRates.overtimePay]);

    const handleFormChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>, fieldId: keyof EmployeeFormData) => {
        const { value, type } = e.target;
        const finalValue = type === 'number' ? parseFloat(value) || 0 : value;
        setFormData(prev => ({ ...prev, [fieldId]: finalValue }));
    }, [setFormData]);

    const handleSelectChange = useCallback((field: keyof EmployeeFormData, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    }, [setFormData]);
    
    const handleImageUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = document.createElement('img');
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 512;
                let width = img.width;
                let height = img.height;

                if (width > MAX_WIDTH) {
                    height *= MAX_WIDTH / width;
                    width = MAX_WIDTH;
                }
                
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0, width, height);
                
                const webpDataUrl = canvas.toDataURL('image/webp', 0.85);
                
                const sizeInBytes = atob(webpDataUrl.split(',')[1]).length;
                setFormData(prev => ({ ...prev, profilePicture: webpDataUrl }));
                toast({
                    title: 'Image uploaded',
                    description: `Optimized to ${(sizeInBytes / 1024).toFixed(1)}KB.`,
                });
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
    }, [toast, setFormData]);
    
    const handleAddItem = useCallback((type: 'assignedAllowances' | 'assignedDeductions', typeId: string, amountStr: string, kind: 'Fixed' | 'Percentage') => {
        if (!typeId || !amountStr) return;
        const amount = parseFloat(amountStr);
        if (isNaN(amount) || amount <= 0) return;

        const options = type === 'assignedAllowances' ? allowanceOptions : deductionOptions;
        const selectedOption = options.find(opt => opt.id === typeId);
        if (!selectedOption) return;

        const newItem = { id: Date.now(), typeId, name: selectedOption.name, amount, type: kind };
        setFormData(prev => ({...prev, [type]: [...(prev[type] || []), newItem] }));
        if (type === 'assignedAllowances') setNewAllowance({ typeId: '', amount: '', kind: 'Fixed' });
        else setNewDeduction({ typeId: '', amount: '', kind: 'Fixed' });

    }, [allowanceOptions, deductionOptions, setFormData]);

    const handleRemoveItem = useCallback((type: 'assignedAllowances' | 'assignedDeductions', itemId: number) => {
        setFormData(prev => ({...prev, [type]: (prev[type] || []).filter(item => item.id !== itemId) }));
    }, [setFormData]);

    const handleAddLoan = useCallback((typeId: string, principalStr: string, termStr: string, startDate: string) => {
        const principal = parseFloat(principalStr);
        const term = parseInt(termStr, 10);
        if (!typeId || isNaN(principal) || principal <= 0 || isNaN(term) || term <= 0 || !startDate) return;

        const selectedLoan = loanOptions.find(opt => opt.id === typeId);
        if (!selectedLoan) return;

        const newLoan: AssignedLoan = {
            id: Date.now(),
            loanTypeId: typeId,
            name: selectedLoan.name,
            principalAmount: principal,
            loanTerm: term,
            monthlyAmortization: principal / term,
            startDate,
            paidAmount: 0,
            status: 'Active',
        };

        setFormData(prev => ({ ...prev, assignedLoans: [...(prev.assignedLoans || []), newLoan] }));
        setNewLoan({ typeId: '', principal: '', term: '', startDate: '' });
    }, [loanOptions, setFormData]);
    
    const handleRemoveLoan = useCallback((loanId: number) => {
        setFormData(prev => ({...prev, assignedLoans: (prev.assignedLoans || []).filter(loan => loan.id !== loanId) }));
    }, [setFormData]);
    
    const handleAddLeaveBalance = useCallback(() => {
        if (!newLeaveTypeId) return;
        const leaveType = leaveTypes.find(lt => lt.id === newLeaveTypeId);
        if (!leaveType) return;
        setFormData(prev => ({
            ...prev,
            leaveBalances: { ...(prev.leaveBalances || {}), [newLeaveTypeId]: leaveType.days || 0 }
        }));
        setNewLeaveTypeId('');
    }, [newLeaveTypeId, leaveTypes, setFormData]);
    
    const handleRemoveLeaveBalance = useCallback((leaveTypeId: string) => {
        setFormData(prev => {
            const { [leaveTypeId]: _, ...rest } = prev.leaveBalances || {};
            return { ...prev, leaveBalances: rest };
        });
    }, [setFormData]);
    
    const filteredDesignations = useMemo(() => {
        if (!formData?.departmentId) return [];
        return designations.filter(d => d.departmentId === formData.departmentId);
    }, [formData?.departmentId, designations]);

    return {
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
        salaryConfig
    };
};
