'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { 
  Printer, 
  Download, 
  Search, 
  Lock, 
  Unlock, 
  CheckCircle2, 
  AlertTriangle, 
  MessageSquare, 
  FileText, 
  Calendar as CalendarIcon, 
  Eye, 
  ChevronRight, 
  X, 
  Check, 
  RotateCcw,
  Building,
  TrendingUp,
  Activity,
  History,
  MoreHorizontal,
  ExternalLink,
  Copy
} from 'lucide-react';
import type { Account } from '@/lib/chartOfAccountsData';
import type { JournalEntry, JournalSplit } from '@/lib/journalData';
import { useCollection, addDocument, updateDocument, deleteDocument, writeBatchOperation } from '@/lib/firestore';
import { useAuthSession } from '@/hooks/useAuthSession';
import { format, startOfMonth, endOfMonth, isWithinInterval, parseISO, subYears, addYears } from 'date-fns';
import { cn } from '@/lib/utils';
import { isTransactionInDateRange, isTransactionBeforeDate, getActiveFiscalYear } from '@/lib/time-utils';
// exceljs pulls in ~1 MB of workbook code; import it only when the user
// actually asks for an export.
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { useToast } from '@/hooks/use-toast';

interface TrialBalanceRow {
  id: string;
  code: string;
  name: string;
  type: Account['type'];
  normalBalance: 'Debit' | 'Credit';
  
  // Previous Period (before startDate)
  prevDebit: number;
  prevCredit: number;
  prevNet: number;
  
  // Current Period (between startDate and endDate)
  currDebit: number;
  currCredit: number;
  currNet: number;

  // Fiscal Year (entire April - March)
  fyDebit: number;
  fyCredit: number;
  fyNet: number;

  netMovement: number; // Current Period Net
  variance: number; // Current Net minus Previous Net
  isAbnormal: boolean;
  status: 'Normal' | 'Abnormal';
  comment?: string;
  verified: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
}

interface PeriodLock {
  id: string;
  periodName: string;
  startDate: string;
  endDate: string;
  isLocked: boolean;
  isFinalized: boolean;
  lockedBy?: string;
  lockedAt?: string;
  finalizedBy?: string;
  finalizedAt?: string;
}

interface AuditLog {
  id?: string;
  timestamp: string;
  user: string;
  action: string;
  periodName: string;
  details: string;
}

export default function TrialBalancePage() {
  const { user } = useAuthSession();
  const searchParams = useSearchParams();

  // Firestore collections
  const { data: accounts = [], loading: loadingAccounts } = useCollection<Account>('accounts');
  const { data: journalEntries = [], loading: loadingEntries } = useCollection<JournalEntry>('journalEntries');
  const { data: periodLocks = [], loading: loadingLocks } = useCollection<PeriodLock>('periodLocks');
  const { data: auditLogs = [], loading: loadingLogs } = useCollection<AuditLog>('trialBalanceAuditLogs');
  const { data: dbComments = [], loading: loadingComments } = useCollection<{ id: string; accountId: string; text: string; author: string; createdAt: string }>('trialBalanceComments');
  const { data: dbVerifications = [], loading: loadingVerifications } = useCollection<{ id: string; accountId: string; verified: boolean; verifiedBy: string; verifiedAt: string }>('trialBalanceVerifications');

  // Filters State
  const activeFY = useMemo(() => getActiveFiscalYear(), []);
  const [selectedCompany, setSelectedCompany] = useState<string>('Yamashita Corp');
  const [fiscalYear, setFiscalYear] = useState<string>(activeFY.value); 
  const [startDateStr, setStartDateStr] = useState<string>(activeFY.start);
  const [endDateStr, setEndDateStr] = useState<string>(activeFY.end);
  const [zeroBalanceFilter, setZeroBalanceFilter] = useState<boolean>(true); // Hide zero balance if true
  const [postStatusFilter, setPostStatusFilter] = useState<'all' | 'posted' | 'draft'>('all');
  const [accountTypeFilter, setAccountTypeFilter] = useState<string>('all');
  const [abnormalOnlyFilter, setAbnormalOnlyFilter] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');

  const { toast } = useToast();
  const [isClearLogsDialogOpen, setIsClearLogsDialogOpen] = useState(false);
  const [isClearingLogs, setIsClearingLogs] = useState(false);
  
  const isUserAdmin = useMemo(() => {
    return user?.role === 'Super Admin' || user?.role === 'Admin';
  }, [user]);

  // Lock status & interaction state
  const [isLockingModalOpen, setIsLockingModalOpen] = useState(false);
  const [lockAction, setLockAction] = useState<'lock' | 'unlock' | 'finalize'>('lock');
  const [lockReason, setLockReason] = useState('');
  
  // Drilldown Drawer State
  const [selectedAccountForDrilldown, setSelectedAccountForDrilldown] = useState<TrialBalanceRow | null>(null);
  const [isDrilldownOpen, setIsDrilldownOpen] = useState(false);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);

  // Comment Sidebar/Modal state
  const [selectedAccountForComment, setSelectedAccountForComment] = useState<TrialBalanceRow | null>(null);
  const [isCommentOpen, setIsCommentOpen] = useState(false);
  const [newCommentText, setNewCommentText] = useState('');

  // Fiscal period presets dynamically generated around current active year (April - March)
  const fiscalPeriods = useMemo(() => {
    const active = getActiveFiscalYear();
    const [startYearStr] = active.value.split('-');
    const startYear = parseInt(startYearStr, 10);
    return [
      { label: `FY ${startYear - 1}-${startYear} (Apr-Mar)`, value: `${startYear - 1}-${startYear}`, start: `${startYear - 1}-04-01`, end: `${startYear}-03-31` },
      { label: `FY ${startYear}-${startYear + 1} (Apr-Mar)`, value: `${startYear}-${startYear + 1}`, start: `${startYear}-04-01`, end: `${startYear + 1}-03-31` },
      { label: `FY ${startYear + 1}-${startYear + 2} (Apr-Mar)`, value: `${startYear + 1}-${startYear + 2}`, start: `${startYear + 1}-04-01`, end: `${startYear + 2}-03-31` },
    ];
  }, []);

  // Update dates when fiscal year changes
  useEffect(() => {
    const period = fiscalPeriods.find(p => p.value === fiscalYear);
    if (period) {
      setStartDateStr(period.start);
      setEndDateStr(period.end);
    }
  }, [fiscalYear, fiscalPeriods]);

  // Is current period locked or finalized?
  const currentPeriodStatus = useMemo(() => {
    const activeLock = periodLocks.find(
      lock => lock.periodName === fiscalYear && lock.isLocked
    );
    const activeFinalized = periodLocks.find(
      lock => lock.periodName === fiscalYear && lock.isFinalized
    );
    return {
      locked: !!activeLock,
      finalized: !!activeFinalized,
      details: activeLock || activeFinalized || null
    };
  }, [periodLocks, fiscalYear]);

  // Calculate Trial Balance Data Rows
  const trialBalanceRows = useMemo(() => {
    if (!accounts.length) return [];

    const start = new Date(startDateStr);
    const end = new Date(endDateStr);

    // Calculate dates for previous fiscal year / previous period
    const prevStart = subYears(start, 1);
    const prevEnd = subYears(end, 1);

    // Fiscal year boundary dates (April 1st to March 31st)
    const fyStart = new Date(`${fiscalYear.split('-')[0]}-04-01`);
    const fyEnd = new Date(`${parseInt(fiscalYear.split('-')[0]) + 1}-03-31`);

    return accounts.map(acc => {
      const isDebitNormal = ['Asset', 'General & Admin Expenses', 'Cost of Sales'].includes(acc.type);
      const normalBalance: 'Debit' | 'Credit' = isDebitNormal ? 'Debit' : 'Credit';

      let prevDebit = 0;
      let prevCredit = 0;
      let currDebit = 0;
      let currCredit = 0;
      let fyDebit = 0;
      let fyCredit = 0;

      // Iterate through journal entries and splits
      journalEntries.forEach(entry => {
        // Skip entry if status doesn't match filter
        // Assuming draft/posted is designated by an optional "status" property on entry (default to posted)
        const entryStatus = (entry as any).status || 'posted';
        if (postStatusFilter !== 'all' && entryStatus !== postStatusFilter) return;

        entry.splits.forEach(split => {
          if (split.accountId !== acc.id) return;

          const deb = split.debit || 0;
          const cred = split.credit || 0;

          // 1. Previous Period splits (before current startDate)
          if (isTransactionBeforeDate(entry.date, start)) {
            prevDebit += deb;
            prevCredit += cred;
          }

          // 2. Current Period splits
          if (isTransactionInDateRange(entry.date, start, end)) {
            currDebit += deb;
            currCredit += cred;
          }

          // 3. Fiscal Year splits
          if (isTransactionInDateRange(entry.date, fyStart, fyEnd)) {
            fyDebit += deb;
            fyCredit += cred;
          }
        });
      });

      // Calculate Net Balances according to Normal Balance type
      const calculateNet = (deb: number, cred: number) => {
        return isDebitNormal ? (deb - cred) : (cred - deb);
      };

      const prevNet = calculateNet(prevDebit, prevCredit);
      const currNet = calculateNet(currDebit, currCredit);
      const fyNet = calculateNet(fyDebit, fyCredit);

      const netMovement = currNet;
      const variance = currNet - prevNet;

      // Abnormal check: An asset account should not have a net negative balance (or credit balance)
      // Similarly for liability having net debit, etc.
      // We flag if the total accumulated balance (Previous + Current) is negative relative to its normal state.
      const totalAccumulatedBalance = prevNet + currNet;
      const isAbnormal = totalAccumulatedBalance < 0;

      // Get comment & verification state
      const commentObj = dbComments.find(c => c.accountId === acc.id);
      const verificationObj = dbVerifications.find(v => v.accountId === acc.id);

      return {
        id: acc.id,
        code: acc.code || '',
        name: acc.name || '',
        type: acc.type,
        normalBalance,
        prevDebit,
        prevCredit,
        prevNet,
        currDebit,
        currCredit,
        currNet,
        fyDebit,
        fyCredit,
        fyNet,
        netMovement,
        variance,
        isAbnormal,
        status: (isAbnormal ? 'Abnormal' : 'Normal') as 'Normal' | 'Abnormal',
        comment: commentObj?.text || '',
        verified: verificationObj?.verified || false,
        verifiedBy: verificationObj?.verifiedBy,
        verifiedAt: verificationObj?.verifiedAt,
      };
    });
  }, [accounts, journalEntries, startDateStr, endDateStr, fiscalYear, postStatusFilter, dbComments, dbVerifications]);

  const accountTypes = useMemo(() => {
    const types = Array.from(new Set(accounts.map(a => a.type).filter(Boolean)));
    return types.sort((a, b) => a.localeCompare(b));
  }, [accounts]);

  // Filtered Rows for display
  const filteredRows = useMemo(() => {
    return trialBalanceRows.filter(row => {
      // 1. Search filter
      const matchesSearch = 
        row.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        row.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        row.type.toLowerCase().includes(searchTerm.toLowerCase());
      
      if (!matchesSearch) return false;

      // 2. Account type filter
      if (accountTypeFilter !== 'all' && row.type !== accountTypeFilter) {
        return false;
      }

      // 3. Abnormal balance quick filter
      if (abnormalOnlyFilter && !row.isAbnormal) {
        return false;
      }

      // 4. Zero balance filter: If true, hide rows where both debit and credit are zero in current period
      if (zeroBalanceFilter && row.currDebit === 0 && row.currCredit === 0 && row.prevNet === 0) {
        return false;
      }

      return true;
    }).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [trialBalanceRows, searchTerm, accountTypeFilter, abnormalOnlyFilter, zeroBalanceFilter]);

  const hasActiveFilters = useMemo(() => {
    return (
      searchTerm.trim() !== '' ||
      accountTypeFilter !== 'all' ||
      abnormalOnlyFilter ||
      postStatusFilter !== 'all' ||
      !zeroBalanceFilter
    );
  }, [searchTerm, accountTypeFilter, abnormalOnlyFilter, postStatusFilter, zeroBalanceFilter]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setAccountTypeFilter('all');
    setAbnormalOnlyFilter(false);
    setPostStatusFilter('all');
    setZeroBalanceFilter(true);
  };

  // Totals calculations
  const totals = useMemo(() => {
    let prevDebit = 0;
    let prevCredit = 0;
    let currDebit = 0;
    let currCredit = 0;
    let fyDebit = 0;
    let fyCredit = 0;

    filteredRows.forEach(row => {
      prevDebit += row.prevDebit;
      prevCredit += row.prevCredit;
      currDebit += row.currDebit;
      currCredit += row.currCredit;
      fyDebit += row.fyDebit;
      fyCredit += row.fyCredit;
    });

    // Net Profit Estimate = Revenues - Cost of Sales - Expenses
    // Revenue is Credit-normal. Expenses and Cost of Sales are Debit-normal.
    let totalRevenue = 0;
    let totalCostOfSales = 0;
    let totalExpenses = 0;

    trialBalanceRows.forEach(row => {
      // Use cumulative total (prevNet + currNet)
      const balance = row.prevNet + row.currNet;
      if (row.type === 'Revenue') {
        totalRevenue += balance;
      } else if (row.type === 'Cost of Sales') {
        totalCostOfSales += balance;
      } else if (row.type === 'General & Admin Expenses') {
        totalExpenses += balance;
      }
    });

    const netProfitEstimate = totalRevenue - totalCostOfSales - totalExpenses;
    const abnormalCount = trialBalanceRows.filter(r => r.isAbnormal).length;
    
    // Balanced check: total current debits should equal total current credits
    // Use epsilon for floating point comparison
    const isBalanced = Math.abs(currDebit - currCredit) < 0.01;

    return {
      prevDebit,
      prevCredit,
      currDebit,
      currCredit,
      fyDebit,
      fyCredit,
      netProfitEstimate,
      abnormalCount,
      isBalanced,
      difference: Math.abs(currDebit - currCredit)
    };
  }, [filteredRows, trialBalanceRows]);

  // Get Journal Entries for selected drilldown account
  const drilldownEntries = useMemo(() => {
    if (!selectedAccountForDrilldown) return [];

    const start = new Date(startDateStr);
    const end = new Date(endDateStr);

    const entries: {
      id: string;
      date: string;
      journalNumber: string;
      description: string;
      reference?: string;
      debit: number;
      credit: number;
      runningBalance: number;
    }[] = [];

    let runningBal = selectedAccountForDrilldown.prevNet;

    // Filter and sort entries chronologically
    const matchedEntries = journalEntries
      .filter(entry => {
        return isTransactionInDateRange(entry.date, start, end) &&
          entry.splits.some(s => s.accountId === selectedAccountForDrilldown.id);
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    matchedEntries.forEach(entry => {
      entry.splits.forEach(split => {
        if (split.accountId !== selectedAccountForDrilldown.id) return;
        
        const isDebitNormal = ['Asset', 'General & Admin Expenses', 'Cost of Sales'].includes(selectedAccountForDrilldown.type);
        const change = isDebitNormal ? (split.debit - split.credit) : (split.credit - split.debit);
        runningBal += change;

        entries.push({
          id: entry.id,
          date: entry.date,
          journalNumber: entry.journalNumber,
          description: entry.description || split.description || 'Journal transaction',
          reference: entry.reference,
          debit: split.debit,
          credit: split.credit,
          runningBalance: runningBal
        });
      });
    });

    return entries;
  }, [selectedAccountForDrilldown, journalEntries, startDateStr, endDateStr]);

  // Period Lock Actions
  const handlePeriodAction = async () => {
    if (!user) return;
    
    try {
      const activeLock = periodLocks.find(lock => lock.periodName === fiscalYear);
      const lockData: Partial<PeriodLock> = {
        periodName: fiscalYear,
        startDate: startDateStr,
        endDate: endDateStr,
      };

      if (lockAction === 'lock') {
        lockData.isLocked = true;
        lockData.lockedBy = user.email || 'System';
        lockData.lockedAt = new Date().toISOString();
      } else if (lockAction === 'unlock') {
        lockData.isLocked = false;
        lockData.isFinalized = false;
        lockData.lockedBy = '';
        lockData.lockedAt = '';
      } else if (lockAction === 'finalize') {
        lockData.isFinalized = true;
        lockData.finalizedBy = user.email || 'System';
        lockData.finalizedAt = new Date().toISOString();
      }

      if (activeLock) {
        await updateDocument('periodLocks', activeLock.id, lockData);
      } else {
        await addDocument('periodLocks', { ...lockData, isLocked: lockAction === 'lock', isFinalized: lockAction === 'finalize' } as PeriodLock);
      }

      // Add to audit logs
      const logEntry: AuditLog = {
        timestamp: new Date().toISOString(),
        user: user.email || 'System User',
        action: lockAction.toUpperCase(),
        periodName: fiscalYear,
        details: lockReason || `Period lock action: ${lockAction}`
      };
      await addDocument('trialBalanceAuditLogs', logEntry);

      setIsLockingModalOpen(false);
      setLockReason('');
    } catch (error) {
      console.error("Error setting period status:", error);
    }
  };

  // Clear Audit Log History
  const handleClearAuditLogs = async () => {
    if (!user || !isUserAdmin) return;
    
    setIsClearingLogs(true);
    try {
      const logsToDelete = auditLogs.filter(log => log.periodName === fiscalYear);
      
      await writeBatchOperation(async (batch) => {
        // 1. Delete all existing logs for this period
        for (const log of logsToDelete) {
          if (log.id) {
            await deleteDocument('trialBalanceAuditLogs', log.id, batch);
          }
        }
        
        // 2. Add a new log entry to indicate that logs were cleared
        const clearLogEntry: AuditLog = {
          timestamp: new Date().toISOString(),
          user: user.displayName || user.email || 'System User',
          action: 'CLEAR_HISTORY',
          periodName: fiscalYear,
          details: `Audit log history cleared by admin: ${user.displayName || user.email}`
        };
        await addDocument('trialBalanceAuditLogs', clearLogEntry, batch);
      });

      toast({
        title: "Logs Cleared",
        description: `Audit log history for period ${fiscalYear} has been cleared.`,
      });
      setIsClearLogsDialogOpen(false);
    } catch (error) {
      console.error("Error clearing logs:", error);
      toast({
        title: "Error",
        description: "Failed to clear log history. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsClearingLogs(false);
    }
  };

  // Inline Comment Save
  const handleSaveComment = async () => {
    if (!selectedAccountForComment || !user) return;

    try {
      const existingComment = dbComments.find(c => c.accountId === selectedAccountForComment.id);
      const commentData = {
        accountId: selectedAccountForComment.id,
        text: newCommentText,
        author: user.email || 'System',
        createdAt: new Date().toISOString()
      };

      if (existingComment) {
        await updateDocument('trialBalanceComments', existingComment.id, commentData);
      } else {
        await addDocument('trialBalanceComments', commentData);
      }

      setIsCommentOpen(false);
      setNewCommentText('');
      setSelectedAccountForComment(null);
    } catch (err) {
      console.error("Error saving comment:", err);
    }
  };

  // Inline Verification Toggle
  const handleToggleVerification = async (row: TrialBalanceRow) => {
    if (!user) return;

    try {
      const existingVerification = dbVerifications.find(v => v.accountId === row.id);
      const verificationData = {
        accountId: row.id,
        verified: !row.verified,
        verifiedBy: user.email || 'System',
        verifiedAt: new Date().toISOString()
      };

      if (existingVerification) {
        await updateDocument('trialBalanceVerifications', existingVerification.id, verificationData);
      } else {
        await addDocument('trialBalanceVerifications', verificationData);
      }
    } catch (err) {
      console.error("Error toggling verification:", err);
    }
  };

  const formatAmount = (value: number) =>
    value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const handleCopyAccountSummary = async (row: TrialBalanceRow) => {
    const summary = `${row.code} — ${row.name} (${row.type}) | Dr: ${formatAmount(row.currDebit)} | Cr: ${formatAmount(row.currCredit)} | Net: ${formatAmount(row.currNet)} | Status: ${row.status}`;
    try {
      await navigator.clipboard.writeText(summary);
      toast({
        title: "Account Summary Copied",
        description: `${row.code} — ${row.name} copied to clipboard.`,
      });
    } catch {
      toast({
        title: "Copy Failed",
        description: "Unable to access clipboard.",
        variant: "destructive",
      });
    }
  };

  // Export to ExcelJS Workbook
  const handleExportToExcel = async () => {
    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Trial Balance');

    // Excel Page setup for clean layout
    worksheet.pageSetup.orientation = 'landscape';
    worksheet.pageSetup.fitToPage = true;
    worksheet.pageSetup.fitToWidth = 1;
    worksheet.pageSetup.fitToHeight = 0;

    // Headings
    worksheet.mergeCells('A1:L1');
    const titleCell = worksheet.getCell('A1');
    titleCell.value = selectedCompany;
    titleCell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF0F172A' } };
    titleCell.alignment = { horizontal: 'center' };

    worksheet.mergeCells('A2:L2');
    const subTitleCell = worksheet.getCell('A2');
    subTitleCell.value = `Trial Balance — FY ${fiscalYear} Period (April - March)`;
    subTitleCell.font = { name: 'Arial', size: 12, italic: true, color: { argb: 'FF475569' } };
    subTitleCell.alignment = { horizontal: 'center' };

    worksheet.mergeCells('A3:L3');
    const dateRangeCell = worksheet.getCell('A3');
    dateRangeCell.value = `Period From: ${startDateStr} To: ${endDateStr}`;
    dateRangeCell.font = { name: 'Arial', size: 10, color: { argb: 'FF475569' } };
    dateRangeCell.alignment = { horizontal: 'center' };

    // Column Headers
    const headers = [
      'Account Code', 'Account Name', 'Account Type', 'Normal Balance', 
      'Prev Period Dr', 'Prev Period Cr', 'Current Period Dr', 'Current Period Cr', 
      'FY Dr Total', 'FY Cr Total', 'Net Movement', 'Variance'
    ];
    worksheet.addRow([]); // Blank row
    const headerRow = worksheet.addRow(headers);
    headerRow.height = 26;

    // Format headers
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0F172A' } // Dark charcoal color
      };
      cell.font = {
        name: 'Arial',
        size: 10,
        bold: true,
        color: { argb: 'FFFFFFFF' }
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });

    // Populate data
    filteredRows.forEach((row) => {
      const dataRow = worksheet.addRow([
        row.code,
        row.name,
        row.type,
        row.normalBalance,
        row.prevDebit,
        row.prevCredit,
        row.currDebit,
        row.currCredit,
        row.fyDebit,
        row.fyCredit,
        row.netMovement,
        row.variance
      ]);
      dataRow.height = 20;

      // Alignment and borders
      dataRow.getCell(1).alignment = { horizontal: 'left' };
      dataRow.getCell(2).alignment = { horizontal: 'left' };
      dataRow.getCell(3).alignment = { horizontal: 'left' };
      dataRow.getCell(4).alignment = { horizontal: 'center' };

      // Number formatting for columns 5 to 12
      for (let i = 5; i <= 12; i++) {
        const cell = dataRow.getCell(i);
        cell.numFmt = '#,##0.00;(#,##0.00);"-"';
        cell.alignment = { horizontal: 'right' };
      }
    });

    // Totals Row
    worksheet.addRow([]); // Space
    const totalsRow = worksheet.addRow([
      'Total / Summary', '', '', '', 
      totals.prevDebit, totals.prevCredit, totals.currDebit, totals.currCredit, 
      totals.fyDebit, totals.fyCredit, '', ''
    ]);
    totalsRow.height = 24;
    totalsRow.font = { name: 'Arial', size: 10, bold: true };

    // Format totals row
    for (let i = 5; i <= 10; i++) {
      const cell = totalsRow.getCell(i);
      cell.numFmt = '#,##0.00;(#,##0.00);"-"';
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF0F172A' } },
        bottom: { style: 'double', color: { argb: 'FF0F172A' } } // double underline for accounting standards
      };
    }

    // Set Column Widths
    worksheet.getColumn(1).width = 15;
    worksheet.getColumn(2).width = 28;
    worksheet.getColumn(3).width = 20;
    worksheet.getColumn(4).width = 15;
    for (let i = 5; i <= 12; i++) {
      worksheet.getColumn(i).width = 16;
    }

    // Write file to client browser download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `Trial_Balance_${selectedCompany.replace(/\s+/g, '_')}_${fiscalYear}.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <TooltipProvider>
      <div className="p-3 max-w-7xl mx-auto space-y-4 bg-background text-foreground print:bg-white print:text-black print:p-0">
      
      {/* Dynamic media print stylesheet to format paper printing */}
      <style jsx global>{`
        @media print {
          body, html {
            background-color: white !important;
            color: black !important;
            font-size: 9pt !important;
          }
          /* Hide EVERYTHING in the document body */
          body * {
            visibility: hidden;
          }
          /* Show only the print-ready preview block and its children */
          #printable-statement, #printable-statement * {
            visibility: visible;
          }
          /* Absolute position statement sheet to print at top left cleanly */
          #printable-statement {
            position: absolute;
            left: 0;
            top: 0;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border: none !important;
            background-color: white !important;
          }
          /* Page break behaviors */
          table {
            page-break-inside: auto;
          }
          tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
          thead {
            display: table-header-group;
          }
          tfoot {
            display: table-footer-group;
          }
        }
        /* Custom layout density overrides */
        .trial-balance-table th {
          padding: 6px 8px !important;
          height: 32px !important;
          font-size: 10px !important;
        }
        .trial-balance-table td {
          padding: 6px 8px !important;
          font-size: 10px !important;
        }
        .trial-balance-card-header {
          padding: 10px 14px !important;
        }
        .trial-balance-card-content {
          padding: 10px 14px !important;
          padding-top: 0 !important;
        }
      `}</style>

      {/* Main Header / Lock Action Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-border pb-2 print:w-full">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight select-none">Trial Balance</h1>
          <p className="text-muted-foreground text-[11px] mt-0.5">
            General Ledger summary of accounts for verification & adjustments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          {currentPeriodStatus.finalized ? (
            <div className="flex items-center gap-1 px-2 py-1 rounded-sm border border-emerald-500 bg-emerald-500/10 text-emerald-500 text-[11px]">
              <CheckCircle2 className="h-3.5 w-3.5" /> Period Finalized
            </div>
          ) : currentPeriodStatus.locked ? (
            <div className="flex items-center gap-1 px-2 py-1 rounded-sm border border-rose-500 bg-rose-500/10 text-rose-500 text-[11px]">
              <Lock className="h-3.5 w-3.5" /> Period Locked
            </div>
          ) : (
            <div className="flex items-center gap-1 px-2 py-1 rounded-sm border border-amber-500 bg-amber-500/10 text-amber-500 text-[11px] animate-pulse">
              <Activity className="h-3.5 w-3.5" /> Active (Open)
            </div>
          )}

          <div className="flex items-center border border-border bg-card rounded-sm px-1 py-0.5">
            {!currentPeriodStatus.locked && !currentPeriodStatus.finalized && (
              <>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      className="h-7 text-[11px] text-rose-400 hover:text-rose-500 px-2"
                      onClick={() => {
                        setLockAction('lock');
                        setIsLockingModalOpen(true);
                      }}
                    >
                      <Lock className="h-3 w-3 mr-1" /> Lock Period
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Lock this accounting period to prevent manual journal postings and edits.</p>
                  </TooltipContent>
                </Tooltip>
                <div className="h-3.5 w-[1px] bg-border mx-0.5" />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      className="h-7 text-[11px] text-emerald-400 hover:text-emerald-500 px-2"
                      onClick={() => {
                        setLockAction('finalize');
                        setIsLockingModalOpen(true);
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Finalize
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Finalize the statement and freeze accounts for official year-end audits.</p>
                  </TooltipContent>
                </Tooltip>
              </>
            )}

            {(currentPeriodStatus.locked || currentPeriodStatus.finalized) && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    className="h-7 text-[11px] text-amber-400 hover:text-amber-500 px-2"
                    onClick={() => {
                      setLockAction('unlock');
                      setIsLockingModalOpen(true);
                    }}
                  >
                    <Unlock className="h-3 w-3 mr-1" /> Re-open Period
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Unlock this period to allow adjustments (requires administrative justification).</p>
                </TooltipContent>
              </Tooltip>
            )}
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 border-border text-[11px] px-2.5" onClick={() => setIsPrintPreviewOpen(true)}>
                <Printer className="h-3.5 w-3.5 mr-1" /> Print Statement
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>View print-ready statement layout and generate A4 PDF files.</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="default" size="sm" className="h-8 bg-foreground text-background text-[11px] px-2.5" onClick={handleExportToExcel}>
                <Download className="h-3.5 w-3.5 mr-1" /> Excel Export
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Export a multi-tab workbook with formulas, variance sheets, and audit logs.</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Filter panel bar */}
      <Card className="border-border/70 shadow-sm print:hidden">
        <CardContent className="p-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-12 items-end gap-2.5">
            {/* Company Select */}
            <div className="flex flex-col gap-1 lg:col-span-2">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Company</Label>
              <Select value={selectedCompany} onValueChange={setSelectedCompany}>
                <SelectTrigger className="h-8 text-[11px] w-full">
                  <SelectValue placeholder="Select Company" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Yamashita Corp">Yamashita Corp</SelectItem>
                  <SelectItem value="Yamashita Trading">Yamashita Trading</SelectItem>
                  <SelectItem value="Yamashita Industry">Yamashita Industry</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Fiscal Year */}
            <div className="flex flex-col gap-1 lg:col-span-2">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Fiscal Year</Label>
              <Select value={fiscalYear} onValueChange={setFiscalYear}>
                <SelectTrigger className="h-8 text-[11px] w-full">
                  <SelectValue placeholder="Select Fiscal Year" />
                </SelectTrigger>
                <SelectContent>
                  {fiscalPeriods.map((period) => (
                    <SelectItem key={period.value} value={period.value}>
                      {period.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Date From */}
            <div className="flex flex-col gap-1 lg:col-span-2">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">From</Label>
              <Input
                type="date"
                className="h-8 text-[11px] w-full"
                value={startDateStr}
                onChange={(e) => setStartDateStr(e.target.value)}
              />
            </div>

            {/* Date To */}
            <div className="flex flex-col gap-1 lg:col-span-2">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">To</Label>
              <Input
                type="date"
                className="h-8 text-[11px] w-full"
                value={endDateStr}
                onChange={(e) => setEndDateStr(e.target.value)}
              />
            </div>

            {/* Account Type Filter */}
            <div className="flex flex-col gap-1 lg:col-span-2">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Account Type</Label>
              <Select value={accountTypeFilter} onValueChange={setAccountTypeFilter}>
                <SelectTrigger className="h-8 text-[11px] w-full">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Account Types</SelectItem>
                  {accountTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Journals Status Filter */}
            <div className="flex flex-col gap-1 lg:col-span-2">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Journals</Label>
              <Select value={postStatusFilter} onValueChange={(v: any) => setPostStatusFilter(v)}>
                <SelectTrigger className="h-8 text-[11px] w-full">
                  <SelectValue placeholder="Select Journals" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Journals</SelectItem>
                  <SelectItem value="posted">Posted Only</SelectItem>
                  <SelectItem value="draft">Draft Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="border-t border-border/60 pt-2.5 mt-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            {/* Search Input */}
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                type="text"
                placeholder="Search Account Code, Name, or Type..."
                className="h-8 pl-8 pr-7 text-[11px] w-full"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Aligned Toggles */}
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="zero-balance-toggle"
                className="h-8 px-2.5 rounded-md border border-border/70 bg-muted/20 hover:bg-muted/40 flex items-center gap-2 text-[11px] font-medium cursor-pointer select-none transition-colors"
              >
                <Checkbox
                  id="zero-balance-toggle"
                  checked={zeroBalanceFilter}
                  onCheckedChange={(checked) => setZeroBalanceFilter(!!checked)}
                />
                <span>Hide Zero Balances</span>
              </label>

              <Button
                type="button"
                variant={abnormalOnlyFilter ? 'default' : 'outline'}
                size="sm"
                onClick={() => setAbnormalOnlyFilter((prev) => !prev)}
                className={cn(
                  "h-8 px-2.5 text-[11px] gap-1.5",
                  abnormalOnlyFilter
                    ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                    : "border-border/70 text-muted-foreground hover:text-foreground"
                )}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Abnormal Only</span>
                <span
                  className={cn(
                    "px-1.5 py-0 rounded-full text-[10px] font-semibold tabular-nums",
                    abnormalOnlyFilter ? "bg-white/20 text-white" : "bg-rose-500/10 text-rose-600"
                  )}
                >
                  {totals.abnormalCount}
                </span>
              </Button>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  className="h-8 px-2.5 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 print:w-full">
        {/* Balanced indicator */}
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between trial-balance-card-header">
            <CardTitle className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Statement Status</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="trial-balance-card-content">
            <div className={cn(
              "text-2xl font-bold tracking-tight",
              totals.isBalanced ? "text-emerald-500" : "text-rose-500"
            )}>
              {totals.isBalanced ? 'BALANCED' : 'UNBALANCED'}
            </div>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {totals.isBalanced 
                ? 'Total Debits match Credits exactly.' 
                : `Debit/Credit difference is ${totals.difference.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              }
            </p>
          </CardContent>
        </Card>

        {/* Debits vs Credits */}
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between trial-balance-card-header">
            <CardTitle className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Period Totals</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="trial-balance-card-content">
            <div className="text-xl font-bold font-mono tabular-nums tracking-tight">
              Dr: {totals.currDebit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-sm font-semibold font-mono tabular-nums tracking-tight text-muted-foreground mt-0.5">
              Cr: {totals.currCredit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </CardContent>
        </Card>

        {/* Abnormal Count */}
        <Card
          role="button"
          tabIndex={0}
          onClick={() => setAbnormalOnlyFilter((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setAbnormalOnlyFilter((prev) => !prev);
            }
          }}
          className={cn(
            "border-border/70 shadow-sm cursor-pointer transition-all hover:border-rose-500/40",
            abnormalOnlyFilter && "ring-2 ring-rose-500/40 border-rose-500/60 bg-rose-500/[0.02]"
          )}
        >
          <CardHeader className="flex flex-row items-center justify-between trial-balance-card-header">
            <CardTitle className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Abnormal Accounts {abnormalOnlyFilter ? '(Filtered)' : ''}
            </CardTitle>
            <AlertTriangle className={cn("h-4 w-4", totals.abnormalCount > 0 ? "text-rose-500" : "text-muted-foreground")} />
          </CardHeader>
          <CardContent className="trial-balance-card-content">
            <div className={cn(
              "text-2xl font-bold tabular-nums tracking-tight",
              totals.abnormalCount > 0 ? "text-rose-500" : "text-emerald-500"
            )}>
              {totals.abnormalCount}
            </div>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {abnormalOnlyFilter ? 'Click to show all accounts.' : 'Click to isolate opposite normal balances.'}
            </p>
          </CardContent>
        </Card>

        {/* Net Profit Estimate */}
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between trial-balance-card-header">
            <CardTitle className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Estimated Net Profit</CardTitle>
            <Building className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="trial-balance-card-content">
            <div className={cn(
              "text-2xl font-bold font-mono tabular-nums tracking-tight",
              totals.netProfitEstimate >= 0 ? "text-emerald-500" : "text-rose-500"
            )}>
              {totals.netProfitEstimate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              Total Revenue - Cost of Sales - Expenses
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Trial Balance Table */}
      <Card className="border-border/70 shadow-sm overflow-hidden rounded-xl print:border-none print:w-full">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/25 px-3.5 py-2 print:hidden">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tracking-tight text-foreground">Trial Balance Schedule</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground tabular-nums">
            <span>
              Showing <strong className="text-foreground">{filteredRows.length}</strong> of {trialBalanceRows.length} accounts
            </span>
          </div>
        </div>

        <div className="[&_[data-table-wrapper]]:max-h-[600px] [&_[data-table-wrapper]]:overflow-auto [&_[data-table-wrapper]]:pb-0">
          <Table className="w-full border-collapse trial-balance-table">
            <TableHeader className="bg-muted sticky top-0 z-20">
              <TableRow className="border-b border-border hover:bg-muted">
                {/* Freezing Columns for Account Code & Account Name */}
                <TableHead className="sticky left-0 bg-muted z-30 border-r border-border text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-left w-[80px] min-w-[80px]">Code</TableHead>
                <TableHead className="sticky left-[80px] bg-muted z-30 border-r border-border text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-left w-[200px] min-w-[200px]">Account Name</TableHead>
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-left">Type</TableHead>
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center">Normal</TableHead>
                
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Prev Bal</TableHead>
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Period Debit</TableHead>
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Period Credit</TableHead>
                
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Net Movement</TableHead>
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Variance</TableHead>
                
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center">Status</TableHead>
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center print:hidden">Audit Controls</TableHead>
                <TableHead className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center print:hidden">Actions</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {loadingAccounts || loadingEntries ? (
                <TableRow>
                  <TableCell colSpan={12} className="h-32 text-center text-[10px] text-muted-foreground">
                    Computing Trial Balance sheets...
                  </TableCell>
                </TableRow>
              ) : filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={12} className="h-32 text-center text-[10px] text-muted-foreground">
                    No transactions match criteria. Check filters.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRows.map((row) => (
                  <TableRow 
                    key={row.id} 
                    className="border-b border-border/60 hover:bg-muted/30 transition-colors text-[10px] group"
                  >
                    {/* Freezing Columns in Body */}
                    <TableCell className="sticky left-0 bg-card group-hover:bg-muted/40 z-10 border-r border-border/70 font-bold font-mono tabular-nums text-[10px]">
                      {row.code}
                    </TableCell>
                    <TableCell className="sticky left-[80px] bg-card group-hover:bg-muted/40 z-10 border-r border-border/70 truncate max-w-[200px] text-[10px] font-medium">
                      {row.name}
                    </TableCell>
                    <TableCell className="text-[10px] text-muted-foreground whitespace-nowrap">{row.type}</TableCell>
                    <TableCell className="text-[10px] text-center text-muted-foreground">{row.normalBalance}</TableCell>
                    
                    {/* Financial Numbers columns */}
                    <TableCell className="text-right font-mono tabular-nums text-[10px]">
                      {row.prevNet.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="text-right text-emerald-600 dark:text-emerald-400 font-mono tabular-nums text-[10px]">
                      {row.currDebit > 0 ? row.currDebit.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '-'}
                    </TableCell>
                    <TableCell className="text-right text-rose-600 dark:text-rose-400 font-mono tabular-nums text-[10px]">
                      {row.currCredit > 0 ? row.currCredit.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '-'}
                    </TableCell>
                    <TableCell className="text-right font-semibold font-mono tabular-nums text-[10px]">
                      {row.netMovement.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className={cn(
                      "text-right font-mono tabular-nums text-[10px]",
                      row.variance > 0 ? "text-emerald-600 dark:text-emerald-400" : row.variance < 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground"
                    )}>
                      {row.variance !== 0 ? (row.variance > 0 ? '+' : '') + row.variance.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '-'}
                    </TableCell>

                    {/* Status marker */}
                    <TableCell className="text-center text-[10px]">
                      <span className={cn(
                        "inline-flex items-center px-1.5 py-0.5 rounded-sm font-semibold text-[10px]",
                        row.isAbnormal 
                          ? "bg-rose-500/10 text-rose-600 border border-rose-500/20" 
                          : "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                      )}>
                        {row.isAbnormal ? 'Abnormal' : 'OK'}
                      </span>
                    </TableCell>

                    {/* Audit / Review check */}
                    <TableCell className="text-center print:hidden text-[10px]">
                      <div className="flex items-center justify-center gap-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button 
                              className={cn(
                                "p-1 rounded-sm border transition-colors",
                                row.verified 
                                  ? "bg-emerald-500/10 border-emerald-500 text-emerald-600" 
                                  : "border-border text-muted-foreground hover:bg-muted"
                              )}
                              disabled={currentPeriodStatus.locked || currentPeriodStatus.finalized}
                              onClick={() => handleToggleVerification(row)}
                            >
                              <Check className="h-3 w-3" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>{row.verified ? `Verified by ${row.verifiedBy} on ${row.verifiedAt?.split('T')[0]}` : 'Mark this account balance as verified'}</p>
                          </TooltipContent>
                        </Tooltip>
                        
                        {row.comment && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <MessageSquare className="h-3.5 w-3.5 text-amber-500 cursor-pointer" onClick={() => {
                                setSelectedAccountForComment(row);
                                setNewCommentText(row.comment || '');
                                setIsCommentOpen(true);
                              }} />
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Comment: {row.comment}</p>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </TableCell>

                    {/* Actions Dropdown */}
                    <TableCell className="text-center print:hidden text-[10px]">
                      <div className="flex items-center justify-center">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="default"
                              size="icon"
                              className="h-6 w-6 rounded-md bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
                              aria-label={`Actions for ${row.code} ${row.name}`}
                            >
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuLabel className="text-[11px] font-semibold truncate">
                              {row.code} · {row.name}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-xs cursor-pointer"
                              onClick={() => {
                                setSelectedAccountForDrilldown(row);
                                setIsDrilldownOpen(true);
                              }}
                            >
                              <Eye className="mr-2 h-3.5 w-3.5 text-primary" />
                              View Ledger Drilldown
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild className="text-xs cursor-pointer">
                              <Link href={`/dashboard/accounting/ledger-summary?accountId=${row.id}`}>
                                <ExternalLink className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                                Open in Ledger Summary
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-xs cursor-pointer"
                              onClick={() => {
                                setSelectedAccountForComment(row);
                                setNewCommentText(row.comment || '');
                                setIsCommentOpen(true);
                              }}
                            >
                              <MessageSquare className="mr-2 h-3.5 w-3.5 text-amber-500" />
                              {row.comment ? 'Edit Audit Comment' : 'Add Audit Comment'}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-xs cursor-pointer"
                              disabled={currentPeriodStatus.locked || currentPeriodStatus.finalized}
                              onClick={() => handleToggleVerification(row)}
                            >
                              <CheckCircle2 className={cn("mr-2 h-3.5 w-3.5", row.verified ? "text-emerald-600" : "text-muted-foreground")} />
                              {row.verified ? 'Remove Verification' : 'Mark as Verified'}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-xs cursor-pointer"
                              onClick={() => handleCopyAccountSummary(row)}
                            >
                              <Copy className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                              Copy Account Summary
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>

            {filteredRows.length > 0 && (
              <TableFooter className="sticky bottom-0 z-20 bg-muted/95 border-t border-border">
                <TableRow className="hover:bg-muted/95 font-bold text-[10px]">
                  <TableCell colSpan={2} className="sticky left-0 bg-muted z-30 border-r border-border/70 text-[10px] uppercase tracking-wider">
                    Period Totals ({filteredRows.length} accounts)
                  </TableCell>
                  <TableCell colSpan={3} className="text-right text-[10px] text-muted-foreground font-mono tabular-nums">
                    —
                  </TableCell>
                  <TableCell className="text-right text-emerald-600 dark:text-emerald-400 font-mono tabular-nums text-[10px]">
                    {totals.currDebit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-right text-rose-600 dark:text-rose-400 font-mono tabular-nums text-[10px]">
                    {totals.currCredit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums text-[10px]">
                    {totals.difference.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell colSpan={4} className="text-center text-[10px]">
                    <span className={cn(
                      "inline-flex items-center px-2 py-0.5 rounded-sm font-semibold text-[10px]",
                      totals.isBalanced ? "bg-emerald-500/10 text-emerald-600" : "bg-rose-500/10 text-rose-600"
                    )}>
                      {totals.isBalanced ? 'Balanced' : `Diff: ${formatAmount(totals.difference)}`}
                    </span>
                  </TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>
      </Card>

      {/* Audit Log / History View */}
      <Card className="border-border shadow-sm print:hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2 sm:pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <History className="h-4 w-4" /> Period Audit log history
          </CardTitle>
          {isUserAdmin && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  className="h-7 text-[11px] text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 px-2"
                  onClick={() => setIsClearLogsDialogOpen(true)}
                  disabled={auditLogs.filter(log => log.periodName === fiscalYear).length === 0}
                >
                  Clear Logs
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Delete audit logs for this period (leaves a record of log clearing).</p>
              </TooltipContent>
            </Tooltip>
          )}
        </CardHeader>
        <CardContent>
          <div className="max-h-[150px] overflow-y-auto space-y-2 pr-2">
            {loadingLogs ? (
              <p className="text-xs text-muted-foreground">Reading security audits...</p>
            ) : auditLogs.length === 0 ? (
              <p className="text-xs text-muted-foreground">No locking audits registered for this period.</p>
            ) : (
              auditLogs
                .filter(log => log.periodName === fiscalYear)
                .sort((a,b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
                .map((log, i) => (
                  <div key={i} className="flex justify-between items-start gap-4 border-b border-border/40 pb-2 text-[11px]">
                    <div>
                      <span className="font-semibold text-foreground mr-1.5">[{log.action}]</span>
                      <span className="text-muted-foreground">{log.details}</span>
                    </div>
                    <div className="text-right text-muted-foreground min-w-[120px]">
                      <div>{log.user}</div>
                      <div>{format(new Date(log.timestamp), 'yyyy-MM-dd HH:mm')}</div>
                    </div>
                  </div>
                ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Clear Logs Confirmation Dialog */}
      <Dialog open={isClearLogsDialogOpen} onOpenChange={setIsClearLogsDialogOpen}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle className="text-md flex items-center gap-2 text-rose-600">
              <AlertTriangle className="h-5 w-5" /> Clear Audit Logs
            </DialogTitle>
            <DialogDescription className="text-xs">
              This action will delete all existing audit logs for the fiscal period <span className="font-semibold">{fiscalYear}</span>. A single permanent record of this action will be created.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-xs text-muted-foreground">
              Are you sure you want to proceed? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <Button 
                variant="outline" 
                size="sm" 
                className="text-xs" 
                onClick={() => setIsClearLogsDialogOpen(false)}
                disabled={isClearingLogs}
              >
                Cancel
              </Button>
              <Button 
                variant="destructive" 
                size="sm" 
                className="text-xs bg-rose-600 text-white hover:bg-rose-700"
                onClick={handleClearAuditLogs}
                disabled={isClearingLogs}
              >
                {isClearingLogs ? "Clearing..." : "Confirm Clear"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Lock/Unlock Dialog Modal */}
      <Dialog open={isLockingModalOpen} onOpenChange={setIsLockingModalOpen}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle className="text-md flex items-center gap-2">
              {lockAction === 'lock' && <><Lock className="h-4 w-4 text-rose-500" /> Lock Period</>}
              {lockAction === 'unlock' && <><Unlock className="h-4 w-4 text-amber-500" /> Re-open Period</>}
              {lockAction === 'finalize' && <><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Finalize Period</>}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {lockAction === 'lock' && 'Locking this period prevents editing journal entries within the period dates.'}
              {lockAction === 'unlock' && 'Re-opening will allow manual ledger edits. An audit trace will be saved.'}
              {lockAction === 'finalize' && 'Finalization locks balances for official accounting and external audits.'}
            </p>
            
            <div className="flex flex-col gap-1.5">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Action Reason (Required)</Label>
              <textarea 
                className="w-full bg-card border border-border p-2 text-xs h-20 focus:outline-none rounded-md"
                placeholder="State the reason for changing lock state..."
                value={lockReason}
                onChange={(e) => setLockReason(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" className="text-xs" onClick={() => setIsLockingModalOpen(false)}>
                Cancel
              </Button>
              <Button 
                variant="default" 
                size="sm" 
                className={cn(
                  "text-xs",
                  lockAction === 'lock' ? 'bg-rose-600 text-white hover:bg-rose-600/90' : lockAction === 'finalize' ? 'bg-emerald-600 text-white hover:bg-emerald-600/90' : 'bg-amber-600 text-white hover:bg-amber-600/90'
                )}
                disabled={!lockReason.trim()}
                onClick={handlePeriodAction}
              >
                Confirm Action
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Drilldown Drawer for Source Journals */}
      <Dialog open={isDrilldownOpen} onOpenChange={setIsDrilldownOpen}>
        <DialogContent className="fixed right-0 top-0 bottom-0 left-auto translate-x-0 translate-y-0 h-full max-w-2xl w-full border-l border-border bg-background p-6 shadow-2xl duration-200 overflow-y-auto sm:rounded-none flex flex-col gap-0">
          {selectedAccountForDrilldown && (
            <>
              <DialogHeader className="border-b border-border pb-4 mb-4">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Ledger Drilldown</span>
                <DialogTitle className="text-lg font-bold">
                  <span className="font-mono">{selectedAccountForDrilldown.code}</span> — {selectedAccountForDrilldown.name}
                </DialogTitle>
              </DialogHeader>

              <div className="grid grid-cols-3 gap-3 mb-6 text-xs">
                <div className="border border-border p-2 bg-muted/40 rounded-md">
                  <div className="text-muted-foreground text-[10px]">PREVIOUS NET</div>
                  <div className="font-bold text-sm mt-0.5 font-mono">
                    {selectedAccountForDrilldown.prevNet.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="border border-border p-2 bg-muted/40 rounded-md">
                  <div className="text-muted-foreground text-[10px]">PERIOD MOVEMENT</div>
                  <div className="font-bold text-sm mt-0.5 font-mono">
                    {selectedAccountForDrilldown.netMovement.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="border border-border p-2 bg-muted/40 rounded-md">
                  <div className="text-muted-foreground text-[10px]">CUMULATIVE BAL</div>
                  <div className={cn("font-bold text-sm mt-0.5 font-mono", selectedAccountForDrilldown.isAbnormal ? "text-rose-600" : "text-emerald-600")}>
                    {(selectedAccountForDrilldown.prevNet + selectedAccountForDrilldown.netMovement).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              <h4 className="text-xs uppercase tracking-wider mb-2 text-muted-foreground">Contributing Splits</h4>
              <div className="overflow-x-auto border border-border rounded-md">
                <Table className="w-full text-xs">
                  <TableHeader className="bg-muted/80">
                    <TableRow>
                      <TableHead className="w-[100px] text-left">Date</TableHead>
                      <TableHead className="w-[90px] text-left">Ref Number</TableHead>
                      <TableHead className="text-left">Description</TableHead>
                      <TableHead className="text-right">Debit</TableHead>
                      <TableHead className="text-right">Credit</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {drilldownEntries.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                          No transactions registered in current selection.
                        </TableCell>
                      </TableRow>
                    ) : (
                      drilldownEntries.map((entry, idx) => (
                        <TableRow key={idx} className="hover:bg-muted/20">
                          <TableCell className="font-mono">{entry.date}</TableCell>
                          <TableCell className="font-bold font-mono">{entry.journalNumber}</TableCell>
                          <TableCell className="max-w-[180px] truncate" title={entry.description}>{entry.description}</TableCell>
                          <TableCell className="text-right text-emerald-600 font-mono">{entry.debit > 0 ? entry.debit.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '-'}</TableCell>
                          <TableCell className="text-right text-rose-600 font-mono">{entry.credit > 0 ? entry.credit.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '-'}</TableCell>
                          <TableCell className="text-right font-semibold font-mono">{entry.runningBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Inline Comments Modal Drawer */}
      <Dialog open={isCommentOpen} onOpenChange={setIsCommentOpen}>
        <DialogContent className="max-w-md w-full">
          {selectedAccountForComment && (
            <>
              <DialogHeader>
                <DialogTitle className="text-md flex items-center gap-2">
                  <MessageSquare className="h-4 w-4" /> Account Notes & Comments
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Selected Account</Label>
                  <div className="font-bold text-sm"><span className="font-mono">{selectedAccountForComment.code}</span> — {selectedAccountForComment.name}</div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Audit / Review Comment</Label>
                  <textarea 
                    className="w-full bg-card border border-border p-2 text-xs h-24 focus:outline-none rounded-md"
                    placeholder="Write comments or verification exceptions..."
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" size="sm" className="text-xs" onClick={() => setIsCommentOpen(false)}>
                    Cancel
                  </Button>
                  <Button 
                    variant="default" 
                    size="sm" 
                    className="text-xs bg-foreground text-background"
                    onClick={handleSaveComment}
                  >
                    Save Comment
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Print Preview Modal */}
      <Dialog open={isPrintPreviewOpen} onOpenChange={setIsPrintPreviewOpen}>
        <DialogContent className="max-w-4xl w-full p-0 overflow-hidden bg-white text-foreground border border-border shadow-2xl flex flex-col print:border-none print:shadow-none print:w-full print:bg-white print:static print:translate-x-0 print:translate-y-0 print:max-w-none">
          {/* Top Toolbar (Non-printable) */}
          <div className="flex items-center justify-between px-6 py-3 bg-muted/40 border-b border-border print:hidden">
            <div className="flex items-center gap-2">
              <Printer className="h-4 w-4 text-primary" />
              <span className="font-bold text-sm text-foreground/80">Print Statement Preview</span>
            </div>
            <div className="flex items-center gap-2">
              <Button 
                onClick={() => window.print()} 
                className="bg-primary hover:bg-primary/90 text-white rounded-[5px] text-xs font-semibold h-8 px-4 flex items-center gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" /> Print Now
              </Button>
              <Button 
                variant="outline" 
                onClick={() => setIsPrintPreviewOpen(false)} 
                className="rounded-[5px] border-border text-muted-foreground text-xs h-8 hover:bg-muted"
              >
                Close
              </Button>
            </div>
          </div>
          
          {/* High-Fidelity Paper Preview Sheet */}
          <div className="p-10 flex-1 bg-white overflow-y-auto max-h-[80vh] print:max-h-none print:p-0 print:m-0 print:border-none print:shadow-none print:overflow-visible" id="printable-statement">
            {/* Report Header */}
            <div className="text-center space-y-1.5 mb-8">
              <h2 className="text-2xl font-bold tracking-tight text-foreground uppercase">{selectedCompany}</h2>
              <h3 className="text-sm font-semibold tracking-wider text-muted-foreground uppercase">Statement of Trial Balance</h3>
              <p className="text-xs text-muted-foreground/70 font-medium">
                Fiscal Period: FY {fiscalYear} (April - March)
              </p>
              <p className="text-[11px] text-muted-foreground/70 font-medium">
                Date Range: {format(new Date(startDateStr), 'MMMM dd, yyyy')} to {format(new Date(endDateStr), 'MMMM dd, yyyy')}
              </p>
            </div>

            {/* Statement Table */}
            <table className="w-full border-collapse text-xs text-foreground/80">
              <thead>
                <tr className="border-t-2 border-b-2 border-foreground text-foreground bg-muted/30">
                  <th className="py-2.5 text-left font-bold w-[12%]">Code</th>
                  <th className="py-2.5 text-left font-bold w-[38%]">Account Name</th>
                  <th className="py-2.5 text-left font-bold w-[18%]">Account Type</th>
                  <th className="py-2.5 text-center font-bold w-[12%]">Normal</th>
                  <th className="py-2.5 text-right font-bold w-[10%]">Debit</th>
                  <th className="py-2.5 text-right font-bold w-[10%]">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/30">
                    <td className="py-2 font-mono text-[11px] font-bold text-foreground">{row.code}</td>
                    <td className="py-2 font-medium">{row.name}</td>
                    <td className="py-2 text-muted-foreground">{row.type}</td>
                    <td className="py-2 text-center text-muted-foreground">{row.normalBalance}</td>
                    <td className="py-2 text-right font-mono text-[11px]">
                      {row.currDebit > 0 ? row.currDebit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
                    </td>
                    <td className="py-2 text-right font-mono text-[11px]">
                      {row.currCredit > 0 ? row.currCredit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
                    </td>
                  </tr>
                ))}
                
                {/* Totals Row */}
                <tr className="border-t-2 border-b-4 border-double border-foreground font-bold bg-muted/30">
                  <td className="py-3 uppercase text-foreground" colSpan={4}>Total Summary</td>
                  <td className="py-3 text-right font-mono text-[11px] border-t border-foreground border-double">
                    ₱{totals.currDebit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 text-right font-mono text-[11px] border-t border-foreground border-double">
                    ₱{totals.currCredit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Signatures & Approvals Section */}
            <div className="mt-16 grid grid-cols-2 gap-16 pt-8 text-xs text-muted-foreground print:mt-24">
              <div className="space-y-6">
                <p>Prepared By:</p>
                <div className="border-b border-input w-48 h-6"></div>
                <p className="text-[10px] font-medium text-muted-foreground/70">Finance Specialist / Accountant</p>
              </div>
              <div className="space-y-6">
                <p>Approved & Certified By:</p>
                <div className="border-b border-input w-48 h-6"></div>
                <p className="text-[10px] font-medium text-muted-foreground/70">Chief Executive / General Manager</p>
              </div>
            </div>
            
            {/* Report Footer */}
            <div className="mt-12 text-center text-[9px] text-muted-foreground/70 border-t border-border/60 pt-3 flex justify-between print:mt-24">
              <span>Yamashita Group of Companies - ERP Suite</span>
              <span>Generated At: {format(new Date(), 'yyyy-MM-dd HH:mm:ss')}</span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
    </TooltipProvider>
  );
}
