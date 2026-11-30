
'use client';

import React, { useRef } from 'react';
import { DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import QRCode from 'react-qr-code';
import { Trash2, Edit, UserX, Briefcase, Info, TrendingUp, TrendingDown, DollarSign, University, Link as LinkIcon, Mail, Phone, Home, Heart, Flag, Building2, Calendar, Clock, User, FileText, HandCoins, ChevronDown, Download, ExternalLink, QrCode, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { getEmployeePermalink } from '@/lib/employeePermalink';
import { getEmployeeQrValue } from '@/lib/employee-qr';
import { format } from 'date-fns';
import { cn, formatCurrency } from '@/lib/utils';
import type { Employee } from '@/hooks/useEmployeeForm';
import { Progress } from './ui/progress';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { toPng } from 'html-to-image';

interface EmployeeViewProps {
    employee: Employee;
    leaveTypes: any[];
    onEdit: () => void;
    onDeactivate: () => void;
    onDelete: () => void;
}

const InfoField = ({ label, value, icon: Icon, className }: { label:string, value: React.ReactNode, icon?: React.ElementType, className?: string }) => (
    <div className={className}>
        <p className="text-sm text-muted-foreground flex items-center gap-1.5">
            {Icon && <Icon className="h-4 w-4 text-primary" />}
            {label}
        </p>
        <span className="font-medium">{value || 'N/A'}</span>
    </div>
);

export function EmployeeView({ employee, leaveTypes, onEdit, onDeactivate, onDelete }: EmployeeViewProps) {
    const qrCodeRef = useRef<HTMLDivElement>(null);
    const qrValue = getEmployeeQrValue(employee);

    const handleDownloadQr = () => {
        if (qrCodeRef.current === null) {
            return;
        }

        toPng(qrCodeRef.current, { cacheBust: true, pixelRatio: 3 })
            .then((dataUrl) => {
                const link = document.createElement('a');
                link.download = `QR_Code_${employee.name.replace(/ /g, '_')}.png`;
                link.href = dataUrl;
                link.click();
            })
            .catch((err) => {
                console.error('Failed to download QR code', err);
            });
    };

    return (
        <>
        <DialogHeader>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                 <div className="flex min-w-0 items-center gap-4">
                    <div className="relative shrink-0">
                        <Avatar className="h-24 w-24 border-4 border-white shadow-lg hover:scale-105 transition-transform duration-300">
                            <AvatarImage src={employee.profilePicture} alt={employee.name} data-ai-hint="person face" />
                            <AvatarFallback className="text-3xl">{(employee.name || '').split(' ').map(n=>n[0]).join('')}</AvatarFallback>
                        </Avatar>
                    </div>
                    <div className="min-w-0">
                        <DialogTitle className="truncate text-2xl font-bold sm:text-3xl">{employee.name}</DialogTitle>
                        <DialogDescription className="text-base text-muted-foreground">
                            {employee.designation} | Emp. No. {employee.empNo || '—'}
                        </DialogDescription>
                        <div className="mt-1">
                            <Link 
                                href={getEmployeePermalink(employee)}
                                className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-medium"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>Open Personal Account Permalink</span>
                            </Link>
                        </div>
                    </div>
                </div>
                 <div className="flex w-full flex-col items-center gap-2 sm:w-auto sm:shrink-0">
                    <div
                        ref={qrCodeRef}
                        className="relative w-[190px] max-w-full overflow-hidden rounded-2xl bg-[#071426] text-white shadow-[0_18px_45px_-18px_rgba(2,6,23,0.85)] ring-1 ring-slate-900/10"
                    >
                        <div className="pointer-events-none absolute -left-10 -top-12 h-32 w-32 rounded-full bg-cyan-400/20 blur-2xl" />
                        <div className="pointer-events-none absolute -bottom-14 -right-10 h-36 w-36 rounded-full bg-emerald-400/15 blur-2xl" />
                        <div className="relative p-3">
                            <div className="flex items-center gap-2">
                                <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-cyan-300 to-emerald-400 text-[9px] font-black tracking-tight text-[#04101f]">
                                    YMP
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[7px] font-semibold uppercase tracking-[0.22em] text-cyan-200/65">Employee access</p>
                                    <p className="truncate text-[10px] font-semibold text-white/90">Attendance badge</p>
                                </div>
                                <span className="ml-auto flex h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" />
                            </div>

                            <div className="mt-3 rounded-xl bg-white p-2.5 shadow-inner">
                                {qrValue ? (
                                    <QRCode
                                        value={qrValue}
                                        size={132}
                                        level="M"
                                        bgColor="#ffffff"
                                        fgColor="#071426"
                                        className="h-auto w-full"
                                    />
                                ) : (
                                    <div className="grid aspect-square place-items-center rounded-lg bg-slate-100 text-slate-400">
                                        <QrCode className="h-12 w-12" />
                                    </div>
                                )}
                            </div>

                            <div className="mt-3 min-w-0">
                                <p className="truncate text-[11px] font-semibold leading-tight text-white">{employee.name}</p>
                                <p className="mt-0.5 truncate text-[8px] uppercase tracking-[0.16em] text-white/45">
                                    {employee.designation || 'Employee'}
                                </p>
                            </div>

                            <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                                <span className="truncate font-mono text-[9px] font-semibold text-cyan-200">
                                    {qrValue || 'NO EMPLOYEE ID'}
                                </span>
                                <span className="flex shrink-0 items-center gap-1 text-[7px] font-semibold uppercase tracking-[0.12em] text-white/45">
                                    <ShieldCheck className="h-2.5 w-2.5 text-emerald-400" />
                                    Scan at terminal
                                </span>
                            </div>
                        </div>
                    </div>
                    <Button variant="outline" size="sm" className="w-[190px] max-w-full" onClick={handleDownloadQr} disabled={!qrValue}>
                        <Download className="mr-2 h-4 w-4" /> Download badge
                    </Button>
                </div>
            </div>
        </DialogHeader>
        <div className="max-h-[350px] overflow-y-auto pr-4 pt-4">
             <Tabs defaultValue="company" className="w-full">
                <TabsList className="grid w-full grid-cols-2 sm:grid-cols-3 md:grid-cols-5">
                    <TabsTrigger value="company" className="text-xs md:text-sm"><Briefcase className="mr-2 h-4 w-4 text-primary" />Company Details</TabsTrigger>
                    <TabsTrigger value="personal" className="text-xs md:text-sm"><User className="mr-2 h-4 w-4 text-primary" />Personal Details</TabsTrigger>
                    <TabsTrigger value="salary" className="text-xs md:text-sm"><DollarSign className="mr-2 h-4 w-4 text-primary" />Salary & Compensation</TabsTrigger>
                    <TabsTrigger value="benefits" className="text-xs md:text-sm"><HandCoins className="mr-2 h-4 w-4 text-primary" />Benefits & Deductions</TabsTrigger>
                    <TabsTrigger value="leave" className="text-xs md:text-sm"><Calendar className="mr-2 h-4 w-4 text-primary" />Leave</TabsTrigger>
                </TabsList>
                <TabsContent value="company" className="pt-4">
                    <Collapsible defaultOpen>
                        <CollapsibleTrigger className="w-full group">
                             <div className="flex items-center justify-between py-2 px-4 bg-muted rounded-t-lg border-b">
                                <h3 className="text-lg font-semibold">Job Information</h3>
                                <ChevronDown className="h-5 w-5 transition-transform duration-300 group-data-[state=open]:rotate-180" />
                            </div>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="p-4 border border-t-0 rounded-b-lg">
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-6 text-sm">
                                <InfoField label="Emp. No." value={employee.empNo} icon={Info} />
                                <InfoField label="Department" value={employee.department} icon={Building2} />
                                <InfoField label="Position" value={employee.designation} icon={Briefcase} />
                                <InfoField label="Date Hired" value={employee.dateOfJoining ? format(new Date(employee.dateOfJoining), 'PPP') : 'N/A'} icon={Calendar} />
                                <InfoField label="Employment Type" value={employee.employmentType} icon={FileText} />
                                <InfoField label="Work Shift" value={employee.shift} icon={Clock} />
                                <InfoField label="Status" value={<Badge variant={employee.status === "Active" ? "secondary" : "outline"} className={cn('font-medium', employee.status === 'Active' ? 'bg-green-100 text-green-800' : employee.status === 'On Leave' ? 'bg-yellow-100 text-yellow-800' : '')}>{employee.status}</Badge>} icon={Info} />
                            </div>
                        </CollapsibleContent>
                    </Collapsible>
                </TabsContent>
                <TabsContent value="personal" className="pt-4 space-y-4">
                    <Collapsible defaultOpen>
                        <CollapsibleTrigger className="w-full group">
                             <div className="flex items-center justify-between py-2 px-4 bg-muted rounded-t-lg border-b">
                                <h3 className="text-lg font-semibold">Contact & Personal Details</h3>
                                <ChevronDown className="h-5 w-5 transition-transform duration-300 group-data-[state=open]:rotate-180" />
                            </div>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="p-4 border border-t-0 rounded-b-lg">
                             <div className="grid grid-cols-2 md:grid-cols-3 gap-6 text-sm">
                                <InfoField label="Email" value={employee.email} icon={Mail} />
                                <InfoField label="Phone" value={employee.phone} icon={Phone} />
                                <InfoField label="Date of Birth" value={employee.dob ? format(new Date(employee.dob), 'PPP') : 'N/A'} icon={Calendar} />
                                <InfoField label="Gender" value={employee.gender} icon={User} />
                                <InfoField label="Marital Status" value={employee.maritalStatus} icon={Heart} />
                                <InfoField label="Address" value={employee.address} icon={Home} className="col-span-2 md:col-span-3"/>
                            </div>
                        </CollapsibleContent>
                    </Collapsible>
                     <Collapsible>
                        <CollapsibleTrigger className="w-full group">
                             <div className="flex items-center justify-between py-2 px-4 bg-muted rounded-t-lg border-b">
                                <h3 className="text-lg font-semibold">Emergency Contact</h3>
                                <ChevronDown className="h-5 w-5 transition-transform duration-300 group-data-[state=open]:rotate-180" />
                            </div>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="p-4 border border-t-0 rounded-b-lg">
                            <div className="grid grid-cols-2 gap-6 text-sm">
                                <InfoField label="Emergency Contact" value={employee.emergencyContactName} icon={User} />
                                <InfoField label="Emergency Phone" value={employee.emergencyContactPhone} icon={Phone} />
                            </div>
                        </CollapsibleContent>
                    </Collapsible>
                      <Collapsible>
                        <CollapsibleTrigger className="w-full group">
                             <div className="flex items-center justify-between py-2 px-4 bg-muted rounded-t-lg border-b">
                                <h3 className="text-lg font-semibold">Government IDs</h3>
                                <ChevronDown className="h-5 w-5 transition-transform duration-300 group-data-[state=open]:rotate-180" />
                            </div>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="p-4 border border-t-0 rounded-b-lg">
                             <div className="grid grid-cols-2 md:grid-cols-3 gap-6 text-sm">
                                <InfoField label="TIN" value={employee.tin} icon={Flag} />
                                <InfoField label="SSS Number" value={employee.sss} icon={Flag} />
                                <InfoField label="PhilHealth Number" value={employee.philhealth} icon={Flag} />
                                <InfoField label="Pag-IBIG Number" value={employee.pagibig} icon={Flag} />
                            </div>
                        </CollapsibleContent>
                    </Collapsible>
                </TabsContent>
                <TabsContent value="salary" className="pt-4">
                    <div className="grid grid-cols-2 gap-6 text-sm p-4 border rounded-lg">
                        <InfoField label="Salary Type" value={employee.salaryType} />
                        <InfoField label="Salary per Cutoff" value={`₱${(employee.salary || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`} />
                        <InfoField label="Monthly Basic Salary" value={`₱${(employee.monthlyBasicSalary || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`} />
                        <InfoField label="Daily Rate" value={`₱${(employee.dailyRate || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`} />
                        <InfoField label="Hourly Rate" value={`₱${(employee.hourlyRate || 0).toLocaleString('en-US', { minimumFractionDigits: 3 })}`} />
                        <InfoField label="Overtime Rate (per hr)" value={`₱${(employee.overtimePay || 0).toLocaleString('en-US', { minimumFractionDigits: 3 })}`} />
                        <InfoField
                            label="Night Differential (per hr)"
                            value={`₱${(employee.nightDifferentialRate ?? ((employee.hourlyRate || 0) * 0.1)).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`}
                        />
                    </div>
                </TabsContent>
                 <TabsContent value="benefits" className="pt-4 space-y-6">
                     <div className="space-y-4">
                        <h4 className="font-semibold text-muted-foreground flex items-center gap-1.5 border-b pb-2"><University className="h-4 w-4 text-primary" /> Active Loans</h4>
                        {(employee.assignedLoans && employee.assignedLoans.length > 0) ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {employee.assignedLoans.map((loan: any) => {
                                    const percentagePaid = (loan.paidAmount / loan.principalAmount) * 100;
                                    const balance = loan.principalAmount - loan.paidAmount;
                                    const amortizationPerCutoff = loan.monthlyAmortization / 2;
                                    return (
                                    <div key={loan.id} className="space-y-3 text-sm p-4 border rounded-lg shadow-sm">
                                        <p className="font-semibold text-base text-foreground/80">{loan.name}</p>
                                        <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                                            <p><span className="text-muted-foreground">Principal:</span> {formatCurrency(loan.principalAmount)}</p>
                                            <p><span className="text-muted-foreground">Term:</span> {loan.loanTerm} mos.</p>
                                            <p><span className="text-muted-foreground">Amortization (per cutoff):</span> {formatCurrency(amortizationPerCutoff)}</p>
                                            <p><span className="text-muted-foreground">Start:</span> {format(new Date(loan.startDate), 'MMM yyyy')}</p>
                                            <p><span className="font-semibold text-primary">Paid:</span> <span className="font-semibold text-primary">{formatCurrency(loan.paidAmount)}</span></p>
                                            <p className="font-bold"><span className="text-muted-foreground">Balance:</span> <span className="text-red-600">{formatCurrency(balance)}</span></p>
                                        </div>
                                        <div className="pt-2">
                                            <Progress value={percentagePaid} />
                                            <div className="flex justify-between mt-1 text-xs text-muted-foreground">
                                                <span>Balance: {formatCurrency(balance)}</span>
                                                <span className="font-medium text-green-700">{percentagePaid.toFixed(1)}% Paid</span>
                                            </div>
                                        </div>
                                    </div>
                                )})}
                            </div>
                        ) : (
                            <p className="text-xs text-muted-foreground pl-2">• None</p>
                        )}
                    </div>
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                        <div className="space-y-3">
                            <h4 className="font-semibold text-muted-foreground flex items-center gap-1.5 border-b pb-2"><TrendingUp className="h-4 w-4 text-primary" /> Allowances</h4>
                            {(employee.assignedAllowances && employee.assignedAllowances.length > 0) ? (
                                <ul className="list-disc list-inside text-xs space-y-1">
                                    {employee.assignedAllowances.map((item: any) => <li key={item.id}>{item.name}: {formatCurrency(item.amount)}</li>)}
                                </ul>
                            ) : (<p className="text-xs text-muted-foreground pl-5">• None</p>)}
                        </div>
                        <div className="space-y-3">
                            <h4 className="font-semibold text-muted-foreground flex items-center gap-1.5 border-b pb-2"><TrendingDown className="h-4 w-4 text-primary" /> Deductions</h4>
                            {(employee.assignedDeductions && employee.assignedDeductions.length > 0) ? (
                                <ul className="list-disc list-inside text-xs space-y-1">
                                    {employee.assignedDeductions.map((item: any) => <li key={item.id}>{item.name}: {formatCurrency(item.amount)}</li>)}
                                </ul>
                            ) : (<p className="text-xs text-muted-foreground pl-5">• None</p>)}
                        </div>
                    </div>
                </TabsContent>
                <TabsContent value="leave" className="pt-4">
                    <div className="space-y-2">
                         <h4 className="font-semibold text-muted-foreground flex items-center gap-1.5"><LinkIcon className="h-4 w-4 text-primary" /> Leave Balances</h4>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
                            {Object.entries(employee.leaveBalances || {}).map(([leaveTypeId, balance]) => {
                                const leaveType = leaveTypes.find(lt => lt.id === leaveTypeId);
                                const totalDays = leaveType?.days || 0;
                                const percentageUsed = totalDays > 0 ? ((totalDays - (balance as number)) / totalDays) * 100 : 0;
                                return (
                                    <div key={leaveTypeId} className="p-4 border rounded-xl shadow-sm hover:shadow-md transition-shadow">
                                        <p className="font-semibold text-base">{leaveType?.name || 'Unknown Leave'}</p>
                                        <p className="text-3xl font-bold">{balance as number} <span className="text-sm font-normal text-muted-foreground">days left</span></p>
                                        <Progress value={100 - percentageUsed} className="mt-2 h-2" />
                                        <p className="text-xs text-muted-foreground mt-1 text-right">{totalDays - (balance as number)} of {totalDays} days used</p>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </TabsContent>
             </Tabs>
        </div>
        <DialogFooter className="pt-4 border-t sm:justify-between">
            <div className="flex gap-2">
                <Button variant="destructive" onClick={onDelete} className="rounded-xl bg-destructive text-white hover:bg-destructive/90 shadow-md hover:shadow-lg transition-shadow">
                    <Trash2 className="mr-2 h-4 w-4" /> Delete
                </Button>
                <Button 
                    variant={employee.status === 'Active' ? 'outline' : 'secondary'} 
                    onClick={onDeactivate}
                    className={cn('rounded-xl shadow-md hover:shadow-lg transition-shadow', employee.status !== 'Active' ? 'bg-green-700 hover:bg-green-800 text-white' : '')}
                >
                    <UserX className="mr-2 h-4 w-4" /> 
                    {employee.status === 'Active' ? 'Deactivate' : 'Activate'}
                </Button>
            </div>
            <div className="flex gap-2">
                <Button variant="outline" onClick={onEdit} className="rounded-xl bg-primary text-white hover:bg-primary/90 shadow-md hover:shadow-lg transition-shadow">
                    <Edit className="mr-2 h-4 w-4" /> Edit
                </Button>
            </div>
        </DialogFooter>
        </>
    );
}
