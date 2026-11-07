'use client';

import { Card, CardContent } from '@/components/ui/card';
import { LucideIcon, TrendingUp, TrendingDown, Minus, ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect, useState, useRef } from 'react';
import type { ReactNode } from 'react';

interface StatCardProps {
    title: string;
    value: ReactNode;
    icon: LucideIcon;
    description?: string;
    color?: string;
    trend?: {
        value: number;
        label: string;
        direction: 'up' | 'down' | 'neutral';
    };
    className?: string;
    variant?: 'default' | 'compact';
}

const toneStyles: Record<string, string> = {
    'text-primary': 'bg-primary/10 text-primary ring-primary/15',
    'text-info': 'bg-info/10 text-info ring-info/15',
    'text-warning': 'bg-warning/10 text-warning ring-warning/15',
    'text-success': 'bg-success/10 text-success ring-success/15',
    'text-destructive': 'bg-destructive/10 text-destructive ring-destructive/15',
    'text-emerald-600': 'bg-emerald-500/10 text-emerald-600 ring-emerald-500/15',
    'text-rose-600': 'bg-rose-500/10 text-rose-600 ring-rose-500/15',
    'text-amber-600': 'bg-amber-500/10 text-amber-600 ring-amber-500/15',
    'text-violet-600': 'bg-violet-500/10 text-violet-600 ring-violet-500/15',
    'text-sky-600': 'bg-sky-500/10 text-sky-600 ring-sky-500/15',
};

export function StatCard({ title, value, icon: Icon, description, color = "text-primary", trend, className, variant = 'default' }: StatCardProps) {
    const [isAnimating, setIsAnimating] = useState(false);
    const prevValueRef = useRef(value);
    const iconTone = toneStyles[color] ?? toneStyles['text-primary'];

    useEffect(() => {
        if (prevValueRef.current !== value) {
            setIsAnimating(true);
            const timeout = setTimeout(() => setIsAnimating(false), 500);
            prevValueRef.current = value;
            return () => clearTimeout(timeout);
        }
    }, [value]);

    const TrendIcon = trend?.direction === 'up' ? TrendingUp : trend?.direction === 'down' ? TrendingDown : Minus;
    const trendTone = trend?.direction === 'up'
        ? 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20'
        : trend?.direction === 'down'
            ? 'bg-rose-500/10 text-rose-700 ring-rose-500/20'
            : 'bg-muted text-muted-foreground ring-border';

    if (variant === 'compact') {
        return (
            <Card className={cn("group h-full overflow-hidden border-border/70 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-elevated", className)}>
                <CardContent className="flex h-full items-center gap-3 p-3.5">
                    <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg ring-1 ring-inset", iconTone)}>
                        <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                        <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                            {title}
                        </p>
                        <div className="flex items-baseline gap-2">
                            <span className={cn("text-lg font-semibold tabular-nums tracking-tight text-foreground", isAnimating && "animate-pulse-value")}>
                                {value}
                            </span>
                            {trend && (
                                <span className={cn("text-[10px] font-semibold", trend.direction === 'down' ? 'text-rose-600' : trend.direction === 'up' ? 'text-emerald-600' : 'text-muted-foreground')}>
                                    {trend.direction === 'up' ? '+' : trend.direction === 'down' ? '-' : ''}{Math.abs(trend.value)}%
                                </span>
                            )}
                        </div>
                    </div>
                </CardContent>
            </Card>
        );
    }

    return (
        <Card className={cn(
            "group relative flex h-full flex-col overflow-hidden border-border/70 shadow-card transition-all duration-300",
            "hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-elevated",
            className
        )}>
            <div className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-primary/[0.05] blur-2xl transition-opacity duration-500 group-hover:opacity-100 sm:opacity-0" />
            <CardContent className="relative flex flex-1 flex-col justify-between p-4.5 sm:p-5">
                {/* Zone 1: Title & Icon (Uniform Row Height & Equal Padding) */}
                <div className="flex items-start justify-between gap-3">
                    <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                        {title}
                    </p>
                    <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset transition-transform duration-300 group-hover:scale-105", iconTone)}>
                        <Icon className="h-[18px] w-[18px]" />
                    </div>
                </div>

                {/* Zone 2: Value & Trend Badge (Normalized vertical height & baseline) */}
                <div className="my-auto space-y-2 py-1">
                    <p className={cn("text-[26px] font-semibold leading-none tabular-nums tracking-tight text-foreground transition-all", isAnimating && "animate-pulse-value")}>
                        {value}
                    </p>

                    <div className="flex min-h-[22px] items-center">
                        {trend ? (
                            <span className={cn(
                                "inline-flex w-fit items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
                                trendTone
                            )}>
                                <TrendIcon className="h-3 w-3" />
                                <span>{Math.abs(trend.value)}%</span>
                                <span className="font-medium opacity-80">{trend.label}</span>
                            </span>
                        ) : (
                            <span className="h-5 block" aria-hidden="true" />
                        )}
                    </div>
                </div>

                {/* Zone 3: Footer & Baseline Description (Guaranteed equal alignment) */}
                <div className="mt-auto flex min-h-[32px] items-end justify-between gap-2 pt-2.5 border-t border-border/40">
                    <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {description || "\u00A0"}
                    </p>
                    <ArrowUpRight className="mb-0.5 h-4 w-4 shrink-0 text-muted-foreground/0 transition-all duration-300 group-hover:text-primary group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </div>
            </CardContent>
        </Card>
    );
}
