'use client';

import * as React from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Clock, Sun, Moon, Zap, CheckCircle2, AlertCircle, Trash2, Plus, Calendar as CalendarIcon, Play } from 'lucide-react';
import { format } from 'date-fns';
import {
    calculateSessionsMetrics,
    employeeShiftWindow,
    shiftWindowLabel,
    formatMinutes,
    sessionMinutes,
    sessionNetMinutes,
    AttendanceSession
} from '@/lib/attendance-logic';
import { setDocument, deleteField } from '@/lib/firestore';
import { useToast } from '@/hooks/use-toast';

interface ShiftTestDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    employees: any[];
    shiftTemplates: any[];
    salaryConfig: any;
    onTestApplied?: () => void;
}

export function ShiftTestDialog({
    open,
    onOpenChange,
    employees,
    shiftTemplates,
    salaryConfig,
    onTestApplied
}: ShiftTestDialogProps) {
    const { toast } = useToast();

    // Selected employee & test date
    const [selectedEmpId, setSelectedEmpId] = React.useState<string>(employees?.[0]?.id || '');
    const [testDate, setTestDate] = React.useState<string>(format(new Date(), 'yyyy-MM-dd'));

    // Simulation sessions
    const [sessions, setSessions] = React.useState<AttendanceSession[]>([
        { clockIn: '20:00', clockOut: '05:00' }
    ]);

    // Active test employee
    const selectedEmployee = React.useMemo(() => {
        return employees.find(e => e.id === selectedEmpId) || employees?.[0] || null;
    }, [employees, selectedEmpId]);

    // Calculate effective shift window for this employee
    const effectiveWindow = React.useMemo(() => {
        if (!selectedEmployee) return { start: '08:00', end: '17:00', isNight: false };
        return employeeShiftWindow(selectedEmployee, shiftTemplates, salaryConfig);
    }, [selectedEmployee, shiftTemplates, salaryConfig]);

    // Calculate real-time simulated attendance metrics
    const simulatedMetrics = React.useMemo(() => {
        const empShift = selectedEmployee?.shift || (effectiveWindow.isNight ? 'Night Shift' : 'Day Shift');
        return calculateSessionsMetrics(sessions, salaryConfig, empShift);
    }, [sessions, selectedEmployee, effectiveWindow, salaryConfig]);

    // Preset Scenario Handlers
    const applyPreset = (presetKey: 'night-standard' | 'night-ot' | 'day-standard' | 'day-ot' | 'custom-night') => {
        switch (presetKey) {
            case 'night-standard':
                setSessions([
                    { clockIn: '20:00', clockOut: '05:00' }
                ]);
                break;
            case 'night-ot':
                setSessions([
                    { clockIn: '20:00', clockOut: '05:00' },
                    { clockIn: '08:00', clockOut: '12:00' }
                ]);
                break;
            case 'day-standard':
                setSessions([
                    { clockIn: '08:00', clockOut: '17:00' }
                ]);
                break;
            case 'day-ot':
                setSessions([
                    { clockIn: '08:00', clockOut: '17:00' },
                    { clockIn: '18:00', clockOut: '21:00' }
                ]);
                break;
            case 'custom-night':
                setSessions([
                    { clockIn: effectiveWindow.start, clockOut: effectiveWindow.end },
                    { clockIn: '08:00', clockOut: '12:00' }
                ]);
                break;
        }
    };

    const handleUpdateSession = (index: number, field: 'clockIn' | 'clockOut', value: string) => {
        setSessions(prev => {
            const next = [...prev];
            next[index] = { ...next[index], [field]: value || null };
            return next;
        });
    };

    const handleAddSession = () => {
        setSessions(prev => [...prev, { clockIn: '08:00', clockOut: '12:00' }]);
    };

    const handleRemoveSession = (index: number) => {
        setSessions(prev => prev.filter((_, i) => i !== index));
    };

    const [isApplying, setIsApplying] = React.useState(false);

    // Apply simulation to live Firestore attendance
    const handleApplyToFirestore = async () => {
        if (!selectedEmployee || !testDate) return;
        setIsApplying(true);

        try {
            const empShift = selectedEmployee.shift || (effectiveWindow.isNight ? 'Night Shift' : 'Day Shift');
            const shiftKey = effectiveWindow.isNight ? 'nightShift' : 'dayShift';

            const firstClockIn = sessions[0]?.clockIn || '';
            const lastClockOut = [...sessions].reverse().find(s => s.clockOut)?.clockOut || '';

            const recordData: any = {
                clockIn: firstClockIn,
                clockOut: lastClockOut || deleteField(),
                status: sessions.length ? 'Present' : 'Absent',
                sessions: sessions.map(s => ({ clockIn: s.clockIn, clockOut: s.clockOut || null })),
                workedMinutes: simulatedMetrics.netWorkMinutes,
                overtimeMinutes: simulatedMetrics.overtimeMinutes,
                isComplete: simulatedMetrics.isComplete,
            };

            // Legacy slots compatibility
            recordData[shiftKey] = {
                clockIn: firstClockIn,
                clockOut: lastClockOut || undefined
            };

            await setDocument('dailyAttendance', testDate, {
                [selectedEmployee.id]: recordData
            });

            toast({
                title: "✅ Test Attendance Applied",
                description: `Simulated attendance recorded for ${selectedEmployee.name} on ${testDate} with ${sessions.length} session(s).`
            });

            onTestApplied?.();
            onOpenChange(false);
        } catch (err) {
            console.error(err);
            toast({
                variant: "destructive",
                title: "Simulation Failed",
                description: "Could not write test attendance to Firestore."
            });
        } finally {
            setIsApplying(false);
        }
    };

    // Remove / Clear simulation from Firestore
    const handleClearFromFirestore = async () => {
        if (!selectedEmployee || !testDate) return;
        setIsApplying(true);

        try {
            await setDocument('dailyAttendance', testDate, {
                [selectedEmployee.id]: deleteField()
            });

            toast({
                title: "🗑 Test Record Cleared",
                description: `Removed attendance record for ${selectedEmployee.name} on ${testDate}.`
            });

            onTestApplied?.();
        } catch (err) {
            console.error(err);
            toast({
                variant: "destructive",
                title: "Clear Failed",
                description: "Could not remove test record."
            });
        } finally {
            setIsApplying(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-base">
                        <Zap className="h-5 w-5 text-amber-500" />
                        Shift & Overtime Testing Lab
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                        Simulate and verify Day & Night Shift workflows, cross-midnight clock-outs (20:00 → 05:00), and morning overtime sessions (08:00 → 12:00).
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 pt-2">
                    {/* Employee & Date Config */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl border bg-muted/30">
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">Test Employee</Label>
                            <Select value={selectedEmpId} onValueChange={setSelectedEmpId}>
                                <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Select employee" />
                                </SelectTrigger>
                                <SelectContent className="max-h-56">
                                    {employees.map(e => (
                                        <SelectItem key={e.id} value={e.id} className="text-xs">
                                            {e.name} ({e.shift || 'Default Shift'})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">Attendance Shift Date</Label>
                            <Input
                                type="date"
                                value={testDate}
                                onChange={(e) => setTestDate(e.target.value)}
                                className="h-9 text-xs"
                            />
                        </div>

                        {selectedEmployee && (
                            <div className="col-span-1 sm:col-span-2 flex flex-wrap items-center gap-2 pt-1 border-t text-[11px] text-muted-foreground">
                                <span>Assigned: <strong>{selectedEmployee.shift || 'None'}</strong></span>
                                <span>•</span>
                                <span>Scheduled Window: <strong className="text-foreground">{shiftWindowLabel(effectiveWindow)}</strong></span>
                                {effectiveWindow.isNight && (
                                    <Badge variant="outline" className="h-4 gap-1 text-[9px] bg-primary/10 text-primary border-primary/20">
                                        <Moon className="h-2.5 w-2.5" /> Cross-Midnight Night Shift
                                    </Badge>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Quick Preset Scenarios */}
                    <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                            Quick Test Scenarios
                        </Label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => applyPreset('night-standard')}
                                className="h-auto py-2 flex flex-col items-start gap-1 text-left text-xs bg-card hover:bg-muted"
                            >
                                <div className="flex items-center gap-1 font-semibold text-primary">
                                    <Moon className="h-3.5 w-3.5" /> Standard Night
                                </div>
                                <span className="text-[10px] text-muted-foreground">20:00 In → 05:00 Out</span>
                            </Button>

                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => applyPreset('night-ot')}
                                className="h-auto py-2 flex flex-col items-start gap-1 text-left text-xs bg-amber-50/50 hover:bg-amber-100/50 dark:bg-amber-950/20 border-amber-200"
                            >
                                <div className="flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                                    <Zap className="h-3.5 w-3.5" /> Night + Overtime
                                </div>
                                <span className="text-[10px] text-muted-foreground">20:00-05:00 + 08:00-12:00</span>
                            </Button>

                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => applyPreset('day-standard')}
                                className="h-auto py-2 flex flex-col items-start gap-1 text-left text-xs bg-card hover:bg-muted"
                            >
                                <div className="flex items-center gap-1 font-semibold text-amber-600">
                                    <Sun className="h-3.5 w-3.5" /> Standard Day
                                </div>
                                <span className="text-[10px] text-muted-foreground">08:00 In → 17:00 Out</span>
                            </Button>

                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => applyPreset('day-ot')}
                                className="h-auto py-2 flex flex-col items-start gap-1 text-left text-xs bg-card hover:bg-muted"
                            >
                                <div className="flex items-center gap-1 font-semibold text-orange-600">
                                    <Plus className="h-3.5 w-3.5" /> Day + OT
                                </div>
                                <span className="text-[10px] text-muted-foreground">08:00-17:00 + 18:00-21:00</span>
                            </Button>
                        </div>
                    </div>

                    {/* Active Work Sessions */}
                    <div className="space-y-2 p-3 rounded-xl border bg-card">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 text-primary" />
                                Work Sessions ({sessions.length})
                            </span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={handleAddSession}
                                className="h-7 text-xs gap-1 text-primary hover:text-primary/90"
                            >
                                <Plus className="h-3 w-3" /> Add Overtime Session
                            </Button>
                        </div>

                        <div className="space-y-2">
                            {sessions.map((s, idx) => {
                                const gross = sessionMinutes(s);
                                const net = sessionNetMinutes(s);
                                const isNightSpan = (parseInt(s.clockIn?.split(':')[0] || '0') >= 18) &&
                                                    (parseInt((s.clockOut || '').split(':')[0] || '0') < 12);

                                return (
                                    <div key={idx} className="flex items-center gap-2 p-2 rounded-lg border bg-muted/20">
                                        <Badge variant="secondary" className="h-5 text-[10px] shrink-0">
                                            #{idx + 1} {idx === 0 ? 'Main Shift' : 'Overtime'}
                                        </Badge>

                                        <div className="flex items-center gap-1.5 flex-1">
                                            <div className="flex items-center gap-1">
                                                <span className="text-[10px] text-muted-foreground">In:</span>
                                                <Input
                                                    type="time"
                                                    value={s.clockIn}
                                                    onChange={(e) => handleUpdateSession(idx, 'clockIn', e.target.value)}
                                                    className="h-7 w-24 text-xs font-mono"
                                                />
                                            </div>

                                            <span className="text-muted-foreground">→</span>

                                            <div className="flex items-center gap-1">
                                                <span className="text-[10px] text-muted-foreground">Out:</span>
                                                <Input
                                                    type="time"
                                                    value={s.clockOut || ''}
                                                    onChange={(e) => handleUpdateSession(idx, 'clockOut', e.target.value)}
                                                    className="h-7 w-24 text-xs font-mono"
                                                />
                                            </div>

                                            {isNightSpan && (
                                                <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded">
                                                    Crosses Midnight 🌙
                                                </span>
                                            )}
                                        </div>

                                        <div className="text-right text-[11px] font-mono shrink-0 text-muted-foreground">
                                            {formatMinutes(net)} paid ({formatMinutes(gross)} gross)
                                        </div>

                                        {sessions.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => handleRemoveSession(idx)}
                                                className="h-7 w-7 text-destructive hover:bg-destructive/10"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Real-time Calculation Breakdown Output */}
                    <div className="p-3.5 rounded-xl border bg-gradient-to-br from-muted/50 to-muted/20 space-y-2.5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                Engine Calculation Preview
                            </span>
                            <Badge variant={simulatedMetrics.isComplete ? "default" : "outline"} className="h-5 text-[10px]">
                                {simulatedMetrics.isComplete ? 'Day Complete' : 'Incomplete'}
                            </Badge>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                            <div className="p-2 rounded-lg bg-card border">
                                <span className="text-[10px] text-muted-foreground block">First In / Last Out</span>
                                <span className="font-mono text-xs font-semibold text-foreground">
                                    {simulatedMetrics.clockIn || '—'} → {simulatedMetrics.clockOut || '—'}
                                </span>
                            </div>
                            <div className="p-2 rounded-lg bg-card border">
                                <span className="text-[10px] text-muted-foreground block">Paid Work Time</span>
                                <span className="font-mono text-xs font-semibold text-emerald-600">
                                    {simulatedMetrics.totalWork}
                                </span>
                            </div>
                            <div className="p-2 rounded-lg bg-card border">
                                <span className="text-[10px] text-muted-foreground block">Unpaid Break</span>
                                <span className="font-mono text-xs font-semibold text-muted-foreground">
                                    {simulatedMetrics.break}
                                </span>
                            </div>
                            <div className="p-2 rounded-lg bg-card border border-amber-300/60 bg-amber-50/50 dark:bg-amber-950/20">
                                <span className="text-[10px] text-amber-700 dark:text-amber-400 block font-semibold">Overtime (OT)</span>
                                <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                                    {simulatedMetrics.overtimeMinutes > 0 ? `+${simulatedMetrics.overtime} OT` : '0h'}
                                </span>
                            </div>
                        </div>

                        {/* Scenario Analysis Note */}
                        <div className="p-2 rounded-lg bg-background border text-[11px] text-muted-foreground flex items-start gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                            <div>
                                <strong className="text-foreground">Analysis: </strong>
                                {sessions.length === 1 && sessions[0].clockIn === '20:00' && sessions[0].clockOut === '05:00' && (
                                    <span>Standard 9h Night Shift rendered across midnight (20:00 to 05:00 next day). Minus 1h unpaid break = exactly <strong>8h regular work hours</strong> (100% required day fulfilled).</span>
                                )}
                                {sessions.length > 1 && sessions.some(s => s.clockIn === '20:00' && s.clockOut === '05:00') && (
                                    <span>Night shift fulfills the standard 8h day requirement. Subsequent session (e.g. 08:00 to 12:00 = 4 hours) is <strong>100% credited as Overtime ({simulatedMetrics.overtime})</strong>.</span>
                                )}
                                {(!sessions.length || !(sessions[0].clockIn === '20:00')) && (
                                    <span>Sessions are automatically sorted along the shift window and aggregated into net work minutes and overtime.</span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                <DialogFooter className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleClearFromFirestore}
                        disabled={isApplying}
                        className="text-xs text-destructive hover:bg-destructive/10 w-full sm:w-auto"
                    >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Clear Record for Date
                    </Button>

                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenChange(false)}
                            className="text-xs"
                        >
                            Close
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleApplyToFirestore}
                            disabled={isApplying}
                            className="text-xs gap-1.5 bg-primary text-primary-foreground"
                        >
                            <Play className="h-3.5 w-3.5" />
                            Apply to Live Attendance
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
