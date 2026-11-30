'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'react-qr-code';
import { toPng } from 'html-to-image';
import { Download, Printer, QrCode, ScanBarcode, Search, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { getEmployeeQrValue } from '@/lib/employee-qr';
import { printImageDataUrl } from '@/lib/qr-print';
import type { TerminalEmployee } from '@/lib/terminal-roster';

interface IdBadgeStudioProps {
  employees: TerminalEmployee[];
  /** Sends the printed badge value through the terminal attendance pipeline. */
  onTestScan: (value: string) => Promise<void>;
  className?: string;
}

const OUTCOME_IDLE = 'Pick an employee to preview the badge printed for their number.';

/**
 * Badge studio: renders the same employee QR the printer uses (employee number
 * first, so existing badges keep working), exports it as a PNG and can test the
 * value against the live terminal pipeline.
 */
export function IdBadgeStudio({ employees, onTestScan, className }: IdBadgeStudioProps) {
  const { toast } = useToast();
  const badgeRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<'download' | 'print' | 'test' | null>(null);

  useEffect(() => {
    if (!selectedId && employees.length > 0) setSelectedId(employees[0].id);
  }, [employees, selectedId]);

  const selected = useMemo(
    () => employees.find((employee) => employee.id === selectedId) || employees[0] || null,
    [employees, selectedId],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return employees;
    return employees.filter((employee) =>
      [employee.name, employee.empNo, employee.employeeId, employee.department, employee.designation]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [employees, search]);

  const qrValue = selected ? getEmployeeQrValue(selected) : '';

  const exportBadge = async (mode: 'download' | 'print') => {
    if (!badgeRef.current || !selected) return;
    setBusy(mode);
    try {
      const dataUrl = await toPng(badgeRef.current, {
        cacheBust: true,
        pixelRatio: 3,
        backgroundColor: '#071426',
      });

      if (mode === 'download') {
        const link = document.createElement('a');
        link.download = `YMP_Badge_${(selected.empNo || selected.name).replace(/[^a-z0-9]+/gi, '_')}.png`;
        link.href = dataUrl;
        link.click();
        toast({ title: 'Badge downloaded', description: `${selected.name} — PNG saved.` });
      } else if (!printImageDataUrl(dataUrl, `ID badge — ${selected.name}`)) {
        toast({
          variant: 'destructive',
          title: 'Print window blocked',
          description: 'Allow pop-ups for this site to print the badge, or download the PNG instead.',
        });
      }
    } catch (error) {
      console.error('Failed to export badge', error);
      toast({ variant: 'destructive', title: 'Could not export badge', description: 'Please try again.' });
    } finally {
      setBusy(null);
    }
  };

  const testScan = async () => {
    if (!selected || !qrValue) return;
    setBusy('test');
    try {
      await onTestScan(qrValue);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">ID badge studio</h2>
          <p className="text-xs text-muted-foreground">Preview and print contact-free employee QR badges.</p>
        </div>
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name or employee number"
            className="h-9 rounded-lg pl-8 text-xs"
            aria-label="Search employees for a badge"
          />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[280px_1fr]">
        <Card className="max-h-[420px] overflow-y-auto rounded-2xl border-border/70 bg-card p-1.5">
          {filtered.length === 0 ? (
            <p className="p-4 text-center text-xs text-muted-foreground">No employee matches that search.</p>
          ) : (
            <ul className="space-y-px">
              {filtered.map((employee) => (
                <li key={employee.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(employee.id)}
                    className={cn(
                      'w-full rounded-xl px-2.5 py-2 text-left transition-colors',
                      employee.id === selected?.id ? 'bg-primary/10 text-foreground' : 'hover:bg-muted/70',
                    )}
                  >
                    <span className="block truncate text-xs font-semibold">{employee.name}</span>
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {employee.empNo || employee.employeeId || 'No employee number'}
                      {employee.department ? ` · ${employee.department}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-3">
          <div className="flex justify-center">
            <div
              ref={badgeRef}
              className="relative w-[300px] max-w-full overflow-hidden rounded-3xl bg-[#071426] text-white shadow-[0_18px_45px_-18px_rgba(2,6,23,0.85)] ring-1 ring-slate-900/10"
            >
              <div className="pointer-events-none absolute -left-10 -top-12 h-32 w-32 rounded-full bg-cyan-400/20 blur-2xl" />
              <div className="pointer-events-none absolute -bottom-14 -right-10 h-36 w-36 rounded-full bg-emerald-400/15 blur-2xl" />

              <div className="relative p-4">
                <div className="flex items-center gap-2">
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-cyan-300 to-emerald-400 text-[10px] font-black tracking-tight text-[#04101f]">
                    YMP
                  </div>
                  <div className="min-w-0">
                    <p className="text-[8px] font-semibold uppercase tracking-[0.22em] text-cyan-200/65">
                      Employee access
                    </p>
                    <p className="truncate text-[11px] font-semibold text-white/90">Attendance badge</p>
                  </div>
                  <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" />
                </div>

                <div className="mt-4 rounded-xl bg-white p-3 shadow-inner">
                  {qrValue ? (
                    <QRCode
                      value={qrValue}
                      size={200}
                      level="M"
                      bgColor="#ffffff"
                      fgColor="#071426"
                      className="h-auto w-full"
                    />
                  ) : (
                    <div className="grid aspect-square place-items-center rounded-lg bg-slate-100 text-slate-400">
                      <QrCode className="h-12 w-12" />
                    </div>
                  )}
                </div>

                <div className="mt-4 min-w-0">
                  <p className="truncate text-sm font-semibold leading-tight text-white">
                    {selected?.name || 'No employee selected'}
                  </p>
                  <p className="mt-0.5 truncate text-[9px] uppercase tracking-[0.16em] text-white/45">
                    {selected?.designation || selected?.position || 'Employee'}
                  </p>
                  {selected?.department && (
                    <p className="mt-0.5 truncate text-[9px] text-cyan-200/60">{selected.department}</p>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                  <span className="truncate font-mono text-[10px] font-semibold text-cyan-200">
                    {qrValue || 'NO EMPLOYEE ID'}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[7px] font-semibold uppercase tracking-[0.12em] text-white/45">
                    <ShieldCheck className="h-2.5 w-2.5 text-emerald-400" />
                    Scan at terminal
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-lg text-xs font-semibold"
              onClick={() => exportBadge('print')}
              disabled={!qrValue || busy !== null}
            >
              <Printer className="h-3.5 w-3.5" />
              {busy === 'print' ? 'Preparing…' : 'Print badge'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-lg text-xs font-semibold"
              onClick={() => exportBadge('download')}
              disabled={!qrValue || busy !== null}
            >
              <Download className="h-3.5 w-3.5" />
              {busy === 'download' ? 'Exporting…' : 'Download PNG'}
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-9 gap-1.5 rounded-lg text-xs font-semibold"
              onClick={testScan}
              disabled={!qrValue || busy !== null}
              title="Send this badge value through the terminal's attendance pipeline"
            >
              <ScanBarcode className="h-3.5 w-3.5" />
              {busy === 'test' ? 'Scanning…' : 'Test scan'}
            </Button>
          </div>

          <p className="text-center text-[10px] text-muted-foreground">
            {qrValue
              ? `${OUTCOME_IDLE} Printed value: ${qrValue}`
              : 'This employee has no employee number or ID to encode.'}
          </p>
          {selected && !selected.empNo && (
            <p className="text-center text-[10px] text-warning">
              No employee number set — the badge falls back to the employee ID.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
