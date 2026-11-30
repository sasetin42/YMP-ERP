'use client';

import { createContext, useContext, useCallback, useMemo, useEffect, useState, ReactNode } from 'react';
import { useCollection, updateDocument, deleteDocument } from '@/lib/firestore';
import { useAuthSession } from '@/hooks/useAuthSession';
import { useCurrentUserDoc } from '@/hooks/useCurrentUserDoc';
import { useCurrentEmployee } from '@/hooks/useCurrentEmployee';
import { useAuthPermission } from '@/hooks/useAuthPermission';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { toJSDate } from '@/lib/utils';
import { getDb } from '@/lib/firebase/config';
import { serverTimestamp, writeBatch, doc } from 'firebase/firestore';
import { addDocument as addDocumentServer } from '@/lib/firestore-server';
import { requestFCMToken, onForegroundMessage } from '@/lib/firebase/messaging';
import { toast } from '@/hooks/use-toast';

export interface Notification {
  id: string;
  user: string;
  action: string;
  avatar: string;
  profilePicture?: string;
  category?: 'hr' | 'leave' | 'overtime' | 'auth' | 'system' | 'payroll' | 'general' | string;
  link?: string;
  createdAt: any; 
  read: boolean;
  userId: string; // Target specific user UID, employee ID, 'admin', 'hr', or 'all'
  targetRoles?: string[];
  readBy?: Record<string, boolean>;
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
  enablePushNotifications: () => Promise<boolean>;
  isPushEnabled: boolean;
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
  const { data: currentUserDoc } = useCurrentUserDoc<any>();
  const { data: currentEmployee } = useCurrentEmployee(currentUserDoc?.employeeId, user?.email);
  const { hasPermission } = useAuthPermission();

  const [isPushEnabled, setIsPushEnabled] = useState(false);

  // Live real-time Firestore listener on the notifications collection
  const { data: rawNotifications } = useCollection<Notification>('notifications');

  // Check initial notification push status
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setIsPushEnabled(Notification.permission === 'granted' && Boolean(currentUserDoc?.fcmToken));
    }
  }, [currentUserDoc?.fcmToken]);

  // Foreground FCM listener
  useEffect(() => {
    const unsub = onForegroundMessage((payload) => {
      const title = payload.notification?.title || payload.data?.title || 'Notification';
      const body = payload.notification?.body || payload.data?.body || 'You have an update in your portal.';
      toast({
        title,
        description: body,
      });
    });
    return () => {
      unsub?.();
    };
  }, []);

  const enablePushNotifications = useCallback(async (): Promise<boolean> => {
    if (!user?.uid) return false;
    const token = await requestFCMToken(user.uid);
    const enabled = Boolean(token);
    setIsPushEnabled(enabled);
    if (enabled) {
      toast({
        title: "Push Notifications Enabled",
        description: "You'll now receive live browser alerts on your mobile and desktop.",
      });
    }
    return enabled;
  }, [user?.uid]);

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

  const deleteNotification = useCallback(async (id: string) => {
    if (!id) return;
    await deleteDocument('notifications', id);
  }, []);

  // Determine role access for targeted administrative feeds
  const isManagerOrAdmin = useMemo(() => {
    if (!currentUserDoc) return false;
    const role = String(currentUserDoc.role || '').toLowerCase();
    const roleId = String(currentUserDoc.roleId || '').toLowerCase();
    return (
      role.includes('admin') ||
      role.includes('manager') ||
      role.includes('supervisor') ||
      role.includes('hr') ||
      roleId.includes('admin') ||
      roleId.includes('hr') ||
      hasPermission('leaves:manage') ||
      hasPermission('overtime:manage') ||
      hasPermission('attendance:manage')
    );
  }, [currentUserDoc, hasPermission]);

  const formattedNotifications = useMemo(() => {
    const currentUid = user?.uid;
    const currentEmployeeId = currentEmployee?.id || currentUserDoc?.employeeId;
    const currentEmail = user?.email?.toLowerCase();
    const userRole = currentUserDoc?.role;

    return (rawNotifications || [])
      .filter((n) => {
        // Individual targeting: explicitly matches current user UID, employee record ID, or email
        if (currentUid && n.userId === currentUid) return true;
        if (currentEmployeeId && n.userId === currentEmployeeId) return true;
        if (currentEmail && n.userId?.toLowerCase() === currentEmail) return true;

        // Role-based targeting (e.g., targetRoles: ['Super Admin', 'HR Admin'])
        if (n.targetRoles && Array.isArray(n.targetRoles) && userRole) {
          if (n.targetRoles.includes(userRole)) return true;
        }

        // Administrative broadcast feed (e.g. employee applied for leave/overtime)
        if (n.userId === 'admin' || n.userId === 'hr' || n.userId === 'managers') {
          return isManagerOrAdmin;
        }

        // Explicit general broadcast announcement (not spam)
        if (n.userId === 'all') {
          // If action is a login/logout status, restrict to managers/admins or ignore
          const act = (n.action || '').toLowerCase();
          if (act.includes('logged out') || act.includes('logged in')) {
            return isManagerOrAdmin;
          }
          return true;
        }

        return false;
      })
      .sort((a, b) => {
        const dateA = toJSDate(a.createdAt);
        const dateB = toJSDate(b.createdAt);
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateB.getTime() - dateA.getTime();
      })
      .map((n) => {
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
          else if (act.includes('overtime') || act.includes(' ot ') || act.includes('ot request')) category = 'overtime';
          else if (act.includes('logged') || act.includes('password') || act.includes('login') || act.includes('auth')) category = 'auth';
          else if (act.includes('payroll') || act.includes('salary') || act.includes('payslip')) category = 'payroll';
          else if (act.includes('attendance') || act.includes('check-in') || act.includes('kiosk')) category = 'hr';
          else if (act.includes('alert') || act.includes('system') || act.includes('security')) category = 'system';
          else category = 'general';
        }

        // Direct navigation link for employees and admins
        let link: string | undefined = n.link;
        if (!link) {
          const act = (n.action || '').toLowerCase();
          if (category === 'leave' || act.includes('leave')) {
            link = isManagerOrAdmin ? '/dashboard/leave-request' : '/dashboard/employee-page';
          } else if (category === 'payroll' || act.includes('payroll') || act.includes('payslip')) {
            link = isManagerOrAdmin ? '/dashboard/payroll' : '/dashboard/employee-page';
          } else if (category === 'overtime' || act.includes('overtime')) {
            link = isManagerOrAdmin ? '/dashboard/attendance' : '/dashboard/employee-page';
          } else if (category === 'hr' || act.includes('attendance') || act.includes('check-in')) {
            link = '/dashboard/attendance';
          }
        }

        return {
          ...n,
          category,
          link,
          time: timeAgo,
          fullDate: formattedFull,
        };
      });
  }, [rawNotifications, user, currentUserDoc, currentEmployee, isManagerOrAdmin]);

  const unreadCount = useMemo(() => {
    return formattedNotifications.filter(n => !n.read).length;
  }, [formattedNotifications]);

  const markAllAsRead = useCallback(async () => {
    const unread = formattedNotifications.filter(n => !n.read && n.id);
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
  }, [formattedNotifications]);

  const clearAll = useCallback(async () => {
    const current = formattedNotifications.filter(n => Boolean(n.id));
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
  }, [formattedNotifications]);

  const value = {
    notifications: formattedNotifications,
    unreadCount,
    addNotification,
    markAsRead,
    markAllAsRead,
    clearAll,
    deleteNotification,
    enablePushNotifications,
    isPushEnabled,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
