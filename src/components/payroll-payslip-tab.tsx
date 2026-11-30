
'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Eye, Search, Printer, Download, Building2, MoreHorizontal, DollarSign } from 'lucide-react';
import { format, isWithinInterval, parseISO, getDate } from 'date-fns';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';
import type { DateRange } from 'react-day-picker';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './ui/dialog';
import { Separator } from './ui/separator';
import * as htmlToImage from 'html-to-image';
import { useToast } from '@/hooks/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu';
import { Badge } from './ui/badge';
import type { PayrollRun } from '@/lib/payrollData';
import { writeBatchOperation, updateDocument, useCollection } from '@/lib/firestore';
import { PayslipView } from './payslip-view';
import jsPDF from 'jspdf';

const getStatusBadgeVariant = (status: 'Completed' | 'Pending' | 'Paid') => {
    switch (status) {
        case 'Completed':
        case 'Paid':
             return 'bg-green-100 text-green-800 border-green-200';
        case 'Pending': 
            return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        default: 
            return 'outline';
    }
}


export function PayrollPayslipTab({ payrollHistory, employees }: { payrollHistory: PayrollRun[], employees: any[] }) {
    const [searchTerm, setSearchTerm] = useState('');
    const [filterPeriod, setFilterPeriod] = useState('all');
    const [isPayslipModalOpen, setIsPayslipModalOpen] = useState(false);
    const [selectedPayslip, setSelectedPayslip] = useState<any | null>(null);
    const [selectedEmployee, setSelectedEmployee] = useState<any | null>(null);
    const payslipRef = useRef<HTMLDivElement>(null);
    const { toast } = useToast();

    const { data: leaveTypes } = useCollection<any>('leaveTypes');
    const { data: payslipSettingsData } = useCollection<any>('payslipSettings');
    const { data: systemSettingsData } = useCollection<any>('settings');

    const systemSettings = useMemo(() => systemSettingsData?.[0] || {}, [systemSettingsData]);
    const payslipSettings = useMemo(() => payslipSettingsData?.[0] || {}, [payslipSettingsData]);
    
    const allPayslips = useMemo(() => {
        const employeeList = employees || [];
        return (payrollHistory || []).flatMap(run => 
            run.payslips.map((p: any) => {
                const matchedEmployee = p.empNo
                    ? null
                    : employeeList.find((e: any) => e.id === p.numericId || e.employeeId === p.employeeId);
                return {
                    ...p,
                    empNo: p.empNo || matchedEmployee?.empNo || '',
                    runId: run.id,
                    runPeriod: run.period,
                    runDate: run.runDate,
                    runStatus: run.status,
                };
            })
        );
    }, [payrollHistory, employees]);

    const filteredPayslips = useMemo(() => {
        const term = searchTerm.toLowerCase();
        const filtered = allPayslips.filter(p => {
            const searchMatch = searchTerm ? 
                (p.employeeName || '').toLowerCase().includes(term) ||
                (p.empNo || '').toLowerCase().includes(term) ||
                (p.employeeEmail || '').toLowerCase().includes(term) ||
                (p.runPeriod || '').toLowerCase().includes(term)
                : true;
            
            let periodMatch = true;
            if (filterPeriod !== 'all' && p.runDate) {
                const runDate = parseISO(p.runDate);
                const dayOfMonth = getDate(runDate);
                if (filterPeriod === 'first') {
                    periodMatch = dayOfMonth <= 15;
                } else if (filterPeriod === 'second') {
                    periodMatch = dayOfMonth > 15;
                }
            }

            return searchMatch && periodMatch;
        });

        // Sort by Emp. No.
        return filtered.sort((a, b) =>
            (a.empNo || a.employeeId || '').localeCompare(b.empNo || b.employeeId || '', undefined, { numeric: true })
        );

    }, [allPayslips, searchTerm, filterPeriod]);
    
    const handleViewPayslip = (payslip: any) => {
        const employeeDetails = (employees || []).find(
            e => e.id === payslip.numericId || e.employeeId === payslip.employeeId
        );
        setSelectedEmployee(employeeDetails || null);
        setSelectedPayslip(payslip);
        setIsPayslipModalOpen(true);
    }
    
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
    
    const handleProcessPayment = async (payslipToProcess: any) => {
        const run = payrollHistory.find(r => r.id === payslipToProcess.runId);
        if (!run || payslipToProcess.paymentStatus === 'Paid') return;

        await writeBatchOperation(async (batch) => {
            const updatedPayslips = run.payslips.map((p: any) => 
                p.employeeId === payslipToProcess.employeeId ? { ...p, paymentStatus: 'Paid' } : p
            );
            
            const allPaid = updatedPayslips.every((p: any) => p.paymentStatus === 'Paid');
            const newRunStatus = allPaid ? 'Completed' : 'Pending';

            updateDocument('payrollHistory', run.id, { payslips: updatedPayslips, status: newRunStatus }, batch);
            
            if (payslipToProcess.totalLoanPayments > 0) {
                const employee = (employees || []).find(e => e.id === payslipToProcess.numericId);
                if (employee && employee.assignedLoans) {
                    const updatedLoans = [...employee.assignedLoans];
                    for (const payment of payslipToProcess.loanPayments) {
                        const loanIndex = updatedLoans.findIndex(l => l.name === payment.name && l.status === 'Active');
                        if (loanIndex > -1) {
                            const loan = updatedLoans[loanIndex];
                            const newPaidAmount = loan.paidAmount + payment.amount;
                            updatedLoans[loanIndex] = {
                                ...loan,
                                paidAmount: newPaidAmount,
                                status: newPaidAmount >= loan.principalAmount ? 'Paid' : 'Active',
                            };
                        }
                    }
                    updateDocument('employees', employee.id, { assignedLoans: updatedLoans }, batch);
                }
            }
        });
        
        toast({
            title: 'Payment Processed',
            description: `Payment for ${payslipToProcess.employeeName} has been processed and loans updated.`
        });
    };

    return (
        <>
            <Card>
                <CardHeader>
                    <CardTitle>Payslip Search</CardTitle>
                    <CardDescription>
                        Find and review individual payslips for any employee across all payroll runs.
                    </CardDescription>
                    <div className="flex flex-col sm:flex-row items-center gap-2 pt-2">
                        <div className="relative flex-1 w-full">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Search by employee, Emp. No., or period..."
                                className="pl-8"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>
                        <Select value={filterPeriod} onValueChange={setFilterPeriod}>
                            <SelectTrigger className="w-full sm:w-[260px]">
                                <SelectValue placeholder="Select Period" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Periods</SelectItem>
                                <SelectItem value="first">1st Cutoff (26th - 10th)</SelectItem>
                                <SelectItem value="second">2nd Cutoff (11th - 25th)</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Employee</TableHead>
                                <TableHead>Pay Period</TableHead>
                                <TableHead>Run Date</TableHead>
                                <TableHead>Payment Status</TableHead>
                                <TableHead className="text-right">Net Pay</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filteredPayslips.length > 0 ? (
                                filteredPayslips.map((p: any, index: number) => (
                                    <TableRow key={`${p.runId}-${p.employeeId}-${index}`}>
                                        <TableCell>
                                            <div className="font-medium">{p.employeeName}</div>
                                            <div className="text-sm text-muted-foreground">
                                                Emp. No. {(p.empNo || '').trim() || '—'}
                                            </div>
                                        </TableCell>
                                        <TableCell>{p.runPeriod}</TableCell>
                                        <TableCell>{format(new Date(p.runDate), 'yyyy-MM-dd')}</TableCell>
                                        <TableCell>
                                            <Badge variant="outline" className={cn('font-semibold', getStatusBadgeVariant(p.paymentStatus === 'Paid' ? 'Paid' : 'Pending'))}>
                                                {p.paymentStatus || 'Pending'}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right font-semibold">
                                            ₱{p.netPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </TableCell>
                                        <TableCell className="text-right">
                                             <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => handleViewPayslip(p)}>
                                                        <Eye className="mr-2 h-4 w-4" /> View Payslip
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem
                                                        onClick={() => handleProcessPayment(p)}
                                                        disabled={p.paymentStatus === 'Paid'}
                                                    >
                                                        <DollarSign className="mr-2 h-4 w-4" /> Process Payment
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={6} className="h-24 text-center">
                                        {searchTerm || filterPeriod !== 'all' ? 'No payslips found for your search.' : 'No payslips available.'}
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

             <Dialog open={isPayslipModalOpen} onOpenChange={setIsPayslipModalOpen}>
                <DialogContent className="sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>Payslip for {selectedPayslip?.employeeName}</DialogTitle>
                        <DialogDescription>
                            Run ID: {selectedPayslip?.runId} | Period: {selectedPayslip?.runPeriod}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="max-h-[70vh] overflow-y-auto pr-4">
                        <PayslipView
                            ref={payslipRef}
                            payslip={selectedPayslip}
                            employee={selectedEmployee}
                            leaveTypes={leaveTypes || []}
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
        </>
    );
}
