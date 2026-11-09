'use client';

import { useMemo, useState } from 'react';
import { format, parseISO, isValid } from 'date-fns';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CheckCircle, ClipboardList, MoreHorizontal, Search, Timer, Trash2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCollection, updateDocument, deleteDocument } from '@/lib/firestore';
import { useToast } from '@/hooks/use-toast';
import { useAuthPermission } from '@/hooks/useAuthPermission';
import { useCurrentUserDoc } from '@/hooks/useCurrentUserDoc';
import { useNotification } from '@/context/NotificationContext';
import {
    formatOvertimeDuration,
    overtimeRequestMinutes,
    summarizeOvertimeRequests,
} from '@/lib/overtime-requests';

const getStatusBadgeClass = (status?: string) => {
    switch (String(status || '').toLowerCase()) {
        case 'approved': return 'bg-green-100 text-green-800';
        case 'pending': return 'bg-yellow-100 text-yellow-800';
        case 'denied': return 'bg-red-100 text-red-800';
        default: return 'bg-muted text-foreground/80';
    }
};

export default function OvertimeRequestPage() {
    const { data: overtimeRequests } = useCollection<any>('overtimeRequests');
    const { data: currentUserAccount } = useCurrentUserDoc<any>();
    const { hasPermission, userPermissions } = useAuthPermission();
    const { addNotification } = useNotification();
    const { toast } = useToast();

    const [searchTerm, setSearchTerm] = useState('');
    const [activeTab, setActiveTab] = useState('pending');
    const [requestToDelete, setRequestToDelete] = useState<any | null>(null);

    // Admin, HR and Supervisors share these permissions; roles without them can
    // still read the queue but cannot decide on it.
    const canApprove = useMemo(() => {
        if (userPermissions.size === 0) return true;
        return (
            hasPermission('overtime:manage') ||
            hasPermission('leaves:manage') ||
            hasPermission('attendance:manage') ||
            hasPermission('system:settings')
        );
    }, [hasPermission, userPermissions]);

    const summary = useMemo(() => summarizeOvertimeRequests(overtimeRequests), [overtimeRequests]);

    const filteredRequests = useMemo(() => {
        const term = searchTerm.trim().toLowerCase();
        return (overtimeRequests || [])
            .filter((request: any) => {
                const statusMatch = activeTab === 'all'
                    || String(request.status || '').toLowerCase() === activeTab;
                if (!statusMatch) return false;
                if (!term) return true;
                return [request.employeeName, request.employeeCode, request.reason]
                    .filter(Boolean)
                    .some((value: string) => String(value).toLowerCase().includes(term));
            })
            .sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')));
    }, [overtimeRequests, activeTab, searchTerm]);

    const handleDecision = (request: any, status: 'Approved' | 'Denied') => {
        if (!canApprove) {
            toast({
                variant: 'destructive',
                title: 'Not allowed',
                description: 'Only an Admin, HR or Supervisor can approve overtime requests.',
            });
            return;
        }

        const approver = currentUserAccount?.name
            || currentUserAccount?.email
            || 'Management';

        updateDocument('overtimeRequests', request.id, {
            status,
            approvedBy: approver,
            approvedAt: new Date().toISOString(),
        });

        toast({
            title: `Request ${status}`,
            description: `${request.employeeName}'s ${formatOvertimeDuration(overtimeRequestMinutes(request))} overtime request was ${status.toLowerCase()}.`,
        });

        // Notify the specific employee directly in their portal
        const targetUserId = request.employeeId || request.userId;
        if (targetUserId) {
            addNotification({
                user: request.employeeName || 'Supervisor',
                action: `Your overtime request for ${request.date} was ${status.toLowerCase()}.`,
                avatar: request.employeeName ? String(request.employeeName).split(' ').map((n: string) => n[0]).join('') : 'OT',
                category: 'overtime',
                userId: targetUserId,
            });
        }
    };

    const handleDelete = () => {
        if (!requestToDelete) return;
        deleteDocument('overtimeRequests', requestToDelete.id);
        toast({
            title: 'Request deleted',
            description: `The overtime request for ${requestToDelete.employeeName} has been removed.`,
        });
        setRequestToDelete(null);
    };

    const kpiData = [
        { title: 'Pending', value: summary.pending, icon: ClipboardList, description: 'Overtime requests awaiting approval.' },
        { title: 'Approved', value: summary.approved, icon: CheckCircle, description: 'Approved requests payable on the next run.' },
        { title: 'Denied', value: summary.denied, icon: XCircle, description: 'Requests that were not approved.' },
        { title: 'Approved hours', value: formatOvertimeDuration(summary.approvedMinutes), icon: Timer, description: 'Total approved overtime across all requests.' },
    ];

    const renderTable = () => (
        <Card>
            <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                    <CardTitle>Overtime Requests</CardTitle>
                    <CardDescription>
                        Approve the hours that may be paid as overtime. Unexcused hours past a shift are never paid.
                    </CardDescription>
                </div>
                <div className="relative w-full md:max-w-xs">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                        placeholder="Search by employee..."
                        className="pl-8"
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                    />
                </div>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Employee</TableHead>
                            <TableHead>Date</TableHead>
                            <TableHead className="hidden sm:table-cell">Time</TableHead>
                            <TableHead>Hours</TableHead>
                            <TableHead className="hidden lg:table-cell">Reason</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>
                                <span className="sr-only">Actions</span>
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {filteredRequests.map((request: any) => {
                            const requestDate = request.date ? parseISO(String(request.date)) : null;
                            return (
                                <TableRow key={request.id}>
                                    <TableCell className="font-medium">{request.employeeName}</TableCell>
                                    <TableCell>
                                        {requestDate && isValid(requestDate)
                                            ? format(requestDate, 'MMM dd, yyyy')
                                            : request.date || '—'}
                                    </TableCell>
                                    <TableCell className="hidden sm:table-cell">
                                        {request.startTime && request.endTime ? `${request.startTime} – ${request.endTime}` : '—'}
                                    </TableCell>
                                    <TableCell>{formatOvertimeDuration(overtimeRequestMinutes(request))}</TableCell>
                                    <TableCell className="hidden lg:table-cell max-w-[240px] truncate text-muted-foreground">
                                        {request.reason || '—'}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap items-center gap-1">
                                            <Badge variant="outline" className={cn('font-medium', getStatusBadgeClass(request.status))}>
                                                {request.status || 'Pending'}
                                            </Badge>
                                            {request.approvedBy && String(request.status).toLowerCase() === 'approved' && (
                                                <span className="text-xs text-muted-foreground">by {request.approvedBy}</span>
                                            )}
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button size="icon" variant="ghost" aria-haspopup="true">
                                                    <MoreHorizontal className="h-4 w-4" />
                                                    <span className="sr-only">Toggle menu</span>
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuLabel>Actions</DropdownMenuLabel>
                                                <DropdownMenuItem
                                                    className="text-green-600 focus:bg-green-50 focus:text-green-600"
                                                    disabled={!canApprove || String(request.status).toLowerCase() === 'approved'}
                                                    onClick={() => handleDecision(request, 'Approved')}
                                                >
                                                    <CheckCircle className="mr-2 h-4 w-4" /> Approve
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    className="focus:bg-red-50"
                                                    disabled={!canApprove || String(request.status).toLowerCase() === 'denied'}
                                                    onClick={() => handleDecision(request, 'Denied')}
                                                >
                                                    <XCircle className="mr-2 h-4 w-4 text-red-500" />
                                                    <span className="text-red-500">Deny</span>
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem
                                                    className="focus:bg-destructive/10"
                                                    disabled={!canApprove}
                                                    onClick={() => setRequestToDelete(request)}
                                                >
                                                    <Trash2 className="mr-2 h-4 w-4 text-destructive" />
                                                    <span className="text-destructive">Delete</span>
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                        {filteredRequests.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                                    No overtime requests found.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );

    return (
        <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {kpiData.map((kpi) => (
                    <Card key={kpi.title}>
                        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">{kpi.title}</CardTitle>
                            <kpi.icon className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold">{kpi.value}</div>
                            <p className="text-xs text-muted-foreground">{kpi.description}</p>
                        </CardContent>
                    </Card>
                ))}
            </div>

            <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList className="mb-4 h-auto flex-wrap justify-start">
                    <TabsTrigger value="pending">Pending</TabsTrigger>
                    <TabsTrigger value="approved">Approved</TabsTrigger>
                    <TabsTrigger value="denied">Denied</TabsTrigger>
                    <TabsTrigger value="all">All Requests</TabsTrigger>
                </TabsList>
                <TabsContent value="pending">{renderTable()}</TabsContent>
                <TabsContent value="approved">{renderTable()}</TabsContent>
                <TabsContent value="denied">{renderTable()}</TabsContent>
                <TabsContent value="all">{renderTable()}</TabsContent>
            </Tabs>

            <AlertDialog open={!!requestToDelete} onOpenChange={(open) => !open && setRequestToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete this overtime request?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This permanently removes the overtime request of{' '}
                            <span className="font-semibold">{requestToDelete?.employeeName}</span>. Approved hours stop
                            counting toward payroll once the request is gone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
                            Yes, delete it
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
