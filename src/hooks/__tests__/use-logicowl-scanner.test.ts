// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useLogicOwlScanner } from '../use-logicowl-scanner';

const FIRST_BADGE = 'YMP-EMP-111';
const SECOND_BADGE = 'YMP-EMP-222';

/**
 * Types one badge the way a HID wedge does: a keydown every 20 ms, with the
 * clock stopping right after the last character so callers can insert an exact
 * pause before whatever comes next.
 */
function typeBadge(code: string) {
  [...code].forEach((char, index) => {
    if (index > 0) {
      act(() => {
        vi.advanceTimersByTime(20);
      });
    }
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: char, bubbles: true, cancelable: true })
      );
    });
  });
}

describe('useLogicOwlScanner burst splitting', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T08:00:00.000Z'));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('commits the first badge when the next one starts after the split window with its silence timer still pending', () => {
    const onScan = vi.fn();
    const { unmount } = renderHook(() => useLogicOwlScanner({ enabled: true, onScan }));

    typeBadge(FIRST_BADGE);
    expect(onScan).not.toHaveBeenCalled();

    // A throttled background tab or a blocked main thread can delay the 600 ms
    // silence timer past the inter-key split window. Move the clock 1200 ms
    // without letting that timer run: this is exactly the state where the split
    // path must settle the first badge instead of merging it into the next one,
    // which would hand the pipeline one long invalid code and drop both scans.
    act(() => {
      vi.setSystemTime(Date.now() + 1200);
    });

    typeBadge(SECOND_BADGE);

    // The first badge is committed by the split path itself, before any timer
    // gets a chance to run.
    expect(onScan).toHaveBeenNthCalledWith(1, FIRST_BADGE);
    expect(onScan).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(onScan).toHaveBeenNthCalledWith(2, SECOND_BADGE);
    expect(onScan).toHaveBeenCalledTimes(2);

    unmount();
  });

  it('keeps a gap under the split window inside one badge', () => {
    const onScan = vi.fn();
    const { unmount } = renderHook(() => useLogicOwlScanner({ enabled: true, onScan }));

    // 400 ms is under the 500 ms split window, so this pause is a slow gun, not
    // a second badge: neither the split path nor the silence timer may settle
    // the prefix while the rest of the code is still coming.
    typeBadge('YMP-EMP-');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onScan).not.toHaveBeenCalled();

    typeBadge('111');
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith(FIRST_BADGE);

    unmount();
  });
});
