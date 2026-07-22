
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useNotification } from '@/context/NotificationContext';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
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
    const { notifications, markAsRead, clearAll } = useNotification();
    const [isClearAlertOpen, setIsClearAlertOpen] = useState(false);

    const handleMarkAllRead = () => {
        notifications.forEach(n => {
            if (!n.read) {
                markAsRead(n.id);
            }
        });
    };

    const handleClearLogs = () => {
        clearAll();
        setIsClearAlertOpen(false);
    };

    return (
        <>
            <div className="space-y-6">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle>All Notifications</CardTitle>
                            <CardDescription>A complete history of your account and system notifications.</CardDescription>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button onClick={handleMarkAllRead}>
                                <CheckCheck className="mr-2 h-4 w-4" />
                                Mark all as read
                            </Button>
                             <Button variant="destructive" onClick={() => setIsClearAlertOpen(true)}>
                                <Trash2 className="mr-2 h-4 w-4" />
                                Clear logs
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="divide-y divide-border">
                            {notifications.length > 0 ? (
                                notifications.map((notification) => (
                                    <div
                                        key={notification.id}
                                        className={cn(
                                            "flex items-start gap-4 p-4 hover:bg-muted/50 cursor-pointer",
                                            !notification.read && "bg-blue-50"
                                        )}
                                        onClick={() => markAsRead(notification.id)}
                                    >
                                        <Avatar className="h-10 w-10">
                                            <AvatarImage src={notification.profilePicture} data-ai-hint="person face" />
                                            <AvatarFallback>{notification.avatar}</AvatarFallback>
                                        </Avatar>
                                        <div className="flex-1 text-sm">
                                            <p>
                                                <span className="font-semibold">{notification.user}</span> {notification.action}
                                            </p>
                                            <p className="text-xs text-muted-foreground mt-1">{notification.time}</p>
                                        </div>
                                        {!notification.read && <div className="h-2.5 w-2.5 rounded-full bg-primary mt-1"></div>}
                                    </div>
                                ))
                            ) : (
                                <div className="flex flex-col items-center justify-center h-full text-muted-foreground py-16">
                                    <Bell className="h-12 w-12 mb-4"/>
                                    <h3 className="text-lg font-semibold text-foreground">No Notifications</h3>
                                    <p>You're all caught up!</p>
                                </div>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
            <AlertDialog open={isClearAlertOpen} onOpenChange={setIsClearAlertOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete all notifications. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleClearLogs} className="bg-destructive hover:bg-destructive/90">
                            Clear Logs
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
