'use client';

import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Activity, Barcode, Bluetooth, ScanBarcode, Trash2, Usb, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { SCAN_OUTCOME_STYLES, type ScanTraceEntry } from '@/lib/scanner-trace';
import type { LogicOwlScan, LogicOwlTrace } from '@/hooks/use-logicowl-scanner';

interface LogicOwlScannerCardProps {
  enabled: boolean;
  lastScan: LogicOwlScan | null;
  lastTrace: LogicOwlTrace | null;
  trace: ScanTraceEntry[];
  scanCount: number;
  keystrokes: number;
  decodedPulse: boolean;
  onToggle: (enabled: boolean) => void;
  /** Sends a typed/pasted code through the same path as a hardware scan. */
  onSubmitCode: (code: string) => void;
  /** Badge code replayed by the self-test (never a real employee code). */
  selfTestCode: string;
  /** Wipes the persisted trace and last-scan history for a fresh shift. */
  onClearTrace: () => void;
  className?: string;
}

const OUTCOME_TONES = {
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  danger: 'bg-destructive/10 text-destructive',
  muted: 'bg-muted text-muted-foreground',
} as const;

/**
 * Live status for the LogicOwl 1D/2D barcode gun wired to this terminal.
 * The device behaves as a keyboard, so this card reports capture state, the last
 * decoded badge, a scan trace that records exactly how far each badge got, raw
 * input diagnostics, a manual capture field and a self-test that replays a
 * badge burst through the real keyboard listener.
 */
export function LogicOwlScannerCard({
  enabled,
  lastScan,
  lastTrace,
  trace,
  scanCount,
  keystrokes,
  decodedPulse,
  onToggle,
  onSubmitCode,
  selfTestCode,
  onClearTrace,
  className,
}: LogicOwlScannerCardProps) {
  const [manualCode, setManualCode] = useState('');
  const [testing, setTesting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  // A stray tap must not wipe the shift's evidence: the first tap only arms the
  // button, the second one clears, and arming expires on its own.
  useEffect(() => {
    if (!confirmClear) return;
    const timer = window.setTimeout(() => setConfirmClear(false), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmClear]);

  const live = enabled;
  const decodedTime = lastScan ? format(new Date(lastScan.at), 'HH:mm:ss') : null;
  const rejectedTrace = !lastScan || lastTrace?.accepted === false ? lastTrace : null;

  const submitManual = () => {
    const code = manualCode.trim();
    if (!code) return;
    onSubmitCode(code);
    setManualCode('');
  };

  /**
   * Replays a badge burst as real keydown events, so the terminal exercises the
   * same listener the physical gun uses — no attendance is recorded.
   */
  const runSelfTest = () => {
    if (testing || typeof window === 'undefined') return;
    setTesting(true);
    let index = 0;
    const step = () => {
      if (index < selfTestCode.length) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: selfTestCode[index], bubbles: true }));
        index += 1;
        window.setTimeout(step, 12);
        return;
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      window.setTimeout(() => setTesting(false), 1400);
    };
    step();
  };

  return (
    <Card
      className={cn(
        'shrink-0 overflow-hidden rounded-2xl border p-0 shadow-card transition-colors duration-300',
        decodedPulse ? 'border-success/40 bg-success/[0.06]' : 'border-border/70 bg-card',
        className,
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20">
          <ScanBarcode className="h-5 w-5" />
          {live && (
            <span className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full border-2 border-card bg-success" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="truncate text-[13px] font-semibold leading-none text-foreground">
              LogicOwl <span className="font-medium text-muted-foreground">Barcode Scanner</span>
            </p>
            <span
              className={cn(
                'shrink-0 rounded-full border px-1.5 py-px text-[8px] font-bold uppercase leading-none tracking-[0.14em]',
                live
                  ? 'border-success/25 bg-success/10 text-success'
                  : 'border-border/70 bg-muted text-muted-foreground',
              )}
            >
              {live ? 'Live' : 'Off'}
            </span>
          </div>

          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Barcode className="h-3 w-3" /> 1D + 2D
            </span>
            <span className="opacity-40">·</span>
            <span className="inline-flex items-center gap-1">
              <Usb className="h-3 w-3" /> USB
            </span>
            <span className="opacity-40">·</span>
            <span className="inline-flex items-center gap-1">
              <Bluetooth className="h-3 w-3" /> Bluetooth HID
            </span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {confirmClear ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setConfirmClear(false);
                onClearTrace();
              }}
              title="Tap again to erase the scan trace and last-scan history"
              aria-label="Confirm clearing scan trace and last-scan history"
              className="h-7 animate-pulse rounded-lg px-2 text-[10px] font-bold uppercase tracking-wide"
            >
              Clear?
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setConfirmClear(true)}
              title="Clear the scan trace and last-scan history on this terminal"
              aria-label="Clear scan trace and last-scan history"
              className="h-7 w-7 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
          <Switch
            checked={enabled}
            onCheckedChange={onToggle}
            aria-label="Enable LogicOwl barcode scanner"
            className="shrink-0"
          />
        </div>
      </div>

      {/* Capture field: always a valid keyboard target for the gun. */}
      <div className="flex items-center gap-2 border-t border-border/60 px-3 py-2">
        <Input
          value={manualCode}
          onChange={(event) => setManualCode(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submitManual();
            }
          }}
          placeholder={live ? 'Scanner target — scan or type a badge, then Enter' : 'Scanner off'}
          disabled={!live}
          aria-label="LogicOwl scan target"
          data-logicowl-capture="true"
          className="h-8 min-w-0 flex-1 rounded-lg text-[12px]"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={runSelfTest}
          disabled={!live || testing}
          className="h-8 shrink-0 gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold"
          title="Replays a simulated badge burst through the scanner listener — no attendance is recorded"
        >
          {testing ? <Activity className="h-3.5 w-3.5 animate-pulse" /> : <Zap className="h-3.5 w-3.5" />}
          {testing ? 'Testing…' : 'Self-test'}
        </Button>
      </div>

      <div className="flex items-center gap-2 border-t border-border/60 bg-muted/30 px-3 py-2">
        {lastScan ? (
          <>
            <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Last scan
            </span>
            <code className="min-w-0 flex-1 truncate rounded-md border border-border/60 bg-card px-2 py-1 font-mono text-[11px] font-semibold text-foreground">
              {lastScan.code}
            </code>
            <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
              {decodedTime}
            </span>
            <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-primary">
              {scanCount}
            </span>
          </>
        ) : rejectedTrace ? (
          <p className="min-w-0 flex-1 truncate text-[10px] font-medium text-warning">
            Input received ({rejectedTrace.text}) but it is not a valid badge code.
          </p>
        ) : (
          <p className="truncate text-[10px] font-medium text-muted-foreground">
            {live
              ? keystrokes > 0
                ? `${keystrokes} keystrokes captured — waiting for a complete badge.`
                : 'No key input yet — set the gun to HID keyboard mode (not virtual COM).'
              : 'Scanner capture is paused. Switch it on to accept barcode badges.'}
          </p>
        )}
      </div>

      {/* Scan trace: raw payload → resolved employee → attendance outcome. */}
      {trace.length > 0 && (
        <div className="border-t border-border/60">
          <div className="flex items-center justify-between px-3 pb-1 pt-1.5">
            <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Scan trace
            </span>
            <span className="text-[9px] font-semibold text-muted-foreground">latest {trace.length}</span>
          </div>
          <ul className="max-h-[116px] space-y-px overflow-y-auto px-1.5 pb-1.5">
            {trace.map((entry) => {
              const style = SCAN_OUTCOME_STYLES[entry.outcome];
              return (
                <li
                  key={entry.id}
                  title={entry.detail}
                  className="flex items-center gap-1.5 rounded-md px-1.5 py-1 odd:bg-muted/40"
                >
                  <span
                    className={cn(
                      'shrink-0 rounded px-1 py-px text-[8px] font-bold uppercase leading-none tracking-wide',
                      OUTCOME_TONES[style.tone],
                    )}
                  >
                    {style.label}
                  </span>
                  <code className="min-w-0 flex-1 truncate font-mono text-[10px] font-semibold text-foreground">
                    {entry.raw}
                  </code>
                  <span className="hidden min-w-0 max-w-[42%] truncate text-[10px] text-muted-foreground sm:block">
                    {entry.employeeName || entry.detail || '—'}
                  </span>
                  <span className="shrink-0 font-mono text-[9px] tabular-nums text-muted-foreground">
                    {format(new Date(entry.at), 'HH:mm:ss')}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
