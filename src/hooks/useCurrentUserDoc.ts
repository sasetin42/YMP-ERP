'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, getDb } from '@/lib/firebase/config';

interface CurrentUserDoc<T> extends Record<string, any> {
    id: string;
}

/**
 * Subscribes to `users/{uid}` only. Keeping this scoped to the signed-in user
 * lets Firestore rules deny access to the rest of the users collection.
 */
export function useCurrentUserDoc<T extends { id?: string }>() {
    const [data, setData] = useState<(T & CurrentUserDoc<T>) | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let unsubscribeSnapshot: (() => void) | undefined;

        const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
            unsubscribeSnapshot?.();
            unsubscribeSnapshot = undefined;

            if (!user) {
                setData(null);
                setLoading(false);
                return;
            }

            unsubscribeSnapshot = onSnapshot(
                doc(getDb(), 'users', user.uid),
                (snapshot) => {
                    setData(snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as T & CurrentUserDoc<T>) : null);
                    setLoading(false);
                },
                (error) => {
                    console.error('Error fetching the current user profile:', error);
                    setData(null);
                    setLoading(false);
                }
            );
        });

        return () => {
            unsubscribeAuth();
            unsubscribeSnapshot?.();
        };
    }, []);

    return { data, loading };
}
