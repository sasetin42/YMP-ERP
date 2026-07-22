'use client';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { LucideIcon, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect, useState, useRef } from 'react';

interface StatCardProps {
    title: string;
    value: string | number;
    icon: LucideIcon;
    description: string;
    color?: string;
    trend?: {
        value: number;
        label: string;
        direction: 'up' | 'down' | 'neutral';
    };
    className?: string;
    variant?: 'default' | 'compact';
}

export function StatCard({ title, value, icon: Icon, description, color = "text-primary", trend, className, variant = 'default' }: StatCardProps) {
    const [isAnimating, setIsAnimating] = useState(false);
    const prevValueRef = useRef(value);

    useEffect(() => {
        if (prevValueRef.current !== value) {
            setIsAnimating(true);
            const timeout = setTimeout(() => setIsAnimating(false), 500);
            prevValueRef.current = value;
            return () => clearTimeout(timeout);
        }
    }, [value]);

    const TrendIcon = trend?.direction === 'up' ? TrendingUp : trend?.direction === 'down' ? TrendingDown : Minus;
    const trendColor = trend?.direction === 'up' ? 'text-emerald-600' : trend?.direction === 'down' ? 'text-rose-600' : 'text-slate-500';
    const trendBg = trend?.direction === 'up' ? 'bg-emerald-50' : trend?.direction === 'down' ? 'bg-rose-50' : 'bg-slate-50';

    if (variant === 'compact') {
        return (
            <Card className={cn(
                "relative overflow-hidden transition-all duration-300 group hover:shadow-xl hover:-translate-y-0.5",
                "bg-white/80 backdrop-blur-md border-white/40 shadow-sm",
                className
            )}>
                <CardContent className="p-3 flex items-center gap-3">
                    <div className={cn("h-10 w-10 shrink-0 rounded-lg bg-primary/5 flex items-center justify-center border border-primary/10", color)}>
                        <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 group-hover:text-primary transition-colors truncate">
                            {title}
                        </p>
                        <div className="flex items-baseline gap-2">
                            <span className={cn(
                                "text-lg font-semibold tracking-tighter text-slate-800",
                                isAnimating && "animate-pulse"
                            )}>
                                {value}
                            </span>
                            {trend && (
                                <span className={cn("text-[9px] font-semibold", trendColor)}>
                                    {trend.direction === 'up' ? '+' : '-'}{Math.abs(trend.value)}%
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
            "relative overflow-hidden transition-all duration-300 group hover:shadow-2xl hover:-translate-y-1",
            "bg-gradient-to-br from-white/95 to-white/70 backdrop-blur-xl border-white/40 shadow-lg",
            className
        )}>
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                <Icon className="h-16 w-16 -mr-4 -mt-4 rotate-12" />
            </div>
            
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold uppercase tracking-widest text-slate-500 group-hover:text-primary transition-colors">{title}</CardTitle>
                <div className={cn("h-8 w-8 rounded-xl bg-primary/10 flex items-center justify-center shadow-inner ring-1 ring-primary/20", color)}>
                    <Icon className="h-4 w-4" />
                </div>
            </CardHeader>
            <CardContent>
                <div className={cn(
                    "text-3xl font-semibold tracking-tighter text-slate-900 transition-all duration-300",
                    isAnimating && "animate-pulse scale-105"
                )}>
                    {value}
                </div>
                
                <div className="flex flex-col gap-1.5 mt-3">
                    {trend && (
                        <div className={cn(
                            "flex items-center gap-1.5 w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold",
                            trendColor, trendBg
                        )}>
                            <TrendIcon className="h-3 w-3" />
                            <span>{Math.abs(trend.value)}%</span>
                            <span className="opacity-70">{trend.label}</span>
                        </div>
                    )}
                    <p className="text-[11px] font-medium text-slate-400 line-clamp-1 group-hover:text-slate-600 transition-colors">
                        {description}
                    </p>
                </div>
            </CardContent>
        </Card>
    );
}
