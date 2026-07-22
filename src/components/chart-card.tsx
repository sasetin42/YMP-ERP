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
        <Card className={cn('hover:shadow-md transition-shadow duration-200', className)}>
            <CardHeader>
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        {Icon && (
                            <div className="p-2 rounded-lg bg-primary/10">
                                <Icon className="h-5 w-5 text-primary" />
                            </div>
                        )}
                        <div>
                            <CardTitle className="text-lg">{title}</CardTitle>
                            {description && (
                                <CardDescription className="mt-1">{description}</CardDescription>
                            )}
                        </div>
                    </div>
                    {headerAction && (
                        <div>{headerAction}</div>
                    )}
                </div>
            </CardHeader>
            <CardContent>
                <div className="w-full">
                    {children}
                </div>
                {footer && (
                    <div className="mt-4 pt-4 border-t">
                        {footer}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
