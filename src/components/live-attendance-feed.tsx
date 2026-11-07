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
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  ArrowDownWideNarrow,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  LogIn,
  QrCode,
  LogOut,
  Maximize2,
  Minimize2,
  Search,
  TrendingUp,
  Users,
  Wifi,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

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

type SortMode = 'newest' | 'oldest' | 'name';
type GroupMode = 'none' | 'department' | 'shift';

const GROUP_OPTIONS: { value: GroupMode; label: string; short: string }[] = [
  { value: 'none', label: 'No grouping', short: 'Group' },
  { value: 'department', label: 'By department', short: 'Dept' },
  { value: 'shift', label: 'By shift', short: 'Shift' },
];

const SORT_OPTIONS: { value: SortMode; label: string; short: string }[] = [
  { value: 'newest', label: 'Newest Attendance', short: 'Newest' },
  { value: 'oldest', label: 'Oldest Attendance', short: 'Oldest' },
  { value: 'name', label: 'Name (A–Z)', short: 'Name' },
];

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

const workedDuration = (timeIn: string | null, timeOut: string | null) => {
  if (!timeIn || !timeOut) return null;
  let diffMins = parseToSeconds(timeOut) - parseToSeconds(timeIn);
  if (diffMins < 0) diffMins += 86400; // cross-midnight shift
  return `${Math.floor(diffMins / 60)}h ${diffMins % 60}m`;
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
  const isLoggedOut = !!item.timeOut;
  const latestAction: 'in' | 'out' | 'absent' = isLoggedOut ? 'out' : isPresent ? 'in' : 'absent';
  const latestTime = isLoggedOut ? item.timeOut : item.timeIn;
  const worked = workedDuration(item.timeIn, item.timeOut);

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
          'flex shrink-0 flex-col items-center justify-center border-r',
          isFullScreen ? 'w-[104px] gap-1.5 px-3 py-3' : 'w-[64px] gap-1 px-2 py-1.5',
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

        <span
          className={cn(
            'text-center font-bold uppercase leading-none tracking-widest',
            isFullScreen ? 'text-[10px]' : 'text-[8px]',
            isIn && 'text-success',
            isOut && 'text-warning',
            isAbsent && 'text-muted-foreground',
          )}
        >
          {isIn ? 'In' : isOut ? 'Out' : 'Absent'}
        </span>

        {latestTime && (
          <span
            className={cn(
              'font-mono font-semibold leading-none tabular-nums',
              isFullScreen ? 'text-[11px]' : 'text-[9px]',
              'text-foreground/80',
            )}
          >
            {latestTime}
          </span>
        )}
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

        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={cn(
                'truncate font-semibold leading-tight',
                isFullScreen ? 'text-[16px] text-foreground' : 'text-[13px] text-foreground',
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

          <div className="flex min-w-0 items-center gap-1.5 truncate text-muted-foreground">
            <span className={cn('truncate', isFullScreen ? 'text-[11px]' : 'text-[10px]')}>
              {item.empNo || item.employeeId}
            </span>
            <span className="opacity-40">·</span>
            <span className={cn('truncate', isFullScreen ? 'text-[11px]' : 'text-[10px]')}>
              {item.designation}
            </span>
            <span className="opacity-40">·</span>
            <span
              className={cn(
                'truncate font-medium uppercase tracking-wide',
                isFullScreen ? 'text-[10px] text-muted-foreground' : 'text-[9px] text-muted-foreground',
              )}
            >
              {item.shift}
            </span>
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
        <TimeChip icon={LogIn} value={item.timeIn} tone="in" isFullScreen={isFullScreen} label="Time in" />
        <TimeChip icon={LogOut} value={item.timeOut} tone="out" isFullScreen={isFullScreen} label="Time out" />
        {isFullScreen && worked && (
          <TimeChip icon={Clock} value={worked} tone="total" isFullScreen label="Hours worked" />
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
}: LiveAttendanceFeedProps) {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = React.useState('');
  const [sortMode, setSortMode] = React.useState<SortMode>('newest');
  const [groupMode, setGroupMode] = React.useState<GroupMode>('none');
  const [collapsedGroups, setCollapsedGroups] = React.useState<Record<string, boolean>>({});

  const filteredList = React.useMemo(() => {
    return (employeeData || [])
      .map((emp, idx) => ({ ...emp, _idx: idx }))
      // Only employees with a recorded scan belong on the live roster.
      .filter((emp) => !!(emp.timeIn || emp.timeOut))
      .filter(
        (emp) =>
          !searchQuery ||
          emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          emp.employeeId.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (emp.empNo || '').toLowerCase().includes(searchQuery.toLowerCase()),
      )
      .sort((a, b) => {
        if (sortMode === 'name') return a.name.localeCompare(b.name);
        const aLatest = Math.max(parseToSeconds(a.timeIn), parseToSeconds(a.timeOut));
        const bLatest = Math.max(parseToSeconds(b.timeIn), parseToSeconds(b.timeOut));
        if (bLatest !== aLatest) return sortMode === 'oldest' ? aLatest - bLatest : bLatest - aLatest;
        // Identical timestamps: keep the most recently added record on top.
        return sortMode === 'oldest' ? a._idx - b._idx : b._idx - a._idx;
      });
  }, [employeeData, searchQuery, sortMode]);

  const activeSort = SORT_OPTIONS.find((option) => option.value === sortMode) ?? SORT_OPTIONS[0];
  const activeGroup = GROUP_OPTIONS.find((option) => option.value === groupMode) ?? GROUP_OPTIONS[0];

  // Department / shift sections, sorted alphabetically, keeping the active
  // sort order inside each group.
  const groupedList = React.useMemo(() => {
    if (groupMode === 'none') return null;
    const map = new Map<string, typeof filteredList>();
    filteredList.forEach((emp) => {
      const key =
        (groupMode === 'department' ? emp.department : emp.shift)?.trim() || 'Unassigned';
      const existing = map.get(key);
      if (existing) existing.push(emp);
      else map.set(key, [emp]);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, items]) => ({ name, items }));
  }, [filteredList, groupMode]);

  // ── Export ──
  const groupLabel = groupMode === 'shift' ? 'Shift' : 'Department';

  // Exports follow the visible grouping: one section per department/shift with
  // its own counts, or a single flat section when grouping is off.
  const exportSections = React.useMemo(() => {
    if (groupedList) return groupedList.map((group) => ({ name: group.name, items: group.items }));
    return [{ name: null as string | null, items: filteredList }];
  }, [groupedList, filteredList]);

  const sectionCounts = React.useMemo(
    () =>
      exportSections.map((section) => ({
        name: section.name,
        items: section.items,
        late: section.items.filter((item) => item.isLate && item.timeIn).length,
      })),
    [exportSections],
  );

  const exportRowCount = exportSections.reduce((total, section) => total + section.items.length, 0);

  const exportRowFor = (emp: (typeof filteredList)[number]) => ({
    employee: emp.name,
    empNo: emp.empNo || emp.employeeId,
    department: emp.department || '—',
    shift: emp.shift || '—',
    timeIn: emp.timeIn || '—',
    timeOut: emp.timeOut || '—',
    hours: workedDuration(emp.timeIn, emp.timeOut) || '—',
    status: emp.timeOut ? 'Clocked out' : emp.timeIn ? 'Clocked in' : 'Absent',
    late: emp.isLate && emp.timeIn ? 'Yes' : 'No',
  });

  const exportCells = (emp: (typeof filteredList)[number], groupName: string | null) => {
    const row = exportRowFor(emp);
    const cells: string[] = [
      row.employee,
      row.empNo,
      row.department,
      row.shift,
      row.timeIn,
      row.timeOut,
      row.hours,
      row.status,
      row.late,
    ];
    if (groupedList) cells.push(groupName ?? '—');
    return cells;
  };

  const exportFileBase = `ymp-attendance-${format(selectedDate, 'yyyy-MM-dd')}`;
  const exportHeader = [
    'Employee',
    'Employee No',
    'Department',
    'Shift',
    'Time In',
    'Time Out',
    'Hours',
    'Status',
    'Late',
    ...(groupedList ? [groupLabel] : []),
  ];

  const handleExportCsv = () => {
    if (!exportRowCount) {
      toast({
        variant: 'destructive',
        title: 'Nothing to export',
        description: 'No attendance has been recorded for this date yet.',
      });
      return;
    }

    const lines: string[][] = [];
    if (groupedList) {
      lines.push([`YMP Attendance · grouped by ${groupLabel.toLowerCase()}`]);
    }
    lines.push(exportHeader);
    sectionCounts.forEach((section) => {
      if (section.name) {
        lines.push([
          `${groupLabel}: ${section.name}`,
          `${section.items.length} checked in`,
          `${section.late} late`,
        ]);
      }
      section.items.forEach((emp) => lines.push(exportCells(emp, section.name)));
    });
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
        `${format(selectedDate, 'MMMM dd, yyyy')} · ${exportRowCount} checked in${
          groupedList
            ? ` · ${sectionCounts.length} ${groupLabel.toLowerCase()} group${sectionCounts.length === 1 ? '' : 's'}`
            : ''
        } · Generated ${format(new Date(), 'MMM dd, yyyy HH:mm')}`,
        14,
        22,
      );

      const body: any[] = [];
      sectionCounts.forEach((section) => {
        if (section.name) {
          body.push([
            {
              content: `${groupLabel.toUpperCase()} — ${section.name}   ·   ${section.items.length} checked in   ·   ${section.late} late`,
              colSpan: exportHeader.length,
              styles: {
                fillColor: [238, 242, 248],
                textColor: [11, 31, 58],
                fontStyle: 'bold' as const,
                fontSize: 8,
                cellPadding: 2,
              },
            },
          ]);
        }
        section.items.forEach((emp) => body.push(exportCells(emp, section.name)));
      });

      (doc as any).autoTable({
        startY: 27,
        head: [exportHeader],
        body,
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
            ? 'gap-4 border-border/70 p-4 dark:border-white/10 xl:p-5'
            : 'gap-2.5 border-border/60 p-3 sm:p-3.5',
        )}
      >
        {/* Title + actions */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={cn(
                'shrink-0 rounded-xl',
                isFullScreen
                  ? 'bg-primary/20 p-2.5 text-primary'
                  : 'bg-primary/10 p-2 text-primary',
              )}
            >
              <Users className={cn(isFullScreen ? 'h-5 w-5' : 'h-4 w-4')} />
            </div>
            <div className="min-w-0">
              <CardTitle
                className={cn(
                  'truncate font-bold tracking-tight',
                  isFullScreen ? 'text-xl text-foreground' : 'text-[15px] text-foreground',
                )}
              >
                YMP Attendance
              </CardTitle>
              <div className="mt-0.5 flex items-center gap-2">
                <span
                  className={cn(
                    'font-semibold uppercase tracking-[0.14em]',
                    isFullScreen ? 'text-[10px] text-muted-foreground' : 'text-[9px] text-muted-foreground',
                  )}
                >
                  {filteredList.length} checked in
                </span>
                <LiveBadge isFullScreen={isFullScreen} />
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  title="Export roster"
                  className={cn(
                    isFullScreen
                      ? 'h-9 w-9 rounded-lg border-border/70 bg-card/70 text-foreground hover:bg-muted'
                      : 'h-8 w-8 rounded-lg',
                  )}
                >
                  <Download className={cn(isFullScreen ? 'h-4 w-4' : 'h-3.5 w-3.5')} />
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
                    'gap-1.5 font-semibold',
                    isFullScreen
                      ? 'h-9 rounded-lg border-border/70 bg-card/70 px-3 text-[12px] text-foreground hover:bg-muted'
                      : 'h-8 rounded-lg px-2 text-[11px]',
                  )}
                >
                  <CalendarIcon className={cn(isFullScreen ? 'h-4 w-4' : 'h-3.5 w-3.5')} />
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
                  isFullScreen
                    ? 'h-9 w-9 rounded-lg border-border/70 bg-card/70 text-foreground hover:bg-muted'
                    : 'h-8 w-8 rounded-lg',
                )}
              >
                {isFullScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </Button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className={cn('grid grid-cols-2 xl:grid-cols-4', isFullScreen ? 'gap-2.5' : 'gap-2')}>
          {statCards.map((s) => (
            <div
              key={s.label}
              className={cn(
                'relative overflow-hidden border transition-colors',
                isFullScreen ? 'rounded-xl px-3 py-2.5' : 'rounded-xl px-2.5 py-2',
                s.tone === 'success' && 'border-success/25 bg-success/[0.07]',
                s.tone === 'warning' && 'border-warning/25 bg-warning/[0.07]',
                s.tone === 'info' && 'border-primary/20 bg-primary/[0.06]',
                s.tone === 'muted' && 'border-border/70 bg-muted/40',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'truncate font-bold uppercase tracking-[0.14em] text-muted-foreground',
                    isFullScreen ? 'text-[9px]' : 'text-[8px]',
                  )}
                >
                  {s.label}
                </span>
                <span
                  className={cn(
                    'grid shrink-0 place-items-center rounded-md',
                    isFullScreen ? 'h-6 w-6' : 'h-5 w-5',
                    s.tone === 'success' && 'bg-success/15 text-success',
                    s.tone === 'warning' && 'bg-warning/15 text-warning',
                    s.tone === 'info' && 'bg-primary/15 text-primary',
                    s.tone === 'muted' && 'bg-muted text-muted-foreground',
                  )}
                >
                  <s.Icon className={cn(isFullScreen ? 'h-3.5 w-3.5' : 'h-3 w-3')} />
                </span>
              </div>
              <p
                className={cn(
                  'mt-1 font-bold leading-none tracking-tight tabular-nums text-foreground',
                  isFullScreen ? 'text-[26px]' : 'text-lg',
                )}
              >
                {s.val}
              </p>
            </div>
          ))}
        </div>

        {/* Search + sort */}
        <div className={cn('flex items-center', isFullScreen ? 'gap-2' : 'gap-1.5')}>
          <div className="relative min-w-0 flex-1">
            <Search
              className={cn(
                'pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2',
                isFullScreen ? 'h-4 w-4 text-muted-foreground' : 'h-3.5 w-3.5 text-muted-foreground',
              )}
            />
            <Input
              placeholder="Search name or employee no..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={cn(
                isFullScreen
                  ? 'h-10 rounded-lg border-border/70 bg-card/70 pl-9 text-[13px] text-foreground placeholder:text-muted-foreground/60'
                  : 'h-9 rounded-lg pl-8 text-[12px]',
              )}
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                title={`Sort: ${activeSort.label}`}
                className={cn(
                  'shrink-0 gap-1.5 font-semibold',
                  isFullScreen
                    ? 'h-10 rounded-lg border-border/70 bg-card/70 px-3 text-[12px] text-foreground hover:bg-muted'
                    : 'h-9 rounded-lg px-2 text-[11px]',
                )}
              >
                <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                <span className={cn(!isFullScreen && 'hidden xl:inline')}>{activeSort.short}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground">
                Sort attendance
              </DropdownMenuLabel>
              {SORT_OPTIONS.map((option) => (
                <DropdownMenuItem
                  key={option.value}
                  onSelect={() => setSortMode(option.value)}
                  className="text-[12px]"
                >
                  <Check
                    className={cn(
                      'mr-2 h-3.5 w-3.5',
                      sortMode === option.value ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  {option.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                title={`Group: ${activeGroup.label}`}
                className={cn(
                  'shrink-0 gap-1.5 font-semibold',
                  isFullScreen
                    ? 'h-10 rounded-lg border-border/70 bg-card/70 px-3 text-[12px] text-foreground hover:bg-muted'
                    : 'h-9 rounded-lg px-2 text-[11px]',
                  groupMode !== 'none' &&
                    (isFullScreen
                      ? 'border-primary/50 bg-primary/15 text-primary hover:bg-primary/20'
                      : 'border-primary/30 bg-primary/[0.08] text-primary hover:bg-primary/[0.12]'),
                )}
              >
                <Layers className="h-3.5 w-3.5" />
                <span className={cn(!isFullScreen && 'hidden xl:inline')}>{activeGroup.short}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground">
                Group roster
              </DropdownMenuLabel>
              {GROUP_OPTIONS.map((option) => (
                <DropdownMenuItem
                  key={option.value}
                  onSelect={() => setGroupMode(option.value)}
                  className="text-[12px]"
                >
                  <Check
                    className={cn(
                      'mr-2 h-3.5 w-3.5',
                      groupMode === option.value ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  {option.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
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
              {!searchQuery && (
                <motion.span
                  animate={{ scale: [1, 1.55], opacity: [0.35, 0] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeOut' }}
                  className="absolute inset-0 rounded-full border border-primary/40"
                />
              )}
              <div className="grid h-12 w-12 place-items-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                {searchQuery ? <Search className="h-5 w-5" /> : <QrCode className="h-5 w-5" />}
              </div>
            </div>
            <h3 className={cn('font-bold tracking-tight text-foreground', isFullScreen ? 'text-lg' : 'text-sm')}>
              {searchQuery ? 'No Results Found' : 'Waiting for Check-ins'}
            </h3>
            <p className="mt-1.5 max-w-[280px] text-[12px] font-medium leading-relaxed text-muted-foreground">
              {searchQuery
                ? 'No employees match your search. Try a different name or employee number.'
                : 'This list updates automatically as employees scan their QR codes.'}
            </p>
            {!searchQuery && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {['Align QR in frame', 'Updates instantly'].map((hint) => (
                  <span
                    key={hint}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-2.5 py-1 text-[10px] font-semibold text-muted-foreground"
                  >
                    <span className="h-1 w-1 rounded-full bg-success" /> {hint}
                  </span>
                ))}
              </div>
            )}
          </motion.div>
        ) : (
          <div className={cn('h-full overflow-y-auto', isFullScreen ? 'space-y-2 p-3 xl:p-4' : 'space-y-1 p-1.5')}>
            {groupedList
              ? groupedList.map((group) => {
                  const collapsed = !!collapsedGroups[group.name];
                  const lateCount = group.items.filter((item) => item.isLate && item.timeIn).length;
                  return (
                    <div key={group.name} className="space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((prev) => ({
                            ...prev,
                            [group.name]: !prev[group.name],
                          }))
                        }
                        aria-expanded={!collapsed}
                        className={cn(
                          'flex w-full items-center gap-2 border text-left transition-colors',
                          isFullScreen
                            ? 'rounded-xl border-border/70 bg-card/60 px-3 py-2 hover:bg-muted/60'
                            : 'rounded-lg border-border/60 bg-muted/50 px-2 py-1.5 hover:bg-muted',
                        )}
                      >
                        {collapsed ? (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        )}
                        <span
                          className={cn(
                            'min-w-0 flex-1 truncate font-semibold uppercase tracking-wide',
                            isFullScreen ? 'text-[11px] text-foreground/80' : 'text-[10px] text-foreground/80',
                          )}
                        >
                          {group.name}
                        </span>
                        {lateCount > 0 && (
                          <span
                            className={cn(
                              'shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                              isFullScreen
                                ? 'bg-red-500/20 text-red-300'
                                : 'bg-destructive/10 text-destructive',
                            )}
                          >
                            {lateCount} late
                          </span>
                        )}
                        <span
                          className={cn(
                            'shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                            'bg-muted text-foreground',
                          )}
                        >
                          {group.items.length}
                        </span>
                      </button>

                      {!collapsed && (
                        <div className="space-y-1">
                          {group.items.map((item, index) => (
                            <Row key={item.id || index} item={item} isFullScreen={isFullScreen} />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              : filteredList.map((item, index) => (
                  <Row key={item.id || index} item={item} isFullScreen={isFullScreen} />
                ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
