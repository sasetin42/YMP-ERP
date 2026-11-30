'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { format } from 'date-fns';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Calendar } from '@/components/ui/calendar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  Calendar as CalendarIcon,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  LogIn,
  QrCode,
  LogOut,
  Maximize2,
  Minimize2,
  TrendingUp,
  Users,
  Wifi,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { formatMinutes } from '@/lib/attendance-logic';

interface EmployeeAttendance {
  id: string;
  employeeId: string;
  empNo?: string;
  name: string;
  designation: string;
  department: string;
  shift: string;
  /** Scheduled window for this employee, e.g. "20:00–05:00". */
  shiftWindow?: string;
  /** Set only when this row is being read on a carried-over shift day. */
  shiftDay?: string;
  /** True when the clock-out happened after midnight. */
  crossedMidnight?: boolean;
  /** True while a session is still open — the row is not clocked out. */
  isOpen?: boolean;
  /** Clock-in of the open session, if any. */
  openSince?: string | null;
  /** ISO shift-day key this row was read from. */
  shiftDayKey?: string;
  /** True when the row's shift day is not the calendar day being browsed. */
  carriedOver?: boolean;
  profilePicture?: string;
  timeIn: string | null;
  timeOut: string | null;
  isLate: boolean;
  /** Net rendered minutes today (all sessions, break removed). */
  workedMinutes?: number;
  /** Minutes beyond the required 8 hours. */
  overtimeMinutes?: number;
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
  /**
   * Terminal-wide settings are passed by the QR attendance page. This panel
   * deliberately renders none of them: the terminal header owns those controls
   * and the roster stays a clean, read-only live list.
   */
  settings?: Record<string, any>;
  updateSetting?: (key: string, value: any) => void;
  kioskIdleSeconds?: number;
  updateKioskIdleSeconds?: (seconds: number) => void;
  kioskSummarySeconds?: number;
  updateKioskSummarySeconds?: (seconds: number) => void;
  kioskSplit?: number;
  updateKioskSplit?: (percent: number) => void;
  testVoice?: () => void;
  /** Scope the roster and the KPI strip to one shift. */
  shiftFilter?: 'all' | 'day' | 'night';
  onShiftFilterChange?: (value: 'all' | 'day' | 'night') => void;
}

const parseToSeconds = (timeStr: string | null): number => {
  if (!timeStr) return 0;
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

/** Latest punch of a row, counting a cross-midnight clock-out as the next day. */
const latestPunchSeconds = (
  item: Pick<EmployeeAttendance, 'timeIn' | 'timeOut' | 'crossedMidnight'>,
): number =>
  Math.max(
    parseToSeconds(item.timeIn),
    parseToSeconds(item.timeOut) + (item.crossedMidnight ? 86_400 : 0),
  );

const workedDuration = (timeIn: string | null, timeOut: string | null) => {
  if (!timeIn || !timeOut) return null;
  let diffSec = parseToSeconds(timeOut) - parseToSeconds(timeIn);
  if (diffSec === 0) return '0m';
  if (diffSec < 0) diffSec += 86400; // cross-midnight shift
  const totalMinutes = Math.floor(diffSec / 60);
  if (totalMinutes <= 0) return `${diffSec}s`;
  return formatMinutes(totalMinutes);
};

// ─── Time chip ────────────────────────────────────────────────────────────────
function TimeChip({
  icon: Icon,
  value,
  tone,
  isFullScreen,
  label,
}: {
  icon: React.ElementType;
  value: string | null;
  tone: 'in' | 'out' | 'total';
  isFullScreen: boolean;
  label?: string;
}) {
  const active = !!value;
  return (
    <div
      title={label}
      className={cn(
        'flex items-center gap-1.5 rounded-lg border font-mono tabular-nums',
        isFullScreen ? 'px-2.5 py-1.5 text-[12px] font-bold' : 'px-1.5 py-1 text-[10px] font-semibold',
        active && tone === 'in' && 'border-success/30 bg-success/10 text-success',
        active && tone === 'out' && 'border-warning/30 bg-warning/10 text-warning',
        active && tone === 'total' && 'border-border/70 bg-muted text-muted-foreground',
        !active && 'border-border/60 bg-muted/30 text-muted-foreground/40',
      )}
    >
      <Icon className={cn('shrink-0', isFullScreen ? 'h-3.5 w-3.5' : 'h-3 w-3')} />
      <span className="truncate">{value || '--:--'}</span>
    </div>
  );
}

// ─── Row ──────────────────────────────────────────────────────────────────────
const Row = ({ item, isFullScreen }: { item: EmployeeAttendance; isFullScreen: boolean }) => {
  const isPresent = !!item.timeIn;
  const isOpen = item.isOpen ?? (isPresent && !item.timeOut);
  const isLoggedOut = !isOpen && !!item.timeOut;
  const latestAction: 'in' | 'out' | 'absent' = isOpen ? 'in' : isLoggedOut ? 'out' : 'absent';
  const worked =
    typeof item.workedMinutes === 'number' && item.workedMinutes > 0
      ? formatMinutes(item.workedMinutes)
      : workedDuration(item.timeIn, item.timeOut);

  const initials = item.name
    ? item.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
    : '??';

  const isIn = latestAction === 'in';
  const isOut = latestAction === 'out';
  const isAbsent = latestAction === 'absent';

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={cn(
        'group relative flex items-stretch overflow-hidden border transition-colors',
        isFullScreen ? 'rounded-2xl' : 'rounded-lg',
        'border-border/70 bg-card/80 hover:border-border hover:shadow-sm dark:bg-white/[0.04] dark:hover:bg-white/[0.06]',
        isIn && 'border-success/25 bg-success/[0.05] dark:border-success/25 dark:bg-success/[0.08]',
        isOut && 'border-warning/25 bg-warning/[0.05] dark:border-warning/25 dark:bg-warning/[0.08]',
        isAbsent && 'opacity-60',
      )}
    >
      {/* Accent bar */}
      <div
        className={cn(
          'shrink-0',
          isFullScreen ? 'w-1.5' : 'w-1',
          isIn && 'bg-success',
          isOut && 'bg-warning',
          isAbsent && (isFullScreen ? 'bg-white/20' : 'bg-border'),
        )}
      />

      {/* Status column */}
      <div
        className={cn(
          'flex shrink-0 items-center justify-center border-r',
          isFullScreen ? 'w-[64px] px-3 py-3' : 'w-[48px] px-2 py-1.5',
          isFullScreen ? 'border-border/70' : 'border-border/60',
        )}
      >
        <div
          className={cn(
            'flex items-center justify-center rounded-lg',
            isFullScreen ? 'h-9 w-9 rounded-xl' : 'h-6 w-6',
            isIn && 'bg-success text-success-foreground',
            isOut && 'bg-warning text-warning-foreground',
            isAbsent && 'bg-muted text-muted-foreground',
          )}
        >
          {isIn && <LogIn className={cn(isFullScreen ? 'h-4 w-4' : 'h-3 w-3')} />}
          {isOut && <LogOut className={cn(isFullScreen ? 'h-4 w-4' : 'h-3 w-3')} />}
          {isAbsent && <Users className={cn(isFullScreen ? 'h-4 w-4' : 'h-3 w-3')} />}
        </div>
      </div>

      {/* Identity */}
      <div
        className={cn(
          'flex min-w-0 flex-1 items-center',
          isFullScreen ? 'gap-3.5 px-4 py-3' : 'gap-2 px-2.5 py-1.5',
        )}
      >
        <div className="relative shrink-0">
          <Avatar
            className={cn(
              'border',
              isFullScreen ? 'h-11 w-11 border-border/70' : 'h-8 w-8 border-border',
              isIn && 'border-success/40',
              isOut && 'border-warning/40',
            )}
          >
            <AvatarImage src={item.profilePicture} alt={item.name} className="object-cover" />
            <AvatarFallback
              className={cn(
                'font-bold',
                isFullScreen ? 'text-[12px]' : 'text-[10px]',
                'bg-muted text-muted-foreground',
              )}
            >
              {initials}
            </AvatarFallback>
          </Avatar>

          {isPresent && !isLoggedOut && (
            <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
              <span
                className={cn(
                  'relative inline-flex h-3 w-3 rounded-full border-2 bg-success',
                  'border-card',
                )}
              />
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col justify-center py-0.5">
          <div className="flex min-w-0 items-center gap-1.5 leading-none">
            <span
              className={cn(
                'truncate font-semibold leading-none',
                isFullScreen ? 'text-[15px] text-foreground' : 'text-[12.5px] text-foreground',
                isAbsent && 'text-muted-foreground',
              )}
            >
              {item.name}
            </span>
            {item.isLate && item.timeIn && (
              <span
                className={cn(
                  'shrink-0 rounded-full border font-bold uppercase leading-none tracking-wider',
                  isFullScreen ? 'px-1.5 py-0.5 text-[9px]' : 'px-1 py-px text-[8px]',
                  'border-destructive/25 bg-destructive/10 text-destructive',
                )}
              >
                Late
              </span>
            )}
          </div>

          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
            {/* Employee No badge */}
            <span
              className={cn(
                'inline-flex items-center rounded-md font-mono font-bold tabular-nums tracking-wide border leading-none shadow-xs px-1.5 py-0.5 text-[7px]',
                'bg-slate-100 text-slate-800 border-slate-200/90 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-700',
              )}
            >
              {item.empNo || item.employeeId}
            </span>

            {/* Subtle Divider */}
            <span className="h-2.5 w-px bg-border/70 mx-0.5" />

            {/* Position / Designation badge */}
            <span
              className={cn(
                'inline-flex items-center rounded-md font-semibold tracking-tight border leading-none shadow-xs truncate px-1.5 py-0.5 text-[7px]',
                'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60',
              )}
            >
              {item.designation}
            </span>

            {/* Subtle Divider */}
            <span className="h-2.5 w-px bg-border/70 mx-0.5" />

            {/* Shift schedule badge */}
            <span
              className={cn(
                'inline-flex items-center rounded-md font-bold uppercase tracking-wider border leading-none shadow-xs truncate px-1.5 py-0.5 text-[7px]',
                'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
              )}
            >
              {item.shift}
            </span>

            {item.shiftWindow && (
              <span
                className={cn(
                  'inline-flex items-center rounded-md border border-border/70 bg-muted/60 font-mono tracking-tight text-muted-foreground leading-none shadow-xs truncate px-1.5 py-0.5',
                  isFullScreen ? 'text-[9px]' : 'text-[7px]',
                )}
              >
                {item.shiftWindow}
              </span>
            )}

            {item.shiftDay && item.carriedOver && (
              <span
                title={`Shift started ${item.shiftDay} and carried past midnight`}
                className={cn(
                  'inline-flex items-center rounded-md border border-indigo-200/80 bg-indigo-50 font-bold uppercase tracking-wider text-indigo-700 leading-none shadow-xs truncate px-1.5 py-0.5 dark:border-indigo-800/60 dark:bg-indigo-950/60 dark:text-indigo-300',
                  isFullScreen ? 'text-[9px]' : 'text-[7px]',
                )}
              >
                Shift day {item.shiftDay}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Times */}
      <div
        className={cn(
          'flex shrink-0 items-center',
          isFullScreen ? 'gap-2 pr-4' : 'gap-1 pr-2',
        )}
      >
        <TimeChip
          icon={LogIn}
          value={item.timeIn && /^\d{2}:\d{2}$/.test(item.timeIn) ? `${item.timeIn}:00` : item.timeIn}
          tone="in"
          isFullScreen={isFullScreen}
          label="Time in"
        />
        <TimeChip
          icon={LogOut}
          value={item.timeOut}
          tone="out"
          isFullScreen={isFullScreen}
          label={isOpen ? 'Time out — still in session' : 'Time out'}
        />
        {worked && (
          <TimeChip
            icon={Clock}
            value={worked}
            tone="total"
            isFullScreen={isFullScreen}
            label="Total hours"
          />
        )}
      </div>
    </motion.div>
  );
};

// ─── Live badge ───────────────────────────────────────────────────────────────
const LiveBadge = ({ isFullScreen }: { isFullScreen: boolean }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1.5 rounded-full border border-success/25 bg-success/10',
      isFullScreen ? 'gap-2 px-2.5 py-1' : 'px-2 py-0.5',
    )}
  >
    <span className="relative flex h-1.5 w-1.5">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-70" />
      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
    </span>
    <span
      className={cn(
        'font-bold uppercase leading-none tracking-[0.16em] text-success',
        isFullScreen ? 'text-[10px]' : 'text-[9px]',
      )}
    >
      Live
    </span>
    <Wifi className={cn('text-success', isFullScreen ? 'h-3 w-3' : 'hidden')} />
  </span>
);

// ─── Main component ───────────────────────────────────────────────────────────
export function LiveAttendanceFeed({
  employeeData,
  selectedDate,
  setSelectedDate,
  stats,
  isFullScreen = false,
  onToggleFullScreen,
  shiftFilter = 'all',
  onShiftFilterChange,
}: LiveAttendanceFeedProps) {
  const browsedDateKey = format(selectedDate, 'yyyy-MM-dd');
  const { toast } = useToast();

  const filteredList = React.useMemo(() => {
    return (employeeData || [])
      .map((emp, idx) => ({
        ...emp,
        _idx: idx,
        // The shift-day badge only means something when the row belongs to a
        // different calendar date than the one being browsed.
        carriedOver:
          !!emp.crossedMidnight ||
          (!!emp.shiftDayKey && emp.shiftDayKey !== browsedDateKey),
      }))
      // Only employees with a recorded scan belong on the live roster.
      .filter((emp) => !!(emp.timeIn || emp.timeOut))
      .sort((a, b) => {
        const aLatest = latestPunchSeconds(a);
        const bLatest = latestPunchSeconds(b);
        if (bLatest !== aLatest) return bLatest - aLatest;
        // Identical timestamps: keep the most recently added record on top.
        return b._idx - a._idx;
      });
  }, [employeeData, browsedDateKey]);

  // ── Export ──
  const exportRowCount = filteredList.length;
  const exportFileBase = `ymp-attendance-${format(selectedDate, 'yyyy-MM-dd')}`;
  const exportHeader = [
    'Employee',
    'Employee No',
    'Department',
    'Shift',
    'Shift Day',
    'Time In',
    'Time Out',
    'Hours',
    'Overtime',
    'Status',
    'Late',
  ];

  const exportRowFor = (emp: (typeof filteredList)[number]) => ({
    employee: emp.name,
    empNo: emp.empNo || emp.employeeId,
    department: emp.department || '—',
    shift: emp.shift || '—',
    shiftDay: emp.shiftDay || '—',
    timeIn: emp.timeIn || '—',
    timeOut: emp.timeOut || '—',
    hours:
      (typeof emp.workedMinutes === 'number' && emp.workedMinutes > 0
        ? formatMinutes(emp.workedMinutes)
        : workedDuration(emp.timeIn, emp.timeOut)) || '—',
    overtime:
      typeof emp.overtimeMinutes === 'number' && emp.overtimeMinutes > 0
        ? formatMinutes(emp.overtimeMinutes)
        : '—',
    status: emp.isOpen ? 'In session' : emp.timeOut ? 'Clocked out' : emp.timeIn ? 'Clocked in' : 'Absent',
    late: emp.isLate && emp.timeIn ? 'Yes' : 'No',
  });

  const exportCells = (emp: (typeof filteredList)[number]) => {
    const row = exportRowFor(emp);
    return [
      row.employee,
      row.empNo,
      row.department,
      row.shift,
      row.shiftDay,
      row.timeIn,
      row.timeOut,
      row.hours,
      row.overtime,
      row.status,
      row.late,
    ];
  };

  const handleExportCsv = () => {
    if (!exportRowCount) {
      toast({
        variant: 'destructive',
        title: 'Nothing to export',
        description: 'No attendance has been recorded for this date yet.',
      });
      return;
    }

    const lines: string[][] = [
      exportHeader,
      ...filteredList.map((emp) => exportCells(emp)),
    ];
    const csv = lines
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${exportFileBase}.csv`;
    link.click();
    URL.revokeObjectURL(url);

    toast({
      title: 'CSV exported',
      description: `${exportRowCount} attendance record${exportRowCount === 1 ? '' : 's'} for ${format(selectedDate, 'MMM dd, yyyy')}.`,
    });
  };

  const handleExportPdf = async () => {
    if (!exportRowCount) {
      toast({
        variant: 'destructive',
        title: 'Nothing to export',
        description: 'No attendance has been recorded for this date yet.',
      });
      return;
    }

    try {
      const [{ default: JsPDF }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
      const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

      doc.setFontSize(16);
      doc.setTextColor(11, 31, 58);
      doc.text('YMP Attendance', 14, 16);

      doc.setFontSize(9);
      doc.setTextColor(90, 102, 120);
      doc.text(
        `${format(selectedDate, 'MMMM dd, yyyy')} · ${exportRowCount} checked in · Generated ${format(new Date(), 'MMM dd, yyyy HH:mm')}`,
        14,
        22,
      );

      (doc as any).autoTable({
        startY: 27,
        head: [exportHeader],
        body: filteredList.map((emp) => exportCells(emp)),
        styles: { fontSize: 8, cellPadding: 1.6, lineColor: [226, 232, 240], lineWidth: 0.1 },
        headStyles: { fillColor: [11, 58, 140], textColor: 255, fontSize: 8 },
        alternateRowStyles: { fillColor: [246, 248, 252] },
      });

      doc.save(`${exportFileBase}.pdf`);
      toast({
        title: 'PDF exported',
        description: `${exportRowCount} attendance record${exportRowCount === 1 ? '' : 's'} for ${format(selectedDate, 'MMM dd, yyyy')}.`,
      });
    } catch (error) {
      console.error('Roster PDF export failed', error);
      toast({
        variant: 'destructive',
        title: 'PDF export failed',
        description: 'Please try again, or export the roster as CSV instead.',
      });
    }
  };

  const inSessionCount = filteredList.filter((emp) => emp.isOpen).length;
  const checkedOutCount = filteredList.length - inSessionCount;

  const statCards = [
    { label: 'Present', val: stats.presentCount, tone: 'success' as const, Icon: LogIn },
    { label: 'Late', val: stats.lateCount, tone: 'warning' as const, Icon: Clock },
    { label: 'Absent', val: Math.max(0, stats.totalEmployees - stats.presentCount), tone: 'muted' as const, Icon: Users },
    { label: 'Total', val: stats.totalEmployees, tone: 'info' as const, Icon: TrendingUp },
  ];

  return (
    <Card
      className={cn(
        'flex h-full flex-col overflow-hidden transition-colors duration-300',
        isFullScreen
          ? 'rounded-3xl border-border/70 bg-card/40 shadow-none dark:border-white/10 dark:bg-transparent'
          : 'rounded-2xl border-border/70 bg-card shadow-card',
      )}
    >
      {/* ── Header ── */}
      <CardHeader
        className={cn(
          'shrink-0 border-b',
          isFullScreen
            ? 'gap-2.5 border-border/70 px-3.5 py-2.5 dark:border-white/10'
            : 'gap-2 border-border/60 px-3 py-2.5',
        )}
      >
        {/* Title + actions */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div
              className={cn(
                'shrink-0 rounded-lg p-1.5 text-primary',
                isFullScreen ? 'bg-primary/20' : 'bg-primary/10',
              )}
            >
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <CardTitle
                className={cn(
                  'truncate font-bold leading-tight tracking-tight text-foreground',
                  isFullScreen ? 'text-base' : 'text-sm',
                )}
              >
                YMP Attendance
              </CardTitle>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span
                  className={cn(
                    'font-semibold uppercase tracking-[0.14em] text-muted-foreground',
                    isFullScreen ? 'text-[10px]' : 'text-[9px]',
                  )}
                >
                  {inSessionCount} in session
                  {checkedOutCount > 0 ? ` · ${checkedOutCount} out` : ''}
                </span>
                <LiveBadge isFullScreen={isFullScreen} />
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {onShiftFilterChange && (
              <div
                role="group"
                aria-label="Filter roster by shift"
                className="inline-flex h-8 items-center rounded-lg border border-border/70 bg-muted/40 p-0.5"
              >
                {([
                  { value: 'all' as const, label: 'All' },
                  { value: 'day' as const, label: 'Day' },
                  { value: 'night' as const, label: 'Night' },
                ]).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onShiftFilterChange(option.value)}
                    aria-pressed={shiftFilter === option.value}
                    className={cn(
                      'h-full rounded-md px-2.5 text-[10px] font-bold uppercase tracking-wider transition-colors',
                      shiftFilter === option.value
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  title="Export roster"
                  className={cn(
                    'h-8 w-8 rounded-lg',
                    isFullScreen && 'border-border/70 bg-card/70 text-foreground hover:bg-muted',
                  )}
                >
                  <Download className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground">
                  Export {format(selectedDate, 'MMM dd, yyyy')}
                </DropdownMenuLabel>
                <DropdownMenuItem className="text-[12px]" onSelect={handleExportCsv}>
                  <FileSpreadsheet className="mr-2 h-3.5 w-3.5" /> CSV spreadsheet
                </DropdownMenuItem>
                <DropdownMenuItem className="text-[12px]" onSelect={handleExportPdf}>
                  <FileText className="mr-2 h-3.5 w-3.5" /> PDF document
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'h-8 gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold',
                    isFullScreen && 'border-border/70 bg-card/70 text-foreground hover:bg-muted',
                  )}
                >
                  <CalendarIcon className="h-3.5 w-3.5" />
                  <span className={cn(!isFullScreen && 'hidden sm:inline')}>
                    {format(selectedDate, 'MMM dd, yyyy')}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => date && setSelectedDate(date)}
                  initialFocus
                />
              </PopoverContent>
            </Popover>

            {onToggleFullScreen && (
              <Button
                variant="outline"
                size="icon"
                onClick={onToggleFullScreen}
                title={isFullScreen ? 'Exit kiosk mode (password required)' : 'Open kiosk mode'}
                className={cn(
                  'h-8 w-8 rounded-lg',
                  isFullScreen && 'border-border/70 bg-card/70 text-foreground hover:bg-muted',
                )}
              >
                {isFullScreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </Button>
            )}
          </div>
        </div>

        {/* Stats — hidden in kiosk/full-screen; the live terminal panel owns the KPIs there. */}
        {!isFullScreen && (
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            {statCards.map((s) => (
              <div
                key={s.label}
                className={cn(
                  'relative overflow-hidden rounded-xl border px-2.5 py-2 transition-colors',
                  s.tone === 'success' && 'border-success/25 bg-success/[0.07]',
                  s.tone === 'warning' && 'border-warning/25 bg-warning/[0.07]',
                  s.tone === 'info' && 'border-primary/20 bg-primary/[0.06]',
                  s.tone === 'muted' && 'border-border/70 bg-muted/40',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[8px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    {s.label}
                  </span>
                  <span
                    className={cn(
                      'grid h-5 w-5 shrink-0 place-items-center rounded-md',
                      s.tone === 'success' && 'bg-success/15 text-success',
                      s.tone === 'warning' && 'bg-warning/15 text-warning',
                      s.tone === 'info' && 'bg-primary/15 text-primary',
                      s.tone === 'muted' && 'bg-muted text-muted-foreground',
                    )}
                  >
                    <s.Icon className="h-3 w-3" />
                  </span>
                </div>
                <p className="mt-1 text-lg font-bold leading-none tracking-tight tabular-nums text-foreground">
                  {s.val}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardHeader>

      {/* ── List ── */}
      <CardContent
        className={cn('min-h-0 flex-1 overflow-hidden p-0', isFullScreen ? 'bg-transparent' : 'bg-muted/20')}
      >
        {filteredList.length === 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex h-full flex-col items-center justify-center p-6 text-center"
          >
            <div className="relative mb-5 grid h-20 w-20 place-items-center">
              <span className="absolute inset-0 rounded-full border border-primary/20" />
              <span className="absolute inset-2 rounded-full border border-primary/15" />
              <motion.span
                animate={{ scale: [1, 1.55], opacity: [0.35, 0] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full border border-primary/40"
              />
              <div className="grid h-12 w-12 place-items-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                <QrCode className="h-5 w-5" />
              </div>
            </div>
            <h3 className={cn('font-bold tracking-tight text-foreground', isFullScreen ? 'text-lg' : 'text-sm')}>
              Waiting for Check-ins
            </h3>
            <p className="mt-1.5 max-w-[280px] text-[12px] font-medium leading-relaxed text-muted-foreground">
              Day and night shifts both appear here. A night shift that started yesterday stays on its shift day until it is closed.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {['Scan a badge', 'Updates instantly'].map((hint) => (
                <span
                  key={hint}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-2.5 py-1 text-[10px] font-semibold text-muted-foreground"
                >
                  <span className="h-1 w-1 rounded-full bg-success" /> {hint}
                </span>
              ))}
            </div>
          </motion.div>
        ) : (
          <div className={cn('h-full overflow-y-auto', isFullScreen ? 'space-y-2 p-3 xl:p-4' : 'space-y-1 p-1.5')}>
            {filteredList.map((item, index) => (
              <Row key={item.id || index} item={item} isFullScreen={isFullScreen} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
