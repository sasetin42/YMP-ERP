
'use client';

import { useState, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, FileX, ChevronLeft, ChevronRight, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { useCollection, deleteDocument } from '@/lib/firestore';
import { format } from 'date-fns';
import { cn, toJSDate } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { Toaster } from './ui/toaster';

const ITEMS_PER_PAGE = 10;

const getStatusBadgeClass = (status: string) => {
  switch (status) {
    case 'Success': return 'bg-green-100 text-green-800 border-green-200';
    case 'Error': return 'bg-red-100 text-red-800 border-red-200';
    case 'Warning': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    default: return 'bg-gray-100 text-gray-800 border-gray-200';
  }
};

const EventIcon = ({ event }: { event: string }) => {
    switch (event) {
        case 'User login': return <LogIn className="h-4 w-4 text-green-500" />;
        case 'User logout': return <LogOut className="h-4 w-4 text-red-500" />;
        default: return <ShieldCheck className="h-4 w-4 text-blue-500" />;
    }
}

export function AuditTrailsTab() {
  const { data: securityLogs, loading } = useCollection<any>('securityLogs');
  const [searchTerm, setSearchTerm] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [isClearLogsOpen, setIsClearLogsOpen] = useState(false);
  const { toast } = useToast();

  const sortedLogs = useMemo(() => {
    return (securityLogs || []).sort((a, b) => (toJSDate(b.timestamp)?.getTime() || 0) - (toJSDate(a.timestamp)?.getTime() || 0));
  }, [securityLogs]);

  const eventTypes = useMemo(() => {
    return Array.from(new Set(sortedLogs.map(log => log.event)));
  }, [sortedLogs]);

  const filteredLogs = useMemo(() => {
    return sortedLogs.filter(log => {
      const searchMatch = log.user?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          log.event?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          log.ip?.toLowerCase().includes(searchTerm.toLowerCase());
      const eventMatch = eventTypeFilter === 'all' || log.event === eventTypeFilter;
      return searchMatch && eventMatch;
    });
  }, [sortedLogs, searchTerm, eventTypeFilter]);

  const { paginatedLogs, totalPages } = useMemo(() => {
    const total = Math.ceil(filteredLogs.length / ITEMS_PER_PAGE);
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return { paginatedLogs: filteredLogs.slice(startIndex, endIndex), totalPages: total };
  }, [filteredLogs, currentPage]);

  const handleClearLogs = async () => {
    for (const log of securityLogs) {
        await deleteDocument('securityLogs', log.id);
    }
    toast({ variant: 'destructive', title: 'Logs Cleared', description: 'All security logs have been deleted.' });
    setIsClearLogsOpen(false);
  };

  const handlePageChange = (direction: 'next' | 'prev') => {
    if (direction === 'next' && currentPage < totalPages) {
        setCurrentPage(prev => prev + 1);
    } else if (direction === 'prev' && currentPage > 1) {
        setCurrentPage(prev => prev - 1);
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Audit Trails</CardTitle>
          <CardDescription>A comprehensive log of all user activities and system changes for security and auditing purposes.</CardDescription>
          <div className="flex flex-col md:flex-row items-center gap-2 pt-4">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by user, event, or IP..."
                className="pl-8"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>
            <Select value={eventTypeFilter} onValueChange={setEventTypeFilter}>
              <SelectTrigger className="w-full md:w-[240px]">
                <SelectValue placeholder="All Event Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Event Types</SelectItem>
                {eventTypes.map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="destructive" onClick={() => setIsClearLogsOpen(true)} disabled={securityLogs.length === 0}>
              <FileX className="mr-2 h-4 w-4" /> Clear All Logs
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Event</TableHead>
                <TableHead>User</TableHead>
                <TableHead>IP Address</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Timestamp</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedLogs.map(log => (
                <TableRow key={log.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                        <EventIcon event={log.event} />
                        <span className="font-medium">{log.event}</span>
                    </div>
                  </TableCell>
                  <TableCell>{log.user}</TableCell>
                  <TableCell>{log.ip}</TableCell>
                  <TableCell><Badge variant="outline" className={cn(getStatusBadgeClass(log.status))}>{log.status}</Badge></TableCell>
                  <TableCell className="text-right text-sm text-muted-foreground">{format(toJSDate(log.timestamp) || new Date(), 'MMM dd, yyyy, hh:mm:ss a')}</TableCell>
                </TableRow>
              ))}
              {filteredLogs.length === 0 && (
                <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center">
                        No logs found for the selected criteria.
                    </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
        {totalPages > 1 && (
            <CardFooter className="flex justify-end items-center gap-4">
                 <span className="text-sm text-muted-foreground">
                    Page {currentPage} of {totalPages}
                </span>
                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handlePageChange('prev')}
                        disabled={currentPage === 1}
                    >
                        <ChevronLeft className="h-4 w-4" /> Previous
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handlePageChange('next')}
                        disabled={currentPage === totalPages}
                    >
                        Next <ChevronRight className="h-4 w-4" />
                    </Button>
                </div>
            </CardFooter>
        )}
      </Card>
      <AlertDialog open={isClearLogsOpen} onOpenChange={setIsClearLogsOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action will permanently delete all audit trail and security logs. This cannot be undone.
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
      <Toaster />
    </>
  );
}
