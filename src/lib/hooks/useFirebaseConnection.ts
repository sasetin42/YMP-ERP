'use client';

import { useEffect, useState } from 'react';
import { getDatabase, ref, onValue } from 'firebase/database';

export type ConnectionStatus = 'connected' | 'disconnected' | 'reconnecting';

export function useFirebaseConnection() {
    const [status, setStatus] = useState<ConnectionStatus>('connected');
    const [lastConnected, setLastConnected] = useState<Date>(new Date());

    useEffect(() => {
        try {
            const db = getDatabase();
            const connectedRef = ref(db, '.info/connected');

            const unsubscribe = onValue(connectedRef, (snapshot) => {
                if (snapshot.val() === true) {
                    setStatus('connected');
                    setLastConnected(new Date());
                } else {
                    setStatus('disconnected');
                }
            });

            return () => unsubscribe();
        } catch (error) {
            console.error('Firebase connection monitoring error:', error);
            setStatus('disconnected');
        }
    }, []);

    return { status, lastConnected };
}
