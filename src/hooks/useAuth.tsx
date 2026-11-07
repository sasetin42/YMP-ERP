
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import { auth, getDb } from '@/lib/firebase/config';
import { doc, getDoc, serverTimestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { addDocument } from '@/lib/firestore-server';
import type { Role } from '@/lib/data';
import { createUser } from '@/lib/cloudFunctions';
import { getRoleLandingRoute } from '@/lib/role-routing';


// Password validation regex: at least 6 characters.
const passwordRegex = /^.{6,}$/;

export const useAuth = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const router = useRouter();

  const handleAuthError = (err: any) => {
    let errorMessage = 'An unexpected error occurred.';
    if (err.code) {
      switch (err.code) {
        case 'auth/user-not-found':
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
          errorMessage = 'Invalid email or password.';
          break;
        case 'auth/email-already-in-use':
          errorMessage = 'This email is already registered in Firebase Authentication.';
          break;
        case 'auth/weak-password':
          errorMessage = 'Password is too weak. Please choose a stronger password.';
          break;
        case 'auth/invalid-email':
          errorMessage = 'Please enter a valid email address.'
          break;
        default:
          errorMessage = err.message;
      }
    }
    setError(errorMessage);
    return errorMessage;
  };

  const signup = async (email: string, password: string, displayName: string, additionalData: any = {}) => {
    const normalizedEmail = email.trim().toLowerCase();
    setLoading(true);
    setError(null);
    setMessage(null);

    if (!passwordRegex.test(password)) {
      const errorMsg = 'Password must be at least 6 characters long.';
      setError(errorMsg);
      setLoading(false);
      return { error: errorMsg };
    }

    const db = getDb();
    const usersQuery = query(collection(db, "users"), where("email", "==", normalizedEmail));
    const querySnapshot = await getDocs(usersQuery);
    if (!querySnapshot.empty) {
      const errorMsg = 'An account with this email already exists in the ERP system.';
      setError(errorMsg);
      setLoading(false);
      return { error: errorMsg };
    }

    try {
      // Call the server-side Genkit flow to handle user creation
      const result = await createUser({
        email: normalizedEmail,
        password,
        displayName,
        additionalData
      });

      if (!result.success) {
        throw new Error(result.message);
      }

      setMessage('Account created successfully!');
      return { user: { uid: result.userId } };

    } catch (err: any) {
      const errorMsg = handleAuthError(err);
      return { error: errorMsg };
    } finally {
      setLoading(false);
    }
  };

  const login = async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    setLoading(true);
    setError(null);
    try {
      const userCredential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const user = userCredential.user;

      const db = getDb();
      const userDocRef = doc(db, "users", user.uid);
      const userDoc = await getDoc(userDocRef);

      let userData;

      if (userDoc.exists()) {
        userData = userDoc.data();
      } else {
        setError('User profile not found in database.');
        await signOut(auth);
        return;
      }

      if (userData && userData.status === 'inactive') {
        setError('This account is deactivated. Please contact an administrator.');
        await signOut(auth);
        return;
      }

      if (userData && userData.roleId) {
        const rolesRef = collection(db, 'roles');
        const rolesSnap = await getDocs(rolesRef);
        const allRoles = rolesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Role[];
        const role = allRoles.find(r => r.id === userData.roleId);

        if (!role) {
          setError('User role not found. Please contact support.');
          await signOut(auth);
          return;
        }

        // Create login notification
        try {
          await addDocument('securityLogs', {
            timestamp: serverTimestamp(),
            event: "User login",
            user: userData.name,
            ip: "192.168.1.100", // Mock IP
            status: "Success"
          });
        } catch (logErr) {
          console.warn("Could not write login success log:", logErr);
        }

        // Employees still on the provisioned default password land on their
        // own workspace, where they can set a private password.
        const landingRoute = getRoleLandingRoute(userData, role);
        router.push(landingRoute);
      } else {
        setError('User role not found. Please contact support.');
        await signOut(auth);
      }

    } catch (err: any) {
      handleAuthError(err);
      try {
        await addDocument('securityLogs', {
          timestamp: serverTimestamp(),
          event: "Failed login attempt",
          user: normalizedEmail, // Log the email used for the attempt
          ip: "203.177.45.123", // Mock IP
          status: "Warning"
        });
      } catch (logErr) {
        console.warn("Could not write failed login attempt log:", logErr);
      }
    } finally {
      setLoading(false);
    }
  };

  const sendPasswordReset = async (email: string) => {
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      await sendPasswordResetEmail(auth, email);
      setMessage('If an account exists for this email, a password reset link has been sent.');
    } catch (err: any) {
      setMessage('If an account exists for this email, a password reset link has been sent.');
    } finally {
      setLoading(false);
    }
  };

  return { signup, login, sendPasswordReset, loading, error, message };
};
