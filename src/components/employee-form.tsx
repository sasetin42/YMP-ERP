
'use client';

import React from 'react';
import { DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import QRCode from 'react-qr-code';
import { Upload, Trash2, Calendar, PlusCircle, DollarSign, TrendingUp, TrendingDown, University, Building2, User, Mail, Phone, Home, Heart, Flag, Briefcase, Clock, FileText, Info, Lock, Shield, FolderOpen, Hash, Save } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { useEmployeeForm, type EmployeeFormData, type AssignedLoan } from '@/hooks/useEmployeeForm';
import { useToast } from '@/hooks/use-toast';
import { useCollection } from '@/lib/firestore';
import { Popover, PopoverTrigger, PopoverContent } from './ui/popover';
import { Calendar as CalendarPicker } from './ui/calendar';
import { format } from 'date-fns';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';

interface EmployeeFormProps {
    mode: 'add' | 'edit';
    formData: EmployeeFormData;
    setFormData: React.Dispatch<React.SetStateAction<EmployeeFormData>>;
    onSave: () => void;
    onClose: () => void;
    canManage: boolean;
}

const RequiredLabel = ({ children, htmlFor, icon }: { children: React.ReactNode, htmlFor?: string, icon?: React.ElementType }) => (
  <Label htmlFor={htmlFor} icon={icon}>
    {children} <span className="text-red-500">*</span>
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
    
    const fileInputRef = React.useRef<HTMLInputElement>(null);
    const { toast } = useToast();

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
        newAllowance, setNewAllowance,
        newDeduction, setNewDeduction,
        newLoan, setNewLoan,
        calculatedRates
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

    return (
        <>
            <DialogHeader className="shrink-0 pb-0.5">
                <DialogTitle className="text-base sm:text-[17px]">{mode === 'add' ? 'Add New Employee' : `Edit Employee: ${formData.name}`}</DialogTitle>
                <DialogDescription className="text-[12px]">
                    Manage employee information. Fields marked with <span className="text-red-500">*</span> are required.
                </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 py-2 pr-2">
                <div className="rounded-lg bg-muted/50 p-3">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <Avatar className="h-16 w-16">
                                <AvatarImage src={formData.profilePicture} />
                                <AvatarFallback>{(formData.name || '').split(' ').map(n=>n[0]).join('')}</AvatarFallback>
                            </Avatar>
                            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => fileInputRef.current?.click()}>
                                <Upload className="mr-1.5 h-3.5 w-3.5" />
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
                        <div className="rounded-lg border bg-white p-1.5">
                            <QRCode value={formData.empNo || formData.employeeId || ''} size={64} />
                        </div>
                    </div>
                </div>

                <Tabs defaultValue="personal">
                    <TabsList className="grid w-full grid-cols-4 gap-1 rounded-xl border border-border/60 bg-muted/60 p-1 sm:grid-cols-7" style={{ display: 'grid' }}>
                        <TabsTrigger value="personal" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5"><User />Personal</TabsTrigger>
                        <TabsTrigger value="company" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5"><Building2 />Company</TabsTrigger>
                        <TabsTrigger value="salary" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5"><DollarSign />Salary</TabsTrigger>
                        <TabsTrigger value="allowances" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5"><TrendingUp />Allowances</TabsTrigger>
                        <TabsTrigger value="deductions" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5"><TrendingDown />Deductions</TabsTrigger>
                        <TabsTrigger value="loans" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5"><University />Loans</TabsTrigger>
                        <TabsTrigger value="documents" className="h-9 w-full gap-1.5 rounded-lg px-1.5 text-[10px] sm:text-[11px] [&_svg]:size-3.5"><FileText />Documents</TabsTrigger>
                    </TabsList>
                    <TabsContent value="personal" className="pt-3 space-y-3">
                         <Card>
                            <CardHeader className="pb-3"><CardTitle className="text-sm">Basic Information</CardTitle></CardHeader>
                            <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="empNo" icon={Hash}>Emp. No.</Label>
                                    <Input id="empNo" value={formData.empNo || ''} readOnly disabled className="bg-muted/70 font-mono font-semibold" />
                                    <p className="text-[10px] text-muted-foreground">Auto-generated unique reference. This cannot be edited.</p>
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                    <RequiredLabel htmlFor="name" icon={User}>Full Name</RequiredLabel>
                                    <Input id="name" value={formData.name || ''} onChange={(e) => handleFormChange(e, 'name')} placeholder="e.g., Juan Dela Cruz" />
                                </div>
                            </CardContent>
                         </Card>
                         <Card>
                             <CardHeader className="pb-3"><CardTitle className="text-sm">Contact & Personal Details</CardTitle></CardHeader>
                             <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2 lg:col-span-2"><RequiredLabel htmlFor="email" icon={Mail}>Email</RequiredLabel><Input id="email" type="email" value={formData.email || ''} onChange={(e) => handleFormChange(e, 'email')} placeholder="e.g., juan.delacruz@example.com" /></div>
                                <div className="space-y-2 lg:col-span-2"><Label htmlFor="phone" icon={Phone}>Phone</Label><Input id="phone" value={formData.phone || ''} onChange={(e) => handleFormChange(e, 'phone')} placeholder="e.g., 09171234567" /></div>
                                <div className="space-y-2"><Label htmlFor="dob" icon={Calendar}>Date of Birth</Label><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start text-left font-normal"><Calendar className="mr-2 h-4 w-4" />{formData.dob ? format(new Date(formData.dob), 'PPP') : <span>Pick a date</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><CalendarPicker mode="single" selected={formData.dob ? new Date(formData.dob) : undefined} onSelect={(date) => handleSelectChange('dob', date ? format(date, 'yyyy-MM-dd') : '')} captionLayout="dropdown-buttons" fromYear={1960} toYear={new Date().getFullYear()} initialFocus /></PopoverContent></Popover></div>
                                <div className="space-y-2"><Label htmlFor="gender" icon={User}>Gender</Label><Select value={formData.gender} onValueChange={(v) => handleSelectChange('gender', v)}><SelectTrigger><SelectValue placeholder="Select gender"/></SelectTrigger><SelectContent><SelectItem value="Male">Male</SelectItem><SelectItem value="Female">Female</SelectItem></SelectContent></Select></div>
                                <div className="space-y-2"><Label htmlFor="maritalStatus" icon={Heart}>Marital Status</Label><Select value={formData.maritalStatus} onValueChange={(v) => handleSelectChange('maritalStatus', v)}><SelectTrigger><SelectValue placeholder="Select marital status"/></SelectTrigger><SelectContent><SelectItem value="Single">Single</SelectItem><SelectItem value="Married">Married</SelectItem><SelectItem value="Widowed">Widowed</SelectItem></SelectContent></Select></div>
                                <div className="space-y-2 lg:col-span-4"><Label htmlFor="address" icon={Home}>Address</Label><Textarea id="address" value={formData.address || ''} onChange={(e) => handleFormChange(e, 'address')} placeholder="e.g., 123 Main St, Brgy. San Juan, Manila" /></div>
                             </CardContent>
                         </Card>
                         <Card>
                            <CardHeader className="pb-3"><CardTitle className="text-sm">Emergency Contact</CardTitle></CardHeader>
                             <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2"><Label htmlFor="emergencyContactName" icon={User}>Contact Name</Label><Input id="emergencyContactName" value={formData.emergencyContactName || ''} onChange={(e) => handleFormChange(e, 'emergencyContactName')} placeholder="e.g., Maria Dela Cruz" /></div>
                                <div className="space-y-2"><Label htmlFor="emergencyContactPhone" icon={Phone}>Contact Phone</Label><Input id="emergencyContactPhone" value={formData.emergencyContactPhone || ''} onChange={(e) => handleFormChange(e, 'emergencyContactPhone')} placeholder="e.g., 09187654321" /></div>
                            </CardContent>
                         </Card>
                         <Card>
                            <CardHeader className="pb-3"><CardTitle className="text-sm">Government IDs</CardTitle></CardHeader>
                             <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2"><Label htmlFor="tin" icon={Flag}>TIN</Label><Input id="tin" value={formData.tin || ''} onChange={(e) => handleFormChange(e, 'tin')} placeholder="e.g., 123-456-789-000" /></div>
                                <div className="space-y-2"><Label htmlFor="sss" icon={Flag}>SSS Number</Label><Input id="sss" value={formData.sss || ''} onChange={(e) => handleFormChange(e, 'sss')} placeholder="e.g., 34-1234567-8" /></div>
                                <div className="space-y-2"><Label htmlFor="philhealth" icon={Flag}>PhilHealth Number</Label><Input id="philhealth" value={formData.philhealth || ''} onChange={(e) => handleFormChange(e, 'philhealth')} placeholder="e.g., 12-345678901-2" /></div>
                                <div className="space-y-2"><Label htmlFor="pagibig" icon={Flag}>Pag-IBIG Number</Label><Input id="pagibig" value={formData.pagibig || ''} onChange={(e) => handleFormChange(e, 'pagibig')} placeholder="e.g., 1234-5678-9012" /></div>
                            </CardContent>
                         </Card>
                    </TabsContent>
                    <TabsContent value="company" className="pt-3 space-y-3">
                        <Card>
                            <CardHeader className="pb-3"><CardTitle className="text-sm">Job Information</CardTitle></CardHeader>
                            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                <div className="space-y-2"><RequiredLabel icon={Building2}>Section</RequiredLabel><Select value={formData.departmentId} onValueChange={v => { handleSelectChange('departmentId', v); handleSelectChange('designationId', ''); }}><SelectTrigger><SelectValue placeholder="Select section"/></SelectTrigger><SelectContent>{(departments || []).map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select></div>
                                <div className="space-y-2"><RequiredLabel icon={Briefcase}>Designation</RequiredLabel><Select value={formData.designationId} onValueChange={v => handleSelectChange('designationId', v)} disabled={!formData.departmentId}><SelectTrigger><SelectValue placeholder="Select designation"/></SelectTrigger><SelectContent>{filteredDesignations.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select></div>
                                <div className="space-y-2"><RequiredLabel icon={Calendar}>Date of Joining</RequiredLabel><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start text-left font-normal"><Calendar className="mr-2 h-4 w-4" />{formData.dateOfJoining ? format(new Date(formData.dateOfJoining), 'PPP') : <span>Pick a date</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><CalendarPicker mode="single" selected={formData.dateOfJoining ? new Date(formData.dateOfJoining) : undefined} onSelect={(date) => handleSelectChange('dateOfJoining', date ? format(date, 'yyyy-MM-dd') : '')} initialFocus /></PopoverContent></Popover></div>
                                <div className="space-y-2"><Label icon={FileText}>Employment Type</Label><Select value={formData.employmentType} onValueChange={(v) => handleSelectChange('employmentType', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="Regular">Regular</SelectItem><SelectItem value="Proby">Probationary</SelectItem></SelectContent></Select></div>
                                <div className="space-y-2"><RequiredLabel icon={Clock}>Work Shift</RequiredLabel><Select value={formData.shift} onValueChange={v => handleSelectChange('shift', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{(shifts || []).map(s => <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>)}</SelectContent></Select></div>
                                <div className="space-y-2"><Label icon={Lock}>User Role</Label><Select value={formData.roleId} onValueChange={v => handleSelectChange('roleId', v)} disabled><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{(roles || []).map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select></div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader><CardTitle className="text-base">Leave Balances</CardTitle></CardHeader>
                            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="p-4 border rounded-lg space-y-2">
                                    <Label>Assigned Leave Types</Label>
                                    <div className="space-y-2 max-h-48 overflow-y-auto pr-2">
                                        {Object.entries(formData.leaveBalances || {}).length > 0 ? Object.entries(formData.leaveBalances || {}).map(([leaveTypeId, days]) => (
                                            <div key={leaveTypeId} className="flex items-center justify-between p-2 bg-muted rounded-md">
                                                <div>
                                                    <p className="font-medium">{(leaveTypes || []).find(lt => lt.id === leaveTypeId)?.name}</p>
                                                    <p className="text-sm text-muted-foreground">{days as number} days</p>
                                                </div>
                                                <Button variant="ghost" size="icon" onClick={() => handleRemoveLeaveBalance(leaveTypeId)}>
                                                    <Trash2 className="h-4 w-4 text-destructive"/>
                                                </Button>
                                            </div>
                                        )) : <p className="text-sm text-center text-muted-foreground py-4">No leave types assigned.</p>}
                                    </div>
                                </div>
                                <div className="p-4 border rounded-lg space-y-4">
                                    <div className="space-y-2">
                                        <Label>Add Leave Type</Label>
                                        <Select value={newLeaveTypeId} onValueChange={setNewLeaveTypeId}>
                                            <SelectTrigger><SelectValue placeholder="Select leave type to add"/></SelectTrigger>
                                            <SelectContent>
                                                {(leaveTypes || [])
                                                    .filter(lt => !(formData.leaveBalances || {}).hasOwnProperty(lt.id))
                                                    .map(lt => <SelectItem key={lt.id} value={lt.id}>{lt.name} ({lt.days} days)</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <Button onClick={handleAddLeaveBalance} disabled={!newLeaveTypeId}>
                                        <PlusCircle className="mr-2 h-4 w-4"/>Add to Employee
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="salary" className="pt-3 space-y-3">
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Card>
                                <CardHeader><CardTitle className="text-base">Salary Details</CardTitle></CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2"><Label icon={FileText}>Salary Type</Label><Select value={formData.salaryType} onValueChange={v => handleSelectChange('salaryType', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="Monthly">Monthly</SelectItem><SelectItem value="Semi-Monthly">Semi-Monthly</SelectItem><SelectItem value="Weekly">Weekly</SelectItem><SelectItem value="Daily">Daily</SelectItem></SelectContent></Select></div>
                                        <div className="space-y-2"><Label icon={DollarSign}>Salary per Cutoff</Label><Input type="number" value={formData.salary || ''} onChange={(e) => handleFormChange(e, 'salary')} placeholder="0.00" /></div>
                                    </div>
                                </CardContent>
                            </Card>
                             <Card>
                                 <CardHeader><CardTitle className="text-base">Payslip Preview</CardTitle></CardHeader>
                                 <CardContent className="space-y-2 text-sm">
                                     <div className="flex justify-between font-medium"><span>Monthly Basic Salary:</span><span>₱{calculatedRates.monthlyBasicSalary.toFixed(2)}</span></div>
                                     <div className="flex justify-between"><span>Daily Rate:</span><span>₱{calculatedRates.dailyRate.toFixed(2)}</span></div>
                                     <div className="flex justify-between"><span>Hourly Rate:</span><span>₱{calculatedRates.hourlyRate.toFixed(3)}</span></div>
                                     <div className="flex justify-between"><span>Overtime Rate (per hr):</span><span>₱{calculatedRates.overtimePay.toFixed(3)}</span></div>
                                 </CardContent>
                             </Card>
                         </div>
                        <Card>
                            <CardHeader><CardTitle className="text-base">Bank Details</CardTitle></CardHeader>
                            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2"><Label icon={Briefcase}>Bank Name</Label><Input value={formData.bankName || ''} onChange={(e) => handleFormChange(e, 'bankName')} placeholder="e.g., BDO Unibank" /></div>
                                <div className="space-y-2"><Label icon={User}>Account Holder Name</Label><Input value={formData.accountHolderName || ''} onChange={(e) => handleFormChange(e, 'accountHolderName')} placeholder="As it appears on the account" /></div>
                                <div className="space-y-2"><Label icon={Info}>Account Number</Label><Input value={formData.accountNumber || ''} onChange={(e) => handleFormChange(e, 'accountNumber')} placeholder="e.g., 001234567890" /></div>
                                <div className="space-y-2"><Label icon={FileText}>Account Type</Label><Select value={formData.accountType} onValueChange={v => handleSelectChange('accountType', v)}><SelectTrigger><SelectValue placeholder="Select account type"/></SelectTrigger><SelectContent><SelectItem value="Savings">Savings</SelectItem><SelectItem value="Checking">Checking</SelectItem></SelectContent></Select></div>
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="allowances" className="pt-3">
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <Card>
                                <CardHeader><CardTitle className="text-base flex items-center gap-2"><TrendingUp/> Add Allowance</CardTitle></CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="space-y-2"><Label>Allowance Type</Label><Select value={newAllowance.typeId} onValueChange={v => setNewAllowance(p => ({...p, typeId: v}))}><SelectTrigger><SelectValue placeholder="Select allowance"/></SelectTrigger><SelectContent>{(allowanceOptions || []).map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent></Select></div>
                                    <div className="space-y-2"><Label>Amount</Label><Input type="number" value={newAllowance.amount} onChange={e => setNewAllowance(p => ({...p, amount: e.target.value}))} placeholder="0.00" /></div>
                                    <div className="space-y-2"><Label>Kind</Label><Select value={newAllowance.kind} onValueChange={v => setNewAllowance(p => ({...p, kind: v as any}))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="Fixed">Fixed</SelectItem><SelectItem value="Percentage">Percentage</SelectItem></SelectContent></Select></div>
                                    <Button onClick={() => handleAddItem('assignedAllowances', newAllowance.typeId, newAllowance.amount, newAllowance.kind)}>Add Allowance</Button>
                                </CardContent>
                            </Card>
                             <Card>
                                <CardHeader><CardTitle className="text-base">Assigned Allowances</CardTitle></CardHeader>
                                <CardContent className="space-y-2 max-h-60 overflow-y-auto pr-2">
                                    {(formData.assignedAllowances || []).map(item => (
                                        <div key={item.id} className="flex justify-between items-center p-2 bg-muted rounded-md">
                                            <div>
                                                <p className="font-semibold">{item.name}</p>
                                                <p className="text-sm text-muted-foreground">{item.type === 'Fixed' ? `₱${item.amount}` : `${item.amount}%`}</p>
                                            </div>
                                            <Button variant="ghost" size="icon" onClick={() => handleRemoveItem('assignedAllowances', item.id)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                        </div>
                                    ))}
                                    {(formData.assignedAllowances?.length === 0 || !formData.assignedAllowances) && <p className="text-sm text-center text-muted-foreground py-4">No allowances assigned.</p>}
                                </CardContent>
                            </Card>
                         </div>
                    </TabsContent>
                    <TabsContent value="deductions" className="pt-3">
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <Card>
                                <CardHeader><CardTitle className="text-base flex items-center gap-2"><TrendingDown/> Add Deduction</CardTitle></CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="space-y-2"><Label>Deduction Type</Label><Select value={newDeduction.typeId} onValueChange={v => setNewDeduction(p => ({...p, typeId: v}))}><SelectTrigger><SelectValue placeholder="Select deduction"/></SelectTrigger><SelectContent>{(deductionOptions || []).map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent></Select></div>
                                    <div className="space-y-2"><Label>Amount</Label><Input type="number" value={newDeduction.amount} onChange={e => setNewDeduction(p => ({...p, amount: e.target.value}))} placeholder="0.00" /></div>
                                    <div className="space-y-2"><Label>Kind</Label><Select value={newDeduction.kind} onValueChange={v => setNewDeduction(p => ({...p, kind: v as any}))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="Fixed">Fixed</SelectItem><SelectItem value="Percentage">Percentage</SelectItem></SelectContent></Select></div>
                                    <Button onClick={() => handleAddItem('assignedDeductions', newDeduction.typeId, newDeduction.amount, newDeduction.kind)}>Add Deduction</Button>
                                </CardContent>
                            </Card>
                             <Card>
                                <CardHeader><CardTitle className="text-base">Assigned Deductions</CardTitle></CardHeader>
                                <CardContent className="space-y-2 max-h-60 overflow-y-auto pr-2">
                                    {(formData.assignedDeductions || []).map(item => (
                                        <div key={item.id} className="flex justify-between items-center p-2 bg-muted rounded-md">
                                            <div>
                                                <p className="font-semibold">{item.name}</p>
                                                <p className="text-sm text-muted-foreground">{item.type === 'Fixed' ? `₱${item.amount}` : `${item.amount}%`}</p>
                                            </div>
                                            <Button variant="ghost" size="icon" onClick={() => handleRemoveItem('assignedDeductions', item.id)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                        </div>
                                    ))}
                                     {(formData.assignedDeductions?.length === 0 || !formData.assignedDeductions) && <p className="text-sm text-center text-muted-foreground py-4">No deductions assigned.</p>}
                                </CardContent>
                            </Card>
                         </div>
                    </TabsContent>
                    <TabsContent value="loans" className="pt-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <Card>
                                <CardHeader><CardTitle className="text-base flex items-center gap-2"><University/> Add Loan</CardTitle></CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="space-y-2"><Label>Loan Type</Label><Select value={newLoan.typeId} onValueChange={v => setNewLoan(p => ({...p, typeId: v}))}><SelectTrigger><SelectValue placeholder="Select loan type"/></SelectTrigger><SelectContent>{(loanOptions || []).map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent></Select></div>
                                    <div className="space-y-2"><Label>Principal Amount</Label><Input type="number" value={newLoan.principal} onChange={e => setNewLoan(p => ({...p, principal: e.target.value}))} placeholder="0.00" /></div>
                                    <div className="space-y-2"><Label>Loan Term (months)</Label><Input type="number" value={newLoan.term} onChange={e => setNewLoan(p => ({...p, term: e.target.value}))} placeholder="e.g., 12" /></div>
                                    <div className="space-y-2"><Label>Start Date</Label><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start text-left font-normal"><Calendar className="mr-2 h-4 w-4" />{newLoan.startDate ? format(new Date(newLoan.startDate), 'PPP') : <span>Pick a date</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><CalendarPicker mode="single" selected={newLoan.startDate ? new Date(newLoan.startDate) : undefined} onSelect={(date) => setNewLoan(p => ({...p, startDate: date ? format(date, 'yyyy-MM-dd') : '' }))} initialFocus /></PopoverContent></Popover></div>
                                    <Button onClick={() => handleAddLoan(newLoan.typeId, newLoan.principal, newLoan.term, newLoan.startDate)}>Add Loan</Button>
                                </CardContent>
                            </Card>
                             <Card>
                                <CardHeader><CardTitle className="text-base">Assigned Loans</CardTitle></CardHeader>
                                <CardContent className="space-y-4 max-h-80 overflow-y-auto pr-2">
                                    {(formData.assignedLoans || []).map((loan, index) => (
                                        <div key={loan.id} className="p-3 bg-muted rounded-md space-y-2 text-sm">
                                            <div className="flex justify-between items-center">
                                                <p className="font-semibold">{loan.name}</p>
                                                <Button variant="ghost" size="icon" onClick={() => handleRemoveLoan(loan.id)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                            </div>
                                            <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                                                <p><span className="text-muted-foreground">Principal:</span> ₱{loan.principalAmount.toLocaleString()}</p>
                                                <p><span className="text-muted-foreground">Term:</span> {loan.loanTerm} mos.</p>
                                                <p><span className="text-muted-foreground">Amortization:</span> ₱{loan.monthlyAmortization.toLocaleString('en-US', {minimumFractionDigits: 2})}</p>
                                                <p><span className="text-muted-foreground">Start:</span> {format(new Date(loan.startDate), 'MMM yyyy')}</p>
                                                <p><span className="text-muted-foreground">Paid:</span> ₱{loan.paidAmount.toLocaleString()}</p>
                                                <p className="font-bold"><span className="text-muted-foreground">Balance:</span> ₱{(loan.principalAmount - loan.paidAmount).toLocaleString()}</p>
                                            </div>
                                        </div>
                                    ))}
                                     {(formData.assignedLoans?.length === 0 || !formData.assignedLoans) && <p className="text-sm text-center text-muted-foreground py-4">No loans assigned.</p>}
                                </CardContent>
                            </Card>
                        </div>
                    </TabsContent>
                    <TabsContent value="documents" className="pt-3">
                        <div className="text-center p-8 border-2 border-dashed rounded-lg">
                            <p className="text-muted-foreground">Document management for this employee will be available here.</p>
                        </div>
                    </TabsContent>
                </Tabs>
            </div>
            {canManage && (
                <DialogFooter className="shrink-0 gap-2 border-t bg-background/95 pt-3 pb-1 sm:items-center">
                    <p className="mr-auto hidden text-[10px] text-muted-foreground sm:block">Emp. No. is generated automatically.</p>
                    <Button variant="destructive" className="bg-destructive text-white hover:bg-destructive/90 rounded-xl" onClick={onClose}>Cancel</Button>
                    <Button onClick={onSave} className="rounded-xl">
                        <Save className="mr-2 h-4 w-4" /> Save Employee
                    </Button>
                </DialogFooter>
            )}
        </>
    );
}
