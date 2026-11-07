'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Clock, LogIn, QrCode, UserCheck, UserX, Users } from 'lucide-react';

interface KioskScreensaverProps {
  active: boolean;
  onDismiss: () => void;
  stats?: { present: number; late: number; absent: number; total: number };
  /** Per-department attendance used by the summary breakdown. */
  departments?: { name: string; total: number; present: number; late: number; absent: number }[];
  /** Seconds the shift summary stays up before the clock screen (0 skips it). */
  summarySeconds?: number;
}

/**
 * Idle takeover for kiosk mode. It first shows a shift summary (checked in,
 * late, absent and completion) and then settles into a large clock with YMP
 * branding. Any tap, key press or scan wakes the terminal.
 */
export function KioskScreensaver({
  active,
  onDismiss,
  stats,
  departments = [],
  summarySeconds = 20,
}: KioskScreensaverProps) {
  const [phase, setPhase] = React.useState<'summary' | 'clock'>('summary');
  const [remaining, setRemaining] = React.useState(summarySeconds);
  const [now, setNow] = React.useState<Date | null>(null);

  // Summary phase, then hand over to the clock.
  React.useEffect(() => {
    if (!active) {
      setPhase('summary');
      setRemaining(summarySeconds);
      return;
    }

    if (summarySeconds <= 0) {
      setPhase('clock');
      setRemaining(0);
      return;
    }

    setPhase('summary');
    setRemaining(summarySeconds);

    const timer = window.setInterval(() => {
      setRemaining((value) => {
        if (value <= 1) {
          window.clearInterval(timer);
          setPhase('clock');
          return 0;
        }
        return value - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [active, summarySeconds]);

  React.useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!active) return null;

  const time = now ?? new Date();
  const total = stats?.total ?? 0;
  const present = stats?.present ?? 0;
  const late = stats?.late ?? 0;
  const absent = stats?.absent ?? 0;
  const completion = total > 0 ? Math.round((present / total) * 100) : 0;

  const timeText = time.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const dateText = time.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
      onClick={onDismiss}
      onTouchStart={onDismiss}
      className="absolute inset-0 z-[85] flex cursor-pointer flex-col items-center justify-center overflow-y-auto overflow-x-hidden bg-background px-6 py-8 text-center dark:bg-[#050505]"
      aria-label="Kiosk idle screen — tap to continue"
    >
      {/* Ambient brand glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-[70vmin] w-[70vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-[120px] dark:bg-primary/15" />
        <div className="absolute left-[12%] top-[16%] h-[34vmin] w-[34vmin] rounded-full bg-emerald-500/[0.07] blur-[110px] dark:bg-emerald-500/10" />
        <div className="absolute bottom-[10%] right-[10%] h-[30vmin] w-[30vmin] rounded-full bg-sky-500/[0.07] blur-[110px] dark:bg-sky-500/10" />
      </div>

      {/* Brand */}
      <div className="relative z-10 mb-6 flex items-center gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-2xl border border-border/70 bg-card/80 text-primary shadow-sm ring-1 ring-primary/10 dark:border-white/10 dark:bg-white/[0.06]">
          <QrCode className="h-5 w-5" />
        </div>
        <div className="text-left">
          <p className="text-[12px] font-bold uppercase tracking-[0.34em] text-foreground">YMP Attendance</p>
          <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
            QR Attendance Terminal
          </p>
        </div>
      </div>

      {phase === 'summary' ? (
        <motion.div
          key="summary"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative z-10 w-full max-w-4xl"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-muted-foreground">
            Shift Summary
          </p>
          <h2 className="mt-2 text-[clamp(1.5rem,3.2vw,2.6rem)] font-semibold tracking-tight text-foreground">
            {dateText}
          </h2>
          <p className="mt-1 font-mono text-sm tabular-nums text-muted-foreground">{timeText}</p>

          <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="rounded-2xl border border-success/25 bg-success/[0.07] px-4 py-5">
              <div className="flex items-center justify-center gap-2 text-success">
                <LogIn className="h-4 w-4" />
                <span className="text-[10px] font-bold uppercase tracking-[0.18em]">Checked In</span>
              </div>
              <p className="mt-2 font-semibold text-[clamp(2rem,4.5vw,3.25rem)] leading-none tabular-nums text-foreground">
                {present}
              </p>
            </div>
            <div className="rounded-2xl border border-warning/25 bg-warning/[0.07] px-4 py-5">
              <div className="flex items-center justify-center gap-2 text-warning">
                <Clock className="h-4 w-4" />
                <span className="text-[10px] font-bold uppercase tracking-[0.18em]">Late</span>
              </div>
              <p className="mt-2 font-semibold text-[clamp(2rem,4.5vw,3.25rem)] leading-none tabular-nums text-foreground">
                {late}
              </p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-muted/40 px-4 py-5">
              <div className="flex items-center justify-center gap-2 text-muted-foreground">
                <UserX className="h-4 w-4" />
                <span className="text-[10px] font-bold uppercase tracking-[0.18em]">Absent</span>
              </div>
              <p className="mt-2 font-semibold text-[clamp(2rem,4.5vw,3.25rem)] leading-none tabular-nums text-foreground">
                {absent}
              </p>
            </div>
          </div>

          <div className="mt-6 rounded-2xl border border-border/70 bg-card/70 px-5 py-4 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <Users className="h-3.5 w-3.5" /> Workforce attendance
              </span>
              <span className="tabular-nums text-foreground/80">
                {present} / {total} · {completion}%
              </span>
            </div>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-muted">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${completion}%` }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="h-3 w-3 text-success" /> {present} checked in
              </span>
              <span className="inline-flex items-center gap-1.5">
                <UserX className="h-3 w-3 text-muted-foreground" /> {absent} absent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3 w-3 text-warning" /> {late} late
              </span>
            </div>
          </div>

          {departments.length > 0 && (
            <div className="mt-4 rounded-2xl border border-border/70 bg-card/60 p-3 text-left backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.02]">
              <div className="mb-2 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                <span>Department breakdown</span>
                <span className="tabular-nums">Present / Total</span>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {departments.slice(0, 6).map((dept) => {
                  const ratio = dept.total > 0 ? Math.round((dept.present / dept.total) * 100) : 0;
                  return (
                    <div
                      key={dept.name}
                      className="rounded-xl border border-border/60 bg-background/60 px-3 py-2 dark:border-white/5 dark:bg-white/[0.03]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[12px] font-semibold text-foreground/90">{dept.name}</span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                          <span className="text-success">{dept.present}</span>
                          <span className="opacity-40"> / </span>
                          {dept.total}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-emerald-500/80 transition-all"
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-[10px] font-semibold tabular-nums text-destructive/80">
                          {dept.absent} absent
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              {departments.length > 6 && (
                <p className="mt-2 px-1 text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  +{departments.length - 6} more department{departments.length - 6 === 1 ? '' : 's'}
                </p>
              )}
            </div>
          )}

          <div className="mt-6 inline-flex max-w-full items-center gap-2.5 rounded-full border border-border/70 bg-card/70 px-4 py-2 dark:border-white/10 dark:bg-white/[0.05]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Clock screensaver in {remaining}s · tap to return
            </span>
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="clock"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative z-10 flex flex-col items-center"
        >
          <p className="select-none font-mono text-[clamp(3.5rem,11vw,9rem)] font-semibold leading-none tracking-tight text-foreground tabular-nums">
            {timeText}
          </p>
          <p className="mt-4 text-center text-[clamp(0.85rem,1.6vw,1.25rem)] font-medium uppercase tracking-[0.28em] text-muted-foreground">
            {dateText}
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-success/25 bg-success/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-success">
              <LogIn className="h-3.5 w-3.5" /> {present} in
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-warning/25 bg-warning/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-warning">
              <Clock className="h-3.5 w-3.5" /> {late} late
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              <UserX className="h-3.5 w-3.5" /> {absent} absent
            </span>
          </div>

          <div className="mt-10 flex items-center gap-2.5 rounded-full border border-border/70 bg-card/70 px-5 py-2.5 backdrop-blur dark:border-white/10 dark:bg-white/[0.05]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Scan your QR code or tap to continue
            </span>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
