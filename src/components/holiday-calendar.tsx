'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  differenceInCalendarDays,
  format,
  getMonth,
  parseISO,
  startOfDay,
  startOfMonth,
} from 'date-fns';
import Image from 'next/image';
import {
  CalendarDays,
  Download,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuthPermission } from '@/hooks/useAuthPermission';
import { addDocument, deleteDocument, updateDocument, useCollection } from '@/lib/firestore';
import { holidayTypeShortLabel, resolveHolidayKind, type Holiday } from '@/lib/holidayData';
import { getHolidayCalendar, PH_HOLIDAY_PAY_NOTE } from '@/lib/philippine-holidays';
import { cn } from '@/lib/utils';

const MemoizedCalendar = React.memo(Calendar);

interface Announcement {
  id: string;
  title: string;
  content: string;
  imageUrl?: string;
  scheduledAt?: string;
  category?: string;
  priority?: string;
  status?: string;
  createdAt?: string;
}

export interface HolidayCalendarProps {
  /** `panel` drops the outer card so the calendar can live inside the Quick Actions panel. */
  variant?: 'page' | 'panel';
}

type TypeFilter = 'all' | 'regular' | 'special' | 'company';

/** YYYY-MM-DD for a stored date string, or '' when it cannot be parsed. */
function safeKey(value?: string): string {
  if (!value) return '';
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? '' : format(parsed, 'yyyy-MM-dd');
}

const typeBadgeClass = (type?: string) => {
  const kind = resolveHolidayKind(type);
  if (kind === 'regular') return 'border-red-300 text-red-700 dark:border-red-900/70 dark:text-red-300';
  if (kind === 'company') return 'border-amber-300 text-amber-700 dark:border-amber-900/70 dark:text-amber-300';
  if (kind === 'special') return 'border-sky-300 text-sky-700 dark:border-sky-900/70 dark:text-sky-300';
  return 'border-border text-muted-foreground';
};

export function HolidayCalendar({ variant = 'page' }: HolidayCalendarProps) {
  const isPanel = variant === 'panel';
  const { data: holidays, loading: loadingHolidays } = useCollection<Holiday>('holidays');
  const { data: announcements } = useCollection<Announcement>('announcements');
  const { toast } = useToast();
  const { hasPermission } = useAuthPermission();
  // Firestore allows holiday writes for the HRM holiday managers and admins, so
  // the UI must acknowledge the same permissions instead of only calendar:write.
  const canManage =
    hasPermission('calendar:write') ||
    hasPermission('hrm:holidays:manage') ||
    hasPermission('hrm:settings');

  const [mounted, setMounted] = useState(false);
  const [today, setToday] = useState<Date | null>(null);
  const [viewMonth, setViewMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [activeTab, setActiveTab] = useState<'month' | 'year'>('month');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState('');
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<Holiday['type']>('Regular');
  const [formDescription, setFormDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);

  useEffect(() => {
    const now = new Date();
    setToday(now);
    setViewMonth(startOfMonth(now));
    setMounted(true);
  }, []);

  // Statutory presets are always in force, so the calendar shows exactly the days
  // payroll pays from; a saved row on a preset's date overrides the preset.
  const holidayList = useMemo(() => {
    const savedKeys = new Set(
      (holidays || []).map((holiday) => safeKey(holiday.date)).filter(Boolean)
    );
    // Next year too, so "Next holiday" still works across New Year.
    return getHolidayCalendar(holidays, [viewMonth.getFullYear(), viewMonth.getFullYear() + 1])
      .map((holiday) => {
        const key = safeKey(holiday.date);
        return { ...holiday, key, isPreset: !savedKeys.has(key) };
      })
      .filter((holiday) => holiday.key)
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [holidays, viewMonth]);

  const holidayIndex = useMemo(() => {
    const map = new Map<string, Holiday & { key: string; isPreset: boolean }>();
    holidayList.forEach((holiday) => map.set(holiday.key, holiday));
    return map;
  }, [holidayList]);

  const scheduledAnnouncements = useMemo(
    () =>
      (announcements || [])
        .filter((announcement) => announcement.scheduledAt)
        .map((announcement) => ({ ...announcement, key: safeKey(announcement.scheduledAt) }))
        .filter((announcement) => announcement.key),
    [announcements]
  );

  const viewYear = viewMonth.getFullYear();
  const todayKey = today ? format(today, 'yyyy-MM-dd') : '';
  const selectedKey = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : '';
  const selectedHoliday = selectedKey ? holidayIndex.get(selectedKey) : undefined;
  const selectedAnnouncements = selectedKey
    ? scheduledAnnouncements.filter((announcement) => announcement.key === selectedKey)
    : [];

  const matchesFilters = useCallback(
    (name: string, description: string | undefined, type?: string) => {
      const term = query.trim().toLowerCase();
      if (term && !`${name} ${description || ''}`.toLowerCase().includes(term)) return false;
      const kind = resolveHolidayKind(type);
      if (typeFilter === 'regular') return kind === 'regular';
      if (typeFilter === 'special') return kind === 'special';
      if (typeFilter === 'company') return kind === 'company';
      return true;
    },
    [query, typeFilter]
  );

  const yearHolidays = useMemo(
    () =>
      holidayList
        .filter((holiday) => holiday.key.startsWith(`${viewYear}-`))
        .filter((holiday) => matchesFilters(holiday.name, holiday.description, holiday.type)),
    [holidayList, viewYear, matchesFilters]
  );

  const monthEntries = useMemo(() => {
    const monthPrefix = format(viewMonth, 'yyyy-MM');
    const holidayEntries = holidayList
      .filter((holiday) => holiday.key.startsWith(monthPrefix))
      .filter((holiday) => matchesFilters(holiday.name, holiday.description, holiday.type))
      .map((holiday) => ({
        id: holiday.id,
        key: holiday.key,
        name: holiday.name,
        description: holiday.description,
        type: holiday.type,
        kind: 'holiday' as const,
        holiday,
      }));

    // Announcements only make sense with the "all" filter: they have no type.
    const announcementEntries =
      typeFilter === 'all' && !isPanel
        ? scheduledAnnouncements
            .filter((announcement) => announcement.key.startsWith(monthPrefix))
            .filter((announcement) => matchesFilters(announcement.title, announcement.content))
            .map((announcement) => ({
              id: announcement.id,
              key: announcement.key,
              name: announcement.title,
              description: announcement.content,
              type: undefined,
              kind: 'announcement' as const,
              holiday: undefined,
            }))
        : [];

    return [...holidayEntries, ...announcementEntries].sort((a, b) => a.key.localeCompare(b.key));
  }, [holidayList, viewMonth, scheduledAnnouncements, matchesFilters, typeFilter, isPanel]);

  const upcoming = useMemo(() => {
    if (!todayKey) return null;
    return holidayList.find((holiday) => holiday.key >= todayKey) || null;
  }, [holidayList, todayKey]);

  const daysUntilNext =
    upcoming && today ? differenceInCalendarDays(parseISO(upcoming.key), startOfDay(today)) : null;

  const modifiers = useMemo(
    () => ({
      holiday: holidayList.map((holiday) => parseISO(holiday.key)),
      regularHoliday: holidayList
        .filter((holiday) => resolveHolidayKind(holiday.type) === 'regular')
        .map((holiday) => parseISO(holiday.key)),
      specialHoliday: holidayList
        .filter((holiday) => resolveHolidayKind(holiday.type) === 'special')
        .map((holiday) => parseISO(holiday.key)),
      companyHoliday: holidayList
        .filter((holiday) => resolveHolidayKind(holiday.type) === 'company')
        .map((holiday) => parseISO(holiday.key)),
      scheduledAnnouncement: scheduledAnnouncements.map((announcement) => parseISO(announcement.key)),
    }),
    [holidayList, scheduledAnnouncements]
  );

  const modifierStyles = useMemo(
    () => ({
      holiday: { fontWeight: '600' },
      regularHoliday: { color: '#dc2626' },
      specialHoliday: { color: '#0ea5e9' },
      companyHoliday: { color: '#d97706' },
      scheduledAnnouncement: {
        textDecoration: 'underline',
        textDecorationColor: '#8b5cf6',
        textUnderlineOffset: '2px',
      },
    }),
    []
  );

  const openForm = useCallback(
    (holiday?: Holiday & { key?: string; isPreset?: boolean }, date?: Date) => {
      const nextKey =
        holiday?.date
          ? safeKey(holiday.date)
          : date
            ? format(date, 'yyyy-MM-dd')
            : selectedKey || (today ? format(today, 'yyyy-MM-dd') : '');
      // A preset has no stored row, so editing it saves a company override.
      setEditingId(holiday && !holiday.isPreset ? holiday.id : null);
      setFormDate(nextKey);
      setFormName(holiday?.name ?? '');
      setFormType(holiday?.type ?? 'Regular');
      setFormDescription(holiday?.description ?? '');
      setFormOpen(true);
    },
    [selectedKey, today]
  );

  const handleSaveHoliday = useCallback(async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(formDate)) {
      toast({ variant: 'destructive', title: 'Invalid date', description: 'Choose a valid holiday date.' });
      return;
    }
    if (!formName.trim()) {
      toast({ variant: 'destructive', title: 'Name required', description: 'Please provide a name for the holiday.' });
      return;
    }

    const existingOnDate = holidayIndex.get(formDate);
    if (existingOnDate && !existingOnDate.isPreset && existingOnDate.id !== editingId) {
      toast({
        variant: 'destructive',
        title: 'Date already has a holiday',
        description: `${existingOnDate.name} is already saved on that date.`,
      });
      return;
    }

    const payload = {
      date: formDate,
      name: formName.trim(),
      type: formType,
      description: formDescription.trim(),
    };

    setSaving(true);
    try {
      if (editingId) {
        await updateDocument('holidays', editingId, payload);
        toast({ title: 'Holiday updated', description: `${payload.name} has been updated.` });
      } else {
        await addDocument('holidays', payload);
        toast({ title: 'Holiday added', description: `${payload.name} has been added to the calendar.` });
      }
      setFormOpen(false);
    } catch (error) {
      console.error('Error saving holiday:', error);
      toast({
        variant: 'destructive',
        title: 'Could not save holiday',
        description: 'Check your calendar permissions or connection and try again.',
      });
    } finally {
      setSaving(false);
    }
  }, [formDate, formName, formType, formDescription, editingId, holidayIndex, toast]);

  const handleDeleteHoliday = useCallback(async () => {
    if (!editingId) return;
    setSaving(true);
    try {
      await deleteDocument('holidays', editingId);
      toast({ title: 'Holiday removed', description: 'The holiday has been removed from the calendar.' });
      setFormOpen(false);
    } catch (error) {
      console.error('Error deleting holiday:', error);
      toast({ variant: 'destructive', title: 'Could not remove holiday', description: 'Please try again.' });
    } finally {
      setSaving(false);
    }
  }, [editingId, toast]);

  const exportYearToIcs = useCallback(() => {
    const stamp = format(new Date(), "yyyyMMdd'T'HHmmss");
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Yamashita ERP//Company Calendar//EN',
      'CALSCALE:GREGORIAN',
      `X-WR-CALNAME:Company Holidays ${viewYear}`,
    ];

    const escapeIcs = (value: string) =>
      value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

    holidayList
      .filter((holiday) => holiday.key.startsWith(`${viewYear}-`) && matchesFilters(holiday.name, holiday.description, holiday.type))
      .forEach((holiday) => {
        const start = holiday.key.replace(/-/g, '');
        lines.push(
          'BEGIN:VEVENT',
          `UID:${holiday.key}-${holiday.id}@yamashita-erp`,
          `DTSTAMP:${stamp}`,
          `DTSTART;VALUE=DATE:${start}`,
          `SUMMARY:${escapeIcs(holiday.name)}`,
          `CATEGORIES:${escapeIcs(holiday.type)}`,
          `DESCRIPTION:${escapeIcs(holiday.description || PH_HOLIDAY_PAY_NOTE[holiday.type])}`,
          'TRANSP:TRANSPARENT',
          'END:VEVENT'
        );
      });

    lines.push('END:VCALENDAR');

    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `company-holidays-${viewYear}.ics`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    toast({
      title: 'Calendar exported',
      description: `company-holidays-${viewYear}.ics is ready to import into Google or Outlook.`,
    });
  }, [holidayList, viewYear, matchesFilters, toast]);

  const openAnnouncement = useCallback((announcement: Announcement) => {
    setSelectedAnnouncement(announcement);
    setAnnouncementOpen(true);
  }, []);

  const editingHoliday = editingId ? holidayList.find((holiday) => holiday.id === editingId) : undefined;
  const formExisting = holidayIndex.get(formDate);
  const existingForForm = editingId ? editingHoliday : formExisting;

  const legend = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-red-500" />
        Regular
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-sky-500" />
        Special non-working
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        Company
      </span>
      {!isPanel && scheduledAnnouncements.length > 0 && (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-violet-500" />
          Announcement
        </span>
      )}
    </div>
  );

  const calendarBlock = (
    <div className="min-w-0 rounded-xl border border-border/70 bg-card/70 p-2">
      {mounted ? (
        <MemoizedCalendar
          mode="single"
          month={viewMonth}
          onMonthChange={(month) => setViewMonth(startOfMonth(month))}
          selected={selectedDate}
          onSelect={(day) => {
            if (day) setSelectedDate(day);
          }}
          numberOfMonths={1}
          captionLayout="dropdown-buttons"
          fromYear={viewYear - 10}
          toYear={viewYear + 10}
          modifiers={modifiers}
          modifiersStyles={modifierStyles}
          className={cn('w-full rounded-md p-0', isPanel ? 'max-w-none' : 'max-w-[330px]')}
          classNames={{
            months: 'flex flex-col space-y-3',
            month: 'space-y-2',
            caption: 'flex items-center justify-between gap-1 px-1',
            caption_label: 'hidden',
            caption_dropdowns: 'flex items-center justify-center gap-1 mx-auto',
            table: 'w-full border-collapse space-y-1',
            head_row: 'flex justify-around',
            head_cell: 'text-muted-foreground rounded-md w-8 sm:w-9 font-normal text-[0.7rem] sm:text-[0.8rem]',
            row: 'flex w-full mt-2 justify-around',
            cell: 'h-9 w-8 sm:h-9 sm:w-9 text-center text-sm p-0 relative [&:has([aria-selected])]:bg-accent first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20 rounded-md',
            day: 'h-9 w-8 sm:h-9 sm:w-9 p-0 font-normal aria-selected:opacity-100 rounded-md hover:bg-accent',
            day_selected:
              'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground',
            day_today: 'border border-primary/40',
          }}
        />
      ) : (
        <div className="h-[292px] animate-pulse rounded-lg bg-muted/40" />
      )}

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/50 px-1 pt-2">
        {legend}
        <button
          type="button"
          onClick={() => {
            const now = new Date();
            setToday(now);
            setViewMonth(startOfMonth(now));
            setSelectedDate(now);
          }}
          className="shrink-0 text-[10.5px] font-semibold text-primary hover:underline"
        >
          Today
        </button>
      </div>
    </div>
  );

  const nextHolidayCard = upcoming && (
    <div className="flex items-center gap-3 rounded-xl border border-primary/25 bg-gradient-to-r from-primary/[0.09] via-primary/[0.03] to-transparent p-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">
        <CalendarDays className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-foreground">Next: {upcoming.name}</p>
        <p className="text-[11px] text-muted-foreground">
          {format(parseISO(upcoming.key), 'EEEE, MMM dd, yyyy')}
          {daysUntilNext === 0
            ? ' · Today'
            : daysUntilNext !== null
              ? ` · in ${daysUntilNext} day${daysUntilNext === 1 ? '' : 's'}`
              : ''}
        </p>
      </div>
      <Badge variant="outline" className={cn('shrink-0 text-[10px]', typeBadgeClass(upcoming.type))}>
        {upcoming.type}
      </Badge>
    </div>
  );

  const selectedDayCard = selectedDate && (
    <div className="rounded-xl border border-border/70 bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-foreground">
            {format(selectedDate, 'EEEE, MMMM dd, yyyy')}
          </p>
          {selectedHoliday ? (
            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
              <span className="font-medium text-foreground">{selectedHoliday.name}</span> · {selectedHoliday.type}
            </p>
          ) : (
            <p className="mt-0.5 text-[11.5px] text-muted-foreground">No holiday on this date.</p>
          )}
        </div>
        {canManage && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0 gap-1.5 text-[11.5px]"
            onClick={() => openForm(selectedHoliday, selectedDate)}
          >
            {selectedHoliday ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {selectedHoliday ? 'Edit' : 'Add holiday'}
          </Button>
        )}
      </div>

      {selectedHoliday?.description && (
        <p className="mt-2 text-[11.5px] leading-snug text-muted-foreground">{selectedHoliday.description}</p>
      )}
      {selectedHoliday && (
        <p className="mt-1.5 text-[10.5px] leading-snug text-muted-foreground/85">
          {PH_HOLIDAY_PAY_NOTE[selectedHoliday.type]}
        </p>
      )}

      {selectedAnnouncements.map((announcement) => (
        <button
          key={announcement.id}
          type="button"
          onClick={() => openAnnouncement(announcement)}
          className="mt-2 flex w-full items-center gap-2 rounded-lg border border-violet-300/50 bg-violet-50/60 px-2.5 py-1.5 text-left text-[11.5px] text-violet-900 transition-colors hover:bg-violet-100 dark:border-violet-900/50 dark:bg-violet-950/30 dark:text-violet-200"
        >
          <Megaphone className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{announcement.title}</span>
        </button>
      ))}
    </div>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search holidays…"
          aria-label="Search holidays"
          className="h-9 pl-8 text-[12.5px]"
        />
      </div>
      <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value as TypeFilter)}>
        <SelectTrigger className="h-9 w-[130px] text-[12px]" aria-label="Filter holidays by type">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All types</SelectItem>
          <SelectItem value="regular">Regular</SelectItem>
          <SelectItem value="special">Special</SelectItem>
          <SelectItem value="company">Company</SelectItem>
        </SelectContent>
      </Select>
      {canManage && (
        <Button
          type="button"
          size="sm"
          className="h-9 shrink-0 gap-1.5 text-[12px]"
          onClick={() => openForm(selectedHoliday, selectedDate)}
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      )}
    </div>
  );

  const secondaryActions = (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 gap-1.5 text-[11.5px]"
        onClick={exportYearToIcs}
        disabled={yearHolidays.length === 0}
      >
        <Download className="h-3.5 w-3.5" />
        Export {viewYear} (.ics)
      </Button>
      {loadingHolidays && (
        <span className="inline-flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Syncing
        </span>
      )}
    </div>
  );

  const tabs = (
    <div className="inline-flex rounded-lg bg-muted/70 p-0.5">
      <button
        type="button"
        onClick={() => setActiveTab('month')}
        aria-pressed={activeTab === 'month'}
        className={cn(
          'rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors',
          activeTab === 'month' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
        )}
      >
        {format(viewMonth, 'MMM')} · {monthEntries.length}
      </button>
      <button
        type="button"
        onClick={() => setActiveTab('year')}
        aria-pressed={activeTab === 'year'}
        className={cn(
          'rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors',
          activeTab === 'year' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
        )}
      >
        {viewYear} · {yearHolidays.length}
      </button>
    </div>
  );

  const renderRow = (entry: (typeof monthEntries)[number], key: string) => (
    <div
      key={key}
      className={cn(
        'group flex items-start gap-2.5 rounded-lg border border-border/60 bg-card/70 p-2.5 transition-colors',
        entry.kind === 'holiday' && 'hover:bg-muted/50'
      )}
    >
      <button
        type="button"
        onClick={() => {
          setSelectedDate(parseISO(entry.key));
          setViewMonth(startOfMonth(parseISO(entry.key)));
          if (entry.kind === 'announcement') {
            const announcement = scheduledAnnouncements.find((item) => item.id === entry.id);
            if (announcement) openAnnouncement(announcement);
          }
        }}
        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
      >
        <span className="grid w-9 shrink-0 place-items-center rounded-md bg-muted/70 py-1">
          <span className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
            {format(parseISO(entry.key), 'MMM')}
          </span>
          <span className="text-[13px] font-semibold leading-none text-foreground">
            {format(parseISO(entry.key), 'dd')}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[12.5px] font-semibold text-foreground">{entry.name}</span>
            <Badge
              variant="outline"
              className={cn(
                'shrink-0 text-[9.5px] leading-4',
                entry.kind === 'announcement'
                  ? 'border-violet-300 text-violet-700 dark:border-violet-900/70 dark:text-violet-300'
                  : typeBadgeClass(entry.type)
              )}
            >
              {entry.kind === 'announcement' ? 'Announcement' : holidayTypeShortLabel(entry.type)}
            </Badge>
          </span>
          <span className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
            {format(parseISO(entry.key), 'EEEE')}
            {entry.description ? ` · ${entry.description}` : ''}
          </span>
        </span>
      </button>

      {entry.kind === 'holiday' && entry.holiday && canManage && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-primary"
          aria-label={`Edit or remove ${entry.name}`}
          onClick={() => openForm(entry.holiday, parseISO(entry.key))}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );

  const monthList = (
    <div className={cn('space-y-1.5 overflow-y-auto pr-1', isPanel ? 'max-h-[260px]' : 'max-h-[340px]')}>
      {monthEntries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border/70 py-8 text-center text-[11.5px] text-muted-foreground">
          {query || typeFilter !== 'all'
            ? 'No holidays match this filter.'
            : 'No holidays this month.'}
        </p>
      ) : (
        monthEntries.map((entry) => renderRow(entry, `${entry.kind}-${entry.id}-${entry.key}`))
      )}
    </div>
  );

  const yearList = (
    <div className={cn('space-y-3 overflow-y-auto pr-1', isPanel ? 'max-h-[300px]' : 'max-h-[400px]')}>
      {yearHolidays.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border/70 py-8 text-center text-[11.5px] text-muted-foreground">
          No holidays for {viewYear}.{' '}
          {canManage ? 'Use “PH holiday presets” to load the default Philippine calendar.' : ''}
        </p>
      ) : (
        Array.from({ length: 12 }).map((_, monthIndex) => {
          const items = yearHolidays.filter(
            (holiday) => getMonth(parseISO(holiday.key)) === monthIndex
          );
          if (items.length === 0) return null;
          return (
            <div key={monthIndex} className="space-y-1.5">
              <p className="px-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {format(new Date(viewYear, monthIndex, 1), 'MMMM')} · {items.length}
              </p>
              {items.map((holiday) =>
                renderRow(
                  {
                    id: holiday.id,
                    key: holiday.key,
                    name: holiday.name,
                    description: holiday.description,
                    type: holiday.type,
                    kind: 'holiday' as const,
                    holiday,
                  },
                  `year-${holiday.id}`
                )
              )}
            </div>
          );
        })
      )}
    </div>
  );

  const body = (
    <div
      className={cn(
        'min-w-0',
        isPanel ? 'flex flex-col gap-2.5' : 'grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]'
      )}
    >
      <div className="min-w-0 space-y-2.5">
        {nextHolidayCard}
        {calendarBlock}
      </div>
      <div className="min-w-0 space-y-2.5">
        {selectedDayCard}
        {toolbar}
        {secondaryActions}
        <div className="flex items-center justify-between gap-2">{tabs}</div>
        {activeTab === 'month' ? monthList : yearList}
      </div>
    </div>
  );

  const sheets = (
    <>
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit holiday' : 'Add holiday'}</DialogTitle>
            <DialogDescription>
              These dates drive payroll premiums, attendance and the calendar. Statutory Philippine
              holidays are included automatically.
            </DialogDescription>
            {!editingId && formExisting?.isPreset && (
              <p className="rounded-md border border-border/70 bg-muted/40 px-2.5 py-1.5 text-[11px] leading-snug text-muted-foreground">
                {formExisting.name} is a statutory preset. Saving stores your own copy for this date, which
                replaces the preset.
              </p>
            )}
          </DialogHeader>
          <div className="space-y-3 py-3">
            <div className="space-y-1.5">
              <Label htmlFor="holiday-date">Date</Label>
              <Input
                id="holiday-date"
                type="date"
                value={formDate}
                onChange={(event) => setFormDate(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="holiday-name">Holiday name</Label>
              <Input
                id="holiday-name"
                value={formName}
                onChange={(event) => setFormName(event.target.value)}
                placeholder="e.g. Eid'l Fitr"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="holiday-type">Holiday type</Label>
              <Select value={formType} onValueChange={(value) => setFormType(value as Holiday['type'])}>
                <SelectTrigger id="holiday-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Regular">Regular holiday</SelectItem>
                  <SelectItem value="Special Non-working">Special non-working day</SelectItem>
                  <SelectItem value="Company Holiday">Company holiday</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] leading-snug text-muted-foreground">{PH_HOLIDAY_PAY_NOTE[formType]}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="holiday-description">Note (optional)</Label>
              <Textarea
                id="holiday-description"
                value={formDescription}
                onChange={(event) => setFormDescription(event.target.value)}
                placeholder="Proclamation number, company memo, or anything HR should know."
                className="min-h-[70px]"
              />
            </div>
          </div>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <div>
              {existingForForm && editingId && (
                <Button type="button" variant="destructive" onClick={handleDeleteHoliday} disabled={saving}>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </Button>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleSaveHoliday} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={announcementOpen} onOpenChange={setAnnouncementOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedAnnouncement?.title}</DialogTitle>
            <DialogDescription>
              Announcement for{' '}
              {selectedAnnouncement?.scheduledAt
                ? format(parseISO(selectedAnnouncement.scheduledAt), 'MMMM dd, yyyy')
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto py-4">
            {selectedAnnouncement?.imageUrl && (
              <Image
                src={selectedAnnouncement.imageUrl}
                alt={selectedAnnouncement.title}
                width={600}
                height={300}
                className="mb-4 rounded-md object-cover"
                data-ai-hint="announcement image"
              />
            )}
            <p className="whitespace-pre-wrap text-sm">{selectedAnnouncement?.content}</p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );

  if (isPanel) {
    return (
      <div className="min-w-0">
        {body}
        {sheets}
      </div>
    );
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>Company Calendar & Holidays</CardTitle>
            <CardDescription className="mt-1">
              {canManage
                ? 'Add, edit or delete holidays — these dates drive payroll premiums and attendance.'
                : 'Company-wide holidays and announcements. Contact an administrator to make changes.'}
            </CardDescription>
          </div>
          <Badge variant="outline" className="shrink-0 text-[10.5px]">
            {holidayList.filter((holiday) => holiday.key.startsWith(`${viewYear}-`)).length} holidays in {viewYear}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="min-w-0">
        {body}
        {sheets}
      </CardContent>
    </Card>
  );
}
