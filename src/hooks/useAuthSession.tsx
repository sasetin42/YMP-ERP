
'use client';

import { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { auth, getDb } from '@/lib/firebase/config';
import { useRouter, usePathname } from 'next/navigation';
import { addDocument } from '@/lib/firestore-server';

const protectedRoutes = ['/dashboard']; // Add all routes/prefixes that require authentication

interface AuthUser extends User {
  role?: string;
  displayName: string;
}

export const useAuthSession = () => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const handleSignOut = useCallback(async () => {
    try {
      if (auth.currentUser) {
        const db = getDb();
        const userDoc = await getDoc(doc(db, "users", auth.currentUser.uid));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          // Log the event BEFORE signing out
          await addDocument('securityLogs', {
            timestamp: serverTimestamp(),
            event: "User logout",
            user: userData.name || auth.currentUser.email,
            ip: "192.168.1.110", // Mock IP
            status: "Success"
          });
        }
      }
      await signOut(auth);
      router.push('/login');
    } catch (error) {
      console.error("Error signing out: ", error);
      await signOut(auth).catch(err => console.error("Secondary sign out attempt failed:", err));
      router.push('/login');
    }
  }, [router]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          const db = getDb();
          const userDoc = await getDoc(doc(db, "users", firebaseUser.uid));
          if (userDoc.exists()) {
            const userData = userDoc.data();
            const authUser: AuthUser = {
              ...firebaseUser,
              role: userData.role,
              displayName: userData.name || firebaseUser.email,
            };
            setUser(authUser);
          } else {
            console.warn(`User ${firebaseUser.uid} found in Auth but not in Firestore. Forcing sign out.`);
            await addDocument('securityLogs', {
              timestamp: serverTimestamp(),
              event: "Orphaned user session detected",
              user: firebaseUser.email,
              ip: "N/A",
              status: "Error"
            });
            await handleSignOut();
          }
        } else {
          setUser(null);
        }
      } catch (error) {
        console.error("Error fetching user profile:", error);
        setUser(null); // Fallback to signed out state on error
      } finally {
        setLoading(false);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [handleSignOut]);

  useEffect(() => {
    if (loading) return;

    const isProtectedRoute = protectedRoutes.some(route => pathname.startsWith(route));

    if (!user && isProtectedRoute) {
      router.push('/login');
    } else if (user && (pathname === '/login' || pathname === '/signup' || pathname === '/')) {
      router.push('/dashboard');
    }
  }, [user, loading, pathname, router]);


  return { user, loading, handleSignOut };
};
