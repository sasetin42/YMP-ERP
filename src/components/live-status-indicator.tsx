'use client';

import { useFirebaseConnection } from '@/lib/hooks/useFirebaseConnection';
import { cn } from '@/lib/utils';
import { Wifi, WifiOff, RefreshCw } from 'lucide-react';

export function LiveStatusIndicator() {
    const { status } = useFirebaseConnection();

    const statusConfig = {
        connected: {
            icon: Wifi,
            label: 'Live',
            color: 'text-green-600',
            bgColor: 'bg-green-50',
            dotColor: 'bg-green-500',
            animate: 'animate-pulse',
        },
        disconnected: {
            icon: WifiOff,
            label: 'Offline',
            color: 'text-red-600',
            bgColor: 'bg-red-50',
            dotColor: 'bg-red-500',
            animate: '',
        },
        reconnecting: {
            icon: RefreshCw,
            label: 'Reconnecting',
            color: 'text-yellow-600',
            bgColor: 'bg-yellow-50',
            dotColor: 'bg-yellow-500',
            animate: 'animate-spin',
        },
    };

    const config = statusConfig[status];
    const Icon = config.icon;

    return (
        <div className={cn('flex items-center gap-2 px-3 py-1.5 rounded-full border', config.bgColor, config.color)}>
            <div className="relative flex items-center">
                <span className={cn('h-2 w-2 rounded-full', config.dotColor, status === 'connected' && 'animate-pulse')} />
            </div>
            <Icon className={cn('h-3.5 w-3.5', config.animate)} />
            <span className="text-xs font-medium hidden sm:inline">{config.label}</span>
        </div>
    );
}
