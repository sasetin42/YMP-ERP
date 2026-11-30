'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { differenceInCalendarDays, format, parseISO, startOfDay } from 'date-fns';
import {
  ArrowRight,
  CalendarDays,
  LayoutGrid,
  Search,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';

import { HolidayCalendar } from '@/components/holiday-calendar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCollection } from '@/lib/firestore';
import type { Holiday } from '@/lib/holidayData';
import { startNavigation } from '@/lib/navigation';
import { cn } from '@/lib/utils';

export interface QuickActionLink {
  href: string;
  label: string;
  /** Menu group the link belongs to, e.g. "Accounting". */
  group: string;
  icon?: LucideIcon;
}

export interface QuickActionsFabProps {
  links: QuickActionLink[];
}

const GROUP_ICONS: Record<string, LucideIcon> = {
  Personal: LayoutGrid,
  'Core operations': LayoutGrid,
  'Sales & procurement': LayoutGrid,
  Operations: LayoutGrid,
  Administration: LayoutGrid,
  Settings: LayoutGrid,
};

/**
 * Floating Quick Actions launcher.
 *
 * One tap opens a panel with a searchable index of every module this account
 * may open plus the full Company Calendar & Holidays module, so HR can add a
 * holiday or check the next non-working day without leaving the current page.
 */
export function QuickActionsFab({ links }: QuickActionsFabProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: holidays } = useCollection<Holiday>('holidays');

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'shortcuts' | 'calendar'>('shortcuts');
  const [query, setQuery] = useState('');
  const [today, setToday] = useState<Date | null>(null);
  // The panel is anchored above the button, so its height comes from the real
  // window height. Viewport units (`dvh`/`vh`) report the emulated window size in
  // some embedded browsers and let the panel grow past the top of the screen.
  const [panelHeight, setPanelHeight] = useState(560);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setToday(new Date());
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    // 56px button + 12px gap + bottom offset + a little breathing room above.
    const updatePanelHeight = () =>
      setPanelHeight(Math.max(260, Math.min(window.innerHeight - 104, 560)));

    updatePanelHeight();
    window.addEventListener('resize', updatePanelHeight);
    window.addEventListener('orientationchange', updatePanelHeight);
    return () => {
      window.removeEventListener('resize', updatePanelHeight);
      window.removeEventListener('orientationchange', updatePanelHeight);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          '[data-radix-popper-content-wrapper], [data-radix-portal], [role="listbox"], [role="option"], [role="dialog"], [role="alertdialog"], [role="menu"]'
        )
      ) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const hasOpenOverlay = Boolean(
          document.querySelector(
            '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="listbox"][data-state="open"]'
          )
        );
        if (!hasOpenOverlay) setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'q') {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    if (open && tab === 'shortcuts') {
      const id = window.setTimeout(() => searchRef.current?.focus(), 80);
      return () => window.clearTimeout(id);
    }
  }, [open, tab]);

  const holidayList = useMemo(
    () =>
      (holidays || [])
        .filter((holiday) => holiday.date)
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date))),
    [holidays]
  );

  const todayKey = today ? format(today, 'yyyy-MM-dd') : '';
  const todayHoliday = todayKey ? holidayList.find((holiday) => holiday.date === todayKey) : undefined;
  const nextHoliday = todayKey ? holidayList.find((holiday) => holiday.date >= todayKey) : undefined;
  const daysToNext =
    nextHoliday && today ? differenceInCalendarDays(parseISO(nextHoliday.date), startOfDay(today)) : null;
  const isHolidaySoon = daysToNext !== null && daysToNext <= 7;

  const statusText = todayHoliday
    ? `Holiday today · ${todayHoliday.name}`
    : nextHoliday
      ? `Next holiday: ${nextHoliday.name}${daysToNext === 0 ? ' · today' : daysToNext !== null ? ` · in ${daysToNext}d` : ''}`
      : 'Jump to any module or manage the company calendar';

  const filteredLinks = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return links;
    return links.filter((link) => `${link.label} ${link.group}`.toLowerCase().includes(term));
  }, [links, query]);

  const groupedLinks = useMemo(() => {
    const groups = new Map<string, QuickActionLink[]>();
    filteredLinks.forEach((link) => {
      const bucket = groups.get(link.group) || [];
      bucket.push(link);
      groups.set(link.group, bucket);
    });
    return Array.from(groups.entries());
  }, [filteredLinks]);

  const navigate = useCallback(
    (href: string, label: string) => {
      startNavigation(href, label);
      setOpen(false);
      setQuery('');
      router.push(href);
    },
    [router]
  );

  // The QR scanner runs full-screen for kiosk terminals; a launcher would sit on
  // top of the camera view, so it is hidden on that screen only.
  if (pathname?.startsWith('/dashboard/qr-attendance')) return null;

  return (
    <div ref={containerRef} className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      <AnimatePresence>
        {open && (
          <motion.div
            key="quick-actions-panel"
            role="dialog"
            aria-label="Quick actions"
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{ height: `${panelHeight}px` }}
            className="flex min-h-0 w-[min(430px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-border/70 bg-card/95 shadow-[0_30px_80px_-24px_rgba(2,6,23,0.45)] backdrop-blur-xl"
          >
            <div className="relative shrink-0 overflow-hidden border-b border-border/70 bg-gradient-to-br from-sky-500/12 via-card to-card px-3.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-sm shadow-blue-900/25">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[13.5px] font-semibold leading-tight text-foreground">Quick actions</p>
                    <p className="truncate text-[11px] leading-snug text-muted-foreground">{statusText}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0 text-muted-foreground"
                  aria-label="Close quick actions"
                  onClick={() => setOpen(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="mt-2.5 inline-flex w-full rounded-lg bg-muted/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setTab('shortcuts')}
                  aria-pressed={tab === 'shortcuts'}
                  className={cn(
                    'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11.5px] font-medium transition-colors',
                    tab === 'shortcuts' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Shortcuts
                </button>
                <button
                  type="button"
                  onClick={() => setTab('calendar')}
                  aria-pressed={tab === 'calendar'}
                  className={cn(
                    'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11.5px] font-medium transition-colors',
                    tab === 'calendar' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Calendar & holidays
                </button>
              </div>
            </div>

            {tab === 'shortcuts' ? (
              <>
                <div className="shrink-0 border-b border-border/60 p-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      ref={searchRef}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Search modules, e.g. payroll, calendar…"
                      aria-label="Search quick actions"
                      className="h-9 pl-8 text-[12.5px]"
                    />
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                  {groupedLinks.length === 0 ? (
                    <p className="px-3 py-10 text-center text-[12px] text-muted-foreground">
                      No module matches “{query.trim()}”.
                    </p>
                  ) : (
                    groupedLinks.map(([group, groupLinks]) => {
                      const GroupIcon = GROUP_ICONS[group] ?? LayoutGrid;
                      return (
                        <div key={group} className="mb-1.5">
                          <p className="flex items-center gap-1.5 px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/80">
                            <GroupIcon className="h-3 w-3" />
                            {group}
                          </p>
                          {groupLinks.map((link) => {
                            const Icon = link.icon ?? GroupIcon;
                            return (
                              <button
                                key={link.href}
                                type="button"
                                onClick={() => navigate(link.href, link.label)}
                                className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-primary/[0.06] focus-visible:bg-primary/[0.06] focus-visible:outline-none"
                              >
                                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
                                  <Icon className="h-3.5 w-3.5" />
                                </span>
                                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-foreground">
                                  {link.label}
                                </span>
                                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40 transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
                              </button>
                            );
                          })}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                <HolidayCalendar variant="panel" />
              </div>
            )}

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/70 bg-muted/25 px-3 py-2">
              <span className="text-[10px] text-muted-foreground">Alt + Q open · Esc close</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-[11px] font-medium text-primary hover:bg-primary/5 hover:text-primary"
                onClick={() => navigate('/dashboard/calendar', 'Company Calendar')}
              >
                Full calendar
                <ArrowRight className="h-3 w-3" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative">
        {today && (todayHoliday || isHolidaySoon) && (
          <span
            className={cn(
              'absolute -right-1 -top-1 z-10 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-bold text-slate-900 ring-2 ring-background',
              todayHoliday ? 'bg-rose-400' : 'bg-amber-400'
            )}
            aria-hidden
          >
            {todayHoliday ? '!' : ''}
          </span>
        )}

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Quick actions"
          title="Quick actions (Alt+Q)"
          className={cn(
            'group relative grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 via-blue-600 to-blue-700 text-white shadow-[0_18px_40px_-14px_rgba(37,99,235,0.75)] ring-1 ring-inset ring-white/25 transition-all duration-200',
            'hover:scale-[1.04] hover:shadow-[0_22px_46px_-14px_rgba(37,99,235,0.85)] active:scale-95',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            open && 'from-slate-700 via-slate-800 to-slate-900'
          )}
        >
          <span className="pointer-events-none absolute inset-0 rounded-2xl bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.35),transparent_60%)]" />
          <AnimatePresence mode="wait" initial={false}>
            {open ? (
              <motion.span
                key="close"
                initial={{ rotate: -45, opacity: 0 }}
                animate={{ rotate: 0, opacity: 1 }}
                exit={{ rotate: 45, opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="relative"
              >
                <X className="h-6 w-6" />
              </motion.span>
            ) : (
              <motion.span
                key="open"
                initial={{ rotate: 45, opacity: 0 }}
                animate={{ rotate: 0, opacity: 1 }}
                exit={{ rotate: -45, opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="relative"
              >
                <Sparkles className="h-6 w-6" />
              </motion.span>
            )}
          </AnimatePresence>

          <span className="pointer-events-none absolute right-full mr-3 hidden items-center gap-1.5 whitespace-nowrap rounded-lg border border-border/70 bg-card px-2.5 py-1 text-[11px] font-medium text-foreground shadow-sm opacity-0 transition-opacity duration-150 group-hover:opacity-100 sm:flex">
            Quick actions
            <kbd className="rounded border border-border/70 bg-muted px-1 py-0.5 text-[9px] font-semibold text-muted-foreground">
              Alt Q
            </kbd>
          </span>
        </button>
      </div>
    </div>
  );
}
