'use client';

import { useEffect } from 'react';

export function PWARegister() {
    useEffect(() => {
        if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') return;
        var n = parseInt(sessionStorage.getItem('__sw_n') || '0', 10);
        if (n > 0) return;
        window.addEventListener('load', async function() {
            try {
                await navigator.serviceWorker.register('/sw.js');
            } catch (e) {}
        });
    }, []);
    return null;
}
