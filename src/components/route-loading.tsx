import Image from 'next/image';
import { cn } from '@/lib/utils';

const COMPANY_SHORT = 'Yamashita Mold Philippines';

type RouteLoadingProps = {
  /**
   * `full` covers the viewport (root route fallback).
   * `panel` fills the dashboard content area and keeps the shell visible.
   */
  variant?: 'full' | 'panel';
  title?: string;
  description?: string;
};

function BrandLoader({
  compact = false,
  title,
  description,
}: {
  compact?: boolean;
  title: string;
  description: string;
}) {
  return (
    <div className="relative flex flex-col items-center text-center">
      <div className={cn('relative mb-5 grid place-items-center', compact ? 'h-16 w-16' : 'h-20 w-20')}>
        <div className="absolute inset-0 rounded-2xl bg-primary/20 blur-xl" />
        <div
          className={cn(
            'relative grid place-items-center overflow-hidden rounded-2xl bg-white shadow-lg shadow-primary/20 ring-1 ring-border/60',
            compact ? 'h-14 w-14 p-2' : 'h-16 w-16 p-2.5'
          )}
        >
          <Image
            src="/ymp_logo_blue.png"
            alt=""
            width={64}
            height={64}
            priority
            className="h-full w-full object-contain"
          />
        </div>
        <span className="pointer-events-none absolute -inset-1.5 rounded-3xl border border-primary/25 animate-brand-ring" />
      </div>

      <p
        className={cn(
          'font-semibold tracking-tight text-foreground',
          compact ? 'text-[13.5px]' : 'text-[15px]'
        )}
      >
        {title}
      </p>
      <p className="mt-1 max-w-[280px] text-[11.5px] leading-relaxed text-muted-foreground">
        {description}
      </p>

      <div
        role="progressbar"
        aria-label={title}
        aria-busy="true"
        className="relative mt-4 h-1.5 w-44 overflow-hidden rounded-full bg-muted ring-1 ring-inset ring-border/60"
      >
        <span className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-gradient-to-r from-primary/30 via-primary to-sky-400 animate-progress-indeterminate" />
      </div>
    </div>
  );
}

/**
 * Default loading screen for route segments. Deliberately free of client
 * JavaScript and data access so it paints on the very first frame of a
 * navigation, before any page chunk has been parsed.
 */
export function RouteLoading({
  variant = 'panel',
  title = 'Loading module',
  description = 'Preparing this screen and its latest records…',
}: RouteLoadingProps) {
  if (variant === 'full') {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-background">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_45%_at_50%_10%,hsl(var(--primary)/0.14),transparent_70%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(to_right,hsl(var(--border))_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--border))_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_45%,black,transparent_75%)]" />

        <div className="relative px-6">
          <BrandLoader title={title} description={description} />
        </div>

        <p className="absolute inset-x-0 bottom-6 text-center text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
          {COMPANY_SHORT} · ERP
        </p>
      </div>
    );
  }

  return (
    <div
      className="flex min-h-[calc(100vh-12rem)] flex-col items-center justify-center gap-8 py-10"
      aria-busy="true"
      aria-live="polite"
    >
      <BrandLoader compact title={title} description={description} />

      {/* Shape preview so the incoming layout does not jump into place. */}
      <div className="w-full max-w-3xl space-y-3" aria-hidden="true">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div
              key={index}
              className="h-[74px] animate-pulse rounded-xl border border-border/60 bg-card/70"
            />
          ))}
        </div>
        <div className="h-44 animate-pulse rounded-xl border border-border/60 bg-card/70" />
      </div>
    </div>
  );
}
