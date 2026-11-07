'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { auth, getDb } from '@/lib/firebase/config';
import { useRouter, usePathname } from 'next/navigation';
import { addDocument } from '@/lib/firestore-server';
import { getRoleLandingRoute } from '@/lib/role-routing';

const protectedRoutes = ['/dashboard']; // Add all routes/prefixes that require authentication

interface AuthUser extends User {
  role?: string;
  roleId?: string;
  displayName: string;
  mustChangePassword?: boolean;
}

interface AuthSessionState {
  user: AuthUser | null;
  loading: boolean;
}

// The dashboard layout, notification provider and kiosk all need the session.
// Resolve it once here and fan it out, instead of opening one auth listener and
// one profile read per useAuthSession() call.
const SERVER_SNAPSHOT: AuthSessionState = { user: null, loading: true };
let sessionState: AuthSessionState = SERVER_SNAPSHOT;
const sessionListeners = new Set<() => void>();
let started = false;

function publishSession(next: AuthSessionState) {
  sessionState = next;
  sessionListeners.forEach((listener) => listener());
}

function getSnapshot() {
  return sessionState;
}

function getServerSnapshot() {
  return SERVER_SNAPSHOT;
}

async function recordSecurityEvent(event: string, user: string | null | undefined, status = 'Success') {
  try {
    await addDocument('securityLogs', {
      timestamp: serverTimestamp(),
      event,
      user: user || 'Unknown',
      ip: 'N/A',
      status,
    });
  } catch (error) {
    console.error('Unable to record security event:', error);
  }
}

function startSession() {
  if (started) return;
  started = true;

  onAuthStateChanged(auth, async (firebaseUser) => {
    try {
      if (!firebaseUser) {
        publishSession({ user: null, loading: false });
        return;
      }

      const db = getDb();
      const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (!userDoc.exists()) {
        console.warn(`User ${firebaseUser.uid} found in Auth but not in Firestore. Forcing sign out.`);
        await recordSecurityEvent('Orphaned user session detected', firebaseUser.email, 'Error');
        await signOut(auth).catch((error) => console.error('Secondary sign out attempt failed:', error));
        publishSession({ user: null, loading: false });
        return;
      }

      const userData = userDoc.data();
      publishSession({
        user: {
          ...firebaseUser,
          role: userData.role,
          displayName: userData.name || firebaseUser.email || 'User',
          mustChangePassword: !!userData.mustChangePassword,
        },
        loading: false,
      });
    } catch (error) {
      console.error('Error fetching user profile:', error);
      publishSession({ user: null, loading: false }); // Fallback to signed out state on error
    }
  });
}

function subscribeSession(listener: () => void) {
  sessionListeners.add(listener);
  startSession();
  return () => {
    sessionListeners.delete(listener);
  };
}

export const useAuthSession = () => {
  const { user, loading } = useSyncExternalStore(subscribeSession, getSnapshot, getServerSnapshot);
  const router = useRouter();
  const pathname = usePathname();

  const handleSignOut = useCallback(async () => {
    try {
      if (auth.currentUser) {
        const db = getDb();
        const userDoc = await getDoc(doc(db, 'users', auth.currentUser.uid));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          // Log the event BEFORE signing out
          await recordSecurityEvent('User logout', userData.name || auth.currentUser.email);
        }
      }
      await signOut(auth);
      router.push('/login');
    } catch (error) {
      console.error('Error signing out: ', error);
      await signOut(auth).catch(err => console.error('Secondary sign out attempt failed:', err));
      router.push('/login');
    }
  }, [router]);

  useEffect(() => {
    if (loading) return;

    const isProtectedRoute = protectedRoutes.some(route => (pathname || '').startsWith(route));

    if (!user && isProtectedRoute) {
      router.push('/login');
    } else if (user && (pathname === '/login' || pathname === '/signup' || pathname === '/')) {
      const targetRoute = getRoleLandingRoute(user, { id: user.roleId, name: user.role });
      router.push(targetRoute);
    }
  }, [user, loading, pathname, router]);

  return { user, loading, handleSignOut };
};
