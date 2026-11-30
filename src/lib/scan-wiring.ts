import type { Firestore } from 'firebase/firestore';
import type { PunchContext } from '@/lib/attendance-punch';
import { recordAttendancePunch, type PunchStamp, type PunchWriteResult } from '@/lib/attendance-write';

/**
 * The terminal's only route from a scan to Firestore.
 *
 * `recordAttendancePunch` re-decides the clock-in/out inside a transaction and
 * writes just the scanned employee's key. Naming that here, rather than inline
 * in the page, is what `scan-wiring.test.ts` pins: it swaps the punch writer for
 * a spy and fails if the wiring ever bypasses the transaction for a whole-day
 * write.
 */
export const createPunchWriter =
    (db: Firestore) =>
    (dateKey: string, punch: PunchContext, stamp: PunchStamp): Promise<PunchWriteResult> =>
        recordAttendancePunch(db, dateKey, punch, stamp);
