'use client';

import * as React from 'react';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

const COMPANY_NAME = 'YAMASHITA MOLD PHILIPPINES CORPORATION';
const SUBTITLE = 'Initializing ERP System...';

/**
 * Branded startup screen. It deliberately does not subscribe to Firestore:
 * first paint must never depend on a network round-trip. If startup stalls
 * (slow auth, offline storage, blocked cookies) it offers a way out instead
 * of spinning forever.
 */
export function LoadingScreen() {
  const [stalled, setStalled] = React.useState(false);
  const [now, setNow] = React.useState<Date | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setStalled(true), 12000);
    setNow(new Date());
    const clockTimer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(clockTimer);
    };
  }, []);

  const formattedDate = React.useMemo(() => {
    if (!now) return '';
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(now);
  }, [now]);

  const formattedTime = React.useMemo(() => {
    if (!now) return '--:--:-- --';
    return new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(now);
  }, [now]);

  return (
    <div>
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-background">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_45%_at_50%_10%,hsl(var(--primary)/0.12),transparent_70%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(to_right,hsl(var(--border))_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--border))_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_45%,black,transparent_75%)]" />

        <div className="relative flex flex-col items-center px-6">
          {/* Logo container with corporate badge styling */}
          <div className="relative mb-7 grid h-24 w-24 place-items-center">
            <div className="absolute inset-0 rounded-3xl bg-primary/15 blur-xl" />
            <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl bg-white p-2.5 shadow-xl shadow-primary/20 ring-1 ring-border/50">
              <Image
                src="/ymp_logo_blue.png"
                alt="Yamashita Mold Philippines Logo"
                width={68}
                height={68}
                priority
                className="h-full w-full object-contain"
              />
            </div>
            <span className="absolute -inset-1.5 rounded-3xl border border-primary/20 animate-pulse-slow pointer-events-none" />
          </div>

          <h1 className="max-w-md text-center text-lg font-bold tracking-[0.06em] text-foreground sm:text-xl">
            {COMPANY_NAME}
          </h1>
          <p className="mt-2 text-[13px] font-medium text-muted-foreground animate-fade-in" style={{ animationDelay: '0.4s', animationFillMode: 'both' }}>
            {SUBTITLE}
          </p>

          <div
            role="progressbar"
            aria-label="Initializing system"
            aria-busy="true"
            className="relative mt-8 h-2 w-64 overflow-hidden rounded-full bg-muted/80 ring-1 ring-border/60 shadow-inner sm:w-72"
          >
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: '260%' }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-y-0 left-0 w-2/5 rounded-full bg-gradient-to-r from-primary/30 via-primary to-cyan-400 shadow-[0_0_12px_hsl(var(--primary)/0.6)]"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: '340%' }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut', delay: 0.75 }}
              className="absolute inset-y-0 left-0 w-1/4 rounded-full bg-gradient-to-r from-transparent via-sky-400/70 to-transparent"
            />
          </div>

          <div className="mt-6 flex flex-col items-center gap-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card/70 px-3.5 py-1.5 shadow-sm backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-mono text-xs font-semibold tracking-wider text-foreground tabular-nums">
                {formattedTime}
              </span>
              {formattedDate && (
                <>
                  <span className="text-border">•</span>
                  <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
                    {formattedDate}
                  </span>
                </>
              )}
            </div>
          </div>

          {stalled && (
            <div className="mt-8 flex max-w-sm flex-col items-center gap-3 text-center">
              <p className="text-[11px] font-medium leading-relaxed text-muted-foreground">
                Startup is taking longer than expected. Check your connection, then reload or return to sign in.
              </p>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => window.location.reload()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reload
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { window.location.href = '/login'; }}>
                  Sign in
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
