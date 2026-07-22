'use client';

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Users, Search, LogIn, LogOut, Clock, Calendar as CalendarIcon, Maximize2, Minimize2, TrendingUp, Wifi } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import * as React from 'react';
import { motion } from "framer-motion";
interface EmployeeAttendance {
    id: string;
    employeeId: string;
    empNo?: string;
    name: string;
    designation: string;
    department: string;
    shift: string;
    profilePicture?: string;
    timeIn: string | null;
    timeOut: string | null;
    isLate: boolean;
}

interface LiveAttendanceFeedProps {
    employeeData: EmployeeAttendance[];
    selectedDate: Date;
    setSelectedDate: (date: Date) => void;
    stats: {
        totalScans: number;
        presentCount: number;
        lateCount: number;
        totalEmployees: number;
    };
    isFullScreen?: boolean;
    onToggleFullScreen?: () => void;
}

interface RowCustomData {
    items: EmployeeAttendance[];
    isFullScreen: boolean;
}

// ─── Row Component ─────────────────────────────────────────────────────────────
const Row = ({ index, style, data }: any): React.ReactElement | null => {
    const { items, isFullScreen } = data;
    const item = items[index];
    if (!item) return null;

    const isPresent   = !!item.timeIn;
    const isLoggedOut = !!item.timeOut;
    const latestAction = isLoggedOut ? 'out' : isPresent ? 'in' : 'absent';
    const latestTime   = isLoggedOut ? item.timeOut : isPresent ? item.timeIn : null;

    const initials = item.name
        ? item.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
        : '??';

    // ── Action-specific styles ──
    const isOut    = latestAction === 'out';
    const isIn     = latestAction === 'in';
    const isAbsent = latestAction === 'absent';

    return (
        <div style={style} className={cn("px-2 py-1", isFullScreen && "px-3 py-1.5")}>
            <motion.div
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2 }}
                className={cn(
                    "group relative flex items-stretch overflow-hidden rounded-xl border transition-all duration-300",
                    // Light mode
                    !isFullScreen && isIn     && "bg-gradient-to-r from-emerald-50 to-white border-emerald-200 hover:shadow-md hover:border-emerald-300",
                    !isFullScreen && isOut    && "bg-gradient-to-r from-amber-50 to-white border-amber-200 hover:shadow-md hover:border-amber-300",
                    !isFullScreen && isAbsent && "bg-white border-slate-100 opacity-60 hover:opacity-90",
                    // Dark mode — much higher contrast backgrounds
                    isFullScreen  && isIn     && "bg-emerald-950/60 border-emerald-400/30 hover:border-emerald-400/60 hover:bg-emerald-950/80",
                    isFullScreen  && isOut    && "bg-amber-950/60 border-amber-400/30 hover:border-amber-400/60 hover:bg-amber-950/80",
                    isFullScreen  && isAbsent && "bg-white/5 border-white/10 opacity-60",
                )}
            >
                {/* ── Left accent bar ── */}
                <div className={cn(
                    "w-1.5 shrink-0 rounded-l-xl",
                    isIn     && "bg-emerald-500",
                    isOut    && "bg-amber-500",
                    isAbsent && (isFullScreen ? "bg-white/20" : "bg-slate-200"),
                )} />

                {/* ── Status Badge Column ── */}
                <div className={cn(
                    "flex flex-col items-center justify-center gap-1 px-3 py-2 shrink-0 min-w-[76px]",
                    isFullScreen ? "border-r border-white/10" : "border-r border-slate-100",
                )}>
                    {/* Icon badge */}
                    <div className={cn(
                        "flex items-center justify-center rounded-xl p-2.5",
                        // Light mode
                        !isFullScreen && isIn     && "bg-emerald-500 shadow-lg shadow-emerald-200",
                        !isFullScreen && isOut    && "bg-amber-500 shadow-lg shadow-amber-200",
                        !isFullScreen && isAbsent && "bg-slate-200",
                        // Dark mode — vivid, not transparent
                        isFullScreen  && isIn     && "bg-emerald-500 shadow-lg shadow-emerald-500/30",
                        isFullScreen  && isOut    && "bg-amber-500 shadow-lg shadow-amber-500/30",
                        isFullScreen  && isAbsent && "bg-white/15",
                    )}>
                        {isIn     && <LogIn  className="h-4 w-4 text-white" />}
                        {isOut    && <LogOut className="h-4 w-4 text-white" />}
                        {isAbsent && <Users  className={cn("h-4 w-4", isFullScreen ? "text-white/60" : "text-slate-400")} />}
                    </div>

                    {/* Label */}
                    <span className={cn(
                        "text-[10px] font-black uppercase tracking-widest leading-none text-center",
                        !isFullScreen && isIn     && "text-emerald-700",
                        !isFullScreen && isOut    && "text-amber-700",
                        !isFullScreen && isAbsent && "text-slate-400",
                        isFullScreen  && isIn     && "text-emerald-300",
                        isFullScreen  && isOut    && "text-amber-300",
                        isFullScreen  && isAbsent && "text-white/40",
                    )}>
                        {isIn ? 'LOG IN' : isOut ? 'LOG OUT' : 'ABSENT'}
                    </span>

                    {/* Latest timestamp — prominent */}
                    {latestTime && (
                        <span className={cn(
                            "text-[10px] font-mono font-black leading-none tracking-tight",
                            !isFullScreen && isIn  && "text-emerald-800",
                            !isFullScreen && isOut && "text-amber-800",
                            isFullScreen  && isIn  && "text-emerald-200",
                            isFullScreen  && isOut && "text-amber-200",
                        )}>
                            {latestTime}
                        </span>
                    )}
                </div>

                {/* ── Main info Area (2 Columns) ── */}
                <div className="flex-1 min-w-0 flex items-center py-2 pr-5 gap-6">
                    {/* Column 1: Identity (Avatar + Name + Meta) */}
                    <div className="flex-1 min-w-0 flex items-center gap-3">
                        <div className="relative shrink-0">
                            <Avatar className={cn(
                                "border-2 shadow-sm transition-transform duration-300 group-hover:scale-105",
                                isFullScreen
                                    ? (isIn ? "h-11 w-11 border-emerald-400/50" : isOut ? "h-11 w-11 border-amber-400/50" : "h-11 w-11 border-white/20")
                                    : "h-11 w-11 border-white",
                            )}>
                                <AvatarImage src={item.profilePicture} alt={item.name} className="object-cover" />
                                <AvatarFallback className={cn(
                                    "text-[12px] font-black",
                                    isFullScreen
                                        ? (isIn ? "bg-emerald-800 text-emerald-100" : isOut ? "bg-amber-800 text-amber-100" : "bg-white/10 text-white/50")
                                        : "bg-slate-100 text-slate-600"
                                )}>
                                    {initials}
                                </AvatarFallback>
                            </Avatar>

                            {/* Online pulse for active log-ins */}
                            {isPresent && !isLoggedOut && (
                                <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                    <span className={cn(
                                        "relative inline-flex rounded-full h-3.5 w-3.5 border-2",
                                        isFullScreen ? "bg-emerald-400 border-gray-900" : "bg-emerald-500 border-white"
                                    )} />
                                </span>
                            )}
                        </div>

                        <div className="flex flex-col min-w-0 gap-1">
                            {/* Name + Late badge */}
                            <div className="flex items-center gap-2">
                                <span className={cn(
                                    "font-black truncate leading-tight",
                                    isFullScreen ? (
                                        isAbsent ? "text-white/40 text-[16px]" : "text-white text-[16px]"
                                    ) : (
                                        isAbsent ? "text-slate-400 text-[16px]" : "text-slate-900 text-[16px]"
                                    ),
                                )}>
                                    {item.name}
                                </span>
                                {item.isLate && item.timeIn && (
                                    <span className={cn(
                                        "shrink-0 text-[10px] font-black px-1.5 py-0.5 rounded-full border uppercase tracking-widest leading-none",
                                        isFullScreen
                                            ? "text-red-300 bg-red-500/25 border-red-400/40"
                                            : "text-red-600 bg-red-50 border-red-200"
                                    )}>
                                        LATE
                                    </span>
                                )}
                            </div>

                            {/* Meta Info: Emp No | Designation | Shift */}
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className={cn(
                                    "text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-500",
                                    isFullScreen && "bg-white/10 border-white/10 text-white/50"
                                )}>
                                    Emp. No. {item.empNo || item.employeeId.replace(/[^0-9]/g, '')}
                                </span>
                                <span className={cn(
                                    "text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border",
                                    isFullScreen
                                        ? "bg-white/5 border-white/10 text-white/40"
                                        : "bg-slate-50 border-slate-100 text-slate-400"
                                )}>
                                    {item.designation}
                                </span>
                                <span className={cn(
                                    "text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border",
                                    isFullScreen
                                        ? "bg-blue-500/10 border-blue-400/20 text-blue-300/60"
                                        : "bg-indigo-50/50 border-indigo-100/50 text-indigo-400"
                                )}>
                                    {item.shift}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Column 2: Time tracking details in one line */}
                    <div className="flex items-center gap-3 shrink-0">
                        <div className="flex flex-col items-end gap-1">
                            <span className={cn(
                                "text-[9px] font-black uppercase tracking-widest leading-none",
                                isFullScreen ? "text-white/30" : "text-slate-400"
                            )}>Time Check</span>
                            <div className="flex items-center gap-2">
                                {/* Time In chip */}
                                <div className={cn(
                                    "flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-mono font-black shadow-sm",
                                    item.timeIn
                                        ? (isFullScreen
                                            ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                                            : "bg-emerald-50 border-emerald-200 text-emerald-700")
                                        : (isFullScreen
                                            ? "bg-white/5 border-white/10 text-white/10"
                                            : "bg-slate-50 border-slate-100 text-slate-300")
                                )}>
                                    <LogIn className={cn("h-3.5 w-3.5", item.timeIn ? "text-emerald-500" : "text-current")} />
                                    <span>{item.timeIn || '--:--'}</span>
                                </div>

                                {/* Time Out chip */}
                                <div className={cn(
                                    "flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-mono font-black shadow-sm",
                                    item.timeOut
                                        ? (isFullScreen
                                            ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                                            : "bg-amber-50 border-amber-200 text-amber-700")
                                        : (isFullScreen
                                            ? "bg-white/5 border-white/10 text-white/10"
                                            : "bg-slate-50 border-slate-100 text-slate-300")
                                )}>
                                    <LogOut className={cn("h-3.5 w-3.5", item.timeOut ? "text-amber-500" : "text-current")} />
                                    <span>{item.timeOut || '--:--'}</span>
                                </div>

                                {/* Total Work Hours duration badge */}
                                {(() => {
                                    if (!item.timeIn || !item.timeOut) return null;
                                    try {
                                        const [inH, inM] = item.timeIn.split(':').map(Number);
                                        const [outH, outM] = item.timeOut.split(':').map(Number);
                                        let diffMins = (outH * 60 + outM) - (inH * 60 + inM);
                                        if (diffMins < 0) diffMins += 1440; // Handle cross-midnight
                                        const hours = Math.floor(diffMins / 60);
                                        const mins = diffMins % 60;
                                        return (
                                            <div className={cn(
                                                "flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-black shadow-sm",
                                                isFullScreen
                                                    ? "bg-blue-500/20 border-blue-400/40 text-blue-200"
                                                    : "bg-blue-50 border-blue-200 text-blue-700"
                                            )}>
                                                <Clock className="h-3.5 w-3.5 text-blue-500" />
                                                <span>{hours}h {mins}m</span>
                                            </div>
                                        );
                                    } catch {
                                        return null;
                                    }
                                })()}
                            </div>
                        </div>
                    </div>
                </div>
            </motion.div>
        </div>
    );
};
Row.displayName = "Row";

// ─── Live Pulse Badge ──────────────────────────────────────────────────────────
const LiveBadge = ({ isFullScreen }: { isFullScreen: boolean }) => (
    <div className={cn(
        "flex items-center gap-1.5 px-3 py-1 rounded-full border shadow-sm transition-all duration-500",
        isFullScreen
            ? "bg-emerald-500/20 border-emerald-400/40 shadow-emerald-500/10"
            : "bg-emerald-50 border-emerald-200 shadow-emerald-100"
    )}>
        <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
        <span className={cn(
            "text-[10px] font-black uppercase tracking-[0.2em] leading-none",
            isFullScreen ? "text-emerald-300" : "text-emerald-700"
        )}>LIVE</span>
        <Wifi className={cn("h-3 w-3 animate-pulse", isFullScreen ? "text-emerald-400" : "text-emerald-600")} />
    </div>
);

// ─── Main Component ────────────────────────────────────────────────────────────
export function LiveAttendanceFeed({ employeeData, selectedDate, setSelectedDate, stats, isFullScreen = false, onToggleFullScreen }: LiveAttendanceFeedProps) {
    const [searchQuery, setSearchQuery] = React.useState("");

    const filteredList = React.useMemo(() => {
        const parseToSeconds = (timeStr: string | null): number => {
            if (!timeStr) return 0;
            // Support HH:mm:ss, HH:mm, and optional AM/PM
            const match = timeStr.match(/(\d+):(\d+)(?::(\d+))?\s*(AM|PM)?/i);
            if (!match) return 0;
            let hours = parseInt(match[1], 10);
            const minutes = parseInt(match[2], 10);
            const seconds = match[3] ? parseInt(match[3], 10) : 0;
            const ampm = match[4]?.toUpperCase();
            if (ampm === 'PM' && hours < 12) hours += 12;
            if (ampm === 'AM' && hours === 12) hours = 0;
            return hours * 3600 + minutes * 60 + seconds;
        };

        return (employeeData || [])
            .map((emp, idx) => ({ ...emp, _idx: idx }))
            // Strictly only show employees who have checked in or out
            .filter(emp => !!(emp.timeIn || emp.timeOut))
            // Apply search filter
            .filter(emp =>
                !searchQuery ||
                emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                emp.employeeId.toLowerCase().includes(searchQuery.toLowerCase())
            )
            // Sort by latest action time (descending - latest first)
            .sort((a, b) => {
                const aLatest = Math.max(parseToSeconds(a.timeIn), parseToSeconds(a.timeOut));
                const bLatest = Math.max(parseToSeconds(b.timeIn), parseToSeconds(b.timeOut));
                if (bLatest !== aLatest) return bLatest - aLatest;
                // If same time, use original index (newer additions first if indexes match insertion)
                return b._idx - a._idx;
            });
    }, [employeeData, searchQuery]);

    const statCards = [
        { label: 'Present',  val: stats.presentCount,                         color: 'emerald', Icon: LogIn      },
        { label: 'Late',     val: stats.lateCount,                            color: 'red',     Icon: Clock      },
        { label: 'Absent',   val: stats.totalEmployees - stats.presentCount,  color: 'slate',   Icon: Users      },
        { label: 'Total',    val: stats.totalEmployees,                       color: 'blue',    Icon: TrendingUp },
    ];

    return (
        <Card className={cn(
            "flex flex-col h-full border-none shadow-none overflow-hidden transition-colors duration-500",
            isFullScreen ? "bg-transparent" : "bg-white/80 backdrop-blur-xl"
        )}>
            {/* ── Header ── */}
            <CardHeader className={cn(
                "shrink-0 p-5 space-y-4 transition-colors duration-500",
                isFullScreen ? "bg-transparent border-b border-white/10" : "bg-white border-b border-slate-100"
            )}>
                {/* Title row */}
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className={cn(
                            "p-2.5 rounded-2xl shadow-lg transition-colors",
                            isFullScreen ? "bg-primary text-white shadow-primary/30" : "bg-slate-900 text-white shadow-slate-200"
                        )}>
                            <Users className="h-5 w-5" />
                        </div>
                        <div>
                            <CardTitle className={cn(
                                "text-lg font-black tracking-tight",
                                isFullScreen ? "text-white" : "text-slate-900"
                            )}>
                                Attendance Roster
                            </CardTitle>
                            <div className="flex items-center gap-2 mt-0.5">
                                <p className={cn(
                                    "text-[10px] font-bold uppercase tracking-[0.18em]",
                                    isFullScreen ? "text-white/50" : "text-slate-400"
                                )}>
                                    {filteredList.length} checked in
                                </p>
                                <LiveBadge isFullScreen={isFullScreen} />
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    className={cn(
                                        "h-10 px-4 rounded-xl transition-all duration-300 font-bold text-sm gap-2",
                                        isFullScreen
                                            ? "border-white/15 bg-white/8 text-white hover:bg-white/15"
                                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                    )}
                                >
                                    <CalendarIcon className="h-4 w-4 text-primary" />
                                    {format(selectedDate, "MMM dd, yyyy")}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0 border-slate-200 shadow-2xl rounded-3xl" align="end">
                                <Calendar
                                    mode="single"
                                    selected={selectedDate}
                                    onSelect={(date) => date && setSelectedDate(date)}
                                    initialFocus
                                    className="rounded-3xl"
                                />
                            </PopoverContent>
                        </Popover>

                        {onToggleFullScreen && (
                            <Button
                                variant="outline"
                                size="icon"
                                onClick={onToggleFullScreen}
                                className={cn(
                                    "h-10 w-10 rounded-xl transition-all duration-300",
                                    isFullScreen
                                        ? "border-white/15 bg-white/8 text-white hover:bg-white/15"
                                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                )}
                            >
                                {isFullScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                            </Button>
                        )}
                    </div>
                </div>

                {/* ── Stat cards ── */}
                <div className="grid grid-cols-4 gap-2">
                    {statCards.map((s) => (
                        <div key={s.label} className={cn(
                            "p-3 rounded-xl border flex flex-col gap-0.5 transition-all duration-300",
                            isFullScreen ? cn(
                                "border hover:shadow-lg",
                                s.color === 'emerald' && "bg-emerald-500/15 border-emerald-400/30 hover:bg-emerald-500/25",
                                s.color === 'red'     && "bg-red-500/15 border-red-400/30 hover:bg-red-500/25",
                                s.color === 'slate'   && "bg-white/8 border-white/15 hover:bg-white/15",
                                s.color === 'blue'    && "bg-blue-500/15 border-blue-400/30 hover:bg-blue-500/25",
                            ) : cn(
                                "hover:shadow-md",
                                s.color === 'slate'   && "bg-slate-50 border-slate-100 hover:border-slate-200",
                                s.color === 'emerald' && "bg-emerald-50 border-emerald-100 hover:border-emerald-200",
                                s.color === 'red'     && "bg-red-50 border-red-100 hover:border-red-200",
                                s.color === 'blue'    && "bg-blue-50 border-blue-100 hover:border-blue-200",
                            )
                        )}>
                            <div className="flex items-center justify-between">
                                <span className={cn(
                                    "text-[10px] font-black uppercase tracking-widest",
                                    isFullScreen ? (
                                        s.color === 'emerald' ? "text-emerald-300" :
                                        s.color === 'red'     ? "text-red-300" :
                                        s.color === 'blue'    ? "text-blue-300" : "text-white/60"
                                    ) : "text-slate-500"
                                )}>
                                    {s.label}
                                </span>
                                <s.Icon className={cn(
                                    "h-3 w-3",
                                    isFullScreen ? (
                                        s.color === 'emerald' ? "text-emerald-400" :
                                        s.color === 'red'     ? "text-red-400" :
                                        s.color === 'blue'    ? "text-blue-400" : "text-white/40"
                                    ) : (
                                        s.color === 'emerald' ? "text-emerald-500" :
                                        s.color === 'red'     ? "text-red-500" :
                                        s.color === 'blue'    ? "text-blue-500" : "text-slate-400"
                                    )
                                )} />
                            </div>
                            <span className={cn(
                                "text-xl font-black leading-none",
                                isFullScreen ? (
                                    s.color === 'emerald' ? "text-emerald-100" :
                                    s.color === 'red'     ? "text-red-100" :
                                    s.color === 'blue'    ? "text-blue-100" : "text-white"
                                ) : "text-slate-900"
                            )}>
                                {s.val}
                            </span>
                        </div>
                    ))}
                </div>

                {/* ── Search ── */}
                <div className="relative group">
                    <Search className={cn(
                        "absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors z-10",
                        isFullScreen ? "text-slate-400 group-focus-within:text-white" : "text-slate-400 group-focus-within:text-slate-700"
                    )} />
                    <Input
                        placeholder="Search checked-in employees..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className={cn(
                            "pl-10 h-11 rounded-xl transition-all duration-300 text-sm font-semibold relative z-0",
                            isFullScreen
                                ? "bg-slate-950/60 border-slate-800 text-white placeholder:text-slate-400 focus:bg-slate-950/80 focus:border-slate-600 focus:ring-1 focus:ring-slate-600 shadow-inner"
                                : "bg-slate-50 border-slate-100 focus:bg-white focus:ring-4 focus:ring-slate-100"
                        )}
                    />
                </div>
            </CardHeader>

            {/* ── List ── */}
            <CardContent className={cn(
                "flex-1 p-0 min-h-0 overflow-hidden",
                isFullScreen ? "bg-transparent" : "bg-slate-50/30"
            )}>
                {filteredList.length === 0 ? (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="h-full flex flex-col items-center justify-center p-8 text-center"
                    >
                        <div className={cn(
                            "p-6 rounded-3xl mb-6 shadow-sm border",
                            isFullScreen
                                ? "bg-white/5 border-white/10 backdrop-blur-md"
                                : "bg-white border-slate-100"
                        )}>
                            {searchQuery
                                ? <Search className={cn("h-10 w-10 animate-pulse", isFullScreen ? "text-white/40" : "text-slate-300")} />
                                : <Clock className={cn("h-10 w-10 animate-pulse", isFullScreen ? "text-emerald-400/40" : "text-emerald-500/50")} />
                            }
                        </div>
                        <h3 className={cn(
                            "text-lg font-black tracking-tight",
                            isFullScreen ? "text-white" : "text-slate-900"
                        )}>
                            {searchQuery ? 'No Results Found' : 'Waiting for Check-ins'}
                        </h3>
                        <p className={cn(
                            "text-sm max-w-[280px] mt-2 font-medium leading-relaxed",
                            isFullScreen ? "text-white/50" : "text-slate-500"
                        )}>
                            {searchQuery
                                ? 'No employees match your search criteria. Try a different name or ID.'
                                : 'The live feed will update automatically as employees scan their QR codes.'}
                        </p>
                    </motion.div>
                ) : (
                    <div className="h-full overflow-y-auto scrollbar-hide">
                        {filteredList.map((item, index) => (
                            <Row
                                key={item.id || index}
                                index={index}
                                style={{}}
                                data={{ items: filteredList, isFullScreen }}
                            />
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
