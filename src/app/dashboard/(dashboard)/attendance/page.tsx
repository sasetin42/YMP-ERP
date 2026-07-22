
'use client'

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
import { Clock, Edit, Download, Trash2, Calendar as CalendarIcon, UserCheck, AlertTriangle, TrendingUp, HelpCircle, Sun, Moon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { AttendanceReportTab } from '@/components/attendance-report-tab';
import { useToast } from '@/hooks/use-toast';
import { format, differenceInMinutes, parse, isValid, startOfDay, isAfter, differenceInMilliseconds, set, addHours, subDays } from 'date-fns';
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
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { useCollection, setDocument, updateDocument, deleteField, deleteDocument } from '@/lib/firestore';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useDataChangeDetection } from '@/lib/hooks/useDataChangeDetection';
import { formatDistanceToNow } from 'date-fns';
import { LiveStatusIndicator } from '@/components/live-status-indicator';


import { formatMinutes, calculateBreakHours, calculateShiftMetrics } from '@/lib/attendance-logic';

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

export default function AttendancePage() {
    const { data: rawEmployees, loading: loadingEmployees } = useCollection<any>('employees');
    const { data: shiftTemplates, loading: loadingShifts } = useCollection<any>('shifts');
    const { data: dailyAttendance, loading: loadingAttendance } = useCollection<any>('dailyAttendance');
    const { data: salaryConfigData, loading: loadingSalaryConfig } = useCollection<any>('salaryConfig');

    const [isModalOpen, setIsModalOpen] = React.useState(false);
    const [selectedEmployee, setSelectedEmployee] = React.useState<any | null>(null);
    const [editFormData, setEditFormData] = React.useState({
        dayClockIn: '', dayClockOut: '',
        nightClockIn: '', nightClockOut: ''
    });
    const [dateForModal, setDateForModal] = React.useState<Date>(new Date());

    const [isClearLogDialogOpen, setIsClearLogDialogOpen] = React.useState(false);
    const [dateForClearLogs, setDateForClearLogs] = React.useState<Date>(new Date());
    const [isClearingLogs, setIsClearingLogs] = React.useState(false);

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

    const salaryConfig = React.useMemo(() => salaryConfigData?.[0] || {}, [salaryConfigData]);
    const attendanceRecords = (dailyAttendance || []).reduce((acc: any, doc: any) => {
        acc[doc.id] = doc;
        return acc;
    }, {});

    const employees = React.useMemo(() => {
        return (rawEmployees || []).filter(emp => emp.role !== 'Admin');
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
                // Construct the updated record with Double Shift structure
                const updatedEmployeeAttendance = {
                    ...existingRecord, 
                    clockIn: dayClockIn || '',
                    clockOut: dayClockOut || '',
                    status: (dayClockIn || nightClockIn) ? 'Present' : 'Absent',
                    dayShift: { clockIn: dayClockIn || '', clockOut: dayClockOut || '' },
                    nightShift: { clockIn: nightClockIn || '', clockOut: nightClockOut || '' }
                };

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

            currentDayRecord[selectedEmployeeForRemarks.id] = updatedRecord;
            await setDocument('dailyAttendance', dateKey, currentDayRecord);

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

            currentDayRecord[employeeId] = updatedRecord;
            await setDocument('dailyAttendance', dateKey, currentDayRecord);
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
        const shiftTemplate = (shiftTemplates || []).find(s => s.name === empShiftName);

        // --- DAY SHIFT CALCULATION ---
        // Prefer explicit dayShift obj, fallback to root if not present
        const dayIn = attendance.dayShift?.clockIn || attendance.clockIn;
        const dayOut = attendance.dayShift?.clockOut || attendance.clockOut;
        const dayMetrics = calculateShiftMetrics(dayIn, dayOut, dateKey, shiftTemplate, salaryConfig, empShiftName);

        // --- NIGHT SHIFT CALCULATION ---
        const nightIn = attendance.nightShift?.clockIn;
        const nightOut = attendance.nightShift?.clockOut;
        // For Night Shift, we ideally need a separate Night Shift Template. 
        // For now, using same template or empty logic if not defined.
        // Assuming strict double shift without separate template logic for now implies basic duration calc.
        const nightMetrics = calculateShiftMetrics(nightIn, nightOut, dateKey, null, salaryConfig, empShiftName);

        // --- AGGREGATION ---
        const totalLateMin = dayMetrics.lateMinutes + nightMetrics.lateMinutes;
        const totalEarlyMin = dayMetrics.earlyLeavingMinutes + nightMetrics.earlyLeavingMinutes;
        const totalOtMin = dayMetrics.overtimeMinutes + nightMetrics.overtimeMinutes;
        const totalNetMin = (dayMetrics.netWorkMinutes || 0) + (nightMetrics.netWorkMinutes || 0);
        const totalCrossShiftOtMin = (dayMetrics.crossShiftOvertimeMinutes || 0) + (nightMetrics.crossShiftOvertimeMinutes || 0);
        const hasCrossShift = dayMetrics.isCrossShift || nightMetrics.isCrossShift;

        const status = (dayIn || nightIn) ? 'Present' : 'Absent';

        return {
            status,
            attendance,
            // Aggregated totals for high-level views
            late: formatMinutes(totalLateMin),
            lateMinutes: totalLateMin,
            earlyLeaving: formatMinutes(totalEarlyMin),
            earlyLeavingMinutes: totalEarlyMin,
            overtime: formatMinutes(totalOtMin),
            overtimeMinutes: totalOtMin,
            totalWork: formatMinutes(totalNetMin),
            // Cross-shift indicators
            isCrossShift: hasCrossShift,
            crossShiftOvertimeMinutes: totalCrossShiftOtMin,
            // Detailed objects for split columns
            day: dayMetrics,
            night: nightMetrics
        };
    }, [shiftTemplates, salaryConfig]);



    const handleClearLogs = async () => {
        const dateKey = format(dateForClearLogs, 'yyyy-MM-dd');
        setIsClearingLogs(true);
        try {
            // Permanently delete the Firestore document for this date
            // (setDocument with {} and merge:true is a no-op — we must deleteDoc)
            await deleteDocument('dailyAttendance', dateKey);

            // Also clear the QR scanner's localStorage cache for this date
            // so the Live Feed reflects the cleared state immediately
            if (typeof window !== 'undefined') {
                const lsKey = 'yamashita_attendance_history';
                try {
                    const raw = localStorage.getItem(lsKey);
                    if (raw) {
                        const history = JSON.parse(raw);
                        // Filter out scans that belong to the cleared date
                        const filtered = Array.isArray(history)
                            ? history.filter((scan: any) => {
                                const scanDate = scan.timestamp
                                    ? format(new Date(scan.timestamp), 'yyyy-MM-dd')
                                    : null;
                                return scanDate !== dateKey;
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
                description: `All attendance records for ${format(dateForClearLogs, 'MMMM dd, yyyy')} have been permanently deleted.`,
            });
            setIsClearLogDialogOpen(false);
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
        const todayKey = format(new Date(), 'yyyy-MM-dd');
        const todaysRecords = attendanceRecords[todayKey] || {};

        // Base list of employees to consider for attendance (not Inactive or Admins)
        const relevantEmployees = employees.filter(e => e.status !== 'Inactive' && e.role !== 'Admin');

        let presentCount = 0;
        let lateCount = 0;
        let totalOtMinutes = 0;

        relevantEmployees.forEach(emp => {
            const attendance = todaysRecords[emp.id];
            if (attendance?.clockIn) {
                presentCount++;
                const metrics = getAttendanceMetricsForEmployee(emp, attendance, todayKey);
                if (metrics.lateMinutes > 0) {
                    lateCount++;
                }
                if (metrics.overtimeMinutes > 0) {
                    totalOtMinutes += metrics.overtimeMinutes;
                }
            }
        });

        const absentCount = relevantEmployees.length - presentCount;
        const totalOtHours = formatMinutes(totalOtMinutes);

        return [
            { title: "Present Today", value: presentCount.toString(), icon: UserCheck, color: "text-green-500", description: "Number of employees who have clocked in today." },
            { title: "Absent Today", value: absentCount.toString(), icon: AlertTriangle, color: "text-red-500", description: "Number of active employees who have not clocked in." },
            { title: "Late Arrivals", value: lateCount.toString(), icon: Clock, color: "text-orange-500", description: "Employees who clocked in after the grace period." },
            { title: "Total OT Hours", value: totalOtHours === "—" ? "0h" : totalOtHours, icon: TrendingUp, color: "text-blue-500", description: "Total overtime hours accumulated today." },
        ];
    }, [attendanceRecords, employees, getAttendanceMetricsForEmployee]);


    return (
        <TooltipProvider delayDuration={0}>
            <div className="space-y-6">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-2xl font-bold">Attendance Management</h1>
                        <p className="text-muted-foreground">Track employee attendance, overtime, and compliance with Philippine labor standards.</p>
                    </div>
                    <div className="flex items-center gap-3">
                        <LiveStatusIndicator />
                        <div className="text-xs text-muted-foreground">
                            Updated {formatDistanceToNow(lastUpdateTime, { addSuffix: true })}
                        </div>
                    </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {dailyAnalytics.map((kpi) => (
                        <div key={kpi.title} className="p-4 bg-[#F3F3FF] rounded-lg flex items-center gap-4">
                            <kpi.icon className={cn("h-8 w-8", kpi.color)} />
                            <div>
                                <p className="text-muted-foreground text-sm font-medium flex items-center gap-1.5">
                                    {kpi.title}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>{kpi.description}</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </p>
                                <p className="text-2xl font-bold">{kpi.value}</p>
                            </div>
                        </div>
                    ))}
                </div>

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
                                const currentDayRecord = attendanceRecords[dateKey] || {};
                                currentDayRecord[employee.id] = {
                                    clockIn: data.clockIn,
                                    clockOut: data.clockOut,
                                    status: data.clockIn ? 'Present' : 'Absent',
                                };
                                await setDocument('dailyAttendance', dateKey, currentDayRecord);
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
                            <h4 className="font-semibold text-sm mb-2 text-slate-700 bg-slate-100 p-1 rounded border border-slate-200 flex items-center gap-2">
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

            <AlertDialog open={isClearLogDialogOpen} onOpenChange={setIsClearLogDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently clear all attendance logs for {format(dateForClearLogs, 'MMMM dd, yyyy')}. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isClearingLogs}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleClearLogs}
                            disabled={isClearingLogs}
                            className="bg-destructive hover:bg-destructive/90"
                        >
                            {isClearingLogs ? 'Deleting...' : 'Clear Logs'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </TooltipProvider>
    );
}


function DailyAttendanceRecordTab({ attendanceRecords, employees, getAttendanceMetricsForEmployee, onClearLogs, onEditRecord, onAddRemarks }: any) {
    const [filterDate, setFilterDate] = React.useState<Date>(new Date());
    const [statusFilter, setStatusFilter] = React.useState('all');

    const dailyData = React.useMemo(() => {
        const dateKey = format(filterDate, 'yyyy-MM-dd');
        const prevDateKey = format(subDays(filterDate, 1), 'yyyy-MM-dd');

        const dailyRecords = attendanceRecords[dateKey] || {};
        const prevRecords = attendanceRecords[prevDateKey] || {};

        return employees
            .sort((a: any, b: any) => a.name.localeCompare(b.name))
            .map((emp: any) => {
                // Get Metrics for TODAY (Present)
                const presentAllMetrics = getAttendanceMetricsForEmployee(emp, dailyRecords[emp.id], dateKey);

                // Get Metrics for YESTERDAY (Previous)
                const prevAllMetrics = getAttendanceMetricsForEmployee(emp, prevRecords[emp.id], prevDateKey);

                // Determine which shift data to show based on Employee's Shift
                // If Night Shift, we show Night Shift data. If Day Shift, we show Day Shift data.
                const isNightValues = emp.shift === 'Night Shift';

                const presentMetric = isNightValues ? presentAllMetrics.night : presentAllMetrics.day;
                const previousMetric = isNightValues ? prevAllMetrics.night : prevAllMetrics.day;

                // Status is based on Present Day
                const status = presentAllMetrics.status;

                return {
                    employee: emp,
                    present: presentMetric,
                    previous: previousMetric,
                    status,
                    shiftType: emp.shift || 'Day Shift'
                };
            })
            .filter((rec: any) => {
                if (statusFilter === 'all') return true;
                return rec.status.toLowerCase() === statusFilter;
            });

    }, [filterDate, employees, attendanceRecords, getAttendanceMetricsForEmployee, statusFilter]);

    const handleExport = () => {
        const doc = new jsPDF('l');
        doc.text(`Daily Attendance - ${format(filterDate, 'yyyy-MM-dd')}`, 14, 15);
        (doc as any).autoTable({
            startY: 20,
            head: [[
                'Employee',
                'Prev In', 'Prev Out', 'Brk', 'Tot', 'OT', 'Late', 'Late',
                'Pres In', 'Pres Out', 'Brk', 'Tot', 'OT', 'Late', 'Late',
                'Status'
            ]],
            body: dailyData.map((d: any) => {
                const prev = d.previous || {};
                const pres = d.present || {};
                return [
                    d.employee.name,
                    prev.clockIn || '-', prev.clockOut || '-', prev.break, prev.totalWork || '-', prev.overtime || '-', prev.late || '-', prev.earlyLeaving || '-',
                    pres.clockIn || '-', pres.clockOut || '-', pres.break, pres.totalWork || '-', pres.overtime || '-', pres.late || '-', pres.earlyLeaving || '-',
                    d.status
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
                        <CardDescription>View Previous Day and Present Day attendance logs.</CardDescription>
                    </div>
                    <div className="flex items-center flex-wrap gap-2">
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant={"outline"} className={cn("w-full sm:w-auto justify-start text-left font-normal", !filterDate && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {filterDate ? format(filterDate, "PPP") : <span>Pick a date</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar mode="single" selected={filterDate} onSelect={(d) => d && setFilterDate(d)} initialFocus />
                            </PopoverContent>
                        </Popover>
                        <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger className="w-full sm:w-[180px]">
                                <SelectValue placeholder="Filter Status" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Status</SelectItem>
                                <SelectItem value="present">Present</SelectItem>
                                <SelectItem value="absent">Absent</SelectItem>
                            </SelectContent>
                        </Select>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="outline" onClick={handleExport}><Download className="mr-2 h-4 w-4" /> Export</Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Export current view as PDF</p>
                            </TooltipContent>
                        </Tooltip>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="destructive" onClick={() => onClearLogs(filterDate)}><Trash2 className="mr-2 h-4 w-4" /> Clear Logs</Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Permanently delete all attendance records for the selected date</p>
                            </TooltipContent>
                        </Tooltip>
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead rowSpan={2} className="text-[12px] border-r">Employee</TableHead>
                            <TableHead colSpan={7} className="text-center text-[12px] border-r bg-slate-50 text-slate-700">Previous Day Attendance (Auto-Detected) ⏪</TableHead>
                            <TableHead colSpan={7} className="text-center text-[12px] border-r bg-blue-50 text-blue-700">Present Day Attendance (Active Session) ⏩</TableHead>
                            <TableHead rowSpan={2} className="text-[12px]">Actions</TableHead>
                        </TableRow>
                        <TableRow>
                            {/* Previous Day Columns */}
                            <TableHead className="text-[10px] bg-slate-50/50">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">In</TooltipTrigger>
                                    <TooltipContent>Clock In Time</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-slate-50/50">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Out</TooltipTrigger>
                                    <TooltipContent>Clock Out Time</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-slate-50/50">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Brk</TooltipTrigger>
                                    <TooltipContent>Total Break Duration</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-slate-50/50">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Tot</TooltipTrigger>
                                    <TooltipContent>Total Net Work Hours</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-slate-50/50">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">OT</TooltipTrigger>
                                    <TooltipContent>Overtime Hours (Calculated)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-slate-50/50">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Late</TooltipTrigger>
                                    <TooltipContent>Late Arrival (Minutes)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-slate-50/50 border-r">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Early</TooltipTrigger>
                                    <TooltipContent>Early Departure (Minutes)</TooltipContent>
                                </Tooltip>
                            </TableHead>

                            {/* Present Day Columns */}
                            <TableHead className="text-[10px] bg-blue-50/30">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">In</TooltipTrigger>
                                    <TooltipContent>Clock In Time</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-blue-50/30">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Out</TooltipTrigger>
                                    <TooltipContent>Clock Out Time</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-blue-50/30">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Brk</TooltipTrigger>
                                    <TooltipContent>Total Break Duration</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-blue-50/30">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Tot</TooltipTrigger>
                                    <TooltipContent>Total Net Work Hours</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-blue-50/30">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">OT</TooltipTrigger>
                                    <TooltipContent>Overtime Hours (Calculated)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-blue-50/30">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Late</TooltipTrigger>
                                    <TooltipContent>Late Arrival (Minutes)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                            <TableHead className="text-[10px] bg-blue-50/30 border-r">
                                <Tooltip>
                                    <TooltipTrigger className="cursor-help">Early</TooltipTrigger>
                                    <TooltipContent>Early Departure (Minutes)</TooltipContent>
                                </Tooltip>
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {dailyData.map((d: any) => {
                            const prev = d.previous || {};
                            const pres = d.present || {};
                            const shiftName = d.shiftType;

                            return (
                                <TableRow key={d.employee.id}>
                                    <TableCell className="text-[12px] border-r">
                                        <div className="font-medium text-[13px] text-slate-800">{d.employee.name}</div>
                                        <div className="mt-1.5 flex items-center gap-2">
                                            <Badge variant="outline" className={cn(
                                                "text-[10px] items-center gap-1.5 px-2 py-0.5 rounded-md border shadow-sm font-normal",
                                                shiftName === 'Day Shift' ? "bg-[#0A47A9] text-white border-[#0A47A9]" :
                                                    shiftName === 'Night Shift' ? "bg-[#418D43] text-white border-[#418D43]" :
                                                        "bg-gray-50 text-gray-600 border-gray-100"
                                            )}>
                                                {shiftName === 'Day Shift' ? <Sun className="h-3 w-3" /> :
                                                    shiftName === 'Night Shift' ? <Moon className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                                                {shiftName}
                                            </Badge>
                                            <Badge variant={d.status === 'Present' ? 'secondary' : 'outline'} className={cn(
                                                "text-[10px] items-center px-2 py-0.5 rounded-md border shadow-sm font-normal",
                                                d.status === 'Present' ? 'bg-green-100 text-green-800 border-green-200' : 'bg-[#EF4444] text-white border-[#EF4444]'
                                            )}>
                                                {d.status}
                                            </Badge>
                                        </div>
                                    </TableCell>

                                    {/* Previous Day Data */}
                                    <TableCell className="text-[12px] bg-slate-50/20">{prev.clockIn || '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-slate-50/20">{prev.clockOut || '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-slate-50/20">{prev.break || '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-slate-50/20 font-medium">{prev.totalWork !== '—' ? prev.totalWork : '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-slate-50/20">{prev.overtime !== '—' ? prev.overtime : '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-slate-50/20 text-red-600">{prev.late !== '—' ? prev.late : '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-slate-50/20 border-r text-orange-600">{prev.earlyLeaving !== '—' ? prev.earlyLeaving : '—'}</TableCell>

                                    {/* Present Day Data */}
                                    <TableCell className="text-[12px] bg-blue-50/10">{pres.clockIn || '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-blue-50/10">{pres.clockOut || '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-blue-50/10">{pres.break || '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-blue-50/10 font-medium">{pres.totalWork !== '—' ? pres.totalWork : '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-blue-50/10">{pres.overtime !== '—' ? pres.overtime : '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-blue-50/10 text-red-600">{pres.late !== '—' ? pres.late : '—'}</TableCell>
                                    <TableCell className="text-[12px] bg-blue-50/10 border-r text-orange-600">{pres.earlyLeaving !== '—' ? pres.earlyLeaving : '—'}</TableCell>
                                    <TableCell className="text-[12px]">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" size="icon">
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
                </Table>
            </CardContent>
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








