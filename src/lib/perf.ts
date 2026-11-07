// Lightweight dashboard timing using the browser Performance API. Measures show
// up in DevTools' Performance/Timeline panel by name and are logged to the
// console outside production, so no extra monitoring dependency is required.
const canMeasure = typeof window !== 'undefined' && typeof performance !== 'undefined';

export const PERF_MARKS = {
  routeStart: 'yamashita:dashboard:route-start',
  authReady: 'yamashita:dashboard:auth-ready',
  dataReady: 'yamashita:dashboard:data-ready',
  chartsReady: 'yamashita:dashboard:charts-ready',
} as const;

export function mark(name: string) {
  if (!canMeasure) return;
  try {
    performance.mark(name);
  } catch {
    // Performance API unavailable — tracing is best effort.
  }
}

export function measure(name: string, startMark: string, endMark?: string) {
  if (!canMeasure) return null;
  try {
    const entry = endMark
      ? performance.measure(name, startMark, endMark)
      : performance.measure(name, startMark);
    return Math.round(entry.duration * 10) / 10;
  } catch {
    // A missing start mark means this segment did not run; skip it.
    return null;
  }
}

export function logPerf(label: string, details: Record<string, unknown>) {
  if (process.env.NODE_ENV === 'production') return;
  console.info(`[perf] ${label}`, details);
}
