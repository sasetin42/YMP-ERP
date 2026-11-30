
'use client';

import { useState, useMemo, useCallback, useEffect } from "react";
import type { DateRange } from "react-day-picker";
import { format, isWithinInterval, parseISO, isAfter, isValid, eachDayOfInterval, getDay } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MoreHorizontal, PlusCircle, Search, Calendar as CalendarIcon, Edit, CheckCircle, XCircle, Trash2, ClipboardList, HelpCircle } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Toaster } from "@/components/ui/toaster";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import dynamic from "next/dynamic";

// LeaveReportTab brings in recharts and jsPDF; load it when the Report tab opens.
const LeaveReportTab = dynamic(
  () => import("@/components/leave-report-tab").then((mod) => mod.LeaveReportTab),
  {
    ssr: false,
    loading: () => <div className="h-64 animate-pulse rounded-xl bg-muted/40" />,
  }
);
import { useCollection, addDocument, updateDocument, deleteDocument } from "@/lib/firestore";
import {
  getQueuedMutations,
  queueMutation,
  subscribeMutationQueue,
} from "@/lib/offline/mutation-queue";
import { useOfflineSync } from "@/hooks/use-offline-sync";
import { useNotification } from "@/context/NotificationContext";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const getStatusBadgeClass = (status: string) => {
  switch (status.toLowerCase()) {
    case 'approved':
      return 'bg-green-100 text-green-800';
    case 'pending':
      return 'bg-yellow-100 text-yellow-800';
    case 'denied':
      return 'bg-red-100 text-red-800';
    default:
      return 'bg-muted text-foreground/80';
  }
};

interface NewRequestData {
  employeeId: string;
  leaveTypeId: string;
  dateRange: DateRange | undefined;
  reason: string;
}

interface EditRequestData {
    id: string;
    leaveTypeId: string;
    dateRange: DateRange | undefined;
    reason: string;
}

const calculateWorkDays = (start?: Date, end?: Date): number => {
    if (!start || !end || !isValid(start) || !isValid(end)) return 0;
    const days = eachDayOfInterval({ start, end });
    return days.filter(day => getDay(day) !== 0).length; // 0 is Sunday
};

function RequestsView({
    filteredLeaveRequests,
    handleOpenCreateDialog,
    handleStatusChange,
    handleOpenEditDialog,
    setRequestToDelete,
    searchTerm,
    setSearchTerm,
    filterDateRange,
    setFilterDateRange
}: any) {
    return (
        <Card>
            <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                    <CardTitle>Leave Requests</CardTitle>
                    <CardDescription>Manage and review all employee leave applications.</CardDescription>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-2 w-full md:w-auto">
                    <div className="relative w-full sm:max-w-xs">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Search by employee..."
                            className="pl-8"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                id="date"
                                variant={"outline"}
                                className={cn(
                                    "w-full justify-start text-left font-normal md:w-[260px]",
                                    !filterDateRange && "text-muted-foreground"
                                )}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {filterDateRange?.from ? (
                                    filterDateRange.to ? (
                                        <>
                                            {format(filterDateRange.from, "LLL dd, y")} -{" "}
                                            {format(filterDateRange.to, "LLL dd, y")}
                                        </>
                                    ) : (
                                        format(filterDateRange.from, "LLL dd, y")
                                    )
                                ) : (
                                    <span>Pick a date range</span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="end">
                            <Calendar
                                initialFocus
                                mode="range"
                                defaultMonth={filterDateRange?.from}
                                selected={filterDateRange}
                                onSelect={setFilterDateRange}
                                numberOfMonths={2}
                            />
                        </PopoverContent>
                    </Popover>
                    <Button onClick={handleOpenCreateDialog}>
                        <PlusCircle className="mr-2 h-4 w-4" /> Create Request
                    </Button>
                </div>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Employee</TableHead>
                            <TableHead className="hidden sm:table-cell">Date Applied</TableHead>
                            <TableHead>Leave Type</TableHead>
                            <TableHead className="hidden md:table-cell">Start Date</TableHead>
                            <TableHead className="hidden md:table-cell">End Date</TableHead>
                            <TableHead>Days</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>
                                <span className="sr-only">Actions</span>
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {(filteredLeaveRequests || []).map((request: any) => {
                            const days = calculateWorkDays(parseISO(request.startDate), parseISO(request.endDate));
                            const pendingSync = Boolean(request.offlinePending);
                            return (
                                <TableRow key={request.id}>
                                    <TableCell className="font-medium">{request.employeeName}</TableCell>
                                    <TableCell className="hidden sm:table-cell">{request.dateApplied}</TableCell>
                                    <TableCell>{request.leaveType}</TableCell>
                                    <TableCell className="hidden md:table-cell">{request.startDate}</TableCell>
                                    <TableCell className="hidden md:table-cell">{request.endDate}</TableCell>
                                    <TableCell>{days}</TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap items-center gap-1">
                                            <Badge variant="outline" className={cn("font-medium", getStatusBadgeClass(request.status))}>
                                                {request.status}
                                            </Badge>
                                            {pendingSync && (
                                                <Badge variant="warning" title="Stored on this device until the connection returns">
                                                    Not synced
                                                </Badge>
                                            )}
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button aria-haspopup="true" size="icon" variant="ghost">
                                                    <MoreHorizontal className="h-4 w-4" />
                                                    <span className="sr-only">Toggle menu</span>
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuLabel>Actions</DropdownMenuLabel>
                                                <DropdownMenuItem onClick={() => handleOpenEditDialog(request)} disabled={pendingSync}>
                                                    <Edit className="mr-2 h-4 w-4" />
                                                    Edit
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem
                                                    className="text-green-600 focus:text-green-600 focus:bg-green-50"
                                                    onClick={() => handleStatusChange(request.id, 'Approved')}
                                                    disabled={pendingSync || request.status === 'Approved'}
                                                >
                                                    <CheckCircle className="mr-2 h-4 w-4" />
                                                    Approve
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    className="focus:bg-red-50"
                                                    onClick={() => handleStatusChange(request.id, 'Denied')}
                                                    disabled={pendingSync || request.status === 'Denied'}
                                                >
                                                    <XCircle className="mr-2 h-4 w-4 text-red-500" />
                                                    <span className="text-red-500">Deny</span>
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem
                                                    className="focus:bg-destructive/10"
                                                    disabled={pendingSync}
                                                    onClick={() => setRequestToDelete(request)}>
                                                    <Trash2 className="mr-2 h-4 w-4 text-destructive" />
                                                    <span className="text-destructive">Delete</span>
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            )
                        })}
                        {(!filteredLeaveRequests || filteredLeaveRequests.length === 0) && (
                            <TableRow>
                                <TableCell colSpan={8} className="h-24 text-center">No leave requests found.</TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    )
}


export default function LeaveRequestPage() {
  const { data: leaveRequests } = useCollection<any>('leaveRequests');
  const { data: employees } = useCollection<any>('employees');
  const { data: leaveTypes } = useCollection<any>('leaveTypes');
  const { online } = useOfflineSync();

  const [pendingLeaveRequests, setPendingLeaveRequests] = useState<any[]>([]);

  // Show requests saved on this device until they reach Firestore.
  useEffect(() => {
    const sync = () => {
      setPendingLeaveRequests(
        getQueuedMutations('leaveRequests')
          .filter((mutation) => mutation.operation === 'create')
          .map((mutation) => ({
            ...mutation.data,
            id: `offline-${mutation.id}`,
            offlinePending: true,
          }))
      );
    };
    sync();
    return subscribeMutationQueue(sync);
  }, []);

  const allLeaveRequests = useMemo(
    () => [...pendingLeaveRequests, ...(leaveRequests || [])],
    [pendingLeaveRequests, leaveRequests]
  );
  
  const [searchTerm, setSearchTerm] = useState("");
  const [filterDateRange, setFilterDateRange] = useState<DateRange | undefined>();
  const [activeTab, setActiveTab] = useState('all');

  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<any | null>(null);
  
  const [editFormData, setEditFormData] = useState<EditRequestData>({ id: '', leaveTypeId: '', dateRange: undefined, reason: '' });
  const [newRequestData, setNewRequestData] = useState<NewRequestData>({ employeeId: '', leaveTypeId: '', dateRange: undefined, reason: '' });
  const [requestToDelete, setRequestToDelete] = useState<any | null>(null);
  const { toast } = useToast();
  const { addNotification } = useNotification();

  const handleStatusChange = (id: string, status: string) => {
    if (!leaveRequests) return;
    const request = leaveRequests.find((req: any) => req.id === id);
    if (!request) return;

    if (status === 'Approved') {
        const employee = (employees || []).find(e => e.name === request.employeeName);
        const leaveType = (leaveTypes || []).find(lt => lt.name === request.leaveType);
        
        if (!employee || !leaveType) {
            toast({ variant: "destructive", title: "Error", description: "Could not find employee or leave type." });
            return;
        }

        const startDate = parseISO(request.startDate);
        const endDate = parseISO(request.endDate);
        if(!isValid(startDate) || !isValid(endDate) || isAfter(startDate, endDate)) {
            toast({ variant: "destructive", title: "Invalid Date Range", description: "Start date cannot be after end date." });
            return;
        }

        const leaveDays = calculateWorkDays(startDate, endDate);
        const leaveTypeId = leaveType.id.toString();
        
        const currentBalance = employee.leaveBalances[leaveTypeId] || 0;

        if (currentBalance < leaveDays) {
            toast({
                variant: "destructive",
                title: "Insufficient Leave Balance",
                description: `${employee.name} has only ${currentBalance} days of ${leaveType.name} left.`
            });
            return;
        }
        
        const newBalances = { ...employee.leaveBalances, [leaveTypeId]: currentBalance - leaveDays };
        const today = new Date();
        const newStatus = (isWithinInterval(today, { start: startDate, end: endDate })) ? 'On Leave' : employee.status;
        
        updateDocument('employees', employee.id, { leaveBalances: newBalances, status: newStatus });
    }

    updateDocument('leaveRequests', id, { status });

    // Target notification directly to the specific employee who filed the leave
    const targetUserId = request.employeeId || request.userId;
    if (targetUserId) {
      addNotification({
        user: request.employeeName || 'HR Team',
        action: `Your leave request was ${status.toLowerCase()}.`,
        avatar: request.employeeName ? request.employeeName.split(' ').map((n: string) => n[0]).join('') : 'LR',
        category: 'leave',
        link: '/dashboard/employee-page',
        userId: targetUserId,
      });
    }

     toast({
        title: `Request ${status}`,
        description: `Leave request for ${request.employeeName} has been ${status.toLowerCase()}.`,
    });
  };

  const handleOpenEditDialog = (request: any) => {
    setSelectedRequest(request);
    const leaveType = (leaveTypes || []).find(lt => lt.name === request.leaveType);
    setEditFormData({ 
      id: request.id,
      leaveTypeId: leaveType ? leaveType.id.toString() : '',
      dateRange: { from: parseISO(request.startDate), to: parseISO(request.endDate) },
      reason: request.reason || ''
    });
    setIsEditDialogOpen(true);
  };
  
  const getEditRequestDerivedData = useCallback(() => {
    if (!selectedRequest || !employees) return { requestedDays: 0, availableBalance: 0, hasSufficientBalance: true };
    const employee = employees.find(e => e.name === selectedRequest.employeeName);
    if (!employee) return { requestedDays: 0, availableBalance: 0, hasSufficientBalance: true };
    
    const { dateRange, leaveTypeId } = editFormData;
    const days = calculateWorkDays(dateRange?.from, dateRange?.to);
    
    const balance = (employee.leaveBalances || {})[leaveTypeId] || 0;
    const sufficient = balance >= days;

    return { requestedDays: days, availableBalance: balance, hasSufficientBalance: sufficient };
  }, [editFormData, selectedRequest, employees]);

  const { requestedDays: editRequestedDays, availableBalance: editAvailableBalance, hasSufficientBalance: editHasSufficientBalance } = getEditRequestDerivedData();


  const handleSaveEdit = () => {
    if (!selectedRequest || !editFormData.dateRange?.from || !editFormData.dateRange?.to || !leaveTypes) {
        toast({ variant: "destructive", title: "Incomplete Information", description: "Please provide a valid date range." });
        return;
    }
    if (!editHasSufficientBalance) {
        toast({ variant: "destructive", title: "Insufficient Balance", description: "The employee does not have enough leave credits for the selected dates." });
        return;
    }

    const leaveType = leaveTypes.find(lt => lt.id.toString() === editFormData.leaveTypeId);
    
    const dataToUpdate = {
        leaveType: leaveType ? leaveType.name : selectedRequest.leaveType,
        startDate: format(editFormData.dateRange!.from!, 'yyyy-MM-dd'), 
        endDate: format(editFormData.dateRange!.to!, 'yyyy-MM-dd'),
        reason: editFormData.reason
    };
    
    updateDocument('leaveRequests', selectedRequest.id, dataToUpdate);

    setIsEditDialogOpen(false);
    setSelectedRequest(null);
    toast({title: "Success", description: "Leave request has been updated."});
  };

  const handleOpenCreateDialog = () => {
    setNewRequestData({ employeeId: '', leaveTypeId: '', dateRange: undefined, reason: '' });
    setIsCreateDialogOpen(true);
  };
  
  const getCreateRequestDerivedData = () => {
    if(!employees || !leaveTypes) return { selectedEmployee: null, availableLeaveTypes: [], requestedDays: 0, availableBalance: 0, hasSufficientBalance: true };

    const employee = employees.find(e => e.id === newRequestData.employeeId);
    if (!employee) {
        return { selectedEmployee: null, availableLeaveTypes: [], requestedDays: 0, availableBalance: 0, hasSufficientBalance: true };
    }
    
    const assignedLeaveTypeIds = Object.keys(employee.leaveBalances || {});
    const filteredLeaveTypes = leaveTypes.filter(lt => assignedLeaveTypeIds.includes(lt.id));

    const { dateRange, leaveTypeId } = newRequestData;
    const days = calculateWorkDays(dateRange?.from, dateRange?.to);
    
    const balance = (employee.leaveBalances || {})[leaveTypeId] || 0;
    const sufficient = balance >= days;

    return { selectedEmployee: employee, availableLeaveTypes: filteredLeaveTypes, requestedDays: days, availableBalance: balance, hasSufficientBalance: sufficient };
  }

  const { selectedEmployee, availableLeaveTypes, requestedDays, availableBalance, hasSufficientBalance } = getCreateRequestDerivedData();

  const handleCreateRequest = async () => {
    if (!selectedEmployee || !newRequestData.leaveTypeId || !newRequestData.dateRange?.from || !newRequestData.dateRange?.to || !leaveTypes) {
      toast({ variant: "destructive", title: "Incomplete Information", description: "Please select an employee, leave type, and date range." });
      return;
    }

    if (!hasSufficientBalance) {
      toast({ variant: "destructive", title: "Insufficient Balance", description: "The employee does not have enough leave credits for the selected dates." });
      return;
    }

    const leaveType = leaveTypes.find(lt => lt.id === newRequestData.leaveTypeId);
    if (!leaveType) return;

    const newRequest = {
      employeeName: selectedEmployee.name,
      leaveType: leaveType.name,
      dateApplied: format(new Date(), 'yyyy-MM-dd'),
      startDate: format(newRequestData.dateRange.from, 'yyyy-MM-dd'),
      endDate: format(newRequestData.dateRange.to, 'yyyy-MM-dd'),
      reason: newRequestData.reason,
      status: 'Pending'
    };
    const queueOffline = () => {
      queueMutation({
        operation: 'create',
        collection: 'leaveRequests',
        data: newRequest,
        label: `Leave request · ${selectedEmployee.name}`,
        summary: [
          { label: 'Leave type', value: leaveType.name },
          { label: 'Dates', value: `${newRequest.startDate} → ${newRequest.endDate}` },
        ],
      });
      setIsCreateDialogOpen(false);
      toast({
        title: 'Saved offline',
        description: 'This leave request is stored on this device and will be submitted automatically when the connection returns.',
      });
    };

    if (!navigator.onLine) {
      queueOffline();
      return;
    }

    try {
      await addDocument('leaveRequests', newRequest);
    } catch (error) {
      console.error('Unable to submit the leave request, holding it on this device.', error);
      queueOffline();
      return;
    }
    
    addNotification({
        user: selectedEmployee.name,
        action: `submitted a new leave request.`,
        avatar: selectedEmployee.name.split(' ').map((n: string) => n[0]).join(''),
        userId: 'all', // Or a specific manager's ID
        profilePicture: selectedEmployee.profilePicture
    });
    
    setIsCreateDialogOpen(false);
    toast({title: "Success", description: "New leave request created."});
  };

  const handleDeleteRequest = () => {
    if (!requestToDelete || !employees || !leaveTypes) return;

    if (requestToDelete.status === 'Approved') {
        const employee = employees.find(e => e.name === requestToDelete.employeeName);
        const leaveType = leaveTypes.find(lt => lt.name === requestToDelete.leaveType);
        
        if (employee && leaveType) {
            const leaveDays = calculateWorkDays(parseISO(requestToDelete.startDate), parseISO(requestToDelete.endDate));
            const leaveTypeId = leaveType.id;
            
            const currentBalance = (employee.leaveBalances || {})[leaveTypeId] || 0;
            const newBalances = { ...employee.leaveBalances, [leaveTypeId]: currentBalance + leaveDays };
            updateDocument('employees', employee.id, { leaveBalances: newBalances });
        }
    }

    deleteDocument('leaveRequests', requestToDelete.id);
    
    toast({
        title: "Request Deleted",
        description: `The leave request for ${requestToDelete.employeeName} has been removed.`,
    });
    setRequestToDelete(null);
  }

  const filteredLeaveRequests = useMemo(() => {
    return allLeaveRequests.filter((request: any) => {
      const searchMatch = searchTerm
        ? request.employeeName.toLowerCase().includes(searchTerm.toLowerCase())
        : true;
      
      const statusMatch = activeTab === 'all' || request.status.toLowerCase() === activeTab;
      
      let dateMatch = true;
      if (filterDateRange?.from) {
        try {
          const from = filterDateRange.from;
          const to = filterDateRange.to || from; // If only 'from' is selected, range is that single day
          const requestStart = parseISO(request.startDate);
          const requestEnd = parseISO(request.endDate);
          dateMatch = isWithinInterval(requestStart, {start: from, end: to}) ||
                      isWithinInterval(requestEnd, {start: from, end: to}) ||
                      (requestStart < from && requestEnd > to);
        } catch (e) {
          console.error("Error parsing date:", e);
        }
      }
      return searchMatch && dateMatch && statusMatch;
    });
  }, [allLeaveRequests, searchTerm, filterDateRange, activeTab]);

  const kpiData = useMemo(() => ({
    pending: { title: "Pending Requests", value: allLeaveRequests.filter(r => r.status === 'Pending').length, icon: ClipboardList, description: "Leave requests awaiting approval." },
    approved: { title: "Approved Requests", value: allLeaveRequests.filter(r => r.status === 'Approved').length, icon: CheckCircle, description: "Leave requests that have been approved." },
    denied: { title: "Denied Requests", value: allLeaveRequests.filter(r => r.status === 'Denied').length, icon: XCircle, description: "Leave requests that have been denied." },
    total: { title: "Total Requests", value: allLeaveRequests.length, icon: ClipboardList, description: "Total number of all leave requests." },
  }), [allLeaveRequests]);

  const renderRequestsView = () => (
    <RequestsView
      filteredLeaveRequests={filteredLeaveRequests}
      handleOpenCreateDialog={handleOpenCreateDialog}
      handleStatusChange={handleStatusChange}
      handleOpenEditDialog={handleOpenEditDialog}
      setRequestToDelete={setRequestToDelete}
      searchTerm={searchTerm}
      setSearchTerm={setSearchTerm}
      filterDateRange={filterDateRange}
      setFilterDateRange={setFilterDateRange}
    />
  );
  
  return (
    <>
      <TooltipProvider>
        <div className="space-y-6">
         <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {Object.values(kpiData).map(kpi => (
                  <Card key={kpi.title}>
                      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2 sm:pb-2">
                          <CardTitle className="text-sm font-medium flex items-center gap-1.5">
                              {kpi.title}
                              <Tooltip>
                                  <TooltipTrigger asChild>
                                      <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                                  </TooltipTrigger>
                                  <TooltipContent>
                                      <p>{kpi.description}</p>
                                  </TooltipContent>
                              </Tooltip>
                          </CardTitle>
                          <kpi.icon className="h-4 w-4 text-muted-foreground" />
                      </CardHeader>
                      <CardContent>
                          <div className="text-2xl font-bold">{kpi.value}</div>
                      </CardContent>
                  </Card>
              ))}
          </div>

        <Tabs defaultValue="all" onValueChange={setActiveTab}>
          <TabsList className="mb-4 h-auto flex-wrap justify-start">
              <TabsTrigger value="all">All Requests</TabsTrigger>
              <TabsTrigger value="approved">Approved</TabsTrigger>
              <TabsTrigger value="pending">Pending</TabsTrigger>
              <TabsTrigger value="denied">Denied</TabsTrigger>
              <TabsTrigger value="report">Report</TabsTrigger>
          </TabsList>
          
          <TabsContent value="all">{renderRequestsView()}</TabsContent>
          <TabsContent value="approved">{renderRequestsView()}</TabsContent>
          <TabsContent value="pending">{renderRequestsView()}</TabsContent>
          <TabsContent value="denied">{renderRequestsView()}</TabsContent>
          <TabsContent value="report"><LeaveReportTab leaveRequests={allLeaveRequests} /></TabsContent>
        </Tabs>
        
        {/* Edit Request Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Leave Request</DialogTitle>
              <DialogDescription>Update the details for {(selectedRequest?.employeeName) || ''}'s leave.</DialogDescription>
            </DialogHeader>
            <div className="pr-1 max-h-[60vh] overflow-y-auto">
              <div className="grid gap-4 py-4 pr-3">
                <div className="space-y-2">
                  <Label htmlFor="edit-leave-type">Leave Type</Label>
                  <Select 
                      value={editFormData.leaveTypeId || ''} 
                      onValueChange={(value) => setEditFormData(prev => ({ ...prev, leaveTypeId: value }))}
                      disabled={true} 
                  >
                      <SelectTrigger id="edit-leave-type"><SelectValue placeholder="Select leave type" /></SelectTrigger>
                      <SelectContent>
                          {(leaveTypes || []).map(lt => <SelectItem key={lt.id} value={lt.id}>{lt.name}</SelectItem>)}
                      </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                    <Label>Date Range</Label>
                     <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                id="edit-date-range"
                                variant={"outline"}
                                className={cn(
                                    "w-full justify-start text-left font-normal",
                                    !editFormData.dateRange && "text-muted-foreground"
                                )}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {editFormData.dateRange?.from ? (
                                    editFormData.dateRange.to ? (
                                        <>
                                            {format(editFormData.dateRange.from, "LLL dd, y")} - {format(editFormData.dateRange.to, "LLL dd, y")}
                                        </>
                                    ) : (
                                        format(editFormData.dateRange.from, "LLL dd, y")
                                    )
                                ) : (
                                    <span>Pick a date range</span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                                initialFocus
                                mode="range"
                                defaultMonth={editFormData.dateRange?.from}
                                selected={editFormData.dateRange}
                                onSelect={(range) => setEditFormData(prev => ({...prev, dateRange: range}))}
                                numberOfMonths={1}
                            />
                        </PopoverContent>
                    </Popover>
                </div>
                
                {selectedRequest && editFormData.leaveTypeId && editFormData.dateRange?.from && (
                  <div className={cn("text-sm p-3 rounded-md", editHasSufficientBalance ? "bg-info/10 text-info" : "bg-red-50 text-red-800")}>
                    <p>Requested: <span className="font-semibold">{editRequestedDays} day(s)</span></p>
                    <p>Remaining Balance: <span className="font-semibold">{editAvailableBalance} day(s)</span></p>
                    {!editHasSufficientBalance && <p className="font-bold mt-1">Not enough leave credits.</p>}
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="edit-reason">Reason (Optional)</Label>
                  <Textarea id="edit-reason" value={editFormData.reason || ''} onChange={(e) => setEditFormData(prev => ({...prev, reason: e.target.value}))} placeholder="Enter reason for leave..."/>
                </div>
              </div>
            </div>
            <DialogFooter className="pt-4 border-t">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSaveEdit} disabled={!editHasSufficientBalance || editRequestedDays <= 0}>Save Changes</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Create Request Dialog */}
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Leave Request</DialogTitle>
              <DialogDescription>Fill in the details below to submit a new leave application.</DialogDescription>
            </DialogHeader>
            <div className="pr-1 max-h-[60vh] overflow-y-auto">
              <div className="grid gap-4 py-4 pr-3">
                <div className="space-y-2">
                  <Label htmlFor="create-employee">Employee</Label>
                  <Select value={newRequestData.employeeId} onValueChange={(value) => setNewRequestData(prev => ({ ...prev, employeeId: value, leaveTypeId: '' }))}>
                      <SelectTrigger id="create-employee"><SelectValue placeholder="Select an employee" /></SelectTrigger>
                      <SelectContent>
                          {(employees || []).filter(e => e.status === 'Active').map(emp => <SelectItem key={emp.id} value={emp.id}>{emp.name}</SelectItem>)}
                      </SelectContent>
                  </Select>
                </div>
                 <div className="space-y-2">
                  <Label htmlFor="create-leave-type">Leave Type</Label>
                  <Select 
                    value={newRequestData.leaveTypeId} 
                    onValueChange={(value) => setNewRequestData(prev => ({ ...prev, leaveTypeId: value }))}
                    disabled={!newRequestData.employeeId}
                  >
                      <SelectTrigger id="create-leave-type"><SelectValue placeholder="Select leave type" /></SelectTrigger>
                      <SelectContent>
                          {availableLeaveTypes.map(lt => <SelectItem key={lt.id} value={lt.id}>{lt.name}</SelectItem>)}
                      </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                    <Label>Date Range</Label>
                     <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                id="create-date-range"
                                variant={"outline"}
                                className={cn(
                                    "w-full justify-start text-left font-normal",
                                    !newRequestData.dateRange && "text-muted-foreground"
                                )}
                                disabled={!newRequestData.leaveTypeId}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {newRequestData.dateRange?.from ? (
                                    newRequestData.dateRange.to ? (
                                        <>
                                            {format(newRequestData.dateRange.from, "LLL dd, y")} - {format(newRequestData.dateRange.to, "LLL dd, y")}
                                        </>
                                    ) : (
                                        format(newRequestData.dateRange.from, "LLL dd, y")
                                    )
                                ) : (
                                    <span>Pick a date range</span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                                initialFocus
                                mode="range"
                                defaultMonth={newRequestData.dateRange?.from}
                                selected={newRequestData.dateRange}
                                onSelect={(range) => setNewRequestData(prev => ({...prev, dateRange: range}))}
                                numberOfMonths={1}
                            />
                        </PopoverContent>
                    </Popover>
                </div>
                {newRequestData.leaveTypeId && newRequestData.dateRange?.from && (
                  <div className={cn("text-sm p-3 rounded-md", hasSufficientBalance ? "bg-info/10 text-info" : "bg-red-50 text-red-800")}>
                    <p>Requested: <span className="font-semibold">{requestedDays} day(s)</span></p>
                    <p>Remaining Balance: <span className="font-semibold">{availableBalance} day(s)</span></p>
                    {!hasSufficientBalance && <p className="font-bold mt-1">Not enough leave credits.</p>}
                  </div>
                )}
                 <div className="space-y-2">
                  <Label htmlFor="create-reason">Reason (Optional)</Label>
                  <Textarea id="create-reason" value={newRequestData.reason} onChange={(e) => setNewRequestData(prev => ({...prev, reason: e.target.value}))} placeholder="Enter reason for leave..."/>
                </div>
              </div>
            </div>
            <DialogFooter className="pt-4 border-t">
              <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>Cancel</Button>              <Button onClick={handleCreateRequest} disabled={!hasSufficientBalance || requestedDays <= 0}>
                {online ? 'Submit Request' : 'Save Offline'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        
        {/* Delete Confirmation Dialog */}
        <AlertDialog open={!!requestToDelete} onOpenChange={(open) => !open && setRequestToDelete(null)}>
          <AlertDialogContent>
              <AlertDialogHeader>
                  <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                  <AlertDialogDescription>
                      This action cannot be undone. This will permanently delete the leave request for <span className="font-semibold">{requestToDelete?.employeeName}</span>.
                      {requestToDelete?.status === 'Approved' && " The deducted leave days will be returned to the employee's balance."}
                  </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteRequest} className="bg-destructive hover:bg-destructive/90">
                      Yes, delete it
                  </AlertDialogAction>
              </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Toaster />
        </div>
      </TooltipProvider>
    </>
  );
}
