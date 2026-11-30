/**
 * On-screen scan trace for the attendance terminal.
 *
 * Every badge — camera, LogicOwl gun, self-test or manual entry — leaves one
 * entry here so a failed scan shows exactly where the pipeline stopped:
 * payload captured, employee resolved, and the attendance outcome.
 */

export type ScanOutcome =
  | 'recorded'
  | 'queued'
  | 'unknown'
  | 'shift-blocked'
  | 'already-complete'
  | 'duplicate'
  | 'error';

export interface ScanTraceEntry {
  id: string;
  at: number;
  /** Raw payload the scanner delivered, before any normalisation. */
  raw: string;
  outcome: ScanOutcome;
  employeeName?: string;
  detail?: string;
}

export type ScanOutcomeTone = 'success' | 'warning' | 'danger' | 'muted';

export interface ScanOutcomeStyle {
  label: string;
  tone: ScanOutcomeTone;
}

export const SCAN_OUTCOME_STYLES: Record<ScanOutcome, ScanOutcomeStyle> = {
  recorded: { label: 'Recorded', tone: 'success' },
  queued: { label: 'Queued', tone: 'warning' },
  unknown: { label: 'No match', tone: 'danger' },
  'shift-blocked': { label: 'Shift window', tone: 'warning' },
  'already-complete': { label: 'Already done', tone: 'warning' },
  duplicate: { label: 'Duplicate', tone: 'muted' },
  error: { label: 'Rejected', tone: 'danger' },
};

/** How many entries the terminal keeps on screen at once. */
export const MAX_SCAN_TRACE = 8;

/** Kiosk-local storage key so the trace survives a page reload. */
export const SCAN_TRACE_STORAGE_KEY = 'yamashita-logicowl-scan-trace';

/** Kiosk-local storage key for this device's last-scan history. */
export const SCAN_HISTORY_STORAGE_KEY = 'yamashita_attendance_history';

/** Local day marker so a kiosk left running overnight resets at midnight. */
export const SCAN_TRACE_DAY_KEY = 'yamashita_terminal_day';

export interface StoredScanTrace {
  /** Local day (yyyy-MM-dd) the stored entries belong to. */
  day: string | null;
  entries: ScanTraceEntry[];
}

const OUTCOMES: ScanOutcome[] = [
  'recorded',
  'queued',
  'unknown',
  'shift-blocked',
  'already-complete',
  'duplicate',
  'error',
];

/**
 * Reads a previously persisted trace, discarding anything malformed so a
 * corrupted or hand-edited localStorage value can never break the terminal.
 */
export function parseStoredScanTrace(raw: string | null): StoredScanTrace {
  if (!raw) return { day: null, entries: [] };
  try {
    const parsed = JSON.parse(raw);
    // Older builds stored a bare array (no day marker) — treat it as stale.
    if (Array.isArray(parsed)) return { day: null, entries: sanitizeTrace(parsed) };
    if (parsed && typeof parsed === 'object') {
      const record = parsed as { day?: unknown; entries?: unknown };
      return {
        day: typeof record.day === 'string' ? record.day : null,
        entries: Array.isArray(record.entries) ? sanitizeTrace(record.entries) : [],
      };
    }
    return { day: null, entries: [] };
  } catch {
    return { day: null, entries: [] };
  }
}

/** Serialises the trace together with the day it belongs to. */
export function serializeScanTrace(day: string, entries: ScanTraceEntry[]): string {
  return JSON.stringify({ day, entries: entries.slice(0, MAX_SCAN_TRACE) });
}

function sanitizeTrace(input: unknown[]): ScanTraceEntry[] {
  return input
    .filter((entry): entry is ScanTraceEntry => {
      if (!entry || typeof entry !== 'object') return false;
      const candidate = entry as Partial<ScanTraceEntry>;
      return (
        typeof candidate.id === 'string' &&
        typeof candidate.raw === 'string' &&
        typeof candidate.at === 'number' &&
        OUTCOMES.includes(candidate.outcome as ScanOutcome)
      );
    })
    .slice(0, MAX_SCAN_TRACE);
}
