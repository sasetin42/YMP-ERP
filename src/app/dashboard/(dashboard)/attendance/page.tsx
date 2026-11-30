'use client'

import { StatCard } from '@/components/stat-card';
import { ShiftTestDialog } from '@/components/shift-test-dialog';
import { FlaskConical } from 'lucide-react';

import * as React from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Clock, Edit, Download, Search, Trash2, Calendar as CalendarIcon, UserCheck, AlertTriangle, TrendingUp, HelpCircle, Sun, Moon, LogIn, LogOut } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import dynamic from 'next/dynamic';

// The report tab carries PDF export and preset UI; load it when opened.
const AttendanceReportTab = dynamic(() => import('@/components/attendance-report-tab').then((mod) => mod.AttendanceReportTab), {
    ssr: false,
    loading: () => <div className="h-64 animate-pulse rounded-xl bg-muted/40" />,
});
import { useToast } from '@/hooks/use-toast';
import { format, differenceInMinutes, parse, isValid, startOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, isAfter, differenceInMilliseconds, set, addHours, subDays } from 'date-fns';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { MoreHorizontal, MessageSquarePlus } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { useCollection, useCollectionsFreshness, setDocument, updateDocument, deleteField, deleteDocument } from '@/lib/firestore';
import { type Holiday } from '@/lib/holidayData';
import { getHolidayCalendar } from '@/lib/philippine-holidays';
import { resolveSalaryConfig, selectPrimaryDoc } from '@/lib/salary-rates';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useDataChangeDetection } from '@/lib/hooks/useDataChangeDetection';
import { formatDistanceToNow } from 'date-fns';
import { resolveShiftDayKey } from '@/lib/time-utils';
import { LiveStatusIndicator } from '@/components/live-status-indicator';
import { DataFreshnessIndicator } from '@/components/data-freshness-indicator';


import {
    formatMinutes,
    calculateShiftMetrics,
    calculateSessionsMetrics,
    computeLateAndEarlyMinutes,
    resolveEarlyTimeInMinutes,
    sessionsFromRecord,
    sessionMinutes,
    employeeShiftWindow,
    shiftWindowLabel,
    applyManualEdit,
    unpaidBreakMinutes,
    type ShiftWindow,
} from '@/lib/attendance-logic';

function enrichDailyRecordMetric<T extends Record<string, any>>(
    metric: T,
    shiftWindow: ShiftWindow,
    salaryConfig?: any
): T {
    if (!metric || !metric.clockIn) return metric;

    const gracePeriod = Number(salaryConfig?.gracePeriodInMinutes ?? 0);
    const requiredWorkMinutes = (salaryConfig?.workHoursPerDay || 8) * 60;

    // One shared rule for this table, the employee profile and payroll, so the
    // three screens cannot disagree about an early night-shift arrival.
    const { lateMinutes, earlyLeavingMinutes } = computeLateAndEarlyMinutes(
        metric.clockIn,
        metric.clockOut,
        shiftWindow,
        gracePeriod,
        resolveEarlyTimeInMinutes(salaryConfig)
    );

    let breakDisplay = metric.break || '—';
    let totalWork = metric.totalWork || '—';
    let overtimeMinutes = Number(metric.overtimeMinutes || 0);
    let overtimeDisplay = metric.overtime || '—';

    if (metric.clockOut) {
        const grossMinutes = sessionMinutes({ clockIn: metric.clockIn, clockOut: metric.clockOut });
        const breakMinutes = unpaidBreakMinutes(grossMinutes);
        const netWorkMinutes = Math.max(0, grossMinutes - breakMinutes);
        breakDisplay = formatMinutes(breakMinutes);
        totalWork = formatMinutes(netWorkMinutes);
        overtimeMinutes = Math.max(0, netWorkMinutes - requiredWorkMinutes);
        overtimeDisplay = formatMinutes(overtimeMinutes);
    } else {
        totalWork = 'Running';
        breakDisplay = '—';
    }

    return {
        ...metric,
        break: breakDisplay,
        totalWork,
        overtimeMinutes,
        overtime: overtimeDisplay,
        lateMinutes,
        late: formatMinutes(lateMinutes),
        earlyLeavingMinutes,
        earlyLeaving: formatMinutes(earlyLeavingMinutes),
    };
}

function normalizeEmployeeName(name?: string): string {
    return String(name || '')
        .replace(/[\u200B-\u200F\uFEFF\u00A0\u2028\u2029]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function compareEmployeeNames(a?: string, b?: string): number {
    const nameA = normalizeEmployeeName(a);
    const nameB = normalizeEmployeeName(b);
    if (!nameA && !nameB) return 0;
    if (!nameA) return 1;
    if (!nameB) return -1;
    return nameA.localeCompare(nameB, 'en', { sensitivity: 'base', numeric: true });
}

interface DailyAttendance {
    [employeeId: string]: {
        clockIn?: string;
        clockOut?: string;
        status?: 'Present' | 'Absent';
        // Double Shift Support
        dayShift?: { clockIn?: string; clockOut?: string };
        nightShift?: { clockIn?: string; clockOut?: string };
    }
}

const ATTENDANCE_DATA_COLLECTIONS = ['employees', 'shifts', 'dailyAttendance', 'salaryConfig'];

export default function AttendancePage() {
    const { data: rawEmployees, loading: loadingEmployees } = useCollection<any>('employees');
    const { data: shiftTemplates, loading: loadingShifts } = useCollection<any>('shifts');
    const { data: dailyAttendance, loading: loadingAttendance } = useCollection<any>('dailyAttendance');
    const { data: salaryConfigData, loading: loadingSalaryConfig } = useCollection<any>('salaryConfig');
    // Statutory presets + saved company rows, the same calendar payroll pays from.
    const { data: holidays } = useCollection<Holiday>('holidays');
    const dataFreshness = useCollectionsFreshness(ATTENDANCE_DATA_COLLECTIONS);

    const [isModalOpen, setIsModalOpen] = React.useState(false);
    const [selectedEmployee, setSelectedEmployee] = React.useState<any | null>(null);
    const [editFormData, setEditFormData] = React.useState({
        dayClockIn: '', dayClockOut: '',
        nightClockIn: '', nightClockOut: ''
    });
    const [dateForModal, setDateForModal] = React.useState<Date>(new Date());

    const [isClearLogDialogOpen, setIsClearLogDialogOpen] = React.useState(false);
    const [dateForClearLogs, setDateForClearLogs] = React.useState<Date>(new Date());
    const [clearScope, setClearScope] = React.useState<'day' | 'weekly' | 'monthly' | 'yearly'>('day');
    const [isClearingLogs, setIsClearingLogs] = React.useState(false);

    const clearRangeInfo = React.useMemo(() => {
        const base = dateForClearLogs || new Date();
        let rangeStart = base;
        let rangeEnd = base;
        let label = format(base, 'MMMM dd, yyyy');

        if (clearScope === 'weekly') {
            rangeStart = startOfWeek(base, { weekStartsOn: 1 });
            rangeEnd = endOfWeek(base, { weekStartsOn: 1 });
            label = `${format(rangeStart, 'MMM d')} – ${format(rangeEnd, 'MMM d, yyyy')}`;
        } else if (clearScope === 'monthly') {
            rangeStart = startOfMonth(base);
            rangeEnd = endOfMonth(base);
            label = format(base, 'MMMM yyyy');
        } else if (clearScope === 'yearly') {
            rangeStart = startOfYear(base);
            rangeEnd = endOfYear(base);
            label = format(base, 'yyyy');
        }

        const startKey = format(rangeStart, 'yyyy-MM-dd');
        const endKey = format(rangeEnd, 'yyyy-MM-dd');
        const matchingIds = (dailyAttendance || [])
            .map((doc: any) => String(doc?.id || ''))
            .filter((id: string) => /^\d{4}-\d{2}-\d{2}$/.test(id) && id >= startKey && id <= endKey);

        const uniqueIds = Array.from(
            new Set(clearScope === 'day' ? [...matchingIds, startKey] : matchingIds)
        );

        return {
            startKey,
            endKey,
            label,
            existingCount: matchingIds.length,
            matchingDocIds: uniqueIds,
        };
    }, [dateForClearLogs, clearScope, dailyAttendance]);

    // Remarks and Adjustment Dialog State
    const [isRemarksDialogOpen, setIsRemarksDialogOpen] = React.useState(false);
    const [remarksData, setRemarksData] = React.useState({
        remarks: '',
        manualRgot: '',
        manualRdot: '',
        manualRdnot: '',
        manualHdot: ''
    });
    const [selectedEmployeeForRemarks, setSelectedEmployeeForRemarks] = React.useState<any | null>(null);
    const [dateForRemarks, setDateForRemarks] = React.useState<Date>(new Date());

    const { toast } = useToast();

    const salaryConfig = React.useMemo(
        () => resolveSalaryConfig(selectPrimaryDoc(salaryConfigData)),
        [salaryConfigData]
    );
    const attendanceRecords = (dailyAttendance || []).reduce((acc: any, doc: any) => {
        acc[doc.id] = doc;
        return acc;
    }, {});

    const employees = React.useMemo(() => {
        return (rawEmployees || [])
            .filter(emp => emp.role !== 'Admin')
            .sort((a: any, b: any) => compareEmployeeNames(a?.name, b?.name));
    }, [rawEmployees]);

    // Real-time update detection
    const { lastUpdateTime, highlightedIds, isHighlighted } = useDataChangeDetection(dailyAttendance);

    const handleEditRecord = (employee: any, date: Date) => {
        const dateKey = format(date, 'yyyy-MM-dd');
        const currentAttendance = attendanceRecords[dateKey]?.[employee.id] || {};
        setSelectedEmployee(employee);
        setDateForModal(date);

        setEditFormData({
            dayClockIn: currentAttendance.dayShift?.clockIn || currentAttendance.clockIn || '',
            dayClockOut: currentAttendance.dayShift?.clockOut || currentAttendance.clockOut || '',
            nightClockIn: currentAttendance.nightShift?.clockIn || '',
            nightClockOut: currentAttendance.nightShift?.clockOut || ''
        });
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setSelectedEmployee(null);
        setEditFormData({ dayClockIn: '', dayClockOut: '', nightClockIn: '', nightClockOut: '' });
    };

    const [isSaving, setIsSaving] = React.useState(false);

    const handleSaveChanges = async () => {
        if (!selectedEmployee) return;

        const dateKey = format(dateForModal, 'yyyy-MM-dd');
        const { dayClockIn, dayClockOut, nightClockIn, nightClockOut } = editFormData;

        // Relaxed format check to support HH:mm, HH:mm:ss
        const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/;
        if ((dayClockIn && !timeRegex.test(dayClockIn)) || (dayClockOut && !timeRegex.test(dayClockOut)) ||
            (nightClockIn && !timeRegex.test(nightClockIn)) || (nightClockOut && !timeRegex.test(nightClockOut))) {
            toast({ variant: "destructive", title: "Invalid Time", description: "Use HH:mm format" });
            return;
        }

        setIsSaving(true);
        try {
            const currentDayRecord = attendanceRecords[dateKey] || {};
            const existingRecord = currentDayRecord[selectedEmployee.id] || {};

            // If completely empty, remove the record using deleteField()
            if (!dayClockIn && !dayClockOut && !nightClockIn && !nightClockOut) {
                await setDocument('dailyAttendance', dateKey, {
                    [selectedEmployee.id]: deleteField()
                });
                toast({ title: "Attendance Removed", description: `Removed record for ${selectedEmployee.name}.` });
            } else {
                // Rebuild sessions and metrics too, so the corrected times are
                // what every total is computed from.
                const updatedEmployeeAttendance = applyManualEdit(
                    existingRecord,
                    { dayClockIn, dayClockOut, nightClockIn, nightClockOut },
                    selectedEmployee.shift || selectedEmployee.schedule || '',
                    salaryConfig
                );

                // Use granular update to avoid overwriting other employees' data
                await setDocument('dailyAttendance', dateKey, {
                    [selectedEmployee.id]: updatedEmployeeAttendance
                });
                toast({ title: "Attendance Updated", description: "Saved day and night shift records successfully." });
            }
            
            handleCloseModal();
        } catch (error) {
            console.error(error);
            toast({ variant: "destructive", title: "Save Failed", description: "Check console for details." });
        } finally {
            setIsSaving(false);
        }
    };

    const handleOpenRemarks = (employee: any, date: Date) => {
        const dateKey = format(date, 'yyyy-MM-dd');
        const record = attendanceRecords[dateKey]?.[employee.id] || {};

        setSelectedEmployeeForRemarks(employee);
        setDateForRemarks(date);
        setRemarksData({
            remarks: record.remarks || '',
            manualRgot: record.manualRgot ? (record.manualRgot / 60).toString() : '',
            manualRdot: record.manualRdot ? (record.manualRdot / 60).toString() : '',
            manualRdnot: record.manualRdnot ? (record.manualRdnot / 60).toString() : '',
            manualHdot: record.manualHdot ? (record.manualHdot / 60).toString() : '',
        });
        setIsRemarksDialogOpen(true);
    };

    const handleSaveRemarks = async () => {
        if (!selectedEmployeeForRemarks) return;
        const dateKey = format(dateForRemarks, 'yyyy-MM-dd');

        try {
            const currentDayRecord = attendanceRecords[dateKey] || {};
            const currentEmployeeRecord = currentDayRecord[selectedEmployeeForRemarks.id] || {};

            const updatedRecord = {
                ...currentEmployeeRecord,
                remarks: remarksData.remarks,
                manualRgot: remarksData.manualRgot ? parseFloat(remarksData.manualRgot) * 60 : 0,
                manualRdot: remarksData.manualRdot ? parseFloat(remarksData.manualRdot) * 60 : 0,
                manualRdnot: remarksData.manualRdnot ? parseFloat(remarksData.manualRdnot) * 60 : 0,
                manualHdot: remarksData.manualHdot ? parseFloat(remarksData.manualHdot) * 60 : 0,
            };

            // If the record was empty/virtual (no clock-in/out), we need to create it to save remarks?
            // Or only allow remarks on existing records? Let's verify requirement.
            // Requirement says "Add Attendance Remarks". Usually implies attaching to a record.
            // But if user was absent, maybe we still want to add remarks (e.g., "Sick Leave").
            // So we persist even if clockIn is empty.

            // Per-employee write: the rest of the day belongs to other terminals
            // and must not be rewritten from this screen's snapshot.
            await setDocument('dailyAttendance', dateKey, {
                [selectedEmployeeForRemarks.id]: updatedRecord
            });

            toast({ title: "Adjustments Saved", description: "Attendance remarks and manual adjustments updated." });
            setIsRemarksDialogOpen(false);
            setRemarksData({ remarks: '', manualRgot: '', manualRdot: '', manualRdnot: '', manualHdot: '' });
            setSelectedEmployeeForRemarks(null);
        } catch (err) {
            console.error(err);
            toast({ variant: "destructive", title: "Failed to save remarks" });
        }
    };

    // Handler for manual updates from Report Tab (Overtime adjustments etc)
    const handleUpdateRecord = async (dateKey: string, employeeId: string, updates: any) => {
        try {
            const currentDayRecord = attendanceRecords[dateKey] || {};
            const currentEmployeeRecord = currentDayRecord[employeeId] || {};

            const updatedRecord = {
                ...currentEmployeeRecord,
                ...updates
            };

            // Per-employee write, so an overtime adjustment cannot restore a
            // colleague's stale clock-in from this screen's snapshot.
            await setDocument('dailyAttendance', dateKey, {
                [employeeId]: updatedRecord
            });
            toast({ title: "Record Updated", description: "Attendance adjustments saved." });
        } catch (error) {
            console.error(error);
            toast({ variant: "destructive", title: "Update Failed", description: "Could not save adjustments." });
        }
    };

    const getAttendanceMetricsForEmployee = React.useCallback((employee: any, attendance: any, dateKey: string) => {
        const emptyMetrics = { status: 'Absent', attendance: {}, late: '—', earlyLeaving: '—', overtime: '—', totalWork: '—', break: '—', lateMinutes: 0, earlyLeavingMinutes: 0, overtimeMinutes: 0, isCrossShift: false, crossShiftOvertimeMinutes: 0 };

        if (!attendance) return { ...emptyMetrics, day: emptyMetrics, night: emptyMetrics };

        // RESOLVE SHIFTS using employee shift setting or default
        const empShiftName = employee.shift || 'Day Shift';
        // Employee custom window → shift template → company default.
        const employeeWindow = employeeShiftWindow(employee, shiftTemplates, salaryConfig);
        const shiftTemplate = { startTime: employeeWindow.start, endTime: employeeWindow.end };

        // Night status comes from the employee's real window, so a custom
        // overnight schedule is treated as a night shift under any name.
        const isNightEmployee = employeeWindow.isNight;

        // --- DAY SHIFT CALCULATION ---
        // Prefer the explicit dayShift object. The flat clockIn/clockOut fields
        // mirror the first/last session of the day, so for a night-shift
        // employee they belong in the night column, not the day one.
        const dayIn =
            attendance.dayShift?.clockIn || (isNightEmployee ? undefined : attendance.clockIn);
        const dayOut =
            attendance.dayShift?.clockOut || (isNightEmployee ? undefined : attendance.clockOut);
        const dayMetrics = calculateShiftMetrics(dayIn, dayOut, dateKey, shiftTemplate, salaryConfig, empShiftName);

        // --- NIGHT SHIFT CALCULATION ---
        // Falls back to the flat fields for legacy records that stored only one
        // pair of clock times.
        const nightIn =
            attendance.nightShift?.clockIn || (isNightEmployee ? attendance.clockIn : undefined);
        const nightOut =
            attendance.nightShift?.clockOut || (isNightEmployee ? attendance.clockOut : undefined);
        const nightMetrics = calculateShiftMetrics(nightIn, nightOut, dateKey, null, salaryConfig, empShiftName);

        // --- AGGREGATION ---
        // Every session of the day counts: the 8-hour day is fulfilled first and
        // everything past it is overtime. No late, no undertime.
        const sessions = sessionsFromRecord(attendance, empShiftName, salaryConfig);
        const dayTotalMetrics = calculateSessionsMetrics(sessions, salaryConfig, empShiftName);

        const status = sessions.length ? 'Present' : 'Absent';

        return {
            ...dayTotalMetrics,
            status,
            attendance,
            sessions,
            sessionCount: sessions.length,
            // Detailed objects for the split day/night columns.
            day: dayMetrics,
            night: nightMetrics
        };
    }, [shiftTemplates, salaryConfig]);



    const handleClearLogs = async () => {
        const { startKey, endKey, label, existingCount, matchingDocIds } = clearRangeInfo;
        setIsClearingLogs(true);
        try {
            // Permanently delete all matching Firestore documents for the selected scope
            // in chunks of 20 so weekly/monthly/yearly cleanups complete reliably.
            for (let i = 0; i < matchingDocIds.length; i += 20) {
                const chunk = matchingDocIds.slice(i, i + 20);
                await Promise.all(chunk.map((docId) => deleteDocument('dailyAttendance', docId)));
            }

            // Also clear the QR scanner's localStorage cache for the cleared date range
            // so the Live Feed reflects the cleared state immediately.
            if (typeof window !== 'undefined') {
                const lsKey = 'yamashita_attendance_history';
                try {
                    const raw = localStorage.getItem(lsKey);
                    if (raw) {
                        const history = JSON.parse(raw);
                        const filtered = Array.isArray(history)
                            ? history.filter((scan: any) => {
                                const scanDate = scan.timestamp
                                    ? format(new Date(scan.timestamp), 'yyyy-MM-dd')
                                    : null;
                                return !scanDate || scanDate < startKey || scanDate > endKey;
                            })
                            : [];
                        localStorage.setItem(lsKey, JSON.stringify(filtered));
                    }
                } catch {
                    // Silently ignore localStorage parse errors
                }
            }

            toast({
                title: "✅ Logs Cleared",
                description: existingCount > 0
                    ? `Permanently deleted ${existingCount} day record(s) for ${label} from Firebase.`
                    : `Cleared attendance logs for ${label}.`,
            });
            setIsClearLogDialogOpen(false);
            setClearScope('day');
        } catch (error) {
            console.error('Failed to clear attendance logs:', error);
            toast({
                variant: 'destructive',
                title: "❌ Clear Failed",
                description: 'Could not delete attendance records. Check your connection and Firestore rules.',
            });
        } finally {
            setIsClearingLogs(false);
        }
    }

    const dailyAnalytics = React.useMemo(() => {
        const now = new Date();

        // Base list of employees to consider for attendance (not Inactive or Admins)
        const relevantEmployees = employees.filter(e => e.status !== 'Inactive' && e.role !== 'Admin');

        const holidayByDate = new Map(
            getHolidayCalendar(holidays, [now.getFullYear(), subDays(now, 1).getFullYear()]).map(
                (holiday) => [holiday.date, holiday]
            )
        );

        let presentCount = 0;
        let holidayCount = 0;
        let lateCount = 0;
        let totalOtMinutes = 0;

        relevantEmployees.forEach(emp => {
            // Each employee is read on their own shift day: a night shift whose
            // clock-out lands after midnight still lives in yesterday's record.
            const shiftDayKey = resolveShiftDayKey(
                now,
                emp.shift || emp.schedule || '',
                undefined,
                employeeShiftWindow(emp, shiftTemplates, salaryConfig),
                salaryConfig?.gracePeriodInMinutes
            );
            const attendance = (attendanceRecords[shiftDayKey] || {})[emp.id];
            const hasPunch = !!attendance && (
                !!attendance.clockIn ||
                !!attendance.nightShift?.clockIn ||
                (Array.isArray(attendance.sessions) && attendance.sessions.length > 0)
            );
            if (hasPunch) {
                presentCount++;
                const empWindow = employeeShiftWindow(emp, shiftTemplates, salaryConfig);
                const metrics = enrichDailyRecordMetric(
                    getAttendanceMetricsForEmployee(emp, attendance, shiftDayKey),
                    empWindow,
                    salaryConfig
                );
                if (metrics.lateMinutes > 0) {
                    lateCount++;
                }
                if (metrics.overtimeMinutes > 0) {
                    totalOtMinutes += metrics.overtimeMinutes;
                }
            } else if (holidayByDate.has(shiftDayKey)) {
                // A holiday with no punch is a paid day off, never an absence.
                holidayCount += 1;
            }
        });

        const absentCount = Math.max(0, relevantEmployees.length - presentCount - holidayCount);
        const totalOtHours = formatMinutes(totalOtMinutes);

        return [
            { title: "Present Today", value: presentCount.toString(), icon: UserCheck, color: "text-success", description: "Number of employees who have clocked in today." },
            { title: "Absent Today", value: absentCount.toString(), icon: AlertTriangle, color: "text-destructive", description: "Number of active employees who have not clocked in. Holidays are excluded." },
            { title: "Late Arrivals", value: lateCount.toString(), icon: Clock, color: "text-warning", description: "Employees who clocked in after the grace period." },
            { title: "Total OT Hours", value: totalOtHours === "—" ? "0h" : totalOtHours, icon: TrendingUp, color: "text-info", description: "Total overtime hours accumulated today." },
        ];
    }, [attendanceRecords, employees, getAttendanceMetricsForEmployee, shiftTemplates, salaryConfig, holidays]);

    // Who earned overtime today, highest first.
    const overtimeToday = React.useMemo(() => {
        const now = new Date();
        const relevantEmployees = employees.filter(e => e.status !== 'Inactive' && e.role !== 'Admin');

        const rows = relevantEmployees
            .map(emp => {
                const shiftDayKey = resolveShiftDayKey(
                    now,
                    emp.shift || emp.schedule || '',
                    undefined,
                    employeeShiftWindow(emp, shiftTemplates, salaryConfig),
                    salaryConfig?.gracePeriodInMinutes
                );
                const attendance = (attendanceRecords[shiftDayKey] || {})[emp.id];
                if (!attendance) return null;
                const metrics = getAttendanceMetricsForEmployee(emp, attendance, shiftDayKey);
                if (!metrics.overtimeMinutes || metrics.overtimeMinutes <= 0) return null;
                return {
                    id: emp.id,
                    name: emp.name || 'Unnamed employee',
                    department: emp.department || 'Unassigned',
                    shift: emp.shift || 'Day Shift',
                    minutes: metrics.overtimeMinutes,
                };
            })
            .filter((row): row is { id: string; name: string; department: string; shift: string; minutes: number } => !!row)
            .sort((a, b) => b.minutes - a.minutes);

        const totalMinutes = rows.reduce((sum, row) => sum + row.minutes, 0);
        return { rows, totalMinutes };
    }, [attendanceRecords, employees, getAttendanceMetricsForEmployee, shiftTemplates, salaryConfig]);


    return (
        <TooltipProvider delayDuration={0}>
            <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h1 className="page-title">Attendance Management</h1>
                        <p className="page-subtitle">Track employee attendance, overtime, and compliance with Philippine labor standards.</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <DataFreshnessIndicator sources={dataFreshness} />
                        <LiveStatusIndicator />
                        <div className="text-xs text-muted-foreground">
                            Updated {formatDistanceToNow(lastUpdateTime, { addSuffix: true })}
                        </div>
                    </div>
                </div>

                <div className="grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {dailyAnalytics.map((kpi) => (
                        <StatCard
                            key={kpi.title}
                            title={kpi.title}
                            value={kpi.value}
                            icon={kpi.icon}
                            description={kpi.description}
                            color={kpi.color}
                        />
                    ))}
                </div>

                <Card>
                    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
                        <div className="space-y-1">
                            <CardTitle className="text-base">Overtime Today</CardTitle>
                            <CardDescription>Rendered hours beyond the required daily hours.</CardDescription>
                        </div>
                        <Badge variant="secondary" className="font-mono text-xs">
                            {overtimeToday.totalMinutes > 0 ? `${formatMinutes(overtimeToday.totalMinutes)} total` : 'No overtime'}
                        </Badge>
                    </CardHeader>
                    <CardContent>
                        {overtimeToday.rows.length === 0 ? (
                            <p className="text-sm text-muted-foreground">Nobody has rendered overtime today.</p>
                        ) : (
                            <ul className="divide-y divide-border/60">
                                {overtimeToday.rows.map((row) => (
                                    <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium">{row.name}</p>
                                            <p className="truncate text-xs text-muted-foreground">{row.department} · {row.shift}</p>
                                        </div>
                                        <span className="shrink-0 rounded-md border border-amber-300/70 bg-amber-50 px-2 py-0.5 font-mono text-xs font-bold text-amber-700 tabular-nums dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                                            +{formatMinutes(row.minutes)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>

                <Tabs defaultValue="daily-record" className="space-y-4">
                    <TabsList>
                        <TabsTrigger value="daily-record">Daily Attendance Record</TabsTrigger>
                        <TabsTrigger value="manual-attendance">Manual Attendance</TabsTrigger>
                        <TabsTrigger value="report">Attendance Report</TabsTrigger>
                    </TabsList>

                    <TabsContent value="daily-record">
                        <DailyAttendanceRecordTab
                            attendanceRecords={attendanceRecords}
                            employees={employees}
                            getAttendanceMetricsForEmployee={getAttendanceMetricsForEmployee}
                            shiftTemplates={shiftTemplates || []}
                            salaryConfig={salaryConfig}
                            holidays={holidays || []}
                            onClearLogs={(date: Date) => {
                                setDateForClearLogs(date);
                                setIsClearLogDialogOpen(true);
                            }}
                            onEditRecord={handleEditRecord}
                            onAddRemarks={handleOpenRemarks}
                        />
                    </TabsContent>

                    <TabsContent value="manual-attendance">
                        <ManualAttendanceTab
                            employees={employees}
                            onRecordAdd={async (employee: any, date: Date, data: any) => {
                                const dateKey = format(date, 'yyyy-MM-dd');
                                const existing = attendanceRecords[dateKey]?.[employee.id];
                                const existingSessions = Array.isArray(existing?.sessions) ? existing.sessions : [];
                                const alreadyCompleted =
                                    Boolean(existing?.clockIn && existing?.clockOut) ||
                                    existingSessions.some((s: any) => Boolean(s?.clockIn && s?.clockOut));

                                if (alreadyCompleted) {
                                    toast({
                                        variant: 'destructive',
                                        title: 'Attendance Already Completed',
                                        description: `${employee.name} already timed in and timed out on ${dateKey}. Use Daily Attendance Record → Edit to modify.`,
                                    });
                                    return;
                                }

                                const isNight = String(employee.shift || employee.schedule || '').toLowerCase().includes('night');
                                const shiftKey = isNight ? 'nightShift' : 'dayShift';
                                const sessions = data.clockIn
                                    ? [{ clockIn: data.clockIn, clockOut: data.clockOut || null }]
                                    : [];

                                await setDocument('dailyAttendance', dateKey, {
                                    [employee.id]: {
                                        clockIn: data.clockIn || undefined,
                                        clockOut: data.clockOut || undefined,
                                        [shiftKey]: data.clockIn
                                            ? { clockIn: data.clockIn, clockOut: data.clockOut || undefined }
                                            : undefined,
                                        sessions,
                                        status: data.clockIn ? 'Present' : 'Absent',
                                    },
                                });
                                toast({
                                    title: "Attendance Added",
                                    description: `Record for ${employee.name} saved successfully.`
                                });
                            }}
                        />
                    </TabsContent>

                    <TabsContent value="report">
                        <AttendanceReportTab
                            employees={employees}
                            attendanceRecords={attendanceRecords}
                            getAttendanceMetricsForEmployee={getAttendanceMetricsForEmployee}
                            onUpdateRecord={handleUpdateRecord}
                            shiftTemplates={shiftTemplates || []}
                            salaryConfig={salaryConfig}
                        />
                    </TabsContent>
                </Tabs>
            </div>

            <Dialog open={isModalOpen} onOpenChange={handleCloseModal}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit Attendance for {selectedEmployee?.name}</DialogTitle>
                        <DialogDescription>
                            Set the clock-in and clock-out times for {format(dateForModal, 'MMM dd, yyyy')}. Clear both to mark as absent.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-4 py-4">
                        <div className="col-span-2">
                            <h4 className="font-semibold text-sm mb-2 text-yellow-700 bg-yellow-50 p-1 rounded border border-yellow-100 flex items-center gap-2">
                                ☀️ Day Shift
                            </h4>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="dayClockIn">Day Clock In</Label>
                            <Input
                                id="dayClockIn"
                                type="time"
                                value={editFormData.dayClockIn}
                                onChange={(e) => setEditFormData(prev => ({ ...prev, dayClockIn: e.target.value }))}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="dayClockOut">Day Clock Out</Label>
                            <Input
                                id="dayClockOut"
                                type="time"
                                value={editFormData.dayClockOut}
                                onChange={(e) => setEditFormData(prev => ({ ...prev, dayClockOut: e.target.value }))}
                            />
                        </div>

                        <div className="col-span-2 mt-2">
                            <h4 className="font-semibold text-sm mb-2 text-foreground/80 bg-muted p-1 rounded border border-border flex items-center gap-2">
                                🌙 Night Shift
                            </h4>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="nightClockIn">Night Clock In</Label>
                            <Input
                                id="nightClockIn"
                                type="time"
                                value={editFormData.nightClockIn}
                                onChange={(e) => setEditFormData(prev => ({ ...prev, nightClockIn: e.target.value }))}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="nightClockOut">Night Clock Out</Label>
                            <Input
                                id="nightClockOut"
                                type="time"
                                value={editFormData.nightClockOut}
                                onChange={(e) => setEditFormData(prev => ({ ...prev, nightClockOut: e.target.value }))}
                            />
                        </div>
                        <div className="col-span-2 text-center text-xs text-muted-foreground mt-2">
                            Clear fields to remove the shift record. 24-hour format (e.g., 17:00).
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={handleCloseModal} disabled={isSaving}>Cancel</Button>
                        <Button onClick={handleSaveChanges} disabled={isSaving}>
                            {isSaving ? "Saving..." : "Save Changes"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isRemarksDialogOpen} onOpenChange={setIsRemarksDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Adjustments for {selectedEmployeeForRemarks?.name}</DialogTitle>
                        <DialogDescription>
                            Add manual overtime adjustments and remarks for {format(dateForModal, 'MMM dd, yyyy')}.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>RGOT (Hours)</Label>
                                <Input type="number" value={remarksData.manualRgot} onChange={(e) => setRemarksData(prev => ({ ...prev, manualRgot: e.target.value }))} placeholder="0" />
                            </div>
                            <div className="space-y-2">
                                <Label>RD/RDOT (Hours)</Label>
                                <Input type="number" value={remarksData.manualRdot} onChange={(e) => setRemarksData(prev => ({ ...prev, manualRdot: e.target.value }))} placeholder="0" />
                            </div>
                            <div className="space-y-2">
                                <Label>RDNOT (Hours)</Label>
                                <Input type="number" value={remarksData.manualRdnot} onChange={(e) => setRemarksData(prev => ({ ...prev, manualRdnot: e.target.value }))} placeholder="0" />
                            </div>
                            <div className="space-y-2">
                                <Label>HDOT (Hours)</Label>
                                <Input type="number" value={remarksData.manualHdot} onChange={(e) => setRemarksData(prev => ({ ...prev, manualHdot: e.target.value }))} placeholder="0" />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="remarks">Remarks</Label>
                            <Textarea
                                id="remarks"
                                placeholder="Type your remarks here..."
                                value={remarksData.remarks}
                                onChange={(e) => setRemarksData(prev => ({ ...prev, remarks: e.target.value }))}
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsRemarksDialogOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveRemarks}>Save Adjustments</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog
                open={isClearLogDialogOpen}
                onOpenChange={(open) => {
                    if (!isClearingLogs) {
                        setIsClearLogDialogOpen(open);
                        if (!open) setClearScope('day');
                    }
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete Attendance Logs</AlertDialogTitle>
                        <AlertDialogDescription>
                            Choose the period to permanently delete from the Firebase database. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>

                    <div className="space-y-3 py-1">
                        <div className="grid grid-cols-4 gap-1.5 rounded-lg border border-border/70 bg-muted/40 p-1">
                            {(
                                [
                                    { value: 'day', label: 'Day' },
                                    { value: 'weekly', label: 'Weekly' },
                                    { value: 'monthly', label: 'Monthly' },
                                    { value: 'yearly', label: 'Yearly' },
                                ] as const
                            ).map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    disabled={isClearingLogs}
                                    onClick={() => setClearScope(option.value)}
                                    className={cn(
                                        'rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors',
                                        clearScope === option.value
                                            ? 'bg-destructive text-destructive-foreground shadow-sm'
                                            : 'text-muted-foreground hover:bg-background/60 hover:text-foreground'
                                    )}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>

                        <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-muted-foreground">Target Period:</span>
                                <span className="font-semibold text-foreground">{clearRangeInfo.label}</span>
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2">
                                <span className="font-medium text-muted-foreground">Firebase Records Found:</span>
                                <span className="font-mono font-semibold text-destructive">
                                    {clearRangeInfo.existingCount} day document{clearRangeInfo.existingCount === 1 ? '' : 's'}
                                </span>
                            </div>
                        </div>
                    </div>

                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isClearingLogs}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                handleClearLogs();
                            }}
                            disabled={isClearingLogs}
                            className="bg-destructive hover:bg-destructive/90"
                        >
                            {isClearingLogs
                                ? 'Deleting...'
                                : `Delete ${clearScope === 'day' ? 'Day' : clearScope === 'weekly' ? 'Week' : clearScope === 'monthly' ? 'Month' : 'Year'}`}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </TooltipProvider>
    );
}


function formatEmployeeName(name?: string): string {
    const normalized = normalizeEmployeeName(name);
    if (!normalized) return '';
    return normalized
        .toLowerCase()
        .replace(/(^|[\s,.\-/])([a-z\u00e0-\u00ff])/g, (_, sep, ch) => sep + ch.toUpperCase());
}

function DailyAttendanceRecordTab({ attendanceRecords, employees, getAttendanceMetricsForEmployee, shiftTemplates, salaryConfig, holidays, onClearLogs, onEditRecord, onAddRemarks }: any) {
    const [isTestDialogOpen, setIsTestDialogOpen] = React.useState(false);
    const [filterDate, setFilterDate] = React.useState<Date>(new Date());
    const [statusFilter, setStatusFilter] = React.useState('all');
    const [shiftFilter, setShiftFilter] = React.useState<'all' | 'day' | 'night'>('all');
    const [searchQuery, setSearchQuery] = React.useState('');

    // A night shift is filed under the day it started, so read the selected day
    // and the day before it.
    const holidayByDate = React.useMemo(() => {
        const years = Array.from(
            new Set([filterDate, subDays(filterDate, 1)].map((date) => date.getFullYear()))
        );
        return new Map(getHolidayCalendar(holidays, years).map((holiday) => [holiday.date, holiday]));
    }, [holidays, filterDate]);

    const dailyData = React.useMemo(() => {
        return [...employees]
            .sort((a: any, b: any) => compareEmployeeNames(a?.name, b?.name))
            .map((emp: any) => {
                // Shift-day resolution (same rule as the QR terminal): a
                // 20:00–05:00 night shift is filed under the date it started, so
                // "Present Day" reads that document instead of a calendar date
                // where the employee has no scans yet.
                const empShiftWindow = employeeShiftWindow(emp, shiftTemplates, salaryConfig);
                const presentDateKey = resolveShiftDayKey(
                    new Date(),
                    emp.shift || emp.schedule || '',
                    filterDate,
                    empShiftWindow,
                    salaryConfig?.gracePeriodInMinutes
                );
                const shiftDayDate = (() => {
                    const [y, m, d] = presentDateKey.split('-').map(Number);
                    return new Date(y, (m || 1) - 1, d || 1);
                })();
                const previousDateKey = format(subDays(shiftDayDate, 1), 'yyyy-MM-dd');

                const dailyRecords = attendanceRecords[presentDateKey] || {};
                const prevRecords = attendanceRecords[previousDateKey] || {};

                // Get Metrics for the employee's PRESENT shift day
                const presentAllMetrics = getAttendanceMetricsForEmployee(emp, dailyRecords[emp.id], presentDateKey);

                // Get Metrics for the PREVIOUS shift day
                const prevAllMetrics = getAttendanceMetricsForEmployee(emp, prevRecords[emp.id], previousDateKey);

                // Determine which shift data to show based on Employee's Shift
                // If sessions are present, use the full daily multi-session aggregated metrics
                // so subsequent overtime sessions (e.g. 08:00 - 12:00) are fully visible in in/out & OT badges!
                const isNightValues = empShiftWindow.isNight;

                const rawPresentMetric = (presentAllMetrics.sessionCount > 1 || !presentAllMetrics[isNightValues ? 'night' : 'day']?.clockIn)
                    ? {
                        clockIn: presentAllMetrics.clockIn,
                        clockOut: presentAllMetrics.clockOut,
                        break: presentAllMetrics.break,
                        totalWork: presentAllMetrics.totalWork,
                        overtime: presentAllMetrics.overtime,
                        overtimeMinutes: presentAllMetrics.overtimeMinutes,
                        late: presentAllMetrics.late,
                        earlyLeaving: presentAllMetrics.earlyLeaving,
                      }
                    : (isNightValues ? presentAllMetrics.night : presentAllMetrics.day);

                const rawPreviousMetric = (prevAllMetrics.sessionCount > 1 || !prevAllMetrics[isNightValues ? 'night' : 'day']?.clockIn)
                    ? {
                        clockIn: prevAllMetrics.clockIn,
                        clockOut: prevAllMetrics.clockOut,
                        break: prevAllMetrics.break,
                        totalWork: prevAllMetrics.totalWork,
                        overtime: prevAllMetrics.overtime,
                        overtimeMinutes: prevAllMetrics.overtimeMinutes,
                        late: prevAllMetrics.late,
                        earlyLeaving: prevAllMetrics.earlyLeaving,
                      }
                    : (isNightValues ? prevAllMetrics.night : prevAllMetrics.day);

                const presentMetric = enrichDailyRecordMetric(rawPresentMetric, empShiftWindow, salaryConfig);
                const previousMetric = enrichDailyRecordMetric(rawPreviousMetric, empShiftWindow, salaryConfig);

                // Status is based on Present Day
                const status = presentAllMetrics.status;
                // A holiday with no punch is a paid day off, never an absence.
                const holiday = holidayByDate.get(presentDateKey);
                const displayStatus = status === 'Absent' && holiday ? 'Holiday' : status;

                // Same precedence the terminal and report use.
                const shiftWindow = shiftWindowLabel(empShiftWindow);

                return {
                    employee: emp,
                    present: presentMetric,
                    previous: previousMetric,
                    status: displayStatus,
                    holidayName: holiday?.name,
                    holidayType: holiday?.type,
                    shiftType: emp.shift || 'Day Shift',
                    isNightShift: isNightValues,
                    shiftWindow,
                    presentDateKey
                };
            })
            .filter((rec: any) => {
                const normalizedQuery = normalizeEmployeeName(searchQuery).toLowerCase();
                if (normalizedQuery && !normalizeEmployeeName(rec.employee?.name).toLowerCase().includes(normalizedQuery)) {
                    return false;
                }
                if (statusFilter !== 'all' && rec.status.toLowerCase() !== statusFilter) return false;
                if (shiftFilter === 'all') return true;
                // Scope by the employee's real window, so a custom overnight
                // schedule counts as night even when its name does not say so.
                return shiftFilter === 'night' ? rec.isNightShift : !rec.isNightShift;
            });

    }, [filterDate, employees, attendanceRecords, getAttendanceMetricsForEmployee, statusFilter, shiftFilter, searchQuery, shiftTemplates, salaryConfig, holidayByDate]);

    const handleExport = async () => {
        const jspdfModule: any = await import('jspdf');
        // The ESM build defaults to the constructor; the CJS build exposes it as `jsPDF`.
        const jsPDF = jspdfModule.jsPDF ?? jspdfModule.default?.jsPDF ?? jspdfModule.default;
        await import('jspdf-autotable');
        const doc = new jsPDF('l');
        doc.text(`Daily Attendance - ${format(filterDate, 'yyyy-MM-dd')}`, 14, 15);
        (doc as any).autoTable({
            startY: 20,
            head: [[
                'Employee',
                'Shift Window',
                'Shift Day',
                'Prev In', 'Prev Out', 'Brk', 'Tot', 'OT', 'Late', 'Early',
                'Pres In', 'Pres Out', 'Brk', 'Tot', 'OT', 'Late', 'Early',
                'Status'
            ]],
            body: dailyData.map((d: any) => {
                const prev = d.previous || {};
                const pres = d.present || {};
                return [
                    formatEmployeeName(d.employee.name),
                    d.shiftWindow || '-',
                    d.presentDateKey || '-',
                    prev.clockIn || '-', prev.clockOut || '-', prev.break, prev.totalWork || '-', prev.overtime || '-', prev.late || '-', prev.earlyLeaving || '-',
                    pres.clockIn || '-', pres.clockOut || '-', pres.break, pres.totalWork || '-', pres.overtime || '-', pres.late || '-', pres.earlyLeaving || '-',
                    d.holidayName ? `${d.status} · ${d.holidayName}` : d.status
                ];
            }),
            styles: { fontSize: 8, cellPadding: 1 },
        });
        doc.save(`attendance_${format(filterDate, 'yyyy-MM-dd')}.pdf`);
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                        <CardTitle>Daily Attendance Record</CardTitle>
                        <CardDescription>Each employee is read on their own shift day, so a 20:00–05:00 night shift stays on the date it started.</CardDescription>
                    </div>
                    <div className="flex items-center flex-nowrap gap-2 shrink-0">
                        <div className="relative w-64 sm:w-72 lg:w-80">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                type="search"
                                placeholder="Search employee..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full pl-8 h-9 text-xs"
                            />
                        </div>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant={"outline"} className={cn("h-9 justify-start text-left font-normal text-xs whitespace-nowrap", !filterDate && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-3.5 w-3.5" />
                                    {filterDate ? format(filterDate, "MMM d, yyyy") : <span>Pick a date</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar mode="single" selected={filterDate} onSelect={(d) => d && setFilterDate(d)} initialFocus />
                            </PopoverContent>
                        </Popover>
                        <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger className="w-[120px] sm:w-[130px] h-9 text-xs">
                                <SelectValue placeholder="All Status" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Status</SelectItem>
                                <SelectItem value="present">Present</SelectItem>
                                <SelectItem value="absent">Absent</SelectItem>
                                <SelectItem value="holiday">Holiday</SelectItem>
                            </SelectContent>
                        </Select>
                        <Select value={shiftFilter} onValueChange={(value) => setShiftFilter(value as 'all' | 'day' | 'night')}>
                            <SelectTrigger className="w-[110px] sm:w-[120px] h-9 text-xs">
                                <SelectValue placeholder="All Shifts" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Shifts</SelectItem>
                                <SelectItem value="day">Day Shift</SelectItem>
                                <SelectItem value="night">Night Shift</SelectItem>
                            </SelectContent>
                        </Select>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    className="h-9 w-9 shrink-0 text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 border-amber-300/70"
                                    onClick={() => setIsTestDialogOpen(true)}
                                    aria-label="Shift & OT Testing Lab"
                                >
                                    <FlaskConical className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Shift & Overtime Testing Lab (Test 20:00-05:00 Night Shift & 08:00-12:00 OT)</p>
                            </TooltipContent>
                        </Tooltip>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="destructive" size="icon" className="h-9 w-9 shrink-0" onClick={() => onClearLogs(filterDate)} aria-label="Clear Logs">
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Permanently delete all attendance records for the selected date</p>
                            </TooltipContent>
                        </Tooltip>
                    </div>
                </div>
            </CardHeader>
            <CardContent className="pt-0">
                <div className="relative max-h-[calc(100vh-220px)] w-full overflow-auto rounded-md border border-border/60 [scrollbar-width:thin]">
                    <table className="w-full min-w-full caption-bottom border-collapse text-[10px]">
                    <TableHeader className="sticky top-0 z-20 bg-background shadow-[0_1px_0_0_hsl(var(--border))]">
                        <TableRow className="hover:bg-transparent">
                            <TableHead rowSpan={2} className="h-7 py-1 text-[10px] border-r bg-muted">Employee</TableHead>
                            <TableHead rowSpan={2} className="h-7 py-1 text-[10px] border-r bg-muted">Shift Window</TableHead>
                            <TableHead colSpan={7} className="h-7 py-1 text-center text-[10px] border-r bg-muted text-foreground/85">Previous Day Attendance (Auto-Detected) ⏪</TableHead>
                            <TableHead colSpan={7} className="h-7 py-1 text-center text-[10px] border-r bg-sky-50 text-info dark:bg-sky-950">Present Day Attendance (Active Session) ⏩</TableHead>
                            <TableHead rowSpan={2} className="h-7 py-1 text-[10px] bg-muted">Actions</TableHead>
                        </TableRow>
                        <TableRow className="hover:bg-transparent">
                            {/* Previous Day Columns */}
                            <TableHead className="h-6 py-0.5 text-[10px] bg-muted">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">In</TooltipTrigger>
                                    <TooltipContent>Clock In Time</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-muted">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Out</TooltipTrigger>
                                    <TooltipContent>Clock Out Time</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-muted">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Brk</TooltipTrigger>
                                    <TooltipContent>Total Break Duration</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-muted">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Tot</TooltipTrigger>
                                    <TooltipContent>Total Net Work Hours</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-muted">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">OT</TooltipTrigger>
                                    <TooltipContent>Overtime Hours (Calculated)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-muted">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Late</TooltipTrigger>
                                    <TooltipContent>Late Arrival (Minutes)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-muted border-r">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Early</TooltipTrigger>
                                    <TooltipContent>Early Departure (Minutes)</TooltipContent>
                                </Tooltip>
                            </TableHead>

                            {/* Present Day Columns */}
                            <TableHead className="h-6 py-0.5 text-[10px] bg-sky-50/95 dark:bg-sky-950/95">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">In</TooltipTrigger>
                                    <TooltipContent>Clock In Time</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-sky-50/95 dark:bg-sky-950/95">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Out</TooltipTrigger>
                                    <TooltipContent>Clock Out Time</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-sky-50/95 dark:bg-sky-950/95">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Brk</TooltipTrigger>
                                    <TooltipContent>Total Break Duration</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-sky-50/95 dark:bg-sky-950/95">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Tot</TooltipTrigger>
                                    <TooltipContent>Total Net Work Hours</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-sky-50/95 dark:bg-sky-950/95">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">OT</TooltipTrigger>
                                    <TooltipContent>Overtime Hours (Calculated)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-sky-50/95 dark:bg-sky-950/95">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Late</TooltipTrigger>
                                    <TooltipContent>Late Arrival (Minutes)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="h-6 py-0.5 text-[10px] bg-sky-50/95 dark:bg-sky-950/95 border-r">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Early</TooltipTrigger>
                                    <TooltipContent>Early Departure (Minutes)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {dailyData.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={17} className="h-24 text-center text-muted-foreground">
                                    {searchQuery.trim()
                                        ? "No employees found matching your search."
                                        : "No attendance records found."}
                                </TableCell>
                            </TableRow>
                        ) : dailyData.map((d: any) => {
                            const prev = d.previous || {};
                            const pres = d.present || {};
                            const shiftName = d.shiftType;

                            const formattedName = formatEmployeeName(d.employee.name);
                            const initials = formattedName
                                .split(/[\s,]+/)
                                .filter(Boolean)
                                .slice(0, 2)
                                .map((part: string) => part[0])
                                .join('')
                                .toUpperCase() || '?';

                            return (
                                <TableRow key={d.employee.id}>
                                    <TableCell className="py-1.5 text-[10px] border-r">
                                        <div className="flex items-center gap-2">
                                            <Avatar className="h-7 w-7 shrink-0 border border-border/60">
                                                <AvatarImage src={d.employee.profilePicture || d.employee.avatar} alt={formattedName} className="object-cover" />
                                                <AvatarFallback className="text-[10px] font-semibold bg-primary/10 text-primary">
                                                    {initials}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="min-w-0">
                                                <div className="font-semibold text-[10px] leading-tight text-foreground">{formattedName}</div>
                                                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                                    <Badge variant="outline" className={cn(
                                                        "text-[8px] h-3.5 items-center gap-0.5 px-1 py-0 rounded font-medium leading-none tracking-tight",
                                                        shiftName === 'Day Shift' ? "bg-primary text-white border-primary" :
                                                            shiftName === 'Night Shift' ? "bg-accent text-white border-accent" :
                                                                "bg-muted/40 text-muted-foreground border-border/60"
                                                    )}>
                                                        {shiftName === 'Day Shift' ? <Sun className="h-2 w-2" /> :
                                                            shiftName === 'Night Shift' ? <Moon className="h-2 w-2" /> : <Clock className="h-2 w-2" />}
                                                        {shiftName}
                                                    </Badge>
                                                    <Badge variant="outline" className={cn(
                                                        "text-[8px] h-3.5 items-center px-1 py-0 rounded font-medium leading-none tracking-tight",
                                                        d.status === 'Present'
                                                            ? 'bg-success/10 text-success border-success/20'
                                                            : d.status === 'Holiday'
                                                                ? 'bg-amber-500/10 text-amber-600 border-amber-300/70 dark:text-amber-400'
                                                                : 'bg-destructive text-white border-destructive'
                                                    )}>
                                                        {d.status}
                                                    </Badge>
                                                    {d.holidayName && (
                                                        <span
                                                            className="max-w-[170px] truncate text-[9px] font-medium text-amber-600 dark:text-amber-400"
                                                            title={d.holidayType ? `${d.holidayName} · ${d.holidayType}` : d.holidayName}
                                                        >
                                                            {d.holidayName}
                                                        </span>
                                                    )}
                                                    {d.presentDateKey !== format(filterDate, 'yyyy-MM-dd') && (
                                                        <span className="text-[9px] font-mono text-muted-foreground">
                                                            Shift day {format(new Date(`${d.presentDateKey}T00:00:00`), 'MMM d')}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </TableCell>

                                    <TableCell className="py-1.5 text-[10px] border-r text-muted-foreground">
                                        {(() => {
                                            const [shiftIn, shiftOut] = String(d.shiftWindow || '').split(/[–-]/).map((s) => s.trim());
                                            if (shiftIn && shiftOut) {
                                                return (
                                                    <div className="flex flex-col gap-0.5 whitespace-nowrap">
                                                        <div className="flex items-center gap-1">
                                                            <LogIn className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                                            <span className="w-5 text-[9px] font-sans font-semibold uppercase text-muted-foreground">In</span>
                                                            <span className="font-mono text-[10px] font-semibold text-foreground">{shiftIn}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <LogOut className="h-3 w-3 shrink-0 text-sky-600 dark:text-sky-400" />
                                                            <span className="w-5 text-[9px] font-sans font-semibold uppercase text-muted-foreground">Out</span>
                                                            <span className="font-mono text-[10px] font-semibold text-foreground">{shiftOut}</span>
                                                        </div>
                                                    </div>
                                                );
                                            }
                                            return <span className="font-mono text-[10px] font-semibold text-foreground">{d.shiftWindow || '—'}</span>;
                                        })()}
                                    </TableCell>

                                    {/* Previous Day Data */}
                                    <TableCell className="py-1.5 text-[10px] font-medium text-foreground bg-muted/20">{prev.clockIn || '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-medium text-foreground bg-muted/20">{prev.clockOut || '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-medium text-foreground bg-muted/20">{prev.break || '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-semibold text-foreground bg-muted/20">{prev.totalWork !== '—' ? prev.totalWork : '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-medium text-foreground bg-muted/20">{prev.overtime !== '—' ? prev.overtime : '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-semibold bg-muted/20 text-red-600">{prev.late !== '—' ? prev.late : '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-semibold bg-muted/20 border-r text-warning">{prev.earlyLeaving !== '—' ? prev.earlyLeaving : '—'}</TableCell>

                                    {/* Present Day Data */}
                                    <TableCell className="py-1.5 text-[10px] font-medium text-foreground bg-info/[0.02]">{pres.clockIn || '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-medium text-foreground bg-info/[0.02]">{pres.clockOut || '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-medium text-foreground bg-info/[0.02]">{pres.break || '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-semibold text-foreground bg-info/[0.02]">{pres.totalWork !== '—' ? pres.totalWork : '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] bg-info/[0.02]">
                                        {pres.overtime && pres.overtime !== '—' ? (
                                            <Badge
                                                variant="outline"
                                                title="Overtime beyond the required daily hours"
                                                className="border-amber-300/70 bg-amber-50 text-[10px] font-bold text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300"
                                            >
                                                +{pres.overtime} OT
                                            </Badge>
                                        ) : '—'}
                                    </TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-semibold bg-info/[0.02] text-red-600">{pres.late !== '—' ? pres.late : '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px] font-semibold bg-info/[0.02] border-r text-warning">{pres.earlyLeaving !== '—' ? pres.earlyLeaving : '—'}</TableCell>
                                    <TableCell className="py-1.5 text-[10px]">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" size="icon" className="h-7 w-7">
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuItem onClick={() => onEditRecord(d.employee, filterDate)}>
                                                    <Edit className="mr-2 h-4 w-4" /> Edit Attendance
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => onAddRemarks(d.employee, filterDate)}>
                                                    <MessageSquarePlus className="mr-2 h-4 w-4" /> Add Remarks
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            )
                        })}
                    </TableBody>
                    </table>
                </div>
            </CardContent>
            <ShiftTestDialog
                open={isTestDialogOpen}
                onOpenChange={setIsTestDialogOpen}
                employees={employees}
                shiftTemplates={shiftTemplates || []}
                salaryConfig={salaryConfig}
            />
        </Card>
    );
}

function ManualAttendanceTab({ employees, onRecordAdd }: any) {
    const [newRecord, setNewRecord] = React.useState<any>({ employeeId: undefined, timeIn: '09:00', timeOut: '18:00', status: 'Present' });

    const handleAddRecord = () => {
        if (!newRecord.employeeId) {
            alert('Please select an employee.');
            return;
        }
        const employee = employees.find((e: any) => e.id === newRecord.employeeId);

        const clockIn = newRecord.status === 'Present' ? newRecord.timeIn || '' : '';
        const clockOut = newRecord.status === 'Present' ? newRecord.timeOut || '' : '';

        onRecordAdd(employee, new Date(), { clockIn, clockOut });

        // Reset form
        setNewRecord({ employeeId: undefined, timeIn: '09:00', timeOut: '18:00', status: 'Present' });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Manual Attendance Entry</CardTitle>
                <CardDescription>Manually add or correct attendance records for today.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="p-4 border rounded-lg bg-muted/50">
                    <h3 className="font-semibold mb-4">Add New Attendance Record</h3>
                    <div className="flex items-end gap-2">
                        <div className="flex-grow space-y-1">
                            <Label>Employee</Label>
                            <Select onValueChange={(val) => setNewRecord((p: any) => ({ ...p, employeeId: val }))} value={newRecord.employeeId || ''}>
                                <SelectTrigger><SelectValue placeholder="Select employee..." /></SelectTrigger>
                                <SelectContent>{employees.map((e: any) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1"><Label>Time In</Label><Input type="time" value={newRecord.timeIn} onChange={e => setNewRecord((p: any) => ({ ...p, timeIn: e.target.value }))} disabled={newRecord.status === 'Absent'} /></div>
                        <div className="space-y-1"><Label>Time Out</Label><Input type="time" value={newRecord.timeOut} onChange={e => setNewRecord((p: any) => ({ ...p, timeOut: e.target.value }))} disabled={newRecord.status === 'Absent'} /></div>
                        <div className="space-y-1"><Label>Status</Label><Select value={newRecord.status} onValueChange={(val: any) => setNewRecord((p: any) => ({ ...p, status: val }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Present">Present</SelectItem><SelectItem value="Absent">Absent</SelectItem></SelectContent></Select></div>
                        <Button onClick={handleAddRecord}>Save Record</Button>
                    </div>
                </div>
                <p className="text-sm text-muted-foreground text-center">
                    Manually added records for today will appear in the "Daily Attendance Record" tab.
                </p>
            </CardContent>
        </Card>
    );
}








