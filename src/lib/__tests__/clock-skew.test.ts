import { describe, expect, it } from 'vitest';
import {
    CLOCK_SKEW_LIMIT_MS,
    describeClockSkew,
    isClockSkewed,
    measureClockSkew,
} from '../clock-skew';

const DEVICE_TIME = '2026-11-13T08:00:00.000Z';
const DEVICE_MILLIS = Date.parse(DEVICE_TIME);

describe('measureClockSkew', () => {
    it('reports a terminal that is behind the server as positive', () => {
        expect(measureClockSkew(DEVICE_TIME, DEVICE_MILLIS + CLOCK_SKEW_LIMIT_MS)).toBe(
            CLOCK_SKEW_LIMIT_MS
        );
    });

    it('reports a terminal that is ahead of the server as negative', () => {
        expect(measureClockSkew(DEVICE_TIME, DEVICE_MILLIS - 3 * 60_000)).toBe(-180_000);
    });

    it('returns null when the device time is unusable', () => {
        expect(measureClockSkew('not-a-time', Date.now())).toBeNull();
    });
});

describe('isClockSkewed', () => {
    it('ignores drift below the limit and missing measurements', () => {
        expect(isClockSkewed(CLOCK_SKEW_LIMIT_MS - 1)).toBe(false);
        expect(isClockSkewed(null)).toBe(false);
    });

    it('flags drift at or beyond the limit in either direction', () => {
        expect(isClockSkewed(CLOCK_SKEW_LIMIT_MS)).toBe(true);
        expect(isClockSkewed(-CLOCK_SKEW_LIMIT_MS)).toBe(true);
    });
});

describe('describeClockSkew', () => {
    it('words the drift for whoever is standing at the kiosk', () => {
        expect(describeClockSkew(3.5 * 60_000)).toBe('3.5 minutes behind the server');
        expect(describeClockSkew(-2 * 60_000)).toBe('2 minutes ahead of the server');
        expect(describeClockSkew(60_000)).toBe('1 minute behind the server');
        expect(describeClockSkew(45 * 60_000)).toBe('45 minutes behind the server');
    });
});
