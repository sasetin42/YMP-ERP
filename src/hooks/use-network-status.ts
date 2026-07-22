/**
 * Network Status Hook
 * Monitors network connectivity and quality
 */

'use client';

import * as React from 'react';
import { NetworkStatus } from '../lib/offline/types';

export function useNetworkStatus() {
    const [status, setStatus] = React.useState<NetworkStatus>({
        online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    });

    React.useEffect(() => {
        const updateOnlineStatus = () => {
            const connection = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;

            setStatus({
                online: navigator.onLine,
                effectiveType: connection?.effectiveType,
                downlink: connection?.downlink,
                rtt: connection?.rtt,
            });
        };

        // Initial check
        updateOnlineStatus();

        // Listen for online/offline events
        window.addEventListener('online', updateOnlineStatus);
        window.addEventListener('offline', updateOnlineStatus);

        // Listen for connection changes (if supported)
        const connection = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
        if (connection) {
            connection.addEventListener('change', updateOnlineStatus);
        }

        return () => {
            window.removeEventListener('online', updateOnlineStatus);
            window.removeEventListener('offline', updateOnlineStatus);

            if (connection) {
                connection.removeEventListener('change', updateOnlineStatus);
            }
        };
    }, []);

    return status;
}
