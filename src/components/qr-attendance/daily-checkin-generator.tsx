'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import QRCode from 'react-qr-code';
import { toPng } from 'html-to-image';
import { CalendarDays, Check, Copy, Download, MapPin, Printer, RefreshCw, ScanBarcode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  DAILY_PASS_SITES,
  buildDailyPass,
  storeDailyPass,
  type DailyPassMode,
} from '@/lib/daily-checkin-code';
import { printImageDataUrl } from '@/lib/qr-print';
import type { TerminalEmployee } from '@/lib/terminal-roster';

interface DailyCheckInGeneratorProps {
  employees: TerminalEmployee[];
  /** Sends the generated pass through the terminal's attendance pipeline. */
  onRecordPass: (payload: string, employeeId: string) => Promise<void>;
  className?: string;
}

function randomNonce(): string {
  return Math.random().toString(36).substring(2, 6).toUpperCase();
}

const MODE_LABELS: Record<DailyPassMode, string> = {
  auto: 'Auto detect (in / out)',
  in: 'Check-in only',
  out: 'Check-out only',
};

/**
 * Daily check-in code generator: a site-level QR poster for a given date.
 *
 * The printed code is a `YMP-CHK-…` pass. The terminal recognises the payload
 * and records it for the employee chosen below, through the same pipeline a
 * badge scan uses.
 */
export function DailyCheckInGenerator({ employees, onRecordPass, className }: DailyCheckInGeneratorProps) {
  const { toast } = useToast();
  const posterRef = useRef<HTMLDivElement>(null);

  const [mounted, setMounted] = useState(false);
  const [date, setDate] = useState('');
  const [siteId, setSiteId] = useState('all_sites');
  const [mode, setMode] = useState<DailyPassMode>('auto');
  const [nonce, setNonce] = useState(randomNonce);
  const [autoRotate, setAutoRotate] = useState(false);
  const [copied, setCopied] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [busy, setBusy] = useState<'scan' | 'download' | 'print' | null>(null);

  // The poster is built after mount so the server-rendered markup never carries
  // a stale timestamp or a different random token.
  useEffect(() => {
    setDate(format(new Date(), 'yyyy-MM-dd'));
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!employeeId && employees.length > 0) setEmployeeId(employees[0].id);
  }, [employeeId, employees]);

  useEffect(() => {
    if (!autoRotate) return;
    const timer = window.setInterval(() => setNonce(randomNonce()), 60_000);
    return () => window.clearInterval(timer);
  }, [autoRotate]);

  const pass = useMemo(
    () => (mounted && date ? buildDailyPass({ date, siteId, mode, nonce }) : null),
    [mounted, date, siteId, mode, nonce],
  );

  useEffect(() => {
    if (pass) storeDailyPass(pass);
  }, [pass]);

  const payload = pass ? JSON.stringify(pass) : '';
  const dateLabel = date ? format(new Date(`${date}T00:00:00`), 'PPP') : '';

  const copyCode = async () => {
    if (!pass) return;
    try {
      await navigator.clipboard.writeText(pass.daily_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      toast({ title: 'Code copied', description: pass.daily_code });
    } catch {
      toast({ variant: 'destructive', title: 'Copy failed', description: 'Select the code and copy it manually.' });
    }
  };

  const exportPoster = async (target: 'download' | 'print') => {
    if (!posterRef.current || !pass) return;
    setBusy(target);
    try {
      const dataUrl = await toPng(posterRef.current, {
        cacheBust: true,
        pixelRatio: 3,
        backgroundColor: '#071426',
      });

      if (target === 'download') {
        const link = document.createElement('a');
        link.download = `YMP_Daily_Pass_${date}_${siteId}.png`;
        link.href = dataUrl;
        link.click();
        toast({ title: 'Poster downloaded', description: `Daily pass ${pass.daily_code}` });
      } else if (!printImageDataUrl(dataUrl, `Daily check-in pass — ${dateLabel}`)) {
        toast({
          variant: 'destructive',
          title: 'Print window blocked',
          description: 'Allow pop-ups for this site to print the poster, or download the PNG instead.',
        });
      }
    } catch (error) {
      console.error('Failed to export daily pass poster', error);
      toast({ variant: 'destructive', title: 'Could not export poster', description: 'Please try again.' });
    } finally {
      setBusy(null);
    }
  };

  const recordPass = async () => {
    if (!payload || !employeeId || busy) return;
    setBusy('scan');
    try {
      await onRecordPass(payload, employeeId);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">Daily check-in code</h2>
          <p className="text-xs text-muted-foreground">
            One site pass per date, printable for the lobby or project site.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-success">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />
          Active daily pass
        </span>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <Card className="space-y-3 rounded-2xl border-border/70 bg-card p-4 shadow-card">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="daily-pass-date" className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <CalendarDays className="h-3.5 w-3.5" /> Date
              </Label>
              <Input
                id="daily-pass-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="daily-pass-site" className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" /> Site
              </Label>
              <Select value={siteId} onValueChange={setSiteId}>
                <SelectTrigger id="daily-pass-site" className="h-9 rounded-lg text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {DAILY_PASS_SITES.map((site) => (
                    <SelectItem key={site.id} value={site.id} className="text-xs font-semibold">
                      {site.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="daily-pass-mode" className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <RefreshCw className="h-3.5 w-3.5" /> Scan action
              </Label>
              <Select value={mode} onValueChange={(value) => setMode(value as DailyPassMode)}>
                <SelectTrigger id="daily-pass-mode" className="h-9 rounded-lg text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {(Object.keys(MODE_LABELS) as DailyPassMode[]).map((value) => (
                    <SelectItem key={value} value={value} className="text-xs font-semibold">
                      {MODE_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-[#071426] p-3 text-white sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-300">
                Active code · {dateLabel || '…'}
              </p>
              <p className="break-all font-mono text-base font-bold tracking-widest text-white">
                {pass?.daily_code || 'Generating…'}
              </p>
              <p className="truncate text-[11px] text-white/55">
                {pass?.site_name || 'Attendance terminal'} · {MODE_LABELS[mode]}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNonce(randomNonce())}
                className="h-8 gap-1.5 rounded-lg border-white/20 bg-white/10 text-[11px] font-semibold text-white hover:bg-white/20 hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={copyCode}
                disabled={!pass}
                className="h-8 gap-1.5 rounded-lg border-white/20 bg-white/10 text-[11px] font-semibold text-white hover:bg-white/20 hover:text-white"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy code'}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => exportPoster('print')}
              disabled={!pass || busy !== null}
              className="h-9 gap-1.5 rounded-lg text-xs font-semibold"
            >
              <Printer className="h-3.5 w-3.5" />
              {busy === 'print' ? 'Preparing…' : 'Print poster'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => exportPoster('download')}
              disabled={!pass || busy !== null}
              className="h-9 gap-1.5 rounded-lg text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              {busy === 'download' ? 'Exporting…' : 'Download PNG'}
            </Button>
            <label className="ml-auto flex cursor-pointer select-none items-center gap-1.5 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={autoRotate}
                onChange={(event) => setAutoRotate(event.target.checked)}
                className="h-3.5 w-3.5 rounded border-border accent-primary"
              />
              Rotate token every 60s
            </label>
          </div>

          <div className="space-y-2 rounded-xl border border-border/70 bg-muted/30 p-3">
            <p className="text-[11px] font-semibold text-foreground">Record this pass for an employee</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select value={employeeId} onValueChange={setEmployeeId}>
                <SelectTrigger className="h-9 flex-1 rounded-lg text-xs font-semibold">
                  <SelectValue placeholder="Select an employee" />
                </SelectTrigger>
                <SelectContent className="max-h-[280px] rounded-xl">
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id} className="text-xs font-semibold">
                      {employee.name} ({employee.empNo || employee.employeeId || 'no number'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                onClick={recordPass}
                disabled={!pass || !employeeId || busy !== null}
                className="h-9 shrink-0 gap-1.5 rounded-lg text-xs font-semibold"
              >
                <ScanBarcode className="h-3.5 w-3.5" />
                {busy === 'scan' ? 'Recording…' : 'Scan daily pass'}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Runs the pass through the same pipeline as a badge scan — shift window, sessions, offline queue and live feed included.
            </p>
          </div>
        </Card>

        <div className="flex justify-center">
          <div
            ref={posterRef}
            className="relative w-full max-w-[320px] overflow-hidden rounded-3xl bg-[#071426] p-4 text-white shadow-[0_18px_45px_-18px_rgba(2,6,23,0.85)] ring-1 ring-white/10"
          >
            <div className="pointer-events-none absolute -left-10 -top-12 h-32 w-32 rounded-full bg-cyan-400/20 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-14 -right-10 h-36 w-36 rounded-full bg-emerald-400/15 blur-2xl" />

            <div className="relative space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-cyan-300 to-emerald-400 text-[9px] font-black tracking-tight text-[#04101f]">
                    YMP
                  </div>
                  <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-cyan-200/70">
                    Attendance
                  </span>
                </div>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-400/20 px-2 py-0.5 text-[8px] font-bold uppercase tracking-wide text-emerald-300">
                  Daily pass
                </span>
              </div>

              <div className="mx-auto w-fit rounded-2xl bg-white p-3 shadow-inner">
                {pass ? (
                  <QRCode
                    value={payload}
                    size={200}
                    level="H"
                    bgColor="#ffffff"
                    fgColor="#071426"
                    className="h-auto w-full"
                  />
                ) : (
                  <div className="grid h-[200px] w-[200px] place-items-center bg-slate-100 text-slate-400">
                    <RefreshCw className="h-6 w-6 animate-spin" />
                  </div>
                )}
              </div>

              <div className="space-y-1 text-center">
                <p className="text-xs font-semibold text-white">{pass?.site_name || 'Attendance terminal'}</p>
                <p className="text-[10px] text-cyan-200/70">
                  {dateLabel || '—'} · {MODE_LABELS[mode]}
                </p>
                <p className="inline-block max-w-full truncate rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 font-mono text-[10px] text-slate-300">
                  {pass?.daily_code || '…'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
