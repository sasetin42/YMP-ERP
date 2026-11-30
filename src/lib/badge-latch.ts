/**
 * Camera badge latch.
 *
 * The camera decodes the same badge on every frame while it is held in front of
 * the lens, so a punch has to remember the code it already recorded. Re-arming
 * that memory on a count of empty frames would tie the window to the decoder's
 * frame rate; this latch measures time instead: the same code is only released
 * once it has been out of view for {@link BADGE_CLEAR_MS}.
 */

/** How long a badge must be out of view before the same code may punch again. */
export const BADGE_CLEAR_MS = 1200;

export interface BadgeLatchState {
    /** Code that was accepted by the last punch. */
    code: string;
    /** `Date.now()` of the most recent frame that still showed that code. */
    lastSeenAt: number;
}

export interface BadgeFrame {
    /** Decoded text of this frame, or null when no code was found. */
    code: string | null;
    /** `Date.now()` when the frame was decoded. */
    now: number;
}

export interface BadgeLatchDecision {
    /** Latch to carry into the next frame; null when nothing is held. */
    state: BadgeLatchState | null;
    /** True while the frame's code is the badge that already punched. */
    latched: boolean;
}

/**
 * Updates the latch for one decoded frame.
 *
 * Every frame has to be fed in, including the ones without a code, because the
 * clear window runs from the last frame that still showed the badge. A badge
 * held in front of the lens keeps refreshing `lastSeenAt` and therefore stays
 * latched no matter how fast or slow the decoder is running.
 */
export function trackBadgeFrame(state: BadgeLatchState | null, frame: BadgeFrame): BadgeLatchDecision {
    const { code, now } = frame;
    const cleared = !state || now - state.lastSeenAt >= BADGE_CLEAR_MS;

    // No code in view: hold the latch until the badge has been gone long enough.
    if (!code) {
        return { state: cleared ? null : state, latched: false };
    }

    // Nothing held yet — the caller decides whether this scan may punch.
    if (!state) {
        return { state: null, latched: false };
    }

    if (state.code === code) {
        // The same badge is still in front of the lens.
        return cleared
            ? { state: null, latched: false }
            : { state: { code, lastSeenAt: now }, latched: true };
    }

    // A different badge is in view, so the held one has left.
    return { state: null, latched: false };
}
