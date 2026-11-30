import { describe, expect, it } from 'vitest';
import { BADGE_CLEAR_MS, trackBadgeFrame, type BadgeLatchState } from '../badge-latch';

interface Frame {
    code: string | null;
    now: number;
}

interface Punch {
    code: string;
    now: number;
}

/**
 * Drives the latch the way the scanner does: every frame is fed in, and a frame
 * that is not latched punches and arms the latch with the code it recorded.
 */
const runFrames = (frames: Frame[]): Punch[] => {
    let state: BadgeLatchState | null = null;
    const punches: Punch[] = [];

    for (const frame of frames) {
        const latch = trackBadgeFrame(state, frame);
        state = latch.state;

        if (frame.code && !latch.latched) {
            punches.push({ code: frame.code, now: frame.now });
            state = { code: frame.code, lastSeenAt: frame.now };
        }
    }

    return punches;
};

/** The badge is held in front of the lens, decoded once every `frameMs`. */
const held = (code: string, start: number, durationMs: number, frameMs: number): Frame[] => {
    const frames: Frame[] = [];
    for (let now = start; now < start + durationMs; now += frameMs) {
        frames.push({ code, now });
    }
    return frames;
};

/** Nothing is decoded for `durationMs`: the badge is out of view. */
const away = (start: number, durationMs: number, frameMs: number): Frame[] => {
    const frames: Frame[] = [];
    for (let now = start; now < start + durationMs; now += frameMs) {
        frames.push({ code: null, now });
    }
    return frames;
};

describe('trackBadgeFrame', () => {
    it('punches once for a badge held in front of the lens for five seconds at 30 fps', () => {
        expect(runFrames(held('YMP-001', 0, 5000, 33))).toEqual([{ code: 'YMP-001', now: 0 }]);
    });

    it('punches once at 4 fps as well, so the window is time and not frame count', () => {
        expect(runFrames(held('YMP-001', 0, 5000, 250))).toHaveLength(1);
    });

    it('does not re-arm while the badge is away for less than the clear window', () => {
        const frames = [
            ...held('YMP-001', 0, 250, 50),
            ...away(250, BADGE_CLEAR_MS - 400, 50),
            ...held('YMP-001', 250 + BADGE_CLEAR_MS - 400, 1000, 50),
        ];

        expect(runFrames(frames)).toHaveLength(1);
    });

    it('re-arms once the badge has been out of view for the clear window', () => {
        const frames = [
            ...held('YMP-001', 0, 250, 50),
            ...away(250, BADGE_CLEAR_MS + 200, 50),
            ...held('YMP-001', 250 + BADGE_CLEAR_MS + 200, 500, 50),
        ];

        expect(runFrames(frames)).toEqual([
            { code: 'YMP-001', now: 0 },
            { code: 'YMP-001', now: 250 + BADGE_CLEAR_MS + 200 },
        ]);
    });

    it('lets a second badge punch while the first is still in view', () => {
        const frames = [...held('YMP-001', 0, 500, 50), ...held('YMP-002', 500, 500, 50)];

        expect(runFrames(frames).map((punch) => punch.code)).toEqual(['YMP-001', 'YMP-002']);
    });

    it('keeps refreshing while frames keep arriving', () => {
        let state: BadgeLatchState | null = { code: 'YMP-001', lastSeenAt: 0 };
        let latchedFrames = 0;

        // One frame every 500 ms for three seconds: each gap is short, and the
        // refresh is what keeps the total time in view irrelevant.
        for (let now = 500; now <= 3000; now += 500) {
            const decision = trackBadgeFrame(state, { code: 'YMP-001', now });
            if (decision.latched) latchedFrames += 1;
            state = decision.state;
        }

        expect(latchedFrames).toBe(6);
        expect(state).toEqual({ code: 'YMP-001', lastSeenAt: 3000 });
    });
});
