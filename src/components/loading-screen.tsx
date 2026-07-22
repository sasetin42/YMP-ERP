
'use client';

import Image from 'next/image';
import { Building2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCollection } from '@/lib/firestore';
import { useMemo } from 'react';

export function LoadingScreen() {
  const { data: settingsData } = useCollection<any>('settings');

  const settings = useMemo(() => settingsData?.find(s => s.id === 'main') || ({} as any), [settingsData]);

  const companyName = settings.loadingScreenTitle || "YAMASHITA MOLD PHILIPPINES CORPORATION";
  const subtitle = settings.loadingScreenSubtitle || "Initializing ERP System...";
  const logoUrl = settings.loadingScreenLogo;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background text-foreground animate-fade-in">
      <div className="relative flex flex-col items-center justify-center">
        <div className="relative flex items-center justify-center h-24 w-24 mb-6">
          <div className="absolute h-full w-full bg-primary/10 rounded-full animate-pulse-slow delay-500"></div>
          <div className="absolute h-[75%] w-[75%] bg-primary/20 rounded-full animate-pulse-slow"></div>
          {logoUrl ? (
            <Image src={logoUrl} alt="Loading Logo" width={64} height={64} className="h-16 w-16 object-contain animate-pulse-slow delay-200" />
          ) : (
            <Building2 className="h-12 w-12 text-primary animate-pulse-slow delay-200" />
          )}
        </div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-wider text-center px-4">
          {companyName.split("").map((char: string, index: number) => (
            <span
              key={index}
              className="animate-fade-in-up"
              style={{ animationDelay: `${index * 50}ms`, animationFillMode: 'both' }}
            >
              {char === " " ? "\u00A0" : char}
            </span>
          ))}
        </h1>
        <p className="mt-4 text-muted-foreground animate-fade-in" style={{ animationDelay: '1.5s', animationFillMode: 'both' }}>
          {subtitle}
        </p>
      </div>
      <div className="w-full max-w-sm overflow-hidden rounded-full h-2 bg-muted mt-8">
        <div className="h-full bg-primary animate-pulse-slow" style={{ width: '100%', animationDuration: '2s' }}></div>
      </div>
    </div>
  );
}
