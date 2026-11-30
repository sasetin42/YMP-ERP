/**
 * Server-time validation for attendance punches.
 *
 * Punch times are taken from the terminal's clock, so a kiosk whose clock has
 * drifted writes wrong clock-ins and every overtime and night-shift figure
 * inherits the error. Each punch stores the device time next to a Firestore
 * `serverTimestamp()`; comparing the two exposes the drift instead of hiding it.
 */

/** Drift beyond this is reported to the operator. */
export const CLOCK_SKEW_LIMIT_MS = 2 * 60 * 1000;

const TERMINAL_ID_KEY = 'yamashita-terminal-id';

/** Stable id for this browser/terminal, so a drifted punch can be traced back. */
export function getTerminalId(): string {
    if (typeof window === 'undefined') return 'unknown';
    try {
        const existing = window.localStorage.getItem(TERMINAL_ID_KEY);
        if (existing) return existing;

        const created =
            typeof crypto !== 'undefined' && 'randomUUID' in crypto
                ? crypto.randomUUID()
                : `terminal-${Date.now()}-${Math.random().toString(16).slice(2)}`;
        window.localStorage.setItem(TERMINAL_ID_KEY, created);
        return created;
    } catch {
        return 'unknown';
    }
}

/**
 * Server time minus device time, in milliseconds. Positive means the terminal
 * is behind the server; null when either side cannot be read as a time.
 */
export function measureClockSkew(deviceTime: string, serverMillis: number): number | null {
    const deviceMillis = Date.parse(deviceTime);
    if (!Number.isFinite(deviceMillis) || !Number.isFinite(serverMillis)) return null;
    return Math.round(serverMillis - deviceMillis);
}

export function isClockSkewed(skewMs: number | null): boolean {
    return skewMs !== null && Math.abs(skewMs) >= CLOCK_SKEW_LIMIT_MS;
}

/** `3.5 minutes behind the server` — worded for whoever is standing at the kiosk. */
export function describeClockSkew(skewMs: number): string {
    const minutes = Math.abs(skewMs) / 60_000;
    const rounded = minutes >= 10 ? Math.round(minutes) : Math.round(minutes * 10) / 10;
    const direction = skewMs > 0 ? 'behind' : 'ahead of';
    return `${rounded} minute${rounded === 1 ? '' : 's'} ${direction} the server`;
}
