import {
    doc,
    getDoc,
    runTransaction,
    serverTimestamp,
    type DocumentData,
    type DocumentReference,
    type Firestore,
} from 'firebase/firestore';
import { sanitizeData } from './firestore-sanitize';
import { decidePunch, type PunchContext, type PunchResult } from './attendance-punch';
import { measureClockSkew } from './clock-skew';

/** What the terminal knew about its own clock when the punch was taken. */
export interface PunchStamp {
    /** `new Date().toISOString()` at the moment of the scan. */
    deviceTime: string;
    terminalId: string;
    /**
     * Stable identity of this punch. The offline replay reuses the id of the
     * scan it is replaying, so a punch that already committed can be recognised
     * even when the original acknowledgement was lost.
     */
    punchId?: string;
}

/** Keeps the per-entry id list bounded; a day has only a few punches. */
const MAX_APPLIED_PUNCH_IDS = 25;

/** True when a previous attempt already committed this exact punch. */
export function hasPunchBeenApplied(
    entry: DocumentData | undefined,
    punchId?: string
): boolean {
    if (!punchId || !entry) return false;
    const applied = entry.appliedPunchIds;
    return Array.isArray(applied) && applied.includes(punchId);
}

/**
 * `dailyAttendance/{date}` is a map of employee id → that employee's day, and
 * every terminal writes the same document. Sending the whole map — even with
 * `merge: true` — re-writes every employee from the sender's snapshot, so a
 * terminal that scanned at 08:00 can erase a punch another terminal recorded at
 * 08:01. A punch therefore carries the day's id and exactly one employee.
 */
export function buildAttendanceDayWrite(
    dateKey: string,
    employeeId: string,
    entry: DocumentData,
    stamp?: PunchStamp
): DocumentData {
    const clean = sanitizeData(entry);
    if (!stamp) return { id: dateKey, [employeeId]: clean };

    // serverTimestamp() is a sentinel, not data: attach it after sanitising so
    // the recursive undefined-stripper cannot take it apart.
    return {
        id: dateKey,
        [employeeId]: {
            ...clean,
            lastPunch: {
                deviceTime: stamp.deviceTime,
                terminalId: stamp.terminalId,
                ...(stamp.punchId ? { punchId: stamp.punchId } : {}),
                serverTime: serverTimestamp(),
            },
        },
    };
}

export interface PunchWriteResult {
    punch: PunchResult;
    /** Server time minus the terminal clock for this punch; null when unreadable. */
    skewMs: number | null;
    /**
     * This punch id was already committed by an earlier attempt (a lost
     * acknowledgement or an offline replay), so nothing was written now.
     */
    alreadyApplied?: boolean;
}

const pendingWritesByKey = new Map<string, Promise<unknown>>();
const knownExistingDates = new WeakMap<Firestore, Set<string>>();
const skewCache = new WeakMap<Firestore, { skewMs: number | null; at: number }>();
const SKEW_CACHE_TTL_MS = 5 * 60_000;

/**
 * Records one punch.
 *
 * The clock-in/clock-out decision is taken inside a transaction: it re-reads the
 * day, decides from the entry that is actually stored, and writes only that
 * employee's key. Two terminals scanning the same person therefore serialise —
 * the second transaction retries, sees the first one's session, and closes or
 * extends it instead of overwriting it.
 *
 * Once a day document exists on this Firestore instance, concurrent writes are
 * serialised per `(dateKey, employeeId)` so different employees scanning
 * back-to-back never wait on each other, and `readPunchSkew` runs outside the
 * queue with a 5-minute cache to keep Time In & Time Out fast.
 */
export async function recordAttendancePunch(
    db: Firestore,
    dateKey: string,
    punch: PunchContext,
    stamp?: PunchStamp
): Promise<PunchWriteResult> {
    let existingDates = knownExistingDates.get(db);
    if (!existingDates) {
        existingDates = new Set<string>();
        knownExistingDates.set(db, existingDates);
    }

    const queueKey = existingDates.has(dateKey)
        ? `${dateKey}:${punch.employeeId}`
        : dateKey;
    const previous = pendingWritesByKey.get(queueKey) ?? Promise.resolve();

    let ref!: DocumentReference;
    let decision!: PunchResult;
    let alreadyApplied = false;

    const executeWrite = async (): Promise<void> => {
        ref = doc(db, 'dailyAttendance', dateKey);

        decision = await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(ref);
            const day = snapshot.data() ?? {};
            const stored = day[punch.employeeId];

            // The same scan can reach this transaction twice: the SDK retries a
            // commit whose acknowledgement was lost, and the offline queue
            // replays a punch it is not sure landed. The id committed with the
            // entry is that proof, so a second pass writes nothing.
            if (hasPunchBeenApplied(stored, stamp?.punchId)) {
                alreadyApplied = true;
                return decidePunch(stored, punch);
            }
            alreadyApplied = false;

            const result = decidePunch(stored, punch);

            if (result.recorded) {
                const entry = stamp?.punchId
                    ? {
                        ...result.entry,
                        appliedPunchIds: [
                            ...(Array.isArray(stored?.appliedPunchIds) ? stored.appliedPunchIds : []),
                            stamp.punchId,
                        ].slice(-MAX_APPLIED_PUNCH_IDS),
                    }
                    : result.entry;

                transaction.set(
                    ref,
                    buildAttendanceDayWrite(dateKey, punch.employeeId, entry, stamp),
                    { merge: true }
                );
            }

            return result;
        });

        existingDates!.add(dateKey);
    };

    const current = previous.catch(() => undefined).then(executeWrite);
    pendingWritesByKey.set(queueKey, current);

    try {
        await current;
    } finally {
        if (pendingWritesByKey.get(queueKey) === current) {
            pendingWritesByKey.delete(queueKey);
        }
    }

    if (alreadyApplied) {
        return { punch: decision, skewMs: null, alreadyApplied: true };
    }

    if (!decision.recorded || !stamp) {
        return { punch: decision, skewMs: null };
    }

    const cachedSkew = skewCache.get(db);
    const now = Date.now();
    if (cachedSkew && now - cachedSkew.at < SKEW_CACHE_TTL_MS) {
        return { punch: decision, skewMs: cachedSkew.skewMs };
    }

    const skewMs = await readPunchSkew(ref, punch.employeeId);
    skewCache.set(db, { skewMs, at: now });
    return { punch: decision, skewMs };
}

/**
 * Reads the punch back and compares its two clocks. Firestore resolves
 * `serverTimestamp()` on commit, so the stored value is server time and the
 * difference is this terminal's drift (plus a fraction of the write latency).
 */
async function readPunchSkew(
    ref: DocumentReference,
    employeeId: string
): Promise<number | null> {
    try {
        const snapshot = await getDoc(ref);
        const lastPunch = snapshot.data()?.[employeeId]?.lastPunch;
        const serverTime = lastPunch?.serverTime;

        if (!serverTime || typeof serverTime.toMillis !== 'function') return null;
        return measureClockSkew(lastPunch.deviceTime, serverTime.toMillis());
    } catch {
        return null;
    }
}
