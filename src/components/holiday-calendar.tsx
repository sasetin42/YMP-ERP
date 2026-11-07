
'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { format, isSameDay, parseISO } from 'date-fns';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Calendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firestore';
import type { Holiday } from '@/lib/holidayData';
import { useToast } from '@/hooks/use-toast';
import { Badge } from './ui/badge';
import { Trash2, Megaphone } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Separator } from './ui/separator';
import { useAuthPermission } from '@/hooks/useAuthPermission';
import Image from 'next/image';

const MemoizedCalendar = React.memo(Calendar);

interface Announcement {
    id: string;
    title: string;
    content: string;
    imageUrl?: string;
    scheduledAt?: string;
    type: 'Announcement';
    createdAt: string;
    category: string;
    priority: string;
    status: string;
}

export function HolidayCalendar() {
    const { data: holidays, loading: loadingHolidays } = useCollection<Holiday>('holidays');
    const { data: announcements, loading: loadingAnnouncements } = useCollection<Announcement>('announcements');
    const [isHolidayDialogOpen, setIsHolidayDialogOpen] = useState(false);
    const [isAnnouncementDialogOpen, setIsAnnouncementDialogOpen] = useState(false);
    const [selectedDate, setSelectedDate] = useState<Date | undefined>();
    const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);
    const [holidayName, setHolidayName] = useState('');
    const [holidayType, setHolidayType] = useState<'Regular' | 'Special Non-working'>('Regular');
    const { toast } = useToast();
    const { hasPermission } = useAuthPermission();
    const canManageCalendar = hasPermission('calendar:write');

    const existingHolidayOnSelectedDate = useMemo(() => {
        if (!selectedDate || !holidays) return null;
        return holidays.find(h => isSameDay(parseISO(h.date), selectedDate));
    }, [selectedDate, holidays]);

    const handleDayClick = useCallback((day: Date) => {
        const announcementOnDay = (announcements || []).find(a => a.scheduledAt && isSameDay(parseISO(a.scheduledAt), day));

        if (announcementOnDay) {
            setSelectedAnnouncement(announcementOnDay);
            setIsAnnouncementDialogOpen(true);
            return;
        }

        if (!canManageCalendar) return;

        setSelectedDate(day);
        const existingHoliday = (holidays || []).find(h => isSameDay(parseISO(h.date), day));
        if (existingHoliday) {
            setHolidayName(existingHoliday.name);
            setHolidayType(existingHoliday.type);
        } else {
            setHolidayName('');
            setHolidayType('Regular');
        }
        setIsHolidayDialogOpen(true);
    }, [holidays, announcements, canManageCalendar]);

    const handleSaveHoliday = useCallback(async () => {
        if (!selectedDate || !holidayName.trim()) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please provide a name for the holiday.' });
            return;
        }

        const holidayData = {
            date: format(selectedDate, 'yyyy-MM-dd'),
            name: holidayName,
            type: holidayType,
        };

        if (existingHolidayOnSelectedDate) {
            await updateDocument('holidays', existingHolidayOnSelectedDate.id, holidayData);
            toast({ title: 'Holiday Updated', description: `${holidayName} has been updated.` });
        } else {
            await addDocument('holidays', holidayData);
            toast({ title: 'Holiday Added', description: `${holidayName} has been added to the calendar.` });
        }
        setIsHolidayDialogOpen(false);
    }, [selectedDate, holidayName, holidayType, existingHolidayOnSelectedDate, toast]);

    const handleDeleteHoliday = useCallback(async () => {
        if (!existingHolidayOnSelectedDate) return;
        await deleteDocument('holidays', existingHolidayOnSelectedDate.id);
        toast({ variant: 'destructive', title: 'Holiday Removed', description: `${existingHolidayOnSelectedDate.name} has been removed.` });
        setIsHolidayDialogOpen(false);
    }, [existingHolidayOnSelectedDate, toast]);

    const eventModifiers = useMemo(() => {
        const scheduledAnnouncementsDates = (announcements || []).filter(a => a.scheduledAt).map(a => parseISO(a.scheduledAt!));
        return {
            holidays: (holidays || []).map(h => parseISO(h.date)),
            regular: (holidays || []).filter(h => h.type === 'Regular').map(h => parseISO(h.date)),
            special: (holidays || []).filter(h => h.type === 'Special Non-working').map(h => parseISO(h.date)),
            announcements: scheduledAnnouncementsDates,
        };
    }, [holidays, announcements]);

    const eventModifierStyles = useMemo(() => ({
        holidays: { fontWeight: '600' },
        regular: { color: 'hsl(var(--destructive))' },
        special: { color: 'hsl(var(--primary))' },
        announcements: {
            textDecoration: 'underline',
            textDecorationColor: 'hsl(var(--accent))',
            textUnderlineOffset: '2px',
        }
    }), []);

    const upcomingEvents = useMemo(() => {
        if (!holidays && !announcements) return [];
        const today = new Date();

        const upcomingHolidays = (holidays || [])
            .filter(h => {
                const eventDate = parseISO(h.date);
                return isSameDay(eventDate, today) || eventDate > today;
            })
            .map(h => ({ ...h, eventType: 'Holiday', date: h.date }));

        const upcomingAnnouncements = (announcements || [])
            .filter(a => a.scheduledAt && (isSameDay(parseISO(a.scheduledAt), today) || parseISO(a.scheduledAt) > today))
            .map(a => ({ id: a.id, date: a.scheduledAt!, name: a.title, type: 'Announcement', eventType: 'Announcement' }));

        return [...upcomingHolidays, ...upcomingAnnouncements]
            .sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime())
            .slice(0, 10);
    }, [holidays, announcements]);

    return (
        <Card className="min-w-0">
            <CardHeader>
                <CardTitle>Company Calendar & Holidays</CardTitle>
                <CardDescription>
                    {canManageCalendar
                        ? "Click on a date to add or edit a holiday. These will affect payroll calculations."
                        : "View company-wide holidays and announcements. Contact an administrator to make changes."}
                </CardDescription>
            </CardHeader>
            <CardContent className="min-w-0">
                <div className="flex flex-col gap-5" suppressHydrationWarning>
                    <div className="flex w-full justify-center">
                        <MemoizedCalendar
                            mode="single"
                            selected={selectedDate}
                            onSelect={setSelectedDate}
                            onDayClick={handleDayClick}
                            modifiers={eventModifiers}
                            modifiersStyles={eventModifierStyles}
                            className={cn("w-full max-w-[320px] rounded-md border p-3")}
                            numberOfMonths={1}
                            classNames={{
                                months: "flex flex-col space-y-4",
                                month: "space-y-4",
                                table: "w-full border-collapse space-y-1",
                                head_row: "flex justify-around",
                                head_cell: "text-muted-foreground rounded-md w-8 sm:w-9 font-normal text-[0.7rem] sm:text-[0.8rem]",
                                row: "flex w-full mt-2 justify-around",
                                cell: "h-9 w-8 sm:h-9 sm:w-9 text-center text-sm p-0 relative [&:has([aria-selected])]:bg-accent first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20",
                                day: cn(
                                    "h-9 w-8 sm:h-9 sm:w-9 p-0 font-normal aria-selected:opacity-100"
                                ),
                                day_selected:
                                    "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
                            }}
                        />
                    </div>

                    <div className="min-w-0 space-y-4">
                        <h3 className="text-base font-semibold text-center text-[16px]">Upcoming Events</h3>
                        <div className="space-y-3 max-h-96 overflow-y-auto pr-2">
                            {upcomingEvents.length > 0 ? (
                                upcomingEvents.map(h => (
                                    <button key={h.id} onClick={() => handleDayClick(parseISO(h.date))} className="text-left w-full h-full">
                                        <div className="p-3 rounded-lg border bg-card h-full hover:bg-muted transition-colors flex justify-between items-center">
                                            <div>
                                                <p className="font-semibold text-[13px]">{h.name}</p>
                                                <p className="text-xs text-muted-foreground">{format(parseISO(h.date), 'MMMM dd, yyyy')}</p>
                                            </div>
                                            <Badge variant="outline" className={cn('text-xs',
                                                h.eventType === 'Announcement' ? 'border-accent text-accent' :
                                                    (h.type === 'Regular' ? 'border-red-300 text-red-700' : 'border-info/30 text-primary'))}>
                                                {h.eventType === 'Announcement' ? 'Announcement' : h.type}
                                            </Badge>
                                        </div>
                                    </button>
                                ))
                            ) : (
                                <p className="text-center text-muted-foreground py-10">No upcoming events found.</p>
                            )}
                        </div>
                        <div className="text-xs text-muted-foreground space-y-2 pt-2 border-t">
                            <p className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-destructive/20 border border-destructive"></span> Regular Holiday</p>
                            <p className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-primary/20 border border-primary"></span> Special Non-working Holiday</p>
                            <p className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-accent/20 border border-accent"></span> Scheduled Announcement</p>
                        </div>
                    </div>
                </div>
            </CardContent>

            {canManageCalendar && (
                <Dialog open={isHolidayDialogOpen} onOpenChange={setIsHolidayDialogOpen}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>{existingHolidayOnSelectedDate ? 'Edit Holiday' : 'Add Holiday'}</DialogTitle>
                            <DialogDescription>
                                {selectedDate && format(selectedDate, 'MMMM dd, yyyy')}
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="space-y-2">
                                <Label htmlFor="holiday-name">Holiday Name</Label>
                                <Input id="holiday-name" value={holidayName} onChange={(e) => setHolidayName(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="holiday-type">Holiday Type</Label>
                                <Select value={holidayType} onValueChange={(v: any) => setHolidayType(v)}>
                                    <SelectTrigger id="holiday-type"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Regular">Regular Holiday</SelectItem>
                                        <SelectItem value="Special Non-working">Special Non-working Holiday</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <DialogFooter className="flex justify-between w-full">
                            <div>
                                {existingHolidayOnSelectedDate && (
                                    <Button variant="destructive" onClick={handleDeleteHoliday}>
                                        <Trash2 className="mr-2 h-4 w-4" />
                                        Delete
                                    </Button>
                                )}
                            </div>
                            <div className="flex gap-2">
                                <Button variant="outline" onClick={() => setIsHolidayDialogOpen(false)}>Cancel</Button>
                                <Button onClick={handleSaveHoliday}>Save</Button>
                            </div>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}

            <Dialog open={isAnnouncementDialogOpen} onOpenChange={setIsAnnouncementDialogOpen}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>{selectedAnnouncement?.title}</DialogTitle>
                        <DialogDescription>
                            Announcement for {selectedAnnouncement?.scheduledAt ? format(parseISO(selectedAnnouncement.scheduledAt), 'MMMM dd, yyyy') : ''}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 max-h-[60vh] overflow-y-auto">
                        {selectedAnnouncement?.imageUrl && (
                            <Image src={selectedAnnouncement.imageUrl} alt={selectedAnnouncement.title} width={600} height={300} className="rounded-md mb-4 object-cover" data-ai-hint="announcement image" />
                        )}
                        <p className="text-sm whitespace-pre-wrap">{selectedAnnouncement?.content}</p>
                    </div>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
