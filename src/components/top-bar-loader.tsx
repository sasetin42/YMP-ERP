'use client';

import { useCallback, useEffect, useRef, useState, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Loader2, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { finishNavigation, startNavigation, useNavigationFeedback } from '@/lib/navigation';

/** A navigation that never commits must not leave the bar on screen forever. */
const MAX_PENDING_MS = 15000;
/** Only show the floating hint once the screen is actually taking a moment. */
const HINT_DELAY_MS = 320;
/** How long the completed bar stays on screen while it fades out. */
const FADE_OUT_MS = 220;

function isModifiedClick(event: MouseEvent) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

function isInternalHref(href: string) {
  return (
    href.length > 0 &&
    !href.startsWith('#') &&
    !href.startsWith('http') &&
    !href.startsWith('//') &&
    !href.startsWith('mailto:') &&
    !href.startsWith('tel:') &&
    !href.startsWith('javascript:')
  );
}

function TopBarLoaderInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const navigation = useNavigationFeedback();

  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [label, setLabel] = useState<string | null>(null);

  const visibleRef = useRef(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hintRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const capRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetTimers = useCallback(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (hintRef.current) {
      clearTimeout(hintRef.current);
      hintRef.current = null;
    }
    if (capRef.current) {
      clearTimeout(capRef.current);
      capRef.current = null;
    }
    if (hideRef.current) {
      clearTimeout(hideRef.current);
      hideRef.current = null;
    }
  }, []);

  useEffect(() => {
    setIsOffline(!navigator.onLine);
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Any internal link click (sidebar, header, cards, pagination) starts the
  // feedback on the same event as the navigation itself, before React renders.
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || isModifiedClick(event)) return;

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.('a') as HTMLAnchorElement | null;
      if (!anchor || anchor.dataset.noNavFeedback !== undefined) return;

      const href = anchor.getAttribute('href');
      if (!href || !isInternalHref(href)) return;
      if (anchor.getAttribute('target') === '_blank' || anchor.hasAttribute('download')) return;

      let targetUrl: URL;
      try {
        targetUrl = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (targetUrl.origin !== window.location.origin) return;

      const currentUrl = new URL(window.location.href);
      if (currentUrl.pathname === targetUrl.pathname && currentUrl.search === targetUrl.search) {
        return;
      }

      const anchorLabel = anchor.dataset.navLabel || anchor.textContent || '';
      startNavigation(
        `${targetUrl.pathname}${targetUrl.search}`,
        anchorLabel.replace(/\s+/g, ' ').trim()
      );
    };

    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, []);

  // The new route committed: complete the bar instead of cutting it off.
  useEffect(() => {
    finishNavigation();
  }, [pathname, searchParams]);

  // Pending navigation drives the whole indicator, whether it was started by a
  // link click or by a programmatic router.push.
  useEffect(() => {
    if (navigation.pending) {
      resetTimers();
      setLabel(navigation.label);
      setShowHint(false);
      setVisible(true);
      visibleRef.current = true;
      setProgress(12);

      tickRef.current = setInterval(() => {
        setProgress((prev) => (prev >= 90 ? 90 : prev + Math.max(1.5, (90 - prev) * 0.14)));
      }, 160);
      hintRef.current = setTimeout(() => setShowHint(true), HINT_DELAY_MS);
      capRef.current = setTimeout(() => finishNavigation(), MAX_PENDING_MS);
      return;
    }

    resetTimers();
    setShowHint(false);
    if (!visibleRef.current) return;

    setProgress(100);
    hideRef.current = setTimeout(() => {
      visibleRef.current = false;
      setVisible(false);
      setProgress(0);
    }, FADE_OUT_MS);
  }, [navigation.pending, navigation.label, resetTimers]);

  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none fixed inset-x-0 top-0 z-[99999] h-[3px] transition-opacity duration-200',
          visible ? 'opacity-100' : 'opacity-0'
        )}
      >
        <div
          className="h-full rounded-r-full bg-gradient-to-r from-sky-500 via-primary to-indigo-500 shadow-[0_1px_10px_rgba(37,99,235,0.55)] transition-[width] duration-200 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-5 z-[99999] flex justify-center px-4"
      >
        <div
          className={cn(
            'flex items-center gap-2.5 rounded-full border border-border/70 bg-background/95 py-1.5 pl-1.5 pr-2.5 shadow-[0_18px_45px_-18px_rgba(2,6,23,0.45)] backdrop-blur-md transition-all duration-200 sm:pr-3.5',
            showHint && visible
              ? 'translate-y-0 opacity-100'
              : 'invisible translate-y-2 opacity-0'
          )}
        >
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10">
            {isOffline ? (
              <WifiOff className="h-3.5 w-3.5 text-destructive" />
            ) : (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
            )}
          </span>
          <span className="max-w-[62vw] truncate text-[12.5px] font-medium text-foreground sm:max-w-none">
            {isOffline
              ? 'Offline — opening from cache…'
              : label
                ? `Opening ${label}…`
                : 'Loading…'}
          </span>
          <span className="ml-0.5 hidden h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted sm:block">
            <span
              className="block h-full rounded-full bg-gradient-to-r from-primary to-sky-400 transition-[width] duration-200"
              style={{ width: `${Math.min(100, Math.round(progress))}%` }}
            />
          </span>
        </div>
      </div>
    </>
  );
}

export function TopBarLoader() {
  return (
    <Suspense fallback={null}>
      <TopBarLoaderInner />
    </Suspense>
  );
}
