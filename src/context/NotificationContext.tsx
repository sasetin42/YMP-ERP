'use client';

import { createContext, useContext, useCallback, useMemo, ReactNode } from 'react';
import { useCollection, updateDocument, deleteDocument } from '@/lib/firestore';
import { useAuthSession } from '@/hooks/useAuthSession';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { toJSDate } from '@/lib/utils';
import { getDb } from '@/lib/firebase/config';
import { serverTimestamp, writeBatch, doc } from 'firebase/firestore';
import { addDocument as addDocumentServer } from '@/lib/firestore-server';

export interface Notification {
  id: string;
  user: string;
  action: string;
  avatar: string;
  profilePicture?: string;
  category?: 'hr' | 'leave' | 'auth' | 'system' | 'payroll' | 'general' | string;
  createdAt: any; 
  read: boolean;
  userId: string; // 'all' or a specific user ID
  time?: string;
  fullDate?: string;
}

interface NotificationContextType {
  notifications: Notification[];
  unreadCount: number;
  addNotification: (notification: Omit<Notification, 'id' | 'createdAt' | 'read'>) => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  clearAll: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function useNotification() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuthSession();
  // Live real-time Firestore listener on the notifications collection
  const { data: rawNotifications } = useCollection<Notification>('notifications');

  const addNotification = useCallback(async (notification: Omit<Notification, 'id' | 'createdAt' | 'read'>) => {
    const newNotification = {
      ...notification,
      createdAt: serverTimestamp(),
      read: false,
    };
    await addDocumentServer('notifications', newNotification);
  }, []);

  const markAsRead = useCallback(async (id: string) => {
    if (!id) return;
    await updateDocument('notifications', id, { read: true });
  }, []);

  const markAllAsRead = useCallback(async () => {
    const unread = (rawNotifications || []).filter(n => !n.read && n.id);
    if (unread.length === 0) return;

    try {
      const db = getDb();
      const batch = writeBatch(db);
      for (const item of unread) {
        batch.update(doc(db, 'notifications', item.id), { read: true });
      }
      await batch.commit();
    } catch {
      await Promise.allSettled(unread.map(n => updateDocument('notifications', n.id, { read: true })));
    }
  }, [rawNotifications]);

  const clearAll = useCallback(async () => {
    const current = (rawNotifications || []).filter(n => Boolean(n.id));
    if (current.length === 0) return;

    try {
      const db = getDb();
      const batch = writeBatch(db);
      for (const item of current) {
        batch.delete(doc(db, 'notifications', item.id));
      }
      await batch.commit();
    } catch {
      await Promise.allSettled(current.map(n => deleteDocument('notifications', n.id)));
    }
  }, [rawNotifications]);

  const deleteNotification = useCallback(async (id: string) => {
    if (!id) return;
    await deleteDocument('notifications', id);
  }, []);

  const formattedNotifications = useMemo(() => {
    return (rawNotifications || [])
      // Filter out notifications intended for other specific users
      .filter(n => !n.userId || n.userId === 'all' || (user && n.userId === user.uid))
      .sort((a, b) => {
        const dateA = toJSDate(a.createdAt);
        const dateB = toJSDate(b.createdAt);
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateB.getTime() - dateA.getTime();
      })
      .map(n => {
        const date = toJSDate(n.createdAt);
        const timeAgo = date
          ? formatDistanceToNowStrict(date, { addSuffix: true })
          : 'just now';
        const formattedFull = date
          ? format(date, 'MMM d, yyyy · h:mm a')
          : format(new Date(), 'MMM d, yyyy · h:mm a');

        // Infer category if not explicitly provided
        let category: Notification['category'] = n.category;
        if (!category) {
          const act = (n.action || '').toLowerCase();
          if (act.includes('leave') || act.includes('vacation') || act.includes('sick')) category = 'leave';
          else if (act.includes('logged') || act.includes('password') || act.includes('login') || act.includes('auth')) category = 'auth';
          else if (act.includes('payroll') || act.includes('salary') || act.includes('payslip')) category = 'payroll';
          else if (act.includes('attendance') || act.includes('check-in') || act.includes('kiosk')) category = 'hr';
          else if (act.includes('alert') || act.includes('system') || act.includes('security')) category = 'system';
          else category = 'general';
        }

        return {
          ...n,
          category,
          time: timeAgo,
          fullDate: formattedFull,
        };
      });
  }, [rawNotifications, user]);

  const unreadCount = useMemo(() => {
    return formattedNotifications.filter(n => !n.read).length;
  }, [formattedNotifications]);

  const value = {
    notifications: formattedNotifications,
    unreadCount,
    addNotification,
    markAsRead,
    markAllAsRead,
    clearAll,
    deleteNotification,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
