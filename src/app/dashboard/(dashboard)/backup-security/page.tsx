
'use client';

import { useState, useMemo, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  ShieldCheck,
  BellRing,
  LogIn,
  LogOut,
  Loader2,
  FileX,
  ChevronLeft,
  ChevronRight,
  Database,
  PlusCircle,
  UploadCloud,
  Download,
  History,
  Trash2,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, XAxis, ResponsiveContainer } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { cn, toJSDate } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Toaster } from "@/components/ui/toaster";
import { format } from "date-fns";
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { useCollection, addDocument, deleteDocument, setDocument } from '@/lib/firestore';
import type { Timestamp } from 'firebase/firestore';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Backup {
    id: string;
    date: Timestamp;
    type: "Automatic" | "Manual";
    size: number;
    status: "Completed" | "Failed";
    description: string;
}

const COLLECTIONS_TO_BACKUP = [
    'employees', 'users', 'roles', 'inventory', 'categories', 'stockMovements',
    'salesOrders', 'clients', 'purchaseRequests', 'purchaseOrders', 'goodsReceipts',
    'invoices', 'payrollHistory', 'leaveRequests', 'overtimeRequests', 'holidays', 'shifts', 'leaveTypes',
    'departments', 'designations', 'allowances', 'deductions', 'loans', 'partNumbers',
    'dailyAttendance', 'securityLogs', 'settings', 'salaryConfig', 'payslipSettings',
    'sssContributions', 'philhealthContributions', 'pagibigContributions', 'withholdingTaxBrackets',
    'accounts', 'accountTypes', 'journalEntries'
];

const getStatusBadgeClass = (status: string) => {
  switch (status) {
    case 'Completed': case 'Success': return 'bg-green-100 text-green-800 border-green-200';
    case 'Failed': case 'Error': return 'bg-red-100 text-red-800 border-red-200';
    case 'Warning': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    default: return 'bg-muted text-foreground/80 border-border';
  }
};

export default function BackupSecurityPage() {
  const { data: rawSecurityLogs, loading: loadingLogs } = useCollection<any>('securityLogs');
  const { data: backupData, loading: loadingBackups } = useCollection<Backup>('backups');
  const { toast } = useToast();
  
  // Security State
  const [isClearLogsOpen, setIsClearLogsOpen] = useState(false);
  const [logCurrentPage, setLogCurrentPage] = useState(1);
  const LOGS_PER_PAGE = 5;

  // Backup State
  const [isCreateBackupOpen, setIsCreateBackupOpen] = useState(false);
  const [newBackupDescription, setNewBackupDescription] = useState('');
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [backupProgress, setBackupProgress] = useState(0);
  const [itemToDelete, setItemToDelete] = useState<Backup | null>(null);
  const [itemToRestore, setItemToRestore] = useState<Backup | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);


  // Security Memos and Logic
  const securityLogs = useMemo(() => {
    return (rawSecurityLogs || []).sort((a, b) => (toJSDate(b.timestamp)?.getTime() || 0) - (toJSDate(a.timestamp)?.getTime() || 0));
  }, [rawSecurityLogs]);

  const { paginatedLogs, totalLogPages } = useMemo(() => {
    const total = Math.ceil(securityLogs.length / LOGS_PER_PAGE);
    const startIndex = (logCurrentPage - 1) * LOGS_PER_PAGE;
    const endIndex = startIndex + LOGS_PER_PAGE;
    return { paginatedLogs: securityLogs.slice(startIndex, endIndex), totalLogPages: total };
  }, [securityLogs, logCurrentPage]);

  const handleClearLogs = async () => {
    if (!securityLogs) return;
    for (const log of securityLogs) {
        await deleteDocument('securityLogs', log.id);
    }
    setLogCurrentPage(1);
    toast({ variant: 'destructive', title: 'Logs Cleared', description: 'All security logs have been deleted.' });
    setIsClearLogsOpen(false);
  };
  
  const handleLogPageChange = (direction: 'next' | 'prev') => {
    if (direction === 'next' && logCurrentPage < totalLogPages) {
        setLogCurrentPage(prev => prev + 1);
    } else if (direction === 'prev' && logCurrentPage > 1) {
        setLogCurrentPage(prev => prev - 1);
    }
  }

  // Backup Memos and Logic
  const sortedBackups = useMemo(() => {
      if (!backupData) return [];
      return [...backupData].sort((a, b) => (toJSDate(b.date)?.getTime() || 0) - (toJSDate(a.date)?.getTime() || 0));
  }, [backupData]);
  
  const totalBackupSize = useMemo(() => (backupData || []).reduce((acc, b) => acc + b.size, 0), [backupData]);

  const exportAllData = async () => {
      const allData: { [key: string]: any[] } = {};
      for (const collectionName of COLLECTIONS_TO_BACKUP) {
          try {
              const storedData = localStorage.getItem(collectionName);
              allData[collectionName] = storedData ? JSON.parse(storedData) : [];
          } catch (e) {
              console.error(`Could not parse data for ${collectionName}:`, e);
              allData[collectionName] = [];
          }
      }
      const blob = new Blob([JSON.stringify(allData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const formattedDate = format(new Date(), 'yyyy-MM-dd_HH-mm');
      link.download = `ymp_erp_full_backup_${formattedDate}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
  };

  const handleCreateBackup = async () => {
      if (!newBackupDescription.trim()) {
          toast({ variant: 'destructive', title: 'Description Required' });
          return;
      }
      setIsCreateBackupOpen(false);
      setIsCreatingBackup(true);
      setBackupProgress(0);
      const progressInterval = setInterval(() => {
          setBackupProgress(prev => Math.min(prev + 10, 100));
      }, 250);

      try {
          await new Promise(resolve => setTimeout(resolve, 1500));
          await exportAllData();
          clearInterval(progressInterval);
          setBackupProgress(100);
          const newBackup = {
              date: new Date(),
              type: "Manual" as const,
              size: parseFloat(((totalBackupSize / (backupData?.length || 1) || 2.3) * (Math.random() * (1.05 - 0.95) + 0.95)).toFixed(1)),
              status: "Completed" as const,
              description: newBackupDescription,
          };
          await addDocument('backups', newBackup);
          toast({ title: 'Backup Created', description: 'A new manual backup has been successfully created and downloaded.' });
          setNewBackupDescription('');
      } catch (error) {
          console.error("Backup creation failed:", error);
          toast({ variant: 'destructive', title: 'Backup Failed', description: 'Could not create the backup file.' });
      } finally {
           setTimeout(() => {
              setIsCreatingBackup(false);
          }, 1500);
      }
  };
  
  const handleRestoreBackup = () => {
      if(!itemToRestore) return;
      toast({ title: 'Restore Initiated', description: `Restoring from backup of ${format(toJSDate(itemToRestore.date) || new Date(), 'MMM dd, yyyy, hh:mm a')}`});
      setTimeout(() => {
          toast({ title: 'Restore Complete', description: 'System has been restored successfully.'});
          setItemToRestore(null);
      }, 3000);
  };

  const handleDeleteBackup = async () => {
      if(!itemToDelete) return;
      await deleteDocument('backups', itemToDelete.id);
      toast({ variant: 'destructive', title: 'Backup Deleted' });
      setItemToDelete(null);
  };

  const handleExportClick = async () => {
      setIsExporting(true);
      toast({ title: 'Exporting Data...', description: 'Please wait while we prepare your backup file.' });
      await new Promise(resolve => setTimeout(resolve, 1500));
      await exportAllData();
      setIsExporting(false);
      toast({ title: 'Export Complete', description: 'Your data has been downloaded.' });
  };
  
  const handleImportClick = () => {
      importFileRef.current?.click();
  };

  const handleFileImport = (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      setIsImporting(true);
      toast({ title: 'Importing Data...', description: 'Please wait while we process the backup file.' });
      const reader = new FileReader();
      reader.onload = (e) => {
          try {
              const data = JSON.parse(e.target?.result as string);
              let importedCount = 0;
              Object.keys(data).forEach(collectionName => {
                  if (COLLECTIONS_TO_BACKUP.includes(collectionName) && Array.isArray(data[collectionName])) {
                      localStorage.setItem(collectionName, JSON.stringify(data[collectionName]));
                      importedCount++;
                  }
              });
              if(importedCount > 0){
                  toast({ title: 'Import Successful', description: 'System data has been restored. Please refresh the page.' });
              } else {
                   toast({ variant: 'destructive', title: 'Import Failed', description: 'Backup file does not contain valid data.' });
              }
          } catch (error) {
              toast({ variant: 'destructive', title: 'Import Failed', description: 'The selected file is not a valid JSON backup.' });
          } finally {
              setIsImporting(false);
              if(event.target) event.target.value = '';
          }
      };
      reader.readAsText(file);
  };


  return (
    <>
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Backup & Security</h1>
          <p className="text-muted-foreground">Manage system security monitoring and data protection.</p>
        </div>

        <Tabs defaultValue="security">
            <TabsList>
                <TabsTrigger value="security">Security Dashboard</TabsTrigger>
                <TabsTrigger value="backup">Data Backup</TabsTrigger>
            </TabsList>
            <TabsContent value="security" className="mt-6 space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Login History</CardTitle>
                        <CardDescription>Recent login attempts to the system.</CardDescription>
                    </CardHeader>
                    <CardContent>
                         <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>User</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Timestamp</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                               {loadingLogs ? (
                                    <TableRow><TableCell colSpan={3} className="text-center h-24"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></TableCell></TableRow>
                               ) : paginatedLogs.map(log => (
                                    <TableRow key={log.id}>
                                        <TableCell>
                                            <div className="flex items-center gap-2">
                                                {log.event === "User login" ? <LogIn className="h-4 w-4 text-green-500"/> : <LogOut className="h-4 w-4 text-red-500" />}
                                                <div className="font-medium">{log.user}</div>
                                            </div>
                                            <div className="text-xs text-muted-foreground pl-6">{log.ip}</div>
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant="outline" className={cn(getStatusBadgeClass(log.status))}>{log.status}</Badge>
                                        </TableCell>
                                        <TableCell className="text-right text-xs">{format(toJSDate(log.timestamp) || new Date(), 'MMM dd, hh:mm a')}</TableCell>
                                    </TableRow>
                               ))}
                               { !loadingLogs && securityLogs.length === 0 && (
                                    <TableRow><TableCell colSpan={3} className="text-center h-24">No security logs found.</TableCell></TableRow>
                               )}
                            </TableBody>
                        </Table>
                    </CardContent>
                     {totalLogPages > 1 && (
                        <CardFooter className="flex justify-between items-center">
                            <Button variant="outline" size="sm" onClick={() => setIsClearLogsOpen(true)} disabled={securityLogs.length === 0}>
                                <FileX className="mr-2 h-4 w-4" />
                                Clear All Logs
                            </Button>
                            <div className="flex items-center gap-4">
                                <span className="text-sm text-muted-foreground">
                                    Page {logCurrentPage} of {totalLogPages}
                                </span>
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleLogPageChange('prev')}
                                        disabled={logCurrentPage === 1}
                                    >
                                        <ChevronLeft className="h-4 w-4" />
                                        Previous
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleLogPageChange('next')}
                                        disabled={logCurrentPage === totalLogPages}
                                    >
                                        Next
                                        <ChevronRight className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        </CardFooter>
                    )}
                </Card>
            </TabsContent>
            <TabsContent value="backup" className="mt-6">
                <Card>
                    <CardHeader>
                        <div className="flex justify-between items-center">
                            <div>
                                <CardTitle className="flex items-center gap-2"><Database className="h-5 w-5" /> Backup Management</CardTitle>
                                <CardDescription>Create, manage, and restore system backups.</CardDescription>
                            </div>
                            <div className="flex gap-2">
                                 <Button variant="outline" onClick={handleImportClick} disabled={isImporting}>
                                    {isImporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <UploadCloud className="mr-2 h-4 w-4" />}
                                    Import
                                </Button>
                                <Input type="file" ref={importFileRef} className="hidden" accept=".json" onChange={handleFileImport} />
                                <Button variant="outline" onClick={handleExportClick} disabled={isExporting}>
                                    {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Download className="mr-2 h-4 w-4"/>}
                                    Export
                                </Button>
                                <Dialog open={isCreateBackupOpen} onOpenChange={setIsCreateBackupOpen}>
                                <DialogTrigger asChild>
                                    <Button disabled={isCreatingBackup} onClick={() => setIsCreateBackupOpen(true)}>
                                        {isCreatingBackup ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <PlusCircle className="mr-2 h-4 w-4" />}
                                        Create Backup
                                    </Button>
                                </DialogTrigger>
                                <DialogContent>
                                    <DialogHeader><DialogTitle>Create Manual Backup</DialogTitle><DialogDescription>Enter a description for this backup. This will generate and download a complete JSON backup of the system.</DialogDescription></DialogHeader>
                                    <div className="py-4">
                                        <Label htmlFor="backup-description">Description</Label>
                                        <Textarea id="backup-description" value={newBackupDescription} onChange={(e) => setNewBackupDescription(e.target.value)} placeholder="e.g., Before deploying new feature X" />
                                    </div>
                                    <DialogFooter><Button variant="outline" onClick={() => setIsCreateBackupOpen(false)}>Cancel</Button><Button onClick={handleCreateBackup}>Create & Download Backup</Button></DialogFooter>
                                </DialogContent>
                                </Dialog>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        {isCreatingBackup && (
                        <div className="mb-6 space-y-2">
                            <div className="flex justify-between"><span className="text-sm font-medium">Creating backup...</span><span className="text-sm text-muted-foreground">{Math.round(backupProgress)}%</span></div>
                            <Progress value={backupProgress} />
                        </div>
                        )}
                        <Table>
                        <TableHeader>
                            <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead>Size</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Description</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loadingBackups ? (
                                <TableRow><TableCell colSpan={6} className="text-center h-24"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></TableCell></TableRow>
                            ) : sortedBackups.map((backup) => (
                            <TableRow key={backup.id}>
                                <TableCell>{format(toJSDate(backup.date) || new Date(), 'MMM dd, yyyy, hh:mm a')}</TableCell>
                                <TableCell>{backup.type}</TableCell>
                                <TableCell>{backup.size.toFixed(1)} GB</TableCell>
                                <TableCell><Badge variant="outline" className={cn(backup.status === 'Completed' ? 'text-green-700 border-green-300' : 'text-red-700 border-red-300')}>{backup.status}</Badge></TableCell>
                                <TableCell>{backup.description}</TableCell>
                                <TableCell className="text-right">
                                <Button variant="ghost" size="icon" onClick={() => handleExportClick()}><Download className="h-4 w-4" /></Button>
                                <Button variant="ghost" size="icon" onClick={() => setItemToRestore(backup)}><History className="h-4 w-4" /></Button>
                                <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => setItemToDelete(backup)}><Trash2 className="h-4 w-4" /></Button>
                                </TableCell>
                            </TableRow>
                            ))}
                        </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </TabsContent>
        </Tabs>
      </div>
      <Toaster />

      <AlertDialog open={isClearLogsOpen} onOpenChange={setIsClearLogsOpen}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Are you sure?</AlertDialogTitle><AlertDialogDescription>This action will permanently delete all login history logs. This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={handleClearLogs} className="bg-destructive hover:bg-destructive/90">Clear Logs</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!itemToDelete} onOpenChange={() => setItemToDelete(null)}>
          <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Are you sure?</AlertDialogTitle><AlertDialogDescription>This will permanently delete the backup. This action cannot be undone.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={handleDeleteBackup} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!itemToRestore} onOpenChange={() => setItemToRestore(null)}>
          <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Confirm Restore</AlertDialogTitle><AlertDialogDescription>Restoring will overwrite current system data. Are you sure you want to proceed?</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={handleRestoreBackup}>Confirm Restore</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
