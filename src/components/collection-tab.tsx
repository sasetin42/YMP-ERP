
'use client';

import { useState, useMemo } from 'react';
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
import { MoreHorizontal, Search, FileText, Landmark, AlertTriangle, CheckCircle, History, Link as LinkIcon, HelpCircle, Bell, Receipt } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from '@/components/ui/input';
import { useCollection } from '@/lib/firestore';
import type { Invoice, SalesOrder } from '@/lib/data';
import { getInvoiceGrandTotal } from '@/lib/invoice-totals';
import { format, isAfter, parseISO } from 'date-fns';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import type { Account } from '@/lib/chartOfAccountsData';
import { SYSTEM_ACCOUNTS } from '@/lib/constants';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';


const getStatusBadgeVariant = (status: string) => {
  switch (status?.toLowerCase()) {
    case "paid":
    case "payment complete":
      return "bg-green-100 text-green-800 border-green-200";
    case "sent":
      return "bg-info/10 text-info border-info/25";
    case "overdue":
      return "bg-red-100 text-red-800 border-red-200";
    case "draft":
      return "bg-muted text-foreground/80 border-border";
    case "down payment":
    case "payment incomplete":
      return "bg-purple-100 text-purple-800 border-purple-200";
    default:
      return "secondary";
  }
};


interface CollectionTabProps {
    handleViewInvoice: (invoice: Invoice) => void;
    handleOpenPaymentsLog: (invoice: Invoice) => void;
    onSendPaymentReminder?: (invoice: Invoice) => void;
    onSendPaymentReceipt?: (invoice: Invoice) => void;
}

export function CollectionTab({ handleViewInvoice, handleOpenPaymentsLog, onSendPaymentReminder, onSendPaymentReceipt }: CollectionTabProps) {
    const { data: invoices } = useCollection<Invoice>('invoices');
    const { data: accounts } = useCollection<Account>('accounts');
    const { data: clients } = useCollection<any>('clients');
    const { data: salesOrders } = useCollection<SalesOrder>('salesOrders');
    const [searchTerm, setSearchTerm] = useState('');
    
    const arAccountId = useMemo(() => {
        if (!accounts) return null;
        const arAccount = accounts.find(acc => acc.code === '1120'); // Accounts Receivable Code
        return arAccount ? arAccount.id : null;
    }, [accounts]);


    const calculateInvoiceStatus = (invoice: Invoice): Invoice['status'] => {
        const totalPaid = (invoice.payments || []).reduce((sum, p) => sum + p.amount, 0);
        const totalDue = getInvoiceGrandTotal(invoice);
        
        if (totalPaid >= totalDue) return 'Paid';
        if (totalPaid > 0 && totalPaid < totalDue) {
            return (invoice.payments || []).length === 1 ? 'Down Payment' : 'Payment Incomplete';
        }
        if (isAfter(new Date(), parseISO(invoice.dueDate))) return 'Overdue';
        return invoice.status; // Return original status if no payments (e.g., Sent, Draft)
    };
    
    const liveInvoices = useMemo(() => {
        return (invoices || []).map(inv => ({
                ...inv,
                status: calculateInvoiceStatus(inv),
            })
        ).sort((a, b) => (a.id || '').localeCompare(b.id || ''));
    }, [invoices]);

    const filteredInvoices = useMemo(() => {
        return liveInvoices.filter(inv => 
            inv.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            inv.id.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [liveInvoices, searchTerm]);
    
    const kpiData = useMemo(() => {
        const outstandingAR = liveInvoices
            .filter(inv => inv.status !== 'Paid' && inv.status !== 'Draft' && inv.status !== 'Cancelled')
            .reduce((sum, inv) => {
                const totalPaid = (inv.payments || []).reduce((pSum, p) => pSum + p.amount, 0);
                const balance = getInvoiceGrandTotal(inv) - totalPaid;
                return sum + balance;
            }, 0);

        const overdueCount = liveInvoices.filter(inv => inv.status === 'Overdue').length;
        const totalPaidThisMonth = liveInvoices
            .flatMap(inv => inv.payments || [])
            .filter(p => format(parseISO(p.date), 'yyyy-MM') === format(new Date(), 'yyyy-MM'))
            .reduce((sum, p) => sum + p.amount, 0);
        
        const totalInvoiced = liveInvoices
            .filter(inv => inv.status !== 'Draft' && inv.status !== 'Cancelled')
            .reduce((sum, inv) => sum + getInvoiceGrandTotal(inv), 0);

        return {
            totalInvoiced: { title: "Total Invoiced", value: `₱${totalInvoiced.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: FileText, description: "Total value of all sent invoices, regardless of payment status." },
            outstandingAR: { title: "Outstanding A/R", value: `₱${outstandingAR.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: Landmark, description: "Total unpaid balance from all sent invoices." },
            overdueCount: { title: "Overdue Invoices", value: overdueCount, icon: AlertTriangle, description: "Number of invoices that are past their due date." },
            totalPaidThisMonth: { title: "Paid This Month", value: `₱${totalPaidThisMonth.toLocaleString('en-US', {minimumFractionDigits: 2})}`, icon: CheckCircle, description: "Total payments received in the current calendar month." }
        };
    }, [liveInvoices]);

    return (
        <TooltipProvider>
            <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {Object.values(kpiData).map((kpi) => (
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
                                <div className="text-2xl font-bold">
                                    {kpi.value}
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
                <Card>
                    <CardHeader>
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div>
                                <CardTitle>Collection Monitoring</CardTitle>
                                <CardDescription>Track the payment status of all outstanding invoices.</CardDescription>
                            </div>
                            <div className="relative w-full md:w-auto md:max-w-xs">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Search by invoice or customer..."
                                    className="pl-8"
                                    value={searchTerm}
                                    onChange={e => setSearchTerm(e.target.value)}
                                />
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[30%]">Customer</TableHead>
                                    <TableHead>Invoice / SO ID</TableHead>
                                    <TableHead>Due Date</TableHead>
                                    <TableHead>Due</TableHead>
                                    <TableHead>Paid</TableHead>
                                    <TableHead>Balance</TableHead>
                                    <TableHead>Payments Log</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredInvoices.map(invoice => {
                                const totalDue = getInvoiceGrandTotal(invoice);
                                    const totalPaid = (invoice.payments || []).reduce((sum, p) => sum + p.amount, 0);
                                    const balance = totalDue - totalPaid;
                                    const latestPayment = [...(invoice.payments || [])]
                                        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
                                    const canRemind = balance > 0 && invoice.status !== 'Draft' && invoice.status !== 'Cancelled';
                                    const client = clients?.find(c => c.companyName === invoice.customerName);
                                    const so = salesOrders?.find(s => s.orderNumber === invoice.soId);
                                    return (
                                    <TableRow key={invoice.id}>
                                        <TableCell>
                                            <div className="flex items-center gap-3">
                                                <Avatar>
                                                    <AvatarImage src={client?.avatar} alt={client?.companyName} />
                                                    <AvatarFallback>{client?.companyName?.split(' ').map((n: string) => n[0]).join('')}</AvatarFallback>
                                                </Avatar>
                                                <div>
                                                    <div className="font-semibold">{invoice.customerName}</div>
                                                    <div className="text-xs text-muted-foreground">{client?.contactName}</div>
                                                    <div className="text-xs text-muted-foreground">P.O. No: {so?.customerPoNumber || 'N/A'}</div>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <div className="font-medium">{invoice.id}</div>
                                            <div className="text-xs text-muted-foreground">{invoice.soId}</div>
                                            <Badge className={cn("mt-1", getStatusBadgeVariant(invoice.status))}>{invoice.status}</Badge>
                                        </TableCell>
                                        <TableCell>{format(parseISO(invoice.dueDate), 'MMM dd, yyyy')}</TableCell>
                                        <TableCell>₱{totalDue.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                        <TableCell>
                                            {arAccountId ? (
                                                <Link href={`/dashboard/accounting/ledger-summary?accountId=${arAccountId}`}>
                                                    <Button variant="link" className="p-0 h-auto text-green-600 font-semibold">
                                                        ₱{totalPaid.toLocaleString('en-US', {minimumFractionDigits: 2})}
                                                        <LinkIcon className="h-3 w-3 ml-1" />
                                                    </Button>
                                                </Link>
                                            ) : (
                                                <span className="text-green-600 font-medium">
                                                    ₱{totalPaid.toLocaleString('en-US', {minimumFractionDigits: 2})}
                                                </span>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            {arAccountId ? (
                                                <Link href={`/dashboard/accounting/ledger-summary?accountId=${arAccountId}`}>
                                                    <Button variant="link" className="p-0 h-auto text-red-600 font-semibold">
                                                        ₱{balance.toLocaleString('en-US', {minimumFractionDigits: 2})}
                                                        <LinkIcon className="h-3 w-3 ml-1" />
                                                    </Button>
                                                </Link>
                                            ) : (
                                                <span className="font-semibold text-red-600">
                                                    ₱{balance.toLocaleString('en-US', {minimumFractionDigits: 2})}
                                                </span>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Button 
                                                size="sm" 
                                                onClick={() => handleOpenPaymentsLog(invoice)} 
                                                className="bg-success text-white hover:bg-success/90"
                                            >
                                                <History className="mr-2 h-4 w-4" />
                                                View Log
                                            </Button>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4"/></Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => handleViewInvoice(invoice)}>
                                                        <FileText className="mr-2 h-4 w-4" />
                                                        View Invoice
                                                    </DropdownMenuItem>
                                                    {canRemind && onSendPaymentReminder && (
                                                        <DropdownMenuItem onClick={() => onSendPaymentReminder(invoice)}>
                                                            <Bell className="mr-2 h-4 w-4" />
                                                            Send Payment Reminder
                                                        </DropdownMenuItem>
                                                    )}
                                                    {latestPayment && onSendPaymentReceipt && (
                                                        <DropdownMenuItem onClick={() => onSendPaymentReceipt(invoice)}>
                                                            <Receipt className="mr-2 h-4 w-4" />
                                                            Send Payment Receipt
                                                        </DropdownMenuItem>
                                                    )}
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                )})}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>
        </TooltipProvider>
    );
}
