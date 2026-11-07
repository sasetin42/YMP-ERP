'use client';

import * as React from 'react';
import { Building2, RefreshCw } from 'lucide-react';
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

  React.useEffect(() => {
    const timer = window.setTimeout(() => setStalled(true), 12000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_45%_at_50%_10%,hsl(var(--primary)/0.10),transparent_70%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(to_right,hsl(var(--border))_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--border))_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_45%,black,transparent_75%)]" />

      <div className="relative flex flex-col items-center px-6">
        <div className="relative mb-7 grid h-20 w-20 place-items-center">
          <div className="absolute inset-0 rounded-2xl bg-primary/10 blur-xl" />
          <div className="relative grid h-16 w-16 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-primary to-[hsl(213_90%_48%)] shadow-lg shadow-primary/30">
            <Building2 className="h-8 w-8 text-primary-foreground" />
          </div>
          <span className="absolute -inset-1.5 rounded-3xl border border-primary/15 animate-pulse-slow" />
        </div>

        <h1 className="max-w-md text-center text-lg font-semibold tracking-[0.06em] text-foreground sm:text-xl">
          {COMPANY_NAME}
        </h1>
        <p className="mt-2 text-[13px] text-muted-foreground animate-fade-in" style={{ animationDelay: '0.4s', animationFillMode: 'both' }}>
          {SUBTITLE}
        </p>

        <div className="mt-8 h-1.5 w-60 overflow-hidden rounded-full bg-muted shimmer-line">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-primary/40 via-primary to-primary/40 animate-float-soft" />
        </div>

        <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.22em] text-muted-foreground/60">
          Enterprise Resource Planning
        </p>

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
  );
}
