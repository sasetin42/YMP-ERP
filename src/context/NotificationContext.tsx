
'use client';

import { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { useCollection, addDocument, updateDocument, setDocument, deleteDocument } from '@/lib/firestore';
import { useAuthSession } from '@/hooks/useAuthSession';
import { format, getDate, lastDayOfMonth, isToday, parseISO, formatDistanceToNowStrict } from 'date-fns';
import { toJSDate } from '@/lib/utils';
import { getDb } from '@/lib/firebase/config';
import { collection, query, getDocs, serverTimestamp, orderBy, limit } from 'firebase/firestore';
import { addDocument as addDocumentServer } from '@/lib/firestore-server';


export interface Notification {
  id: string;
  user: string;
  action: string;
  avatar: string;
  profilePicture?: string;
  createdAt: any; 
  read: boolean;
  userId: string; // 'all' or a specific user ID
  time?: string;
}

interface NotificationContextType {
  notifications: Notification[];
  addNotification: (notification: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
  markAsRead: (id: string) => void;
  clearAll: () => void;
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
  const { data: notifications } = useCollection<Notification>('notifications');

  const addNotification = useCallback(async (notification: Omit<Notification, 'id' | 'createdAt' | 'read'>) => {
    const newNotification = {
      ...notification,
      createdAt: serverTimestamp(),
      read: false,
    };
    await addDocumentServer('notifications', newNotification);
  }, []);

  const generateSystemNotifications = useCallback(async () => {
    const today = new Date();
    const dayOfMonth = getDate(today);
    const endOfMonth = getDate(lastDayOfMonth(today));
    const db = getDb();
    const todayStr = format(today, 'yyyy-MM-dd');

    // One read for the whole daily check instead of one query per reminder.
    const recentSnapshot = await getDocs(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(50))
    );
    const sentToday = new Set(
      recentSnapshot.docs
        .map(doc => doc.data())
        .filter(notif => {
          const date = toJSDate(notif.createdAt);
          return !!date && format(date, 'yyyy-MM-dd') === todayStr;
        })
        .map(notif => notif.action)
    );

    const reminders = new Set<string>();

    // Payroll Reminder
    if (dayOfMonth >= 13 && dayOfMonth <= 15) {
      reminders.add('Payroll for the 1st cutoff is due on the 15th.');
    } else if (dayOfMonth >= endOfMonth - 2 && dayOfMonth <= endOfMonth) {
      reminders.add(`Payroll for the 2nd cutoff is due on the ${endOfMonth}th.`);
    }

    // Birthdays are checked from a one-off read, not a live employees listener.
    // The daily flag keeps this off the critical path after the first run.
    const employeesSnapshot = await getDocs(collection(db, 'employees'));
    employeesSnapshot.forEach(doc => {
        const emp = doc.data();
        if (!emp.dob) return;
        const [, month, day] = emp.dob.split('-').map(Number);
        if (month === today.getMonth() + 1 && day === today.getDate()) {
            reminders.add(`Wishing ${emp.name} a wonderful day!`);
        }
    });

    for (const action of reminders) {
      if (!sentToday.has(action)) {
        await addNotification({ user: "System Alert", action, avatar: "SA", userId: 'all' });
      }
    }

  }, [addNotification]);

  useEffect(() => {
    // Never read Firestore before auth resolves: an unauthenticated getDocs is
    // rejected by the rules and surfaced as a permission error.
    if (!user) return;

    // Run system notification check once a day
    const lastCheck = localStorage.getItem('lastNotificationCheck');
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    if (lastCheck !== todayStr) {
      generateSystemNotifications();
      localStorage.setItem('lastNotificationCheck', todayStr);
    }
  }, [generateSystemNotifications, user]);

  const markAsRead = useCallback(async (id: string) => {
    await updateDocument('notifications', id, { read: true });
  }, []);

  const clearAll = useCallback(async () => {
    for (const notif of notifications) {
      await deleteDocument('notifications', notif.id);
    }
  }, [notifications]);
  
  const formattedNotifications = useMemo(() => {
    return (notifications || [])
      .sort((a, b) => {
        const dateA = toJSDate(a.createdAt);
        const dateB = toJSDate(b.createdAt);
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateB.getTime() - dateA.getTime();
      })
      .map(n => {
        const date = toJSDate(n.createdAt);
        return {
          ...n,
          time: date ? formatDistanceToNowStrict(date, { addSuffix: true }) : 'just now'
        };
      });
  }, [notifications]);


  const value = {
    notifications: formattedNotifications,
    addNotification,
    markAsRead,
    clearAll,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
