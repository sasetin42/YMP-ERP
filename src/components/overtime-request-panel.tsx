'use client';

import { useMemo, useState } from 'react';
import { format, parseISO, isValid, startOfDay } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Calendar as CalendarIcon, Loader2, Timer } from 'lucide-react';
import { cn } from '@/lib/utils';
import { addDocument } from '@/lib/firestore';
import { useToast } from '@/hooks/use-toast';
import { useNotification } from '@/context/NotificationContext';
import {
    buildOvertimeRequestDoc,
    formatOvertimeDuration,
    matchesEmployee,
    overtimeMinutesBetween,
    overtimeRequestMinutes,
    validateOvertimeRequest,
} from '@/lib/overtime-requests';

const getStatusBadgeClass = (status?: string) => {
    switch (String(status || '').toLowerCase()) {
        case 'approved': return 'bg-green-100 text-green-800';
        case 'pending': return 'bg-yellow-100 text-yellow-800';
        case 'denied': return 'bg-red-100 text-red-800';
        default: return 'bg-muted text-foreground/80';
    }
};

interface OvertimeRequestPanelProps {
    employee: any;
    /** Every overtime request visible in Firestore; the panel filters to this employee. */
    requests: any[];
    title?: string;
    description?: string;
}

/**
 * Self-service overtime filing for one employee. Requests land as Pending and
 * only become payable once an Admin, HR or Supervisor approves them.
 */
export function OvertimeRequestPanel({
    employee,
    requests,
    title = 'Overtime Requests',
    description = 'Ask for approval before working past your scheduled shift.',
}: OvertimeRequestPanelProps) {
    const { toast } = useToast();
    const { addNotification } = useNotification();

    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [date, setDate] = useState<Date | undefined>(undefined);
    const [startTime, setStartTime] = useState('18:00');
    const [endTime, setEndTime] = useState('20:00');
    const [reason, setReason] = useState('');

    const myRequests = useMemo(() => {
        return (requests || [])
            .filter((request) => matchesEmployee(request, employee))
            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }, [requests, employee]);

    const pendingCount = myRequests.filter(
        (request) => String(request.status || '').toLowerCase() === 'pending'
    ).length;

    const formMinutes = overtimeMinutesBetween(startTime, endTime);
    const dateKey = date && isValid(date) ? format(date, 'yyyy-MM-dd') : '';
    const validationError = dateKey
        ? validateOvertimeRequest({ date: dateKey, startTime, endTime })
        : null;

    const resetForm = () => {
        setDate(undefined);
        setStartTime('18:00');
        setEndTime('20:00');
        setReason('');
    };

    const handleSubmit = async () => {
        if (!employee?.name) {
            toast({
                variant: 'destructive',
                title: 'Employee record not found',
                description: 'Ask HR to link your account to an employee record before filing overtime.',
            });
            return;
        }

        const error = validateOvertimeRequest({ date: dateKey, startTime, endTime });
        if (error) {
            toast({ variant: 'destructive', title: 'Check the details', description: error });
            return;
        }

        setIsSubmitting(true);
        try {
            await addDocument('overtimeRequests', buildOvertimeRequestDoc({
                employee,
                date: dateKey,
                startTime,
                endTime,
                reason,
            }));

            addNotification({
                user: employee.name,
                action: 'submitted an overtime request.',
                avatar: String(employee.name).split(' ').map((part: string) => part[0]).join(''),
                userId: 'all',
                profilePicture: employee.profilePicture,
            });

            setIsDialogOpen(false);
            resetForm();
            toast({
                title: 'Overtime request submitted',
                description: 'An Admin, HR or Supervisor will review it before the hours are paid.',
            });
        } catch (error) {
            console.error('Unable to submit the overtime request', error);
            toast({
                variant: 'destructive',
                title: 'Submission failed',
                description: 'Could not save your overtime request. Please try again.',
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <>
            <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <CardTitle className="flex items-center gap-2">
                            <Timer className="h-4 w-4 text-muted-foreground" />
                            {title}
                            {pendingCount > 0 && (
                                <Badge variant="outline" className="bg-yellow-100 text-yellow-800 border-yellow-200">
                                    {pendingCount} pending
                                </Badge>
                            )}
                        </CardTitle>
                        <CardDescription>{description}</CardDescription>
                    </div>
                    <Button className="w-full shrink-0 sm:w-auto" onClick={() => setIsDialogOpen(true)}>
                        <Timer className="mr-2 h-4 w-4" /> Apply for Overtime
                    </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                    <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
                        Only approved overtime is paid. Hours worked beyond your designated schedule without an
                        approved request are not counted as overtime in payroll.
                    </p>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Date</TableHead>
                                <TableHead className="hidden sm:table-cell">Time</TableHead>
                                <TableHead>Hours</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="hidden md:table-cell">Reviewed by</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {myRequests.map((request) => {
                                const requestDate = request.date ? parseISO(String(request.date)) : null;
                                return (
                                    <TableRow key={request.id}>
                                        <TableCell className="font-medium">
                                            {requestDate && isValid(requestDate) ? format(requestDate, 'MMM dd, yyyy') : request.date || '—'}
                                        </TableCell>
                                        <TableCell className="hidden sm:table-cell">
                                            {request.startTime && request.endTime
                                                ? `${request.startTime} – ${request.endTime}`
                                                : '—'}
                                        </TableCell>
                                        <TableCell>{formatOvertimeDuration(overtimeRequestMinutes(request))}</TableCell>
                                        <TableCell>
                                            <Badge variant="outline" className={cn('font-medium', getStatusBadgeClass(request.status))}>
                                                {request.status || 'Pending'}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="hidden md:table-cell text-muted-foreground">
                                            {request.approvedBy || '—'}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                            {myRequests.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                                        You have not filed any overtime requests yet.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogContent className="w-[calc(100vw-2rem)] p-4 sm:max-w-lg sm:p-6">
                    <DialogHeader>
                        <DialogTitle>Apply for Overtime</DialogTitle>
                        <DialogDescription>
                            File the hours you expect to render past your schedule for approval.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="space-y-2">
                            <Label>Overtime date</Label>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button
                                        variant="outline"
                                        className={cn(
                                            'w-full justify-start text-left font-normal',
                                            !date && 'text-muted-foreground'
                                        )}
                                    >
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {date && isValid(date) ? format(date, 'LLL dd, y') : 'Pick the work date'}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar
                                        mode="single"
                                        selected={date}
                                        onSelect={(value) => setDate(value)}
                                        disabled={(day) => day < startOfDay(new Date())}
                                        initialFocus
                                    />
                                </PopoverContent>
                            </Popover>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-2">
                                <Label htmlFor="overtime-start">From</Label>
                                <Input
                                    id="overtime-start"
                                    type="time"
                                    value={startTime}
                                    onChange={(event) => setStartTime(event.target.value)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="overtime-end">To</Label>
                                <Input
                                    id="overtime-end"
                                    type="time"
                                    value={endTime}
                                    onChange={(event) => setEndTime(event.target.value)}
                                />
                            </div>
                        </div>

                        <div className={cn('rounded-md p-3 text-sm', validationError ? 'bg-red-50 text-red-800' : 'bg-info/10 text-info')}>
                            <p>
                                Requested overtime:{' '}
                                <span className="font-semibold">{formatOvertimeDuration(formMinutes)}</span>
                            </p>
                            {validationError && <p className="mt-1 font-medium">{validationError}</p>}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="overtime-reason">Reason (Optional)</Label>
                            <Textarea
                                id="overtime-reason"
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                placeholder="e.g. Finish the mold assembly for Job Order 1042"
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                        <Button onClick={handleSubmit} disabled={!dateKey || Boolean(validationError) || isSubmitting}>
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Submit Request
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
