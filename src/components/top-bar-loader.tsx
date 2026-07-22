'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Loader2, WifiOff } from 'lucide-react';

function TopBarLoaderInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [showSlowIndicator, setShowSlowIndicator] = useState(false);
  const slowTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    // Track browser online/offline status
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

  useEffect(() => {
    // Whenever the pathname or search params change, complete the progress bar
    if (visible) {
      setProgress(100);
      if (slowTimeoutRef.current) {
        clearTimeout(slowTimeoutRef.current);
      }
      const timer = setTimeout(() => {
        setVisible(false);
        setProgress(0);
        setShowSlowIndicator(false);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [pathname, searchParams, visible]);

  useEffect(() => {
    const handleAnchorClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const anchor = target.closest('a');

      if (!anchor) return;

      const href = anchor.getAttribute('href');
      if (!href) return;

      // Ignore external links, downloads, hash links, target="_blank", or modifier clicks
      if (
        href.startsWith('http') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        href.startsWith('#') ||
        anchor.getAttribute('target') === '_blank' ||
        anchor.hasAttribute('download') ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      // Ignore matching current path to avoid animating on same page click
      const currentUrl = new URL(window.location.href);
      const targetUrl = new URL(href, window.location.href);
      if (currentUrl.pathname === targetUrl.pathname && currentUrl.search === targetUrl.search) {
        return;
      }

      // Start the progress loader
      setVisible(true);
      setProgress(20);
      setShowSlowIndicator(false);

      if (slowTimeoutRef.current) {
        clearTimeout(slowTimeoutRef.current);
      }
      slowTimeoutRef.current = setTimeout(() => {
        setShowSlowIndicator(true);
      }, 150);

      // Gradually increase up to 90%
      const interval = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 90) {
            clearInterval(interval);
            return 90;
          }
          return prev + Math.random() * 15;
        });
      }, 100);

      anchor.addEventListener('mouseup', () => clearInterval(interval), { once: true });
    };

    document.addEventListener('click', handleAnchorClick);
    return () => {
      document.removeEventListener('click', handleAnchorClick);
      if (slowTimeoutRef.current) {
        clearTimeout(slowTimeoutRef.current);
      }
    };
  }, []);

  return (
    <>
      {visible && (
        <div className="fixed top-0 left-0 right-0 z-[99999] pointer-events-none h-[3px] bg-transparent">
          <div
            className="h-full bg-gradient-to-r from-blue-500 via-indigo-500 to-primary transition-all duration-300 ease-out shadow-[0_1px_8px_rgba(59,130,246,0.5)]"
            style={{
              width: `${progress}%`,
            }}
          />
        </div>
      )}
      {showSlowIndicator && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[99999] animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-full border border-primary/20 bg-background/90 backdrop-blur-md shadow-2xl">
            {isOffline ? (
              <WifiOff className="h-4 w-4 text-destructive animate-pulse" />
            ) : (
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            )}
            <span className="text-sm font-medium text-foreground select-none">
              {isOffline ? 'Offline Mode: Loading from local cache...' : 'Connecting...'}
            </span>
          </div>
        </div>
      )}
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

