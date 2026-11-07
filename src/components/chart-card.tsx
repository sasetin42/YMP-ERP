'use client';

import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ChartCardProps {
    title: string;
    description?: string;
    icon?: LucideIcon;
    children: React.ReactNode;
    className?: string;
    headerAction?: React.ReactNode;
    footer?: React.ReactNode;
}

export function ChartCard({
    title,
    description,
    icon: Icon,
    children,
    className,
    headerAction,
    footer,
}: ChartCardProps) {
    return (
        <Card className={cn('overflow-hidden border-border/70 shadow-card', className)}>
            <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-border/60 pb-4">
                <div className="flex items-center gap-3">
                    {Icon && (
                        <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary ring-1 ring-inset ring-primary/15">
                            <Icon className="h-[18px] w-[18px]" />
                        </div>
                    )}
                    <div className="min-w-0">
                        <CardTitle className="text-[15px]">{title}</CardTitle>
                        {description && (
                            <CardDescription className="mt-0.5">{description}</CardDescription>
                        )}
                    </div>
                </div>
                {headerAction && (
                    <div className="shrink-0">{headerAction}</div>
                )}
            </CardHeader>
            <CardContent className="pt-5">
                <div className="w-full">
                    {children}
                </div>
                {footer && (
                    <div className="mt-4 border-t border-border/60 pt-4">
                        {footer}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
