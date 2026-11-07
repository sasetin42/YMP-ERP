'use client';

import { useEffect, useState } from 'react';
import { Building2, ShieldCheck, Clock3, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AuthShellProps {
  title: string;
  subtitle: string;
  eyebrow?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}

const highlights = [
  { icon: ShieldCheck, title: 'Role-based access', copy: 'Granular permissions for every department.' },
  { icon: Clock3, title: 'Live operations', copy: 'Attendance, production and sales in real time.' },
  { icon: Lock, title: 'Compliance ready', copy: 'BIR-aligned accounting and statutory reports.' },
];

export function AuthShell({ title, subtitle, eyebrow = 'Secure sign in', children, footer, wide }: AuthShellProps) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-[hsl(223_47%_8%)] lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="absolute inset-0 bg-[linear-gradient(150deg,hsl(223_47%_9%)_0%,hsl(221_76%_22%)_52%,hsl(213_90%_40%)_100%)]" />
        <div className="absolute inset-0 brand-grid opacity-60" />
        <div className="absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        <div className="absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-emerald-400/10 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 ring-1 ring-inset ring-white/20 backdrop-blur">
            <Building2 className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-[15px] font-semibold leading-tight text-white">Yamashita Mold Philippines</p>
            <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-sky-200/70">Enterprise Resource Planning</p>
          </div>
        </div>

        <div className="relative max-w-lg space-y-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-100/80 backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.5)]" />
            All systems operational
          </span>
          <h2 className="text-[40px] font-semibold leading-[1.08] tracking-tight text-white">
            Every operation.<br />
            <span className="bg-gradient-to-r from-sky-200 to-emerald-200 bg-clip-text text-transparent">One workspace.</span>
          </h2>
          <p className="max-w-md text-[15px] leading-relaxed text-sky-100/70">
            Payroll, attendance, accounting, inventory and manufacturing — unified in a single control center built for Yamashita Mold Philippines.
          </p>

          <ul className="space-y-3 pt-2">
            {highlights.map((item) => (
              <li key={item.title} className="flex items-start gap-3">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[0.08] ring-1 ring-inset ring-white/10">
                  <item.icon className="h-4 w-4 text-sky-200" />
                </span>
                <span>
                  <span className="block text-[13px] font-semibold text-white">{item.title}</span>
                  <span className="block text-[12px] text-sky-100/55">{item.copy}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-end justify-between gap-6 border-t border-white/10 pt-6">
          {now ? (
            <div>
              <p className="text-4xl font-light tabular-nums tracking-tight text-white">
                {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
              </p>
              <p className="mt-1 text-[12px] text-sky-100/60">
                {now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="h-10 w-32 rounded bg-white/10" />
              <div className="h-4 w-44 rounded bg-white/5" />
            </div>
          )}
          <p className="text-[10px] uppercase tracking-[0.2em] text-sky-100/30">v1.0 · Secure</p>
        </div>
      </aside>

      {/* Form panel */}
      <main className="relative flex min-h-[100dvh] min-w-0 items-center justify-center bg-background px-3 py-6 sm:px-8 sm:py-10">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_50%_at_50%_0%,hsl(var(--primary)/0.07),transparent_70%)]" />
        <div className="relative w-full min-w-0 max-w-[430px]">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-primary to-[hsl(213_90%_48%)] shadow-md shadow-primary/25">
              <Building2 className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <p className="text-[14px] font-semibold leading-tight text-foreground">Yamashita Mold Philippines</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">ERP Suite</p>
            </div>
          </div>

          <div className={cn(
            "rounded-2xl border border-border/70 bg-card p-5 shadow-elevated sm:p-8",
            wide && "sm:p-9"
          )}>
            <div className="mb-6 space-y-1.5">
              <span className="eyebrow inline-flex items-center gap-1.5 rounded-md bg-primary/[0.07] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-primary ring-1 ring-inset ring-primary/15">
                {eyebrow}
              </span>
              <h1 className="pt-1 text-[22px] font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{subtitle}</p>
            </div>
            {children}
          </div>

          {footer}
        </div>
      </main>
    </div>
  );
}
