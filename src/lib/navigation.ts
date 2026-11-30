'use client';

import { useSyncExternalStore } from 'react';

/**
 * Pending navigation feedback.
 *
 * The App Router only paints the next screen once its chunks and data are
 * ready, so a click on a heavy module can look like nothing happened. This
 * store records the click immediately and lets any link, menu row or loader
 * acknowledge it before the new route commits.
 */
export type NavigationFeedback = {
  /** True while an internal navigation was requested but has not rendered yet. */
  pending: boolean;
  /** Destination path (pathname + search) of the pending navigation. */
  href: string | null;
  /** Destination label, used for the "Opening …" hint. */
  label: string | null;
  /** Epoch ms when the navigation started; 0 while idle. */
  startedAt: number;
};

const IDLE: NavigationFeedback = { pending: false, href: null, label: null, startedAt: 0 };

let current: NavigationFeedback = IDLE;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // A broken subscriber must never block navigation.
    }
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): NavigationFeedback {
  return current;
}

/** Called the moment a link or menu item is activated. */
export function startNavigation(href: string, label?: string | null) {
  const nextHref = href || null;
  // Re-selecting the same destination during a pending navigation keeps the
  // original start time so the progress bar does not restart.
  if (current.pending && current.href === nextHref) return;
  current = {
    pending: true,
    href: nextHref,
    label: label?.replace(/\s+/g, ' ').trim() || null,
    startedAt: Date.now(),
  };
  emit();
}

/** Called once the new route is committed (or when a navigation gives up). */
export function finishNavigation() {
  if (!current.pending) return;
  current = IDLE;
  emit();
}

export function getNavigationFeedback(): NavigationFeedback {
  return current;
}

export function useNavigationFeedback(): NavigationFeedback {
  return useSyncExternalStore(subscribe, getSnapshot, () => IDLE);
}
