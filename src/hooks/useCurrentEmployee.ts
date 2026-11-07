'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where, type QueryConstraint } from 'firebase/firestore';
import { auth, getDb } from '@/lib/firebase/config';

/**
 * Resolves the signed-in user's own employee record.
 *
 * The dashboard only needs this one record (for the personal-dashboard link),
 * so it must not subscribe to the whole employees collection — that collection
 * carries profile photos and made every workspace load unnecessarily heavy.
 */
export function useCurrentEmployee(employeeId?: string | null, email?: string | null) {
  const [data, setData] = useState<any | null>(null);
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

      const lookup: QueryConstraint | null = employeeId
        ? where('employeeId', '==', employeeId)
        : email
          ? where('email', '==', email)
          : null;

      if (!lookup) {
        setData(null);
        setLoading(false);
        return;
      }

      unsubscribeSnapshot = onSnapshot(
        query(collection(getDb(), 'employees'), lookup, limit(1)),
        (snapshot) => {
          setData(snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() });
          setLoading(false);
        },
        (error) => {
          console.error('Error fetching the current employee record:', error);
          setData(null);
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      unsubscribeSnapshot?.();
    };
  }, [employeeId, email]);

  return { data, loading };
}
