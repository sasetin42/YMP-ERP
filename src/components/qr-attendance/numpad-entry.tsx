'use client';

import { useState } from 'react';
import { Check, Delete, Hash, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface NumpadEntryProps {
  /** Routes a typed employee number through the same attendance pipeline as a scan. */
  onSubmit: (value: string) => Promise<void>;
  className?: string;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Keypad for a damaged or forgotten badge. The number is submitted exactly the
 * way a scanner payload is, so the resolver, shift validation, sessions and the
 * live feed all behave identically.
 */
export function NumpadEntry({ onSubmit, className }: NumpadEntryProps) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  const press = (digit: string) => {
    setValue((prev) => (prev.length >= 12 ? prev : prev + digit));
  };

  const submit = async () => {
    const code = value.trim();
    if (!code || busy) return;
    setBusy(true);
    try {
      await onSubmit(code);
      setValue('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn('mx-auto w-full max-w-md', className)}>
      <Card className="space-y-4 rounded-3xl border-border/70 bg-card p-5 shadow-card sm:p-6">
        <div className="space-y-1 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/20">
            <Hash className="h-6 w-6" />
          </div>
          <h2 className="text-base font-semibold text-foreground sm:text-lg">Touchscreen keypad</h2>
          <p className="text-xs text-muted-foreground">
            Enter the employee number when a badge is forgotten or damaged.
          </p>
        </div>

        <div className="rounded-2xl border border-border/70 bg-[#071426] p-4 text-center shadow-inner">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-300">Employee number</p>
          <p className="mt-1 flex min-h-[36px] items-center justify-center font-mono text-2xl font-bold tracking-widest text-white sm:text-3xl">
            {value || <span className="text-white/25">EMP-XXXX</span>}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {DIGITS.map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => press(digit)}
              className="rounded-2xl border border-border/70 bg-muted/60 py-3.5 text-lg font-bold text-foreground transition-all hover:bg-muted active:scale-95 sm:py-4"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setValue('')}
            disabled={!value}
            className="rounded-2xl border border-destructive/25 bg-destructive/10 py-3.5 text-[11px] font-bold uppercase tracking-wider text-destructive transition-all hover:bg-destructive/15 active:scale-95 disabled:opacity-40 sm:py-4"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => press('0')}
            className="rounded-2xl border border-border/70 bg-muted/60 py-3.5 text-lg font-bold text-foreground transition-all hover:bg-muted active:scale-95 sm:py-4"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setValue((prev) => prev.slice(0, -1))}
            disabled={!value}
            aria-label="Delete last digit"
            className="grid place-items-center rounded-2xl border border-border/70 bg-muted/60 py-3.5 text-foreground transition-all hover:bg-muted active:scale-95 disabled:opacity-40 sm:py-4"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <Button
          type="button"
          onClick={submit}
          disabled={!value.trim() || busy}
          className="mt-1 h-12 w-full gap-2 rounded-2xl text-base font-semibold shadow-md shadow-primary/20"
        >
          {busy ? (
            <>
              <RefreshCw className="h-5 w-5 animate-spin" /> Verifying…
            </>
          ) : (
            <>
              <Check className="h-5 w-5" /> Confirm &amp; record attendance
            </>
          )}
        </Button>
      </Card>
    </div>
  );
}
