import type { Metadata } from 'next';
import './globals.css';
import { Maven_Pro } from 'next/font/google';
import { cn } from '@/lib/utils';
import { Toaster } from '@/components/ui/toaster';
import { OfflineIndicator } from '@/components/ui/offline-indicator';
import { OfflineCacheGuard } from '@/components/offline-cache-guard';
import { SyncStatusProvider } from '@/contexts/sync-status-context';
import { ClientOnly } from "@/components/client-only";
import { TopBarLoader } from '@/components/top-bar-loader';
import { ThemeProvider } from '@/components/theme-provider';

const mavenPro = Maven_Pro({ 
  subsets: ['latin'], 
  variable: '--font-body',
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'Yamashita Mold Philippines | ERP',
  description: 'Enterprise Resource Planning system for Yamashita Mold Philippines - Manage HR, Accounting, Sales, Procurement, Manufacturing, and more.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Yamashita ERP',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-192.png',
  },
};

export const viewport = {
  themeColor: '#f8fafc',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={cn("font-sans antialiased", mavenPro.variable, mavenPro.className)} suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: `
          (function() {
            try {
              var stored = localStorage.getItem('yamashita-theme') || 'light';
              var isDark = stored === 'dark';
              document.documentElement.classList.toggle('dark', isDark);
              document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
            } catch (e) {}
          })();
        `}} />
        <script dangerouslySetInnerHTML={{ __html: `
          (function() {
            window.addEventListener('unhandledrejection', function(e) {
              var m = e.reason ? (e.reason.message || String(e.reason)) : '';
              if (m.indexOf('message channel closed') >= 0) { e.preventDefault(); e.stopPropagation(); }
            });

            var isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

            if (isDev) {
              // Completely disable and unregister service workers on localhost.
              // Prevents stale cache, chunk interception, and 404 deadlocks during development.
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistrations().then(function(regs) {
                  regs.forEach(function(r) { r.unregister(); });
                });
              }
              if ('caches' in window) {
                caches.keys().then(function(keys) {
                  keys.forEach(function(k) { caches.delete(k); });
                });
              }
              return;
            }

            // Production only: a build asset failed to load, so the worker's
            // caches belong to an older build. Drop the worker and those caches,
            // then reload from the network; PWARegister installs the current
            // build's worker once the dashboard mounts.
            if (!navigator.serviceWorker || typeof caches === 'undefined') return;
            var n = parseInt(sessionStorage.getItem('__sw_n') || '0', 10);
            if (n >= 2) return;
            var working = false;
            window.addEventListener('error', function(e) {
              if (working) return;
              var t = e.target;
              if (!t) return;
              var u = t.src || t.href || '';
              if ((t.tagName === 'SCRIPT' || t.tagName === 'LINK') && u.indexOf('/_next/') >= 0) {
                working = true; e.preventDefault(); e.stopPropagation();
                sessionStorage.setItem('__sw_n', String(n + 1));
                navigator.serviceWorker.getRegistrations().then(function(regs) {
                  return Promise.all(Array.from(regs).map(function(r) { return r.unregister(); }));
                }).then(function() {
                  return caches.keys();
                }).then(function(keys) {
                  return Promise.all(Array.from(keys).map(function(k) { return caches.delete(k); }));
                }).then(function() {
                  location.reload();
                });
              }
            }, true);
          })();
        `}} />
        <ThemeProvider>
        <SyncStatusProvider>
          <TopBarLoader />
          <div className="relative flex min-h-screen flex-col" suppressHydrationWarning>
            {children}
            <ClientOnly>
              <OfflineCacheGuard />
              <OfflineIndicator />
              <Toaster />
            </ClientOnly>
          </div>
        </SyncStatusProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
