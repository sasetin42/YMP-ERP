
'use client';

import NextImage from 'next/image';
import * as React from 'react';
import type { DateRange } from "react-day-picker";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar as CalendarIcon, FileDown, Check, ChevronsUpDown } from 'lucide-react';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, eachDayOfInterval } from "date-fns"
import { cn } from "@/lib/utils"
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Calendar } from './ui/calendar';
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { subMonths, startOfYear, endOfYear, getYear, getMonth, setDate } from "date-fns"

import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip"
import { HelpCircle, ScrollText } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';

// Define the structure for employee summary
interface EmployeeSummary {
    id: string;
    name: string;
    absent: number;
    late: number; // minutes
    undertime: number; // minutes
    rgot: number; // Regular Overtime (minutes)
    rgnd: number; // Regular Night Diff (minutes) - Placeholder
    rgotnd: number; // Regular Overtime Night Diff (minutes) - Placeholder
    rd_rdot: number; // Rest Day / Rest Day OT (minutes) - Placeholder
    rdnd: number; // Rest Day Night Diff (minutes) - Placeholder
    rdnot: number; // Rest Day Night Diff OT (minutes) - Placeholder
    hdot: number; // Holiday OT (minutes) - Placeholder
    hdnd: number; // Holiday Night Diff (minutes) - Placeholder
    remarks: string;
}

// Define the structure for printable report data
interface PrintableReportData {
    title: string;
    range: string;
    summaries: EmployeeSummary[];
}

const formatDuration = (minutes: number): string => {
    if (minutes <= 0) return '—';
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);

    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (mins > 0) parts.push(`${mins}m`);

    return parts.join(' ') || '—';
};

const PrintableReport = ({ data, onViewRemarks }: { data: PrintableReportData | null, onViewRemarks: (name: string, remarks: string) => void }) => {
    if (!data) return null;

    return (
        <TooltipProvider delayDuration={0}>
            <div className="p-2 font-body text-[10px] bg-white text-black">
                <div className="flex flex-row items-center justify-center mb-6 gap-1">
                    {/* Logo - assuming it's in public folder */}
                    <NextImage 
                        src="/ymp_logo_blue.png" 
                        alt="YMP Logo" 
                        width={64} 
                        height={64} 
                        className="h-16 w-auto object-contain" 
                    />
                    <div className="flex flex-col items-start">
                        <h1 className="text-[14px] font-bold text-primary">YMP-ERP</h1>
                        <h2 className="text-[12px] font-bold mt-0.5 text-black">{data.title}</h2>
                        <p className="text-[10px] text-muted-foreground font-medium">{data.range}</p>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="h-8">
                                <TableHead className="w-[150px] py-1 px-2 h-8 text-[10px]">Employees Name</TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            Absent <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>No. of Absent</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            Late <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Late (mins)</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            UT <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Undertime</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px] bg-yellow-300 text-black font-bold border-r border-yellow-400">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            RGOT <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Regular Overtime</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            RGND <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Regular Night Differential</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            RGOTND <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Regular Overtime Night Differential</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px] bg-yellow-300 text-black font-bold border-r border-yellow-400">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            RD/RDOT <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Rest Day / Rest Day Overtime</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            RDND <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Rest Day Night Differential</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            RDNOT <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Rest Day Night Differential Overtime</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px] bg-yellow-300 text-black font-bold border-r border-yellow-400">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            HDOT <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Holiday Overtime</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            HDND <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Holiday Night Differential</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">Remarks</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.summaries.map((summary) => (
                                <TableRow key={summary.id} className="h-8">
                                    <TableCell className="font-medium py-1 px-2 text-[10px]">{summary.name}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px]">{summary.absent > 0 ? summary.absent : '—'}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px]">{summary.late > 0 ? summary.late : '—'}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px]">{formatDuration(summary.undertime)}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px] bg-yellow-100 text-black font-semibold border-r border-yellow-200">{formatDuration(summary.rgot)}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px]">{formatDuration(summary.rgnd)}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px]">{formatDuration(summary.rgotnd)}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px] bg-yellow-100 text-black font-semibold border-r border-yellow-200">{formatDuration(summary.rd_rdot)}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px]">{formatDuration(summary.rdnd)}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px]">{formatDuration(summary.rdnot)}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px] bg-yellow-100 text-black font-semibold border-r border-yellow-200">{formatDuration(summary.hdot)}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px]">{formatDuration(summary.hdnd)}</TableCell>
                                    <TableCell className="py-1 px-2 text-[10px]">
                                        {summary.remarks ? (
                                            <Button
                                                variant="ghost"
                                                className="h-6 px-2 text-[10px] text-primary hover:text-info hover:bg-primary/5 w-full justify-start truncate max-w-[150px]"
                                                onClick={() => onViewRemarks(summary.id, summary.name)}
                                            >
                                                <ScrollText className="h-3 w-3 mr-1.5 flex-shrink-0" />
                                                <span className="truncate">{summary.remarks}</span>
                                            </Button>
                                        ) : <span className="text-muted-foreground pl-2">—</span>}
                                    </TableCell>
                                </TableRow>
                            ))}
                            {data.summaries.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={13} className="text-center py-4 text-muted-foreground text-[10px]">
                                        No employees found for this period.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
            </div>
        </TooltipProvider>
    );
};


interface AttendanceReportTabProps {
    employees: any[];
    attendanceRecords: any;
    getAttendanceMetricsForEmployee: (employee: any, attendance: any, dateKey: string) => any;
    onUpdateRecord: (dateKey: string, employeeId: string, updates: any) => Promise<void>;
}

const generatePayrollPeriods = () => {
    const periods = [];
    const today = new Date();
    // Generate periods for current year and previous year
    const startYear = getYear(today) - 1;
    const endYear = getYear(today);

    for (let year = endYear; year >= startYear; year--) {
        for (let month = 11; month >= 0; month--) {
            // Second period: 16th to End
            const secondPeriodEnd = endOfMonth(new Date(year, month, 1));
            periods.push({
                label: `Dec 16 - ${format(secondPeriodEnd, 'dd')}, ${year}`,
                value: `${year}-${String(month + 1).padStart(2, '0')}-2`, // YYYY-MM-2 indicates 2nd period
                start: new Date(year, month, 16),
                end: secondPeriodEnd
            });

            // First period: 1st to 15th
            periods.push({
                label: `${format(new Date(year, month, 1), 'MMM')} 01 - 15, ${year}`,
                value: `${year}-${String(month + 1).padStart(2, '0')}-1`, // YYYY-MM-1 indicates 1st period
                start: new Date(year, month, 1),
                end: new Date(year, month, 15)
            });
        }
    }

    // Sort descending by date
    return periods.sort((a, b) => b.start.getTime() - a.start.getTime());
}

export function AttendanceReportTab(props: AttendanceReportTabProps) {
    const { employees, attendanceRecords, getAttendanceMetricsForEmployee } = props;
    const [reportPeriod, setReportPeriod] = React.useState<'daily' | 'weekly' | 'monthly' | 'payroll' | 'custom'>('daily');
    const [customReportDate, setCustomReportDate] = React.useState<DateRange | undefined>();
    const [printableData, setPrintableData] = React.useState<PrintableReportData | null>(null);
    const [reportDate, setReportDate] = React.useState<Date>(new Date());
    const [selectedEmployeeId, setSelectedEmployeeId] = React.useState<string | null>(null);
    const [isComboboxOpen, setIsComboboxOpen] = React.useState(false);

    const payrollPeriods = React.useMemo(() => generatePayrollPeriods(), []);
    const [selectedPayrollPeriod, setSelectedPayrollPeriod] = React.useState<string>(payrollPeriods[0]?.value || '');

    // Remarks View Dialog
    const [viewRemarksOpen, setViewRemarksOpen] = React.useState(false);
    const [selectedEmployeeForView, setSelectedEmployeeForView] = React.useState<any>(null);
    const [viewDate, setViewDate] = React.useState<Date>(new Date());

    // Manual Adjustment State
    const [adjRgot, setAdjRgot] = React.useState('');
    const [adjRdot, setAdjRdot] = React.useState('');
    const [adjRdnot, setAdjRdnot] = React.useState('');
    const [adjHdot, setAdjHdot] = React.useState('');
    const [adjHdnd, setAdjHdnd] = React.useState('');
    const [adjRemarks, setAdjRemarks] = React.useState('');

    const handleViewRemarks = (employeeId: string, name: string) => {
        const emp = employees.find(e => e.id === employeeId);
        if (!emp) return;
        setSelectedEmployeeForView(emp);
        // Default to first day of period or today
        setViewDate(new Date());
        setViewRemarksOpen(true);
    };

    const handleAddAdjustment = async () => {
        if (!selectedEmployeeForView || !props.onUpdateRecord) return;
        const dateKey = format(viewDate, 'yyyy-MM-dd');

        // Prepare updates
        const updates: any = {};
        if (adjRgot) updates.manualRgot = parseFloat(adjRgot) * 60; // Convert hours to mins if input is hours? Assuming input is Hours for user friendliness
        if (adjRdot) updates.manualRdot = parseFloat(adjRdot) * 60;
        if (adjRdnot) updates.manualRdnot = parseFloat(adjRdnot) * 60;
        if (adjHdot) updates.manualHdot = parseFloat(adjHdot) * 60;
        if (adjHdnd) updates.manualHdnd = parseFloat(adjHdnd) * 60;

        // Append remark
        if (adjRemarks) {
            const currentRecord = props.attendanceRecords[dateKey]?.[selectedEmployeeForView.id] || {};
            const existing = currentRecord.remarks ? currentRecord.remarks + '; ' : '';
            updates.remarks = existing + `[Adj] ${adjRemarks}`;
        }

        await props.onUpdateRecord(dateKey, selectedEmployeeForView.id, updates);

        // Clear inputs
        setAdjRgot(''); setAdjRdot(''); setAdjRdnot(''); setAdjHdot(''); setAdjHdnd(''); setAdjRemarks('');
    };


    const preparePrintData = React.useCallback(() => {
        let startDate, endDate;
        let title = '';
        let range = '';

        let targetEmployees = employees.filter(e => e.status === 'Active' || e.status === 'On Leave');
        const selectedEmployee = employees.find(e => e.id === selectedEmployeeId);
        if (selectedEmployee) {
            targetEmployees = [selectedEmployee];
            title = `Attendance Report for ${selectedEmployee.name}`;
        }

        switch (reportPeriod) {
            case 'daily':
                startDate = reportDate;
                endDate = reportDate;
                title = title || 'Daily Attendance Report';
                range = format(reportDate, 'PPPP');
                break;
            case 'weekly':
                startDate = startOfWeek(reportDate);
                endDate = endOfWeek(reportDate);
                title = title || 'Weekly Attendance Report';
                range = `${format(startDate, 'MMM d, yyyy')} - ${format(endDate, 'MMM d, yyyy')}`;
                break;
            case 'monthly':
                startDate = startOfMonth(reportDate);
                endDate = endOfMonth(reportDate);
                title = title || 'Monthly Attendance Report';
                range = format(reportDate, 'MMMM yyyy');
                break;
            case 'payroll':
                const period = payrollPeriods.find(p => p.value === selectedPayrollPeriod);
                if (period) {
                    startDate = period.start;
                    endDate = period.end;
                    title = title || 'Payroll Period Attendance Report';
                    range = period.label;
                } else {
                    // Fallback
                    startDate = reportDate;
                    endDate = reportDate;
                    range = 'Invalid Period';
                }
                break;
            case 'custom':
                if (!customReportDate?.from) {
                    setPrintableData(null);
                    return;
                }
                startDate = customReportDate.from;
                endDate = customReportDate.to || customReportDate.from;
                title = title || 'Custom Range Attendance Report';
                range = `${format(startDate, 'MMM d, yyyy')} - ${format(endDate, 'MMM d, yyyy')}`;
                break;
        }

        // Calculate summaries for each employee
        const summaries: EmployeeSummary[] = targetEmployees.map(emp => {
            let totalAbsent = 0;
            let totalLate = 0;
            let totalUndertime = 0;
            let totalRgot = 0;
            let total_rd_rdot = 0;
            let total_rdnot = 0;
            let total_hdot = 0;
            let total_hdnd = 0;
            const collectedRemarks: string[] = [];
            const interval = eachDayOfInterval({ start: startDate!, end: endDate! });

            interval.forEach(day => {
                const dayKey = format(day, 'yyyy-MM-dd');
                const dailyRecords = attendanceRecords[dayKey] || {};
                const attendance = dailyRecords[emp.id] || {};
                const metrics = getAttendanceMetricsForEmployee(emp, attendance, dayKey);

                if (metrics.status === 'Absent' && emp.status !== 'On Leave') {
                    // Only count as absent if it's a weekday (Mon-Fri) - Simplification
                    // In a real app, we'd check against work schedule/calendar
                    if (day.getDay() !== 0 && day.getDay() !== 6) {
                        totalAbsent++;
                    }
                }

                if (metrics.lateMinutes) totalLate += metrics.lateMinutes;
                if (metrics.earlyLeavingMinutes) totalUndertime += metrics.earlyLeavingMinutes;
                if (metrics.overtimeMinutes) totalRgot += metrics.overtimeMinutes;

                // Add Manual Adjustments
                if (attendance.manualRgot) totalRgot += (attendance.manualRgot || 0);
                if (attendance.manualRdot) total_rd_rdot += (attendance.manualRdot || 0);
                if (attendance.manualRdnot) total_rdnot += (attendance.manualRdnot || 0);
                if (attendance.manualHdot) total_hdot += (attendance.manualHdot || 0);
                if (attendance.manualHdnd) total_hdnd += (attendance.manualHdnd || 0);

                if (attendance.remarks) {
                    collectedRemarks.push(`${format(day, 'MMM d')}: ${attendance.remarks}`);
                }
            });

            return {
                id: emp.id,
                name: emp.name,
                absent: totalAbsent,
                late: totalLate,
                undertime: totalUndertime,
                rgot: totalRgot,
                rgnd: 0,
                rgotnd: 0,
                rd_rdot: total_rd_rdot,
                rdnd: 0,
                rdnot: total_rdnot,
                hdot: total_hdot,
                hdnd: total_hdnd,
                remarks: collectedRemarks.join('; ')
            };
        });

        // SORTING: QR Attendance first, then Alphabetical
        summaries.sort((a, b) => {
            const aIsQr = a.name.toLowerCase().includes('qr attendance');
            const bIsQr = b.name.toLowerCase().includes('qr attendance');
            if (aIsQr && !bIsQr) return -1;
            if (!aIsQr && bIsQr) return 1;
            return a.name.trim().toLowerCase().localeCompare(b.name.trim().toLowerCase());
        });

        setPrintableData({ title, range, summaries });
    }, [reportDate, employees, attendanceRecords, getAttendanceMetricsForEmployee, customReportDate, reportPeriod, selectedEmployeeId, payrollPeriods, selectedPayrollPeriod]);

    React.useEffect(() => {
        preparePrintData();
    }, [preparePrintData]);

    const handleDownloadPdf = () => {
        if (!printableData) return;
        const doc = new jsPDF('l'); // Landscape for more columns
        const data = printableData;

        doc.setFontSize(18);
        doc.text(data.title, 14, 22);
        doc.setFontSize(11);
        doc.setTextColor(100);
        doc.text(data.range, 14, 30);

        let yPos = 40;

        (doc as any).autoTable({
            startY: yPos,
            head: [['Employee Name', 'Absent', 'Late', 'UT', 'RGOT', 'RGND', 'RGOTND', 'RD/RDOT', 'RDND', 'RDNOT', 'HDOT', 'HDND', 'Remarks']],
            body: data.summaries.map((s: EmployeeSummary) => [
                s.name,
                s.absent > 0 ? s.absent : '-',
                s.late > 0 ? s.late : '-',
                formatDuration(s.undertime),
                formatDuration(s.rgot),
                formatDuration(s.rgnd),
                formatDuration(s.rgotnd),
                formatDuration(s.rd_rdot),
                formatDuration(s.rdnd),
                formatDuration(s.rdnot),
                formatDuration(s.hdot),
                formatDuration(s.hdnd),
                s.remarks
            ]),
            theme: 'striped',
            headStyles: { fillColor: [37, 99, 235], fontSize: 8 },
            styles: {
                cellPadding: 2,
                fontSize: 8,
                valign: 'middle',
                halign: 'center'
            },
            columnStyles: {
                0: { halign: 'left', cellWidth: 40 }, // Name column
            },
        });

        const fileName = `attendance-summary-${data.range.replace(/[ ,]/g, '_')}.pdf`;
        doc.save(fileName);
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Attendance Report</CardTitle>
                <CardDescription>View and download attendance reports. Select a period below.</CardDescription>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pt-4">
                    <Tabs value={reportPeriod} onValueChange={(value) => setReportPeriod(value as any)}>
                        <TabsList>
                            <TabsTrigger value="daily">Daily</TabsTrigger>
                            <TabsTrigger value="weekly">Weekly</TabsTrigger>
                            <TabsTrigger value="monthly">Monthly</TabsTrigger>
                            <TabsTrigger value="payroll">Payroll Period</TabsTrigger>
                            <TabsTrigger value="custom">Custom</TabsTrigger>
                        </TabsList>
                    </Tabs>
                    {reportPeriod === 'custom' ? (
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    id="date-range-picker"
                                    variant={"outline"}
                                    className={cn(
                                        "w-full sm:w-[260px] justify-start text-left font-normal",
                                        !customReportDate && "text-muted-foreground"
                                    )}
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {customReportDate?.from ? (
                                        customReportDate.to ? (
                                            <>
                                                {format(customReportDate.from, "LLL dd, y")} -{" "}
                                                {format(customReportDate.to, "LLL dd, y")}
                                            </>
                                        ) : (
                                            format(customReportDate.from, "LLL dd, y")
                                        )
                                    ) : (
                                        <span>Pick a date range</span>
                                    )}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                    initialFocus
                                    mode="range"
                                    defaultMonth={customReportDate?.from}
                                    selected={customReportDate}
                                    onSelect={setCustomReportDate}
                                    numberOfMonths={2}
                                />
                            </PopoverContent>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                    initialFocus
                                    mode="range"
                                    defaultMonth={customReportDate?.from}
                                    selected={customReportDate}
                                    onSelect={setCustomReportDate}
                                    numberOfMonths={2}
                                />
                            </PopoverContent>
                        </Popover>
                    ) : reportPeriod === 'payroll' ? (
                        <Select value={selectedPayrollPeriod} onValueChange={setSelectedPayrollPeriod} disabled={payrollPeriods.length === 0}>
                            <SelectTrigger className="w-full sm:w-[260px]">
                                <SelectValue placeholder="Select payroll period" />
                            </SelectTrigger>
                            <SelectContent className="max-h-[300px]">
                                {payrollPeriods.map((period) => (
                                    <SelectItem key={period.value} value={period.value}>
                                        {period.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    ) : (
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant={"outline"}
                                    className={cn("w-full sm:w-[260px] justify-start text-left font-normal", !reportDate && "text-muted-foreground")}
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {reportDate ? format(reportDate, "PPP") : <span>Pick a date</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar mode="single" selected={reportDate} onSelect={(d) => d && setReportDate(d)} initialFocus />
                            </PopoverContent>
                        </Popover>
                    )}
                    <Popover open={isComboboxOpen} onOpenChange={setIsComboboxOpen}>
                        <PopoverTrigger asChild>
                            <Button
                                variant="outline"
                                role="combobox"
                                aria-expanded={isComboboxOpen}
                                className="w-full sm:w-[250px] justify-between"
                            >
                                {selectedEmployeeId
                                    ? employees.find((employee) => employee.id === selectedEmployeeId)?.name
                                    : "Select employee..."}
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[250px] p-0">
                            <Command>
                                <CommandInput placeholder="Search employee..." />
                                <CommandList>
                                    <CommandEmpty>No employee found.</CommandEmpty>
                                    <CommandGroup>
                                        <CommandItem
                                            value="all"
                                            onSelect={() => {
                                                setSelectedEmployeeId(null)
                                                setIsComboboxOpen(false)
                                            }}
                                        >
                                            <Check
                                                className={cn(
                                                    "mr-2 h-4 w-4",
                                                    selectedEmployeeId === null ? "opacity-100" : "opacity-0"
                                                )}
                                            />
                                            All Employees
                                        </CommandItem>
                                        {employees.map((employee) => (
                                            <CommandItem
                                                key={employee.id}
                                                value={employee.name}
                                                onSelect={(currentValue) => {
                                                    setSelectedEmployeeId(employee.id)
                                                    setIsComboboxOpen(false)
                                                }}
                                            >
                                                <Check
                                                    className={cn(
                                                        "mr-2 h-4 w-4",
                                                        selectedEmployeeId === employee.id ? "opacity-100" : "opacity-0"
                                                    )}
                                                />
                                                {employee.name}
                                            </CommandItem>
                                        ))}
                                    </CommandGroup>
                                </CommandList>
                            </Command>
                        </PopoverContent>
                    </Popover>
                    <Button onClick={handleDownloadPdf} disabled={!printableData}>
                        <FileDown className="mr-2 h-4 w-4" />
                        Download Report
                    </Button>
                </div>
            </CardHeader>
            <CardContent>
                <div className="rounded-md border my-4 bg-muted/20 p-4">
                    <PrintableReport data={printableData} onViewRemarks={handleViewRemarks} />
                </div>
            </CardContent>
            <Dialog open={viewRemarksOpen} onOpenChange={setViewRemarksOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Adjustments for {selectedEmployeeForView?.name}</DialogTitle>
                        <DialogDescription>
                            View manual overtime or remarks for a specific date. Edits can be made in Daily Attendance.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 py-4">
                        <div className="flex flex-col gap-2">
                            <Label>Date</Label>
                            <input
                                type="date"
                                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                value={format(viewDate, 'yyyy-MM-dd')}
                                disabled
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>RGOT (Hours)</Label>
                                <Input type="number" value={adjRgot} readOnly className="bg-muted" placeholder="-" />
                            </div>
                            <div className="space-y-2">
                                <Label>RD/RDOT (Hours)</Label>
                                <Input type="number" value={adjRdot} readOnly className="bg-muted" placeholder="-" />
                            </div>
                            <div className="space-y-2">
                                <Label>RDNOT (Hours)</Label>
                                <Input type="number" value={adjRdnot} readOnly className="bg-muted" placeholder="-" />
                            </div>
                            <div className="space-y-2">
                                <Label>HDOT (Hours)</Label>
                                <Input type="number" value={adjHdot} readOnly className="bg-muted" placeholder="-" />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label>Note / Remarks</Label>
                            <Textarea value={adjRemarks} readOnly className="bg-muted" placeholder="No remarks..." />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setViewRemarksOpen(false)}>Close</Button>
                    </DialogFooter>

                    {/* Show existing remarks for the selected period if any */}
                    <div className="mt-4 border-t pt-4">
                        <h4 className="text-sm font-semibold mb-2">Remarks in Period:</h4>
                        <div className="max-h-[150px] overflow-y-auto space-y-2">
                            {/* Logic to show existing remarks would go here, maybe passed stored in selectedEmployeeForView? */}
                            {/* For now, just simplistic list */}
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
