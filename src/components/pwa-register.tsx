'use client';

import { useEffect } from 'react';

export function PWARegister() {
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        var n = parseInt(sessionStorage.getItem('__sw_n') || '0', 10);
        if (n > 0) return;
        window.addEventListener('load', async function() {
            try {
                var reg = await navigator.serviceWorker.register('/sw.js');
            } catch (e) {}
        });
    }, []);
    return null;
}
