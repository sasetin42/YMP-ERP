'use client';

import { getMessaging, getToken, onMessage, isSupported, Messaging } from 'firebase/messaging';
import { app } from './config';
import { updateDocument } from '../firestore';

let messagingInstance: Messaging | null = null;

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;

  if (!messagingInstance) {
    try {
      messagingInstance = getMessaging(app);
    } catch (err) {
      console.warn('[FCM] Messaging initialization skipped or unsupported:', err);
      return null;
    }
  }
  return messagingInstance;
}

export async function requestFCMToken(userUid?: string): Promise<string | null> {
  if (typeof window === 'undefined' || !('Notification' in window)) return null;

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return null;
    }

    const messaging = await getFirebaseMessaging();
    if (!messaging) return null;

    // Service worker registration
    const swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js').catch(async () => {
      return await navigator.serviceWorker.ready;
    });

    const token = await getToken(messaging, {
      serviceWorkerRegistration: swReg,
    }).catch((err) => {
      console.warn('[FCM] Failed to retrieve registration token:', err);
      return null;
    });

    if (token && userUid) {
      // Save or update user FCM token in their user profile doc
      await updateDocument('users', userUid, {
        fcmToken: token,
        lastFcmTokenUpdate: new Date().toISOString(),
      }).catch((e) => console.warn('[FCM] Token sync warning:', e));
    }

    return token;
  } catch (error) {
    console.error('[FCM] Notification permission or token error:', error);
    return null;
  }
}

export function onForegroundMessage(callback: (payload: any) => void): (() => void) | undefined {
  if (typeof window === 'undefined') return;

  let unsubscribe: (() => void) | undefined;
  getFirebaseMessaging().then((messaging) => {
    if (messaging) {
      unsubscribe = onMessage(messaging, (payload) => {
        callback(payload);
      });
    }
  });

  return () => {
    if (unsubscribe) unsubscribe();
  };
}
