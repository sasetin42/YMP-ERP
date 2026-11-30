'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useNotification } from '@/context/NotificationContext';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Bell, CheckCheck, Trash2, ShieldAlert, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function NotificationsPage() {
    const router = useRouter();
    const { notifications, markAsRead, markAllAsRead, clearAll, deleteNotification, unreadCount, enablePushNotifications, isPushEnabled } = useNotification();
    const [isClearAlertOpen, setIsClearAlertOpen] = useState(false);

    const handleClearLogs = async () => {
        await clearAll();
        setIsClearAlertOpen(false);
    };

    const getCategoryBadgeClass = (category?: string) => {
        switch (category) {
            case 'leave':
                return 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-900';
            case 'payroll':
                return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900';
            case 'auth':
                return 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-900';
            case 'system':
                return 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-900';
            case 'hr':
                return 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300 border-cyan-200 dark:border-cyan-900';
            default:
                return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
        }
    };

    return (
        <>
            <div className="space-y-6">
                <Card className="border-border/60 shadow-sm">
                    <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-border/40">
                        <div>
                            <div className="flex items-center gap-2">
                                <CardTitle className="text-xl tracking-tight">All Notifications</CardTitle>
                                {unreadCount > 0 && (
                                    <Badge variant="secondary" className="font-semibold text-xs bg-primary/10 text-primary border-primary/20">
                                        {unreadCount} unread
                                    </Badge>
                                )}
                            </div>
                            <CardDescription className="text-xs text-muted-foreground mt-1">
                                Complete real-time history of your account and system notifications.
                            </CardDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {!isPushEnabled && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => enablePushNotifications()}
                                    className="h-8 text-xs font-medium border-primary/40 text-primary hover:bg-primary/10"
                                >
                                    <Bell className="mr-1.5 h-3.5 w-3.5" />
                                    Enable Push (FCM)
                                </Button>
                            )}
                            <Button 
                                variant="outline" 
                                size="sm" 
                                onClick={() => markAllAsRead()} 
                                disabled={notifications.length === 0 || unreadCount === 0}
                                className="h-8 text-xs font-medium"
                            >
                                <CheckCheck className="mr-1.5 h-3.5 w-3.5" />
                                Mark all as read
                            </Button>
                            <Button 
                                variant="destructive" 
                                size="sm" 
                                onClick={() => setIsClearAlertOpen(true)}
                                disabled={notifications.length === 0}
                                className="h-8 text-xs font-medium shadow-none"
                            >
                                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                                Clear all
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="divide-y divide-border/60">
                            {notifications.length > 0 ? (
                                notifications.map((notification) => (
                                    <div
                                        key={notification.id}
                                        className={cn(
                                            "group flex items-start gap-4 p-4 transition-colors hover:bg-muted/40 cursor-pointer relative",
                                            !notification.read && "bg-primary/[0.03] dark:bg-primary/[0.06]"
                                        )}
                                        onClick={() => {
                                            markAsRead(notification.id);
                                            if (notification.link) {
                                                router.push(notification.link);
                                            }
                                        }}
                                    >
                                        <Avatar className="h-10 w-10 shrink-0 border border-border/50 shadow-xs">
                                            <AvatarImage src={notification.profilePicture} alt={notification.user} />
                                            <AvatarFallback className="text-xs font-semibold bg-muted text-muted-foreground">
                                                {notification.avatar}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="flex-1 min-w-0 text-sm">
                                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                                                <Badge 
                                                    variant="outline" 
                                                    className={cn("text-[10px] px-2 py-0 h-4 font-medium uppercase tracking-wider", getCategoryBadgeClass(notification.category))}
                                                >
                                                    {notification.category || 'general'}
                                                </Badge>
                                                <span className="text-[11px] text-muted-foreground/80 font-mono">
                                                    {notification.fullDate || notification.time}
                                                </span>
                                            </div>
                                            <p className="text-foreground leading-snug">
                                                <span className="font-semibold text-foreground/90">{notification.user}</span>{' '}
                                                <span className="text-foreground/80">{notification.action}</span>
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 pt-1">
                                            {!notification.read && (
                                                <span className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" title="Unread" />
                                            )}
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteNotification(notification.id);
                                                }}
                                                className="h-7 w-7 text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-opacity"
                                                title="Delete notification"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="flex flex-col items-center justify-center text-muted-foreground py-20 px-4 text-center">
                                    <div className="h-12 w-12 rounded-full bg-muted/60 flex items-center justify-center mb-3">
                                        <Sparkles className="h-6 w-6 text-muted-foreground/60" />
                                    </div>
                                    <h3 className="text-sm font-semibold text-foreground">No Notifications</h3>
                                    <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                                        You're all caught up! Realtime system activities and alerts will appear here as they occur.
                                    </p>
                                </div>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
            <AlertDialog open={isClearAlertOpen} onOpenChange={setIsClearAlertOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Clear all notifications?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete all {notifications.length} notification record(s) from your live feed. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleClearLogs} className="bg-destructive hover:bg-destructive/90 text-white">
                            Clear all
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
