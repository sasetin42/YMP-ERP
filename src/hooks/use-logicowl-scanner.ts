'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * LogicOwl 1D/2D barcode scanners (OJ-WM930, OJ-WHS23, OJ-BWM930, OJ-MP7000,
 * OJ-M1000 …) normally run in USB / Bluetooth "HID keyboard wedge" mode: the
 * gun decodes a badge and types the characters into the page, usually followed
 * by Enter.
 *
 * This hook listens for that burst of keystrokes so employee badges can be
 * scanned without drivers, serial ports or the camera. Timings are deliberately
 * forgiving — Bluetooth guns in power-save mode can space characters out.
 *
 * Bursts are tracked wherever the cursor happens to be, so a badge still reaches
 * attendance while a text field has focus. Inside a text field only a burst that
 * travelled at hardware speed counts as a badge: slower keystrokes are the
 * operator typing, so the field keeps its text and Enter still submits the form.
 * A recognised badge that was typed into a field is rolled back to the value the
 * field held before the burst started.
 */

/** Simulated badge used by the terminal self-test (never an employee code). */
export const LOGICOWL_SELF_TEST_CODE = 'LOGICOWL-TEST-01';

export type LogicOwlStatus = 'live' | 'paused';

export interface LogicOwlScan {
  code: string;
  at: number;
}

export interface LogicOwlTrace {
  /** Raw characters that arrived, whether they were accepted or not. */
  text: string;
  at: number;
  accepted: boolean;
}

export interface UseLogicOwlScannerOptions {
  /** Scanner capture is active only while this is true. */
  enabled: boolean;
  /** Called once per completed badge scan, with the decoded code. */
  onScan: (code: string) => void;
  /** Shortest code accepted — employee numbers are longer than this. */
  minLength?: number;
}

/**
 * Longest gap between characters that still belongs to one badge.
 *
 * Bluetooth guns waking from power-save can idle for a large fraction of a
 * second between characters. Splitting there would hand the pipeline a
 * truncated code, and a truncated code matches nobody — a missed attendance.
 */
const MAX_INTER_KEY_DELAY = 500;
/** A whole badge must arrive within this window to count as one scan. */
const MAX_BURST_DURATION = 10_000;
/**
 * Silence after a burst, for guns configured without an Enter/Tab suffix.
 *
 * This has to stay clearly above MAX_INTER_KEY_DELAY. Committing earlier than
 * the split window is what used to cut a slow gun's code in half mid-scan.
 */
const AUTO_COMMIT_DELAY = 600;
const AUTO_COMMIT_MAX_AVERAGE_GAP = 260;
/**
 * Milliseconds between characters. A badge shot from a gun is faster than this;
 * human typing inside a text field is slower, which is how the two are told apart.
 */
const FIELD_SCAN_MAX_AVERAGE_GAP = 160;

/**
 * Extracts a printable character from a KeyboardEvent, falling back to
 * `event.code` when an active OS IME reports `Process` or `Unidentified`.
 */
function extractKeyChar(event: KeyboardEvent): string | null {
  if (event.key.length === 1) return event.key;
  if (event.key !== 'Process' && event.key !== 'Unidentified') return null;
  const { code } = event;
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
  if (/^Key[A-Z]$/.test(code)) {
    const ch = code.slice(3);
    return event.shiftKey ? ch : ch.toLowerCase();
  }
  if (code === 'Minus') return event.shiftKey ? '_' : '-';
  return null;
}

/** Text fields whose value can be rolled back after a badge burst. */
type RestorableField = HTMLInputElement | HTMLTextAreaElement;

interface FieldSnapshot {
  element: RestorableField;
  /** Field value from before the first character of the burst. */
  value: string;
  /** Caret position from before the burst, so it can be put back. */
  caret: number;
}

function restorableField(target: EventTarget | null): RestorableField | null {
  const element = target as HTMLElement | null;
  if (!element || !element.tagName) return null;
  const tag = element.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea') {
    return element as RestorableField;
  }
  return null;
}

/**
 * Rich-text editors and select menus cannot be rolled back safely, so they keep
 * the conservative behaviour: their keystrokes are never treated as a badge.
 */
function isExcludedTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || !element.tagName) return false;
  if (element.isContentEditable === true) return true;
  return element.tagName.toLowerCase() === 'select';
}

/**
 * Puts the pre-burst value back into a React-controlled field: the native value
 * setter updates the DOM and the input event lets React's onChange follow.
 */
function restoreField(snapshot: FieldSnapshot | null) {
  if (!snapshot) return;
  const { element, value, caret } = snapshot;
  if (!element.isConnected) return;

  if (element.value !== value) {
    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }

  try {
    if (document.activeElement === element) {
      const position = Math.min(caret, value.length);
      element.setSelectionRange(position, position);
    }
  } catch {
    // Some input types (number, email) do not support selection ranges.
  }
}

interface Burst {
  code: string;
  startedAt: number;
  lastAt: number;
}

const emptyBurst = (): Burst => ({ code: '', startedAt: 0, lastAt: 0 });

export function useLogicOwlScanner({
  enabled,
  onScan,
  minLength = 3,
}: UseLogicOwlScannerOptions) {
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const [lastScan, setLastScan] = useState<LogicOwlScan | null>(null);
  const [lastTrace, setLastTrace] = useState<LogicOwlTrace | null>(null);
  const [scanCount, setScanCount] = useState(0);
  const [keystrokes, setKeystrokes] = useState(0);
  const [decodedPulse, setDecodedPulse] = useState(false);

  const burstRef = useRef<Burst>(emptyBurst());
  const fieldSnapshotRef = useRef<FieldSnapshot | null>(null);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Remember what a focused field held before the gun started typing into it. */
  const captureFieldSnapshot = useCallback((target: EventTarget | null) => {
    const element = restorableField(target);
    if (!element) {
      fieldSnapshotRef.current = null;
      return;
    }

    let caret = element.value.length;
    try {
      caret = element.selectionStart ?? caret;
    } catch {
      // Number/email inputs throw when asked for a selection range.
    }

    fieldSnapshotRef.current = { element, value: element.value, caret };
  }, []);

  const clearBuffer = useCallback(() => {
    burstRef.current = emptyBurst();
    fieldSnapshotRef.current = null;
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
  }, []);

  /** True only for bursts fast enough to be a gun, not a person, typing. */
  const isHardwareBurst = useCallback(
    (burst: Burst) => {
      if (burst.code.length < Math.max(2, minLength)) return false;
      const duration = burst.lastAt - burst.startedAt;
      if (duration > MAX_BURST_DURATION) return false;
      return duration / (burst.code.length - 1) <= FIELD_SCAN_MAX_AVERAGE_GAP;
    },
    [minLength],
  );

  const flash = useCallback(() => {
    setDecodedPulse(true);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => setDecodedPulse(false), 1600);
  }, []);

  /** Accept a code and route it to the attendance pipeline. */
  const emit = useCallback(
    (raw: string) => {
      const code = raw.replace(/[\r\n\t]/g, '').trim();
      const fieldSnapshot = fieldSnapshotRef.current;
      clearBuffer();
      if (!code) return;

      // The badge must not stay behind in the field the gun typed it into.
      restoreField(fieldSnapshot);

      setLastTrace({ text: code, at: Date.now(), accepted: true });
      setKeystrokes((count) => count + code.length);

      if (code.length < minLength) return;

      setLastScan({ code, at: Date.now() });
      setScanCount((count) => count + 1);
      flash();
      onScanRef.current(code);
    },
    [clearBuffer, flash, minLength],
  );

  /** Report a burst that was seen but could not be used as a badge. */
  const reject = useCallback(
    (raw: string) => {
      const text = raw.trim();
      const fieldSnapshot = fieldSnapshotRef.current;
      clearBuffer();
      if (!text) return;
      // A partial badge typed into a field is cleared out of it as well.
      restoreField(fieldSnapshot);
      setKeystrokes((count) => count + text.length);
      setLastTrace({ text, at: Date.now(), accepted: false });
    },
    [clearBuffer],
  );

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      clearBuffer();
      return;
    }

    /**
     * Settle the burst in the buffer: accept it as a badge or report it.
     *
     * Shared by the silence timer and the split path below, so a badge that
     * already arrived whole is never thrown away because the next one started
     * before the timer got to run.
     */
    const commitBurst = () => {
      const pending = burstRef.current;
      if (!pending.code) return;

      if (fieldSnapshotRef.current && !isHardwareBurst(pending)) {
        clearBuffer();
        return;
      }

      const duration = pending.lastAt - pending.startedAt;
      const averageGap = pending.code.length > 1 ? duration / (pending.code.length - 1) : 0;
      // Only a terminally quiet, keyboard-free burst auto-commits; hardware
      // with an Enter suffix has already been handled above.
      if (
        pending.code.length >= minLength &&
        duration <= MAX_BURST_DURATION &&
        averageGap <= AUTO_COMMIT_MAX_AVERAGE_GAP
      ) {
        emit(pending.code);
      } else {
        reject(pending.code);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.altKey) return;
      if (isExcludedTarget(event.target)) return;

      const isCtrlTerminator =
        event.ctrlKey &&
        burstRef.current.code.length > 0 &&
        (event.key.toLowerCase() === 'j' || event.key.toLowerCase() === 'm');
      if (event.ctrlKey && !isCtrlTerminator) return;

      const now = Date.now();
      const ended = event.key === 'Enter' || event.key === 'Tab' || isCtrlTerminator;

      if (ended) {
        if (commitTimerRef.current) {
          clearTimeout(commitTimerRef.current);
          commitTimerRef.current = null;
        }
        const burst = burstRef.current;
        if (!burst.code) return;

        // In a text field a burst is only a badge when it arrived at hardware
        // speed. Slower keystrokes are the operator typing, so the field keeps
        // its text and Enter keeps its normal meaning for the form.
        if (fieldSnapshotRef.current && !isHardwareBurst(burst)) {
          clearBuffer();
          return;
        }

        const duration = burst.lastAt - burst.startedAt;
        if (burst.code.length >= minLength && duration <= MAX_BURST_DURATION) {
          event.preventDefault();
          event.stopPropagation();
          emit(burst.code);
        } else {
          reject(burst.code);
        }
        return;
      }

      const char = extractKeyChar(event);
      if (!char) return;

      if (burstRef.current.code.length > 0 && !fieldSnapshotRef.current && char === ' ') {
        event.preventDefault();
      }

      let burst = burstRef.current;
      // A long pause starts a new burst rather than growing the last one. The
      // silence timer may still be pending, so settle the old burst first: a
      // badge that arrived whole must not be dropped by the next one.
      if (burst.code && now - burst.lastAt > MAX_INTER_KEY_DELAY) {
        if (commitTimerRef.current) {
          clearTimeout(commitTimerRef.current);
          commitTimerRef.current = null;
        }
        commitBurst();
        burst = burstRef.current;
      }

      // Snapshot the field on the first character, before the burst proves
      // itself, so a recognised badge can be rolled back out of it.
      if (!burst.code) captureFieldSnapshot(event.target);

      burstRef.current = {
        code: burst.code + char,
        startedAt: burst.code ? burst.startedAt : now,
        lastAt: now,
      };

      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
      commitTimerRef.current = setTimeout(() => {
        commitTimerRef.current = null;
        commitBurst();
      }, AUTO_COMMIT_DELAY);
    };

    // Capture phase so a badge is read before page-level key shortcuts.
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      clearBuffer();
    };
  }, [enabled, minLength, emit, reject, clearBuffer, isHardwareBurst, captureFieldSnapshot]);

  useEffect(
    () => () => {
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    },
    [],
  );

  /** True while a badge burst is in flight — callers can suppress shortcuts. */
  const isCapturing = useCallback(() => burstRef.current.code.length > 0, []);

  /** Route a typed or pasted code exactly like a hardware scan. */
  const submitCode = useCallback((code: string) => emit(code), [emit]);

  /** Start a fresh shift: drop the burst, last badge and session counters. */
  const reset = useCallback(() => {
    clearBuffer();
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    setLastScan(null);
    setLastTrace(null);
    setScanCount(0);
    setKeystrokes(0);
    setDecodedPulse(false);
  }, [clearBuffer]);

  const status: LogicOwlStatus = enabled ? 'live' : 'paused';

  return useMemo(
    () => ({
      status,
      enabled,
      lastScan,
      lastTrace,
      scanCount,
      keystrokes,
      decodedPulse,
      isCapturing,
      clearBuffer,
      submitCode,
      reset,
    }),
    [
      status,
      enabled,
      lastScan,
      lastTrace,
      scanCount,
      keystrokes,
      decodedPulse,
      isCapturing,
      clearBuffer,
      submitCode,
      reset,
    ],
  );
}
