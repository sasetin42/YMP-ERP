'use client';

import * as React from 'react';
import { format } from 'date-fns';
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { Badge } from '@/components/ui/badge';
import { getDb } from '@/lib/firebase/config';
import {
    describeClockSkew,
    getTerminalId,
    isClockSkewed,
    measureClockSkew,
} from '@/lib/clock-skew';
import { cn } from '@/lib/utils';

/**
 * One line the kiosk can answer for itself: how many scans today ended in each
 * outcome, when the last punch actually landed, how far this terminal's clock
 * has drifted, and whether today's attendance document exists. The counts come
 * from the `securityLogs` rows the scanner already writes, so a punch dispute
 * no longer needs a manual Firestore query.
 */

interface ScanAuditRow {
    event?: string;
    outcome?: string;
    terminalId?: string;
    deviceTime?: string;
    timestamp?: unknown;
}

type HealthStatus = 'loading' | 'ready' | 'unavailable';

interface HealthState {
    status: HealthStatus;
    recorded: number;
    queued: number;
    duplicate: number;
    rejected: number;
    lastWriteAt: Date | null;
    skewMs: number | null;
    dayDocExists: boolean | null;
}

const EMPTY_HEALTH: HealthState = {
    status: 'loading',
    recorded: 0,
    queued: 0,
    duplicate: 0,
    rejected: 0,
    lastWriteAt: null,
    skewMs: null,
    dayDocExists: null,
};

/** Firestore Timestamp, Date or ISO string → Date. */
function asDate(value: unknown): Date | null {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    const maybeTimestamp = value as { toDate?: () => Date };
    if (typeof maybeTimestamp.toDate === 'function') {
        const date = maybeTimestamp.toDate();
        return Number.isNaN(date.getTime()) ? null : date;
    }
    if (typeof value === 'string') {
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
    return null;
}

function summarize(rows: ScanAuditRow[], terminalId: string): Omit<HealthState, 'status' | 'dayDocExists'> {
    const mine = rows.filter((row) => row.event === 'QR scan' && row.terminalId === terminalId);

    let recorded = 0;
    let queued = 0;
    let duplicate = 0;
    let rejected = 0;

    for (const row of mine) {
        if (row.outcome === 'recorded') recorded += 1;
        else if (row.outcome === 'queued') queued += 1;
        else if (row.outcome === 'duplicate') duplicate += 1;
        else rejected += 1;
    }

    const newestFirst = [...mine].sort(
        (a, b) => (asDate(b.timestamp)?.getTime() ?? 0) - (asDate(a.timestamp)?.getTime() ?? 0)
    );

    const lastRecorded = newestFirst.find((row) => row.outcome === 'recorded');
    const newest = newestFirst[0];
    const serverMs = asDate(newest?.timestamp)?.getTime();

    return {
        recorded,
        queued,
        duplicate,
        rejected,
        lastWriteAt: asDate(lastRecorded?.timestamp),
        skewMs:
            newest?.deviceTime && typeof serverMs === 'number'
                ? measureClockSkew(newest.deviceTime, serverMs)
                : null,
    };
}

export function TerminalHealthStrip({ className }: { className?: string } = {}) {
    const [dayStart, setDayStart] = React.useState<Date | null>(null);
    const [health, setHealth] = React.useState<HealthState>(EMPTY_HEALTH);

    // Follow the calendar day so an always-on kiosk starts a clean strip at midnight.
    React.useEffect(() => {
        const tick = () => {
            const start = new Date();
            start.setHours(0, 0, 0, 0);
            setDayStart((prev) => (prev && prev.getTime() === start.getTime() ? prev : start));
        };
        tick();
        const timer = setInterval(tick, 60_000);
        return () => clearInterval(timer);
    }, []);

    React.useEffect(() => {
        if (!dayStart) return;

        const terminalId = getTerminalId();
        const dateKey = format(dayStart, 'yyyy-MM-dd');
        const db = getDb();

        let cancelled = false;
        let rows: ScanAuditRow[] = [];
        let logsLoaded = false;
        let logsFailed = false;
        let dayDocExists: boolean | null = null;

        const publish = () => {
            if (cancelled) return;
            setHealth({
                ...summarize(rows, terminalId),
                status: logsFailed ? 'unavailable' : logsLoaded ? 'ready' : 'loading',
                dayDocExists,
            });
        };

        const unsubscribeLogs = onSnapshot(
            query(
                collection(db, 'securityLogs'),
                where('timestamp', '>=', dayStart),
                orderBy('timestamp', 'desc'),
                limit(500)
            ),
            (snapshot) => {
                rows = snapshot.docs.map((entry) => entry.data() as ScanAuditRow);
                logsLoaded = true;
                publish();
            },
            (error) => {
                console.warn('[TerminalHealth] Unable to read today\'s scan audit', error);
                logsFailed = true;
                publish();
            }
        );

        const unsubscribeDay = onSnapshot(
            doc(db, 'dailyAttendance', dateKey),
            (snapshot) => {
                dayDocExists = snapshot.exists();
                publish();
            },
            () => {
                dayDocExists = null;
                publish();
            }
        );

        return () => {
            cancelled = true;
            unsubscribeLogs();
            unsubscribeDay();
        };
    }, [dayStart]);

    const clockLabel =
        health.skewMs === null
            ? '—'
            : isClockSkewed(health.skewMs)
                ? describeClockSkew(health.skewMs)
                : 'On time';

    return (
        <section
            aria-label="Terminal health"
            title="Today's scans recorded in the durable scan audit (securityLogs), this terminal only."
            className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-border/70 bg-card/60 px-3 py-2 text-[11px] text-muted-foreground',
                className
            )}
        >
            <span className="text-[10px] font-semibold uppercase tracking-wide text-foreground/70">
                Terminal health · today
            </span>

            {health.status === 'unavailable' ? (
                <span className="text-destructive">
                    Scan audit not readable for this account
                </span>
            ) : (
                <>
                    <Badge variant="success" className="gap-1 font-normal">
                        Recorded {health.status === 'loading' ? '…' : health.recorded}
                    </Badge>
                    <Badge variant="warning" className="gap-1 font-normal">
                        Queued {health.status === 'loading' ? '…' : health.queued}
                    </Badge>
                    <Badge variant="muted" className="gap-1 font-normal">
                        Duplicate {health.status === 'loading' ? '…' : health.duplicate}
                    </Badge>
                    <Badge variant="destructive" className="gap-1 font-normal">
                        Rejected {health.status === 'loading' ? '…' : health.rejected}
                    </Badge>
                </>
            )}

            <span>
                Last write{' '}
                <span className="font-mono tabular-nums text-foreground">
                    {health.lastWriteAt ? format(health.lastWriteAt, 'HH:mm:ss') : '—'}
                </span>
            </span>

            <span>
                Clock{' '}
                <span
                    className={cn(
                        'font-medium',
                        health.skewMs !== null && isClockSkewed(health.skewMs)
                            ? 'text-destructive'
                            : 'text-foreground'
                    )}
                >
                    {clockLabel}
                </span>
            </span>

            <span className="flex items-center gap-1.5">
                Attendance doc
                <Badge variant={health.dayDocExists ? 'success' : 'muted'} className="font-normal">
                    {health.dayDocExists === null ? '…' : health.dayDocExists ? 'Written' : 'Missing'}
                </Badge>
            </span>
        </section>
    );
}
