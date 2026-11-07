
'use client';

import { useState, useEffect, useMemo } from 'react';
import type { DateRange } from 'react-day-picker';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { format, isWithinInterval, parseISO } from 'date-fns';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Separator } from '@/components/ui/separator';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Bar, BarChart, XAxis, YAxis, CartesianGrid } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Building2, Users, CalendarOff, Banknote, ClipboardList, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';
import { useCollection } from '@/lib/firestore';

const getStatusBadgeClass = (status: string) => {
    switch (status.toLowerCase()) {
      case 'approved':
        return 'bg-green-100 text-green-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'denied':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-muted text-foreground/80';
    }
};

const getEmployeeStatusBadgeVariant = (status: string) => {
    switch (status) {
        case "Active": return "bg-green-100 text-green-800";
        case 'On Leave': return 'bg-yellow-100 text-yellow-800';
        default: return 'bg-red-100 text-red-800';
    }
};

interface HrmReportProps {
  dateRange: DateRange | undefined;
}

export function HrmReport({ dateRange }: HrmReportProps) {
  const { data: employees } = useCollection<any>('employees');
  const { data: payrollHistory } = useCollection<any>('payrollHistory');
  const { data: leaveRequests } = useCollection<any>('leaveRequests');
  const [generatedDate, setGeneratedDate] = useState<Date | null>(null);

  useEffect(() => {
    // Defer date generation to client-side to prevent hydration mismatch
    setGeneratedDate(new Date());
  }, []);

  const filteredData = useMemo(() => {
    if (!dateRange?.from || !dateRange?.to) {
      return {
        filteredPayroll: [],
        filteredLeaveRequests: [],
        activeEmployees: 0,
        employeesOnLeave: 0,
        newHires: 0,
      };
    }

    const filteredPayroll = (payrollHistory || []).filter(run => {
        const [startStr, endStr] = run.period.split(' - ');
        const runStart = parseISO(format(new Date(startStr), 'yyyy-MM-dd'));
        const runEnd = parseISO(format(new Date(endStr), 'yyyy-MM-dd'));
        return isWithinInterval(runStart, { start: dateRange.from!, end: dateRange.to! }) || isWithinInterval(runEnd, { start: dateRange.from!, end: dateRange.to! });
    });

    const filteredLeaveRequests = (leaveRequests || []).filter(req => {
        const reqStart = parseISO(req.startDate);
        return isWithinInterval(reqStart, { start: dateRange.from!, end: dateRange.to! });
    });

    const activeEmployees = (employees || []).filter(e => e.status === 'Active').length;
    const employeesOnLeave = (employees || []).filter(e => e.status === 'On Leave').length;
    const newHires = (employees || []).filter(e => isWithinInterval(parseISO(e.dateOfJoining), { start: dateRange.from!, end: dateRange.to! })).length;

    return { filteredPayroll, filteredLeaveRequests, activeEmployees, employeesOnLeave, newHires };
  }, [dateRange, employees, payrollHistory, leaveRequests]);


  const totalPayrollDisbursed = useMemo(() => {
    return filteredData.filteredPayroll.reduce((sum, run) => sum + run.totalPayout, 0);
  }, [filteredData.filteredPayroll]);

  const leaveChartData = useMemo(() => {
    const leaveStatusCounts = filteredData.filteredLeaveRequests.reduce((acc, req) => {
        acc[req.status] = (acc[req.status] || 0) + 1;
        return acc;
    }, {} as {[key: string]: number});
    return Object.entries(leaveStatusCounts).map(([name, count]) => ({ name, count }));
  }, [filteredData.filteredLeaveRequests]);

  const chartConfig = {
    count: {
        label: "Count",
        color: "hsl(var(--primary))",
    },
  };

  const handleDownloadEmployeeSummary = () => {
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text("Employee Summary Report", 14, 22);
    doc.setFontSize(11);
    doc.setTextColor(100);
    doc.text(`As of ${format(new Date(), 'PPP')}`, 14, 30);

    (doc as any).autoTable({
        startY: 40,
        head: [['Employee Name', 'Department', 'Date Hired', 'Status']],
        body: employees.map(emp => [
            emp.name,
            emp.role,
            format(new Date(emp.dateOfJoining), 'PPP'),
            emp.status
        ]),
        theme: 'striped',
        headStyles: { fillColor: [37, 99, 235] },
    });
    
    doc.save('employee-summary-report.pdf');
  }

  const handleDownloadPayrollSummary = () => {
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text("Payroll Summary Report", 14, 22);
    doc.setFontSize(11);
    doc.setTextColor(100);
    if(dateRange?.from && dateRange?.to) {
        doc.text(`For Period: ${format(dateRange.from, 'PPP')} - ${format(dateRange.to, 'PPP')}`, 14, 30);
    }
    
    (doc as any).autoTable({
        startY: 40,
        head: [['Payrun ID', 'Pay Period', 'Total Payout']],
        body: filteredData.filteredPayroll.map(run => [
            run.id,
            run.period,
            `₱${run.totalPayout.toLocaleString('en-US', {minimumFractionDigits: 2})}`
        ]),
        theme: 'striped',
        headStyles: { fillColor: [37, 99, 235] },
        columnStyles: {
            2: { halign: 'right' }
        }
    });

    doc.save('payroll-summary-report.pdf');
  }

  if (!dateRange?.from || !dateRange?.to) {
    return <p className="text-center text-muted-foreground">Please select a valid date range to generate the report.</p>;
  }

  return (
    <div className="font-sans text-sm text-black bg-white">
      <header className="flex items-center justify-between pb-4 border-b">
        <div className="flex items-center gap-3">
          <Building2 className="h-10 w-10 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Human Resources Management Report</h1>
            <p className="text-muted-foreground">
              For the period: {format(dateRange.from, 'PPP')} - {format(dateRange.to, 'PPP')}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-semibold">Yamashita Mold Philippines | ERP</p>
          <p className="text-xs text-muted-foreground">Generated on: {generatedDate ? format(generatedDate, 'PPP') : '...'}</p>
        </div>
      </header>

      <main className="mt-8 space-y-8">
        <section>
          <h2 className="text-xl font-semibold mb-4">HRM Overview</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2 sm:pb-2">
                    <CardTitle className="text-sm font-medium">Active Employees</CardTitle>
                    <Users className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">{filteredData.activeEmployees}</div>
                    <p className="text-xs text-muted-foreground">Total active workforce</p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2 sm:pb-2">
                    <CardTitle className="text-sm font-medium">Employees On Leave</CardTitle>
                    <CalendarOff className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">{filteredData.employeesOnLeave}</div>
                     <p className="text-xs text-muted-foreground">Currently on approved leave</p>
                </CardContent>
            </Card>
             <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2 sm:pb-2">
                    <CardTitle className="text-sm font-medium">Total Payroll</CardTitle>
                    <Banknote className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">₱{totalPayrollDisbursed.toLocaleString()}</div>
                     <p className="text-xs text-muted-foreground">Disbursed this period</p>
                </CardContent>
            </Card>
             <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2 sm:pb-2">
                    <CardTitle className="text-sm font-medium">Leave Requests</CardTitle>
                    <ClipboardList className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">{filteredData.filteredLeaveRequests.length}</div>
                    <p className="text-xs text-muted-foreground">Filed this period</p>
                </CardContent>
            </Card>
          </div>
        </section>
        
        <Separator />
        
        <section>
            <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold">Employee Summary</h2>
                <Button variant="outline" onClick={handleDownloadEmployeeSummary}>
                    <FileText className="mr-2 h-4 w-4" />
                    Print PDF Report
                </Button>
            </div>
            <Card>
              <CardContent className="pt-6">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee Name</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Date Hired</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {employees.map(emp => (
                      <TableRow key={emp.id}>
                        <TableCell className="font-medium">{emp.name}</TableCell>
                        <TableCell>{emp.role}</TableCell>
                        <TableCell>{format(new Date(emp.dateOfJoining), 'PPP')}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={cn(getEmployeeStatusBadgeVariant(emp.status))}>{emp.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
        </section>

        <Separator />
        
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 print-break-before">
            <section>
              <h2 className="text-xl font-semibold mb-4">Leave Request Summary</h2>
              <div className="grid grid-cols-1 gap-8">
                  <Card>
                      <CardHeader>
                          <CardTitle>Leave Requests by Status</CardTitle>
                          <CardDescription>A summary of leave application statuses within the selected period.</CardDescription>
                      </CardHeader>
                      <CardContent>
                         {leaveChartData.length > 0 ? (
                            <ChartContainer config={chartConfig} className="min-h-[200px] w-full">
                                <BarChart accessibilityLayer data={leaveChartData} layout="vertical" margin={{ left: 10 }}>
                                    <CartesianGrid horizontal={false} />
                                    <YAxis
                                        dataKey="name"
                                        type="category"
                                        tickLine={false}
                                        tickMargin={10}
                                        axisLine={false}
                                    />
                                    <XAxis dataKey="count" type="number" hide />
                                    <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                                    <Bar dataKey="count" fill="var(--color-count)" radius={4} />
                                </BarChart>
                            </ChartContainer>
                         ) : (
                            <p className="text-center text-muted-foreground py-10">No leave data for this period.</p>
                         )}
                      </CardContent>
                  </Card>
                   <Card>
                      <CardHeader>
                          <CardTitle>Leave Details</CardTitle>
                      </CardHeader>
                      <CardContent>
                         <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Employee</TableHead>
                              <TableHead>Leave Type</TableHead>
                              <TableHead>Start Date</TableHead>
                              <TableHead>Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredData.filteredLeaveRequests.map(req => (
                              <TableRow key={req.id}>
                                <TableCell className="font-medium">{req.employeeName}</TableCell>
                                <TableCell>{req.leaveType}</TableCell>
                                <TableCell>{format(new Date(req.startDate), 'PPP')}</TableCell>
                                <TableCell>
                                    <Badge variant="outline" className={getStatusBadgeClass(req.status)}>{req.status}</Badge>
                                </TableCell>
                              </TableRow>
                            ))}
                            {filteredData.filteredLeaveRequests.length === 0 && (
                               <TableRow><TableCell colSpan={4} className="h-24 text-center">No leave requests in this period.</TableCell></TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </CardContent>
                   </Card>
              </div>
            </section>
            <section>
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-xl font-semibold">Payroll Summary</h2>
                    <Button variant="outline" onClick={handleDownloadPayrollSummary}>
                        <FileText className="mr-2 h-4 w-4" />
                        Print PDF Report
                    </Button>
                </div>
                <Card>
                    <CardHeader>
                        <CardTitle>Payroll Runs This Period</CardTitle>
                        <CardDescription>A list of all payrolls processed within the selected date range.</CardDescription>
                    </CardHeader>
                    <CardContent>
                         <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Pay Period</TableHead>
                              <TableHead className="text-right">Total Payout</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredData.filteredPayroll.map(run => (
                              <TableRow key={run.id}>
                                <TableCell>
                                    <div className="font-medium">{run.id}</div>
                                    <div className="text-xs text-muted-foreground">{run.period}</div>
                                </TableCell>
                                <TableCell className="text-right font-semibold">₱{run.totalPayout.toLocaleString()}</TableCell>
                              </TableRow>
                            ))}
                             {filteredData.filteredPayroll.length === 0 && (
                               <TableRow><TableCell colSpan={2} className="h-24 text-center">No payrolls processed in this period.</TableCell></TableRow>
                            )}
                          </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </section>
        </div>
      </main>
      
      <footer className="mt-12 pt-4 border-t text-center text-xs text-muted-foreground no-print">
        Yamashita Mold Philippines | ERP - Comprehensive HRM Report
      </footer>
    </div>
  );
}
