
'use client';

import NextImage from 'next/image';
import * as React from 'react';
import type { DateRange } from "react-day-picker";
import { buildAttendanceSummaryPdf, formatDuration } from '@/lib/pdf/attendance-summary-pdf';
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
import { Calendar as CalendarIcon, FileDown, FileSpreadsheet, Bookmark, BookmarkPlus, Trash2, Check, ChevronsUpDown, User, Users } from 'lucide-react';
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
import { subMonths, startOfYear, endOfYear, getYear, getMonth, setDate, addDays, subDays } from "date-fns"

import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip"
import { HelpCircle, ScrollText } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { useCollection, setDocument, deleteDocument } from '@/lib/firestore';
import { calculateSessionsMetrics, employeeShiftWindow, sessionsFromRecord, splitShiftDayAcrossDates } from '@/lib/attendance-logic';
import { isScheduledWorkday } from '@/lib/salary-rates';
import { resolveShiftDayKey } from '@/lib/time-utils';
import { formatShiftDayLabel, isNightShiftName } from '@/lib/terminal-roster';
import { getHolidayCalendar } from '@/lib/philippine-holidays';
import { holidayTypeShortLabel, type Holiday } from '@/lib/holidayData';

interface PayrollShiftDay {
    dateKey: string;
    label: string;
    clockIn: string;
    clockOut: string;
    netMinutes: number;
    overtimeMinutes: number;
    /** False for the carry-in shift that started before the period opened. */
    inPeriod: boolean;
    /** Prorated cutoff note when the shift crossed midnight. */
    portionNote: string;
}

// Define the structure for employee summary
interface EmployeeSummary {
    id: string;
    name: string;
    /** Effective scheduled window: employee override → shift template → company default. */
    shiftWindow: string;
    /** Date this employee's shift belongs to, e.g. "Nov 9". */
    shiftDay: string;
    /** Payroll only: prorated hours at the cutoff, e.g. "3h 33m in · 4h 27m outside". */
    cutoffSplit: string;
    /** Payroll only: which shifts were split, e.g. "Nov 15→Nov 16". */
    cutoffDetail: string;
    /** Payroll only: per-shift-day rows behind this employee's totals. */
    shiftDays: PayrollShiftDay[];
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

interface ReportHoliday {
    dateKey: string;
    dateLabel: string;
    name: string;
    typeLabel: string;
}

// Define the structure for printable report data
interface PrintableReportData {
    title: string;
    range: string;
    summaries: EmployeeSummary[];
    /** Holidays inside the reported range — these days are never counted as absences. */
    holidays: ReportHoliday[];
}

const PrintableReport = ({ data, onViewRemarks, includeCutoffSplit, onViewBreakdown }: { data: PrintableReportData | null, onViewRemarks: (name: string, remarks: string) => void, includeCutoffSplit?: boolean, onViewBreakdown?: (summary: EmployeeSummary) => void }) => {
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

                {data.holidays.length > 0 && (
                    <div className="mb-3 flex flex-wrap items-center gap-1.5">
                        <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Holidays in period
                        </span>
                        {data.holidays.map((holiday) => (
                            <span
                                key={holiday.dateKey}
                                className="inline-flex items-center gap-1 rounded border border-amber-300/70 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700"
                            >
                                <span className="font-mono">{holiday.dateLabel}</span>
                                <span>{holiday.name}</span>
                                <span className="rounded bg-amber-100 px-1 text-[9px] font-semibold uppercase tracking-wide">
                                    {holiday.typeLabel}
                                </span>
                            </span>
                        ))}
                    </div>
                )}

                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="h-8">
                                <TableHead className="w-[150px] py-1 px-2 h-8 text-[10px]">Employees Name</TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            Shift Window <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Scheduled hours for this employee (custom override, template, or company default)</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                    <Tooltip>
                                        <TooltipTrigger className="flex items-center gap-1 justify-center">
                                            Shift Day <HelpCircle className="h-3 w-3" />
                                        </TooltipTrigger>
                                        <TooltipContent>Date the shift belongs to — a 20:00–05:00 night shift stays on the date it started</TooltipContent>
                                    </Tooltip>
                                </TableHead>
                                {includeCutoffSplit && (
                                    <TableHead className="text-center py-1 px-2 h-8 text-[10px]">
                                        <Tooltip>
                                            <TooltipTrigger className="flex items-center gap-1 justify-center">
                                                Cutoff Split <HelpCircle className="h-3 w-3" />
                                            </TooltipTrigger>
                                            <TooltipContent>
                                                Night-shift hours prorated at the payroll cutoff: what landed inside this period and what spills outside it
                                            </TooltipContent>
                                        </Tooltip>
                                    </TableHead>
                                )}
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
                                    <TableCell className="text-center py-1 px-2 text-[10px] font-mono">{summary.shiftWindow}</TableCell>
                                    <TableCell className="text-center py-1 px-2 text-[10px] font-mono">{summary.shiftDay}</TableCell>
                                    {includeCutoffSplit && (
                                        <TableCell
                                            title={summary.cutoffDetail || 'No cross-midnight shift split in this period'}
                                            className="text-center py-1 px-2 text-[9px] font-mono"
                                        >
                                            {onViewBreakdown && summary.shiftDays.length > 0 ? (
                                                <Button
                                                    variant="ghost"
                                                    className="h-6 px-1.5 text-[9px] font-mono text-primary hover:bg-primary/5"
                                                    onClick={() => onViewBreakdown(summary)}
                                                >
                                                    {summary.cutoffSplit}
                                                </Button>
                                            ) : (
                                                summary.cutoffSplit
                                            )}
                                        </TableCell>
                                    )}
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
                                    <TableCell colSpan={includeCutoffSplit ? 16 : 15} className="text-center py-4 text-muted-foreground text-[10px]">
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


interface ReportPreset {
    id: string;
    name: string;
    reportPeriod: 'daily' | 'weekly' | 'monthly' | 'payroll' | 'custom';
    reportDate: string;
    customFrom?: string;
    customTo?: string;
    payrollPeriod: string;
    employeeId: string | null;
    shiftScope: 'all' | 'day' | 'night';
    /** ISO timestamp — presets are listed newest first. */
    createdAt?: string;
}

interface AttendanceReportTabProps {
    employees: any[];
    attendanceRecords: any;
    getAttendanceMetricsForEmployee: (employee: any, attendance: any, dateKey: string) => any;
    onUpdateRecord: (dateKey: string, employeeId: string, updates: any) => Promise<void>;
    /** Shift templates + salary config resolve each employee's scheduled window. */
    shiftTemplates?: any[];
    salaryConfig?: any;
}

const generatePayrollPeriods = () => {
    const periods = [];
    const today = new Date();
    // Generate periods for current year and previous year
    const startYear = getYear(today) - 1;
    const endYear = getYear(today);

    for (let year = endYear; year >= startYear; year--) {
        for (let month = 11; month >= 0; month--) {
            const currentMonthDate = new Date(year, month, 1);
            const prevMonthDate = subMonths(currentMonthDate, 1);

            // Second period (2nd Cutoff): 11th to 25th of current month
            periods.push({
                label: `${format(currentMonthDate, 'MMM')} 11 - 25, ${year}`,
                value: `${year}-${String(month + 1).padStart(2, '0')}-2`, // YYYY-MM-2 indicates 2nd period
                start: new Date(year, month, 11),
                end: new Date(year, month, 25)
            });

            // First period (1st Cutoff): 26th of previous month to 10th of current month
            periods.push({
                label: `${format(prevMonthDate, 'MMM')} 26 - ${format(currentMonthDate, 'MMM')} 10, ${year}`,
                value: `${year}-${String(month + 1).padStart(2, '0')}-1`, // YYYY-MM-1 indicates 1st period
                start: setDate(prevMonthDate, 26),
                end: new Date(year, month, 10)
            });
        }
    }

    // Sort descending by date
    return periods.sort((a, b) => b.start.getTime() - a.start.getTime());
}

export function AttendanceReportTab(props: AttendanceReportTabProps) {
    const { employees, attendanceRecords, getAttendanceMetricsForEmployee, shiftTemplates, salaryConfig } = props;
    const [reportPeriod, setReportPeriod] = React.useState<'daily' | 'weekly' | 'monthly' | 'payroll' | 'custom'>('daily');
    const [shiftScope, setShiftScope] = React.useState<'all' | 'day' | 'night'>('all');
    const [customReportDate, setCustomReportDate] = React.useState<DateRange | undefined>(() => ({
        from: startOfWeek(new Date()),
        to: new Date(),
    }));
    const [printableData, setPrintableData] = React.useState<PrintableReportData | null>(null);
    const [reportDate, setReportDate] = React.useState<Date>(new Date());
    const [selectedEmployeeId, setSelectedEmployeeId] = React.useState<string | null>(null);
    const [isComboboxOpen, setIsComboboxOpen] = React.useState(false);
    const { toast } = useToast();

    // Saved report presets live in Firestore (`reportPresets`) so every HR device
    // sees the same views. The collection is read in realtime and shared org-wide.
    const { data: presetDocs } = useCollection<ReportPreset>('reportPresets');
    const { data: holidayDocs } = useCollection<Holiday>('holidays');
    const presets = React.useMemo(
        () =>
            [...(presetDocs || [])].sort((a, b) =>
                (b.createdAt || '').localeCompare(a.createdAt || '')
            ),
        [presetDocs]
    );
    const [isPresetDialogOpen, setIsPresetDialogOpen] = React.useState(false);
    const [presetName, setPresetName] = React.useState('');

    const applyPreset = (preset: ReportPreset) => {
        setReportPeriod(preset.reportPeriod);
        setReportDate(new Date(preset.reportDate));
        setCustomReportDate(
            preset.customFrom
                ? {
                    from: new Date(preset.customFrom),
                    to: preset.customTo ? new Date(preset.customTo) : undefined,
                }
                : undefined
        );
        setSelectedPayrollPeriod(preset.payrollPeriod);
        setSelectedEmployeeId(preset.employeeId);
        setShiftScope(preset.shiftScope);
        toast({ title: 'Preset applied', description: preset.name });
    };

    const savePreset = async () => {
        const name = presetName.trim();
        if (!name) return;

        const id = `preset-${Date.now()}`;
        const preset: ReportPreset = {
            id,
            name,
            reportPeriod,
            reportDate: reportDate.toISOString(),
            customFrom: customReportDate?.from ? customReportDate.from.toISOString() : undefined,
            customTo: customReportDate?.to ? customReportDate.to.toISOString() : undefined,
            payrollPeriod: selectedPayrollPeriod,
            employeeId: selectedEmployeeId,
            shiftScope,
            createdAt: new Date().toISOString(),
        };

        try {
            await setDocument('reportPresets', id, preset);
            setPresetName('');
            setIsPresetDialogOpen(false);
            toast({ title: 'Report preset saved', description: `${name} is now available to every user.` });
        } catch (error) {
            console.error('Failed to save report preset', error);
            toast({
                variant: 'destructive',
                title: 'Could not save preset',
                description: 'The reportPresets collection needs the updated Firestore rules.',
            });
        }
    };

    const deletePreset = async (id: string) => {
        try {
            await deleteDocument('reportPresets', id);
        } catch (error) {
            console.error('Failed to delete report preset', error);
            toast({ variant: 'destructive', title: 'Could not delete preset' });
        }
    };

    // Per-shift-day breakdown of a payroll row.
    const [breakdownSummary, setBreakdownSummary] = React.useState<EmployeeSummary | null>(null);

    const exportBreakdownCsv = () => {
        if (!breakdownSummary) return;
        const header = ['Shift Day', 'In', 'Out', 'Hours', 'Overtime', 'In Period', 'Cutoff Split'];
        const rows: Array<Array<string>> = breakdownSummary.shiftDays.map((day) => [
            day.dateKey,
            day.clockIn,
            day.clockOut,
            formatDuration(day.netMinutes),
            day.overtimeMinutes > 0 ? formatDuration(day.overtimeMinutes) : '-',
            day.inPeriod ? 'Yes' : 'No',
            day.portionNote || '-',
        ]);
        const csv = [header, ...rows]
            .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
            .join('\r\n');
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `shift-day-breakdown-${breakdownSummary.name.replace(/\s+/g, '_')}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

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

    const activeDateBounds = React.useMemo(() => {
        switch (reportPeriod) {
            case 'daily':
                return { startDate: reportDate, endDate: reportDate };
            case 'weekly':
                return { startDate: startOfWeek(reportDate), endDate: endOfWeek(reportDate) };
            case 'monthly':
                return { startDate: startOfMonth(reportDate), endDate: endOfMonth(reportDate) };
            case 'payroll': {
                const period = payrollPeriods.find(p => p.value === selectedPayrollPeriod);
                return period
                    ? { startDate: period.start, endDate: period.end }
                    : { startDate: reportDate, endDate: reportDate };
            }
            case 'custom':
                return customReportDate?.from
                    ? { startDate: customReportDate.from, endDate: customReportDate.to || customReportDate.from }
                    : null;
        }
    }, [reportPeriod, reportDate, payrollPeriods, selectedPayrollPeriod, customReportDate]);

    const handleViewRemarks = (employeeId: string, _name: string) => {
        const emp = employees.find(e => e.id === employeeId);
        if (!emp) return;
        setSelectedEmployeeForView(emp);
        const defaultDate = activeDateBounds?.startDate || reportDate;
        setViewDate(defaultDate);
        setViewRemarksOpen(true);
    };

    const viewDateKey = format(viewDate, 'yyyy-MM-dd');
    const selectedViewRecord = selectedEmployeeForView
        ? attendanceRecords[viewDateKey]?.[selectedEmployeeForView.id] || {}
        : {};

    const periodRemarks = React.useMemo(() => {
        if (!selectedEmployeeForView || !activeDateBounds) return [];
        return eachDayOfInterval({ start: activeDateBounds.startDate, end: activeDateBounds.endDate })
            .map((day) => {
                const dayKey = format(day, 'yyyy-MM-dd');
                const rec = attendanceRecords[dayKey]?.[selectedEmployeeForView.id];
                if (!rec) return null;
                const hasAdj = Boolean(
                    rec.manualRgot || rec.manualRdot || rec.manualRdnot || rec.manualHdot || rec.manualHdnd
                );
                if (!rec.remarks && !hasAdj) return null;
                return {
                    day,
                    dayKey,
                    label: format(day, 'MMM d, yyyy'),
                    remarks: rec.remarks || '',
                    manualRgot: rec.manualRgot ? Number((rec.manualRgot / 60).toFixed(2)) : 0,
                    manualRdot: rec.manualRdot ? Number((rec.manualRdot / 60).toFixed(2)) : 0,
                    manualRdnot: rec.manualRdnot ? Number((rec.manualRdnot / 60).toFixed(2)) : 0,
                    manualHdot: rec.manualHdot ? Number((rec.manualHdot / 60).toFixed(2)) : 0,
                };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);
    }, [selectedEmployeeForView, activeDateBounds, attendanceRecords]);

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

        // Shift scope narrows the roster; the Shift Day column then shows which
        // date each row's shift belongs to.
        let targetEmployees = employees.filter(e => {
            if (e.status !== 'Active' && e.status !== 'On Leave') return false;
            if (shiftScope === 'all') return true;
            const isNight = isNightShiftName(e.shift || e.schedule);
            return shiftScope === 'night' ? isNight : !isNight;
        });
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

        // Make the shift scope explicit in the printed heading and range.
        if (shiftScope !== 'all') {
            title = `${title} · ${shiftScope === 'night' ? 'Night Shift' : 'Day Shift'}`;
        }
        if (shiftScope === 'night' && startDate && endDate) {
            range = `${range} · night shift closes ${format(addDays(endDate, 1), 'MMM d')}`;
        }
        if (reportPeriod === 'payroll') {
            range = `${range} · cross-midnight hours split at the cutoff`;
        }

        // Presets plus saved company rows, so a holiday never reads as an absence.
        const holidayByDate = new Map(
            getHolidayCalendar(holidayDocs, [startDate!.getFullYear(), endDate!.getFullYear()]).map(
                (holiday) => [holiday.date, holiday]
            )
        );
        const reportHolidays: ReportHoliday[] = eachDayOfInterval({ start: startDate!, end: endDate! }).flatMap(
            (day) => {
                const dayKey = format(day, 'yyyy-MM-dd');
                const holiday = holidayByDate.get(dayKey);
                return holiday
                    ? [
                        {
                            dateKey: dayKey,
                            dateLabel: format(day, 'MMM dd'),
                            name: holiday.name,
                            typeLabel: holidayTypeShortLabel(holiday.type),
                        },
                    ]
                    : [];
            }
        );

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
            let latestAttendanceDate: Date | null = null;
            let cutoffInMinutes = 0;
            let cutoffSpillMinutes = 0;
            const cutoffSegments: string[] = [];
            const payrollShiftDays: PayrollShiftDay[] = [];
            const interval = eachDayOfInterval({ start: startDate!, end: endDate! });

            interval.forEach(day => {
                const dayKey = format(day, 'yyyy-MM-dd');
                const dailyRecords = attendanceRecords[dayKey] || {};
                const attendance = dailyRecords[emp.id] || {};
                const metrics = getAttendanceMetricsForEmployee(emp, attendance, dayKey);

                if (metrics.status === 'Absent' && emp.status !== 'On Leave' && !holidayByDate.has(dayKey)) {
                    if (isScheduledWorkday(day, salaryConfig)) {
                        totalAbsent++;
                    }
                }

                if (metrics.lateMinutes) totalLate += metrics.lateMinutes;
                if (metrics.earlyLeavingMinutes) totalUndertime += metrics.earlyLeavingMinutes;
                // Payroll totals are prorated at the cutoff below instead.
                if (reportPeriod !== 'payroll' && metrics.overtimeMinutes) totalRgot += metrics.overtimeMinutes;

                if (attendance.clockIn || attendance.clockOut || metrics.status === 'Present') {
                    latestAttendanceDate = day;
                }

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

            // Payroll cutoff: a night shift that starts inside the period but
            // closes after the cutoff is split at midnight, so only the hours (and
            // OT) rendered inside the period land in it. The shift that began the
            // night before the period is read too, for its post-midnight share.
            if (reportPeriod === 'payroll' && startDate && endDate) {
                const requiredWorkMinutes = (salaryConfig?.workHoursPerDay || 8) * 60;
                const periodStartKey = format(startDate, 'yyyy-MM-dd');
                const periodEndKey = format(endDate, 'yyyy-MM-dd');
                const employeeShift = emp.shift || emp.schedule || '';

                for (
                    let cursor = subDays(startDate, 1);
                    format(cursor, 'yyyy-MM-dd') <= periodEndKey;
                    cursor = addDays(cursor, 1)
                ) {
                    const shiftDayKey = format(cursor, 'yyyy-MM-dd');
                    const record = (attendanceRecords[shiftDayKey] || {})[emp.id];
                    if (!record) continue;

                    const sessions = sessionsFromRecord(record, employeeShift, salaryConfig);
                    if (!sessions.length) continue;

                    const dayMetrics = calculateSessionsMetrics(sessions, salaryConfig, employeeShift);
                    const shiftDayInPeriod =
                        shiftDayKey >= periodStartKey && shiftDayKey <= periodEndKey;

                    // Day-level split: OT is a whole-day figure and is allocated
                    // across the portions by paid minutes.
                    const portions = splitShiftDayAcrossDates(sessions, shiftDayKey, requiredWorkMinutes);
                    let dayInMinutes = 0;
                    let dayOutsideMinutes = 0;

                    portions.forEach((portion) => {
                        const inPeriod =
                            portion.dateKey >= periodStartKey && portion.dateKey <= periodEndKey;
                        if (inPeriod) {
                            cutoffInMinutes += portion.netMinutes;
                            dayInMinutes += portion.netMinutes;
                            totalRgot += portion.overtimeMinutes;
                        } else {
                            cutoffSpillMinutes += portion.netMinutes;
                            dayOutsideMinutes += portion.netMinutes;
                        }
                    });

                    if (portions.length > 1) {
                        const segment = `${formatShiftDayLabel(portions[0].dateKey)}→${formatShiftDayLabel(portions[1].dateKey)}`;
                        if (!cutoffSegments.includes(segment)) cutoffSegments.push(segment);
                    }

                    payrollShiftDays.push({
                        dateKey: shiftDayKey,
                        label: formatShiftDayLabel(shiftDayKey),
                        clockIn: sessions[0]?.clockIn || '—',
                        clockOut: dayMetrics.clockOut || '—',
                        netMinutes: dayMetrics.netWorkMinutes,
                        overtimeMinutes: dayMetrics.overtimeMinutes,
                        inPeriod: shiftDayInPeriod,
                        portionNote: portions.length > 1
                            ? `${dayInMinutes ? formatDuration(dayInMinutes) : '0m'} in period · ${dayOutsideMinutes ? formatDuration(dayOutsideMinutes) : '0m'} outside`
                            : '',
                    });
                }
            }

            // Shift-day indicator: a single-day report resolves each employee's
            // shift day; a range reports the latest day they actually worked.
            const singleDayReport = startDate!.getTime() === endDate!.getTime();
            const shiftDayKey = singleDayReport
                ? resolveShiftDayKey(
                      new Date(),
                      emp.shift || emp.schedule || '',
                      startDate!,
                      employeeShiftWindow(emp, shiftTemplates, salaryConfig),
                      salaryConfig?.gracePeriodInMinutes
                  )
                : latestAttendanceDate
                    ? format(latestAttendanceDate, 'yyyy-MM-dd')
                    : '';

            return {
                id: emp.id,
                name: emp.name,
                shiftWindow: (() => {
                    const window = employeeShiftWindow(emp, shiftTemplates, salaryConfig);
                    return `${window.start}–${window.end}`;
                })(),
                shiftDay: shiftDayKey ? formatShiftDayLabel(shiftDayKey) : '—',
                cutoffSplit:
                    cutoffInMinutes || cutoffSpillMinutes
                        ? `${cutoffInMinutes ? formatDuration(cutoffInMinutes) : '0m'} in · ${cutoffSpillMinutes ? formatDuration(cutoffSpillMinutes) : '0m'} outside`
                        : '—',
                cutoffDetail: cutoffSegments.length
                    ? `Split shifts: ${cutoffSegments.slice(0, 4).join(', ')}`
                    : '',
                shiftDays: payrollShiftDays,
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

        setPrintableData({ title, range, summaries, holidays: reportHolidays });
    }, [reportDate, employees, attendanceRecords, getAttendanceMetricsForEmployee, customReportDate, reportPeriod, selectedEmployeeId, payrollPeriods, selectedPayrollPeriod, shiftTemplates, salaryConfig, shiftScope, holidayDocs]);

    React.useEffect(() => {
        preparePrintData();
    }, [preparePrintData]);

    const handleDownloadPdf = () => {
        if (!printableData) return;
        const { doc, fileName } = buildAttendanceSummaryPdf(printableData, {
            includeCutoffSplit: reportPeriod === 'payroll',
        });
        doc.save(fileName);
    };

    const handleDownloadCsv = () => {
        if (!printableData) return;
        const includeCutoffSplit = reportPeriod === 'payroll';
        const header = [
            'Employee Name', 'Shift Window', 'Shift Day', 'Absent', 'Late', 'UT',
            'RGOT', 'RGND', 'RGOTND', 'RD/RDOT', 'RDND', 'RDNOT', 'HDOT', 'HDND',
            ...(includeCutoffSplit ? ['Cutoff Split'] : []),
            'Remarks',
        ];
        const rows: Array<Array<string | number>> = printableData.summaries.map((s: EmployeeSummary) => [
            s.name,
            s.shiftWindow,
            s.shiftDay,
            s.absent,
            s.late,
            formatDuration(s.undertime),
            formatDuration(s.rgot),
            formatDuration(s.rgnd),
            formatDuration(s.rgotnd),
            formatDuration(s.rd_rdot),
            formatDuration(s.rdnd),
            formatDuration(s.rdnot),
            formatDuration(s.hdot),
            formatDuration(s.hdnd),
            ...(includeCutoffSplit ? [s.cutoffSplit] : []),
            s.remarks,
        ]);

        const csv = [header, ...rows]
            .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
            .join('\r\n');
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `attendance-summary-${printableData.range.replace(/[ ,/]/g, '_')}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <Card>
            <CardHeader className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <div className="flex items-center gap-2">
                            <CardTitle>Attendance Report</CardTitle>
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Live
                            </span>
                        </div>
                        <CardDescription className="mt-1">
                            View and download realtime attendance reports. Select a period and filters below.
                        </CardDescription>
                    </div>
                </div>

                {/* Row 1: Period tabs + export actions */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Tabs value={reportPeriod} onValueChange={(value) => setReportPeriod(value as any)} className="w-full sm:w-auto">
                        <TabsList className="inline-flex h-9 w-auto max-w-full flex-nowrap overflow-x-auto">
                            <TabsTrigger value="daily" className="whitespace-nowrap">Daily</TabsTrigger>
                            <TabsTrigger value="weekly" className="whitespace-nowrap">Weekly</TabsTrigger>
                            <TabsTrigger value="monthly" className="whitespace-nowrap">Monthly</TabsTrigger>
                            <TabsTrigger value="payroll" className="whitespace-nowrap">Payroll Period</TabsTrigger>
                            <TabsTrigger value="custom" className="whitespace-nowrap">Custom</TabsTrigger>
                        </TabsList>
                    </Tabs>

                    <div className="flex items-center gap-2 shrink-0">
                        <Button variant="outline" onClick={handleDownloadCsv} disabled={!printableData}>
                            <FileSpreadsheet className="mr-2 h-4 w-4" />
                            CSV
                        </Button>
                        <Button onClick={handleDownloadPdf} disabled={!printableData}>
                            <FileDown className="mr-2 h-4 w-4" />
                            Download Report
                        </Button>
                    </div>
                </div>

                {/* Row 2: Shift scope, date/period picker, employee filter & presets */}
                <div className="flex flex-wrap items-center gap-2.5">
                    <div
                        role="group"
                        aria-label="Shift scope"
                        className="inline-flex shrink-0 items-center rounded-lg border border-border/70 bg-muted/40 p-0.5"
                    >
                        {([
                            { value: 'all' as const, label: 'All shifts' },
                            { value: 'day' as const, label: 'Day' },
                            { value: 'night' as const, label: 'Night' },
                        ]).map((option) => (
                            <button
                                key={option.value}
                                type="button"
                                onClick={() => setShiftScope(option.value)}
                                aria-pressed={shiftScope === option.value}
                                className={cn(
                                    'whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors',
                                    shiftScope === option.value
                                        ? 'bg-card text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {option.label}
                            </button>
                        ))}
                    </div>
                    {reportPeriod === 'custom' ? (
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    id="date-range-picker"
                                    variant={"outline"}
                                    className={cn(
                                        "w-full sm:w-[240px] justify-start text-left font-normal",
                                        !customReportDate && "text-muted-foreground"
                                    )}
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                                    <span className="truncate">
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
                                    </span>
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
                        </Popover>
                    ) : reportPeriod === 'payroll' ? (
                        <Select value={selectedPayrollPeriod} onValueChange={setSelectedPayrollPeriod} disabled={payrollPeriods.length === 0}>
                            <SelectTrigger className="w-full sm:w-[240px]">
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
                                    className={cn("w-full sm:w-[240px] justify-start text-left font-normal", !reportDate && "text-muted-foreground")}
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                                    <span className="truncate">
                                        {reportDate ? format(reportDate, "PPP") : <span>Pick a date</span>}
                                    </span>
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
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
                                className="w-full sm:w-[220px] justify-between"
                            >
                                <span className="truncate">
                                    {selectedEmployeeId
                                        ? employees.find((employee) => employee.id === selectedEmployeeId)?.name
                                        : "All employees"}
                                </span>
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[240px] p-0" align="start">
                            <Command>
                                <CommandInput placeholder="Search employee..." />
                                <CommandList>
                                    <CommandEmpty>No employee found.</CommandEmpty>
                                    <CommandGroup>
                                        <CommandItem
                                            value="all"
                                            icon={Users}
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
                                                icon={User}
                                                onSelect={() => {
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
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" className="shrink-0">
                                <Bookmark className="mr-2 h-4 w-4" />
                                Presets{presets.length > 0 ? ` (${presets.length})` : ''}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-72">
                            <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground">
                                Saved views
                            </DropdownMenuLabel>
                            {presets.length === 0 ? (
                                <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                    No presets yet — save this view below.
                                </div>
                            ) : (
                                presets.map((preset) => (
                                    <DropdownMenuItem
                                        key={preset.id}
                                        className="flex items-center justify-between gap-2"
                                        onSelect={() => applyPreset(preset)}
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm">{preset.name}</span>
                                            <span className="block truncate text-[10px] uppercase tracking-wide text-muted-foreground">
                                                {preset.reportPeriod} · {preset.shiftScope === 'all' ? 'all shifts' : `${preset.shiftScope} shift`}
                                                {preset.employeeId ? ' · one employee' : ''}
                                            </span>
                                        </span>
                                        <button
                                            type="button"
                                            aria-label={`Delete preset ${preset.name}`}
                                            className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                                            onPointerDown={(event) => event.stopPropagation()}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                deletePreset(preset.id);
                                            }}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    </DropdownMenuItem>
                                ))
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => setIsPresetDialogOpen(true)}>
                                <BookmarkPlus className="mr-2 h-4 w-4" />
                                Save current view…
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </CardHeader>
            <CardContent>
                <div className="rounded-md border my-4 bg-muted/20 p-4">
                    <PrintableReport
                        data={printableData}
                        onViewRemarks={handleViewRemarks}
                        includeCutoffSplit={reportPeriod === 'payroll'}
                        onViewBreakdown={setBreakdownSummary}
                    />
                </div>
            </CardContent>
            <Dialog open={viewRemarksOpen} onOpenChange={setViewRemarksOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Adjustments for {selectedEmployeeForView?.name}</DialogTitle>
                        <DialogDescription>
                            Live manual overtime and remarks from attendance records. Edits can be made in Daily Attendance.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 py-4">
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="remarks-view-date">Date</Label>
                            <input
                                id="remarks-view-date"
                                type="date"
                                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                value={viewDateKey}
                                onChange={(e) => {
                                    if (e.target.value) {
                                        setViewDate(new Date(`${e.target.value}T00:00:00`));
                                    }
                                }}
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>RGOT (Hours)</Label>
                                <Input
                                    type="number"
                                    value={selectedViewRecord.manualRgot ? (selectedViewRecord.manualRgot / 60).toFixed(2) : ''}
                                    readOnly
                                    className="bg-muted"
                                    placeholder="-"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>RD/RDOT (Hours)</Label>
                                <Input
                                    type="number"
                                    value={selectedViewRecord.manualRdot ? (selectedViewRecord.manualRdot / 60).toFixed(2) : ''}
                                    readOnly
                                    className="bg-muted"
                                    placeholder="-"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>RDNOT (Hours)</Label>
                                <Input
                                    type="number"
                                    value={selectedViewRecord.manualRdnot ? (selectedViewRecord.manualRdnot / 60).toFixed(2) : ''}
                                    readOnly
                                    className="bg-muted"
                                    placeholder="-"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>HDOT (Hours)</Label>
                                <Input
                                    type="number"
                                    value={selectedViewRecord.manualHdot ? (selectedViewRecord.manualHdot / 60).toFixed(2) : ''}
                                    readOnly
                                    className="bg-muted"
                                    placeholder="-"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label>Note / Remarks</Label>
                            <Textarea
                                value={selectedViewRecord.remarks || ''}
                                readOnly
                                className="bg-muted"
                                placeholder="No remarks..."
                            />
                        </div>
                    </div>

                    <div className="border-t pt-4">
                        <h4 className="text-sm font-semibold mb-2">Remarks in Period ({periodRemarks.length})</h4>
                        <div className="max-h-[160px] overflow-y-auto space-y-2">
                            {periodRemarks.length === 0 ? (
                                <p className="text-xs text-muted-foreground">No remarks or manual adjustments recorded in this period.</p>
                            ) : (
                                periodRemarks.map((item) => (
                                    <button
                                        key={item.dayKey}
                                        type="button"
                                        onClick={() => setViewDate(item.day)}
                                        className={cn(
                                            "w-full rounded-md border p-2 text-left text-xs transition-colors hover:bg-muted/50",
                                            item.dayKey === viewDateKey && "border-primary/50 bg-primary/5"
                                        )}
                                    >
                                        <div className="font-semibold text-foreground">{item.label}</div>
                                        {item.remarks && <div className="mt-0.5 text-muted-foreground">{item.remarks}</div>}
                                    </button>
                                ))
                            )}
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setViewRemarksOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={!!breakdownSummary}
                onOpenChange={(open) => {
                    if (!open) setBreakdownSummary(null);
                }}
            >
                <DialogContent className="sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Shift-day breakdown</DialogTitle>
                        <DialogDescription>
                            {breakdownSummary?.name} — hours and overtime per shift day, prorated at midnight when a night shift crosses the payroll cutoff.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="max-h-[55vh] overflow-y-auto rounded-md border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="text-[10px]">Shift Day</TableHead>
                                    <TableHead className="text-[10px]">In</TableHead>
                                    <TableHead className="text-[10px]">Out</TableHead>
                                    <TableHead className="text-[10px]">Hours</TableHead>
                                    <TableHead className="text-[10px]">OT</TableHead>
                                    <TableHead className="text-[10px]">Cutoff</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(breakdownSummary?.shiftDays || []).map((day) => (
                                    <TableRow key={day.dateKey} className={cn(!day.inPeriod && 'opacity-60')}>
                                        <TableCell className="text-[11px] font-mono">{day.label}</TableCell>
                                        <TableCell className="text-[11px] font-mono">{day.clockIn}</TableCell>
                                        <TableCell className="text-[11px] font-mono">{day.clockOut}</TableCell>
                                        <TableCell className="text-[11px]">{formatDuration(day.netMinutes)}</TableCell>
                                        <TableCell className="text-[11px] font-semibold text-amber-600">
                                            {day.overtimeMinutes > 0 ? `+${formatDuration(day.overtimeMinutes)}` : '—'}
                                        </TableCell>
                                        <TableCell className="text-[10px] text-muted-foreground">
                                            {day.portionNote
                                                ? day.portionNote
                                                : day.inPeriod ? 'In period' : 'Outside period'}
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {(breakdownSummary?.shiftDays || []).length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="text-center py-4 text-xs text-muted-foreground">
                                            No shift days recorded in this period.
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setBreakdownSummary(null)}>Close</Button>
                        <Button onClick={exportBreakdownCsv} disabled={!breakdownSummary}>Export CSV</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isPresetDialogOpen} onOpenChange={setIsPresetDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Save report preset</DialogTitle>
                        <DialogDescription>
                            Saves the period, date, shift scope, and employee filter to Firestore so all HR devices share it.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2 py-2">
                        <Label htmlFor="preset-name">Preset name</Label>
                        <Input
                            id="preset-name"
                            value={presetName}
                            onChange={(event) => setPresetName(event.target.value)}
                            placeholder="e.g. 1st cutoff night shift"
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') savePreset();
                            }}
                        />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsPresetDialogOpen(false)}>Cancel</Button>
                        <Button onClick={savePreset} disabled={!presetName.trim()}>Save preset</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
