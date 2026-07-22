
'use client';

import { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { useCollection, addDocument, updateDocument, setDocument, deleteDocument } from '@/lib/firestore';
import { useAuthSession } from '@/hooks/useAuthSession';
import { format, getDate, lastDayOfMonth, isToday, parseISO, formatDistanceToNowStrict } from 'date-fns';
import { toJSDate } from '@/lib/utils';
import { getDb } from '@/lib/firebase/config';
import { collection, query, where, getDocs, serverTimestamp, orderBy, limit } from 'firebase/firestore';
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
  const { data: notifications, loading } = useCollection<Notification>('notifications');
  const { data: employees } = useCollection<any>('employees');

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
    
    const checkAndCreate = async (action: string) => {
        const q = query(
            collection(db, 'notifications'), 
            orderBy('createdAt', 'desc'),
            limit(50) // Fetch last 50 system notifications to check
        );
        const snapshot = await getDocs(q);
        
        const todayStr = format(today, 'yyyy-MM-dd');
        const hasBeenSentToday = snapshot.docs
            .map(doc => doc.data())
            .some(notif => {
                const date = toJSDate(notif.createdAt);
                return notif.action === action && 
                    date && 
                    format(date, 'yyyy-MM-dd') === todayStr;
            });

        if (!hasBeenSentToday) {
            addNotification({ user: "System Alert", action, avatar: "SA", userId: 'all' });
        }
    };

    // Payroll Reminder
    if (dayOfMonth >= 13 && dayOfMonth <= 15) {
      await checkAndCreate(`Payroll for the 1st cutoff is due on the 15th.`);
    } else if (dayOfMonth >= endOfMonth - 2 && dayOfMonth <= endOfMonth) {
      await checkAndCreate(`Payroll for the 2nd cutoff is due on the ${endOfMonth}th.`);
    }

    // Birthday Reminders
    (employees || []).forEach(async emp => {
      if (emp.dob) {
        const [year, month, day] = emp.dob.split('-').map(Number);
        if (month === today.getMonth() + 1 && day === today.getDate()) {
             await checkAndCreate(`Wishing ${emp.name} a wonderful day!`);
        }
      }
    });

  }, [addNotification, employees]);

  useEffect(() => {
    // Run system notification check once a day
    const lastCheck = localStorage.getItem('lastNotificationCheck');
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    if (lastCheck !== todayStr) {
      generateSystemNotifications();
      localStorage.setItem('lastNotificationCheck', todayStr);
    }
  }, [generateSystemNotifications]);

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
