
'use client';

import { useState, useMemo, useRef } from 'react';
import { CollectionTab } from "@/components/collection-tab";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useCollection } from '@/lib/firestore';
import type { Invoice, SalesOrder } from '@/lib/data';
import type { Client } from '@/components/customer-tab';
import { PayslipView } from '@/components/payslip-view';
import { getInvoiceGrandTotal } from '@/lib/invoice-totals';
import { useToast } from '@/hooks/use-toast';
import * as htmlToImage from 'html-to-image';
import jsPDF from 'jspdf';
import { Mail, Printer, Download, Loader2, History, Bell, Receipt } from 'lucide-react';
import { sendEmail } from '@/lib/cloudFunctions';
import { getInvoicePaymentSummary, sendInvoicePaymentReminder, sendInvoicePaymentReceipt } from '@/lib/invoice-email-events';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { format, parseISO } from 'date-fns';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export default function CollectionsPage() {
    const { data: invoices, loading: loadingInvoices } = useCollection<Invoice>('invoices');
    const { data: salesOrders, loading: loadingSalesOrders } = useCollection<SalesOrder>('salesOrders');
    const { data: allClients } = useCollection<Client>('clients');
    const { data: templateSettingsData } = useCollection<any>('invoiceTemplateSettings');
    const { data: systemSettingsData } = useCollection<any>('settings');
    const { data: leaveTypes } = useCollection<any>('leaveTypes');

    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice & { salesOrder?: SalesOrder } | null>(null);
    const [isSendingEmail, setIsSendingEmail] = useState(false);
    const [paymentEmailAction, setPaymentEmailAction] = useState<string | null>(null);
    const [isPaymentsLogOpen, setIsPaymentsLogOpen] = useState(false);
    const [selectedCustomerForLog, setSelectedCustomerForLog] = useState<Client | null>(null);

    const invoiceRef = useRef<HTMLDivElement>(null);
    const { toast } = useToast();

    const templateSettings = useMemo(() => templateSettingsData?.find(s => s.id === 'main') || {}, [templateSettingsData]);
    const systemSettings = useMemo(() => systemSettingsData?.find(s => s.id === 'main') || {}, [systemSettingsData]);

    const handleViewInvoice = (invoice: Invoice) => {
        const relatedSO = (salesOrders || []).find(so => so.orderNumber === invoice.soId);
        setSelectedInvoice({ ...invoice, salesOrder: relatedSO });
        setIsViewModalOpen(true);
    };

    const handleOpenPaymentsLog = (invoice: Invoice) => {
        const customer = allClients?.find(c => c.companyName === invoice.customerName);
        if (customer) {
            setSelectedCustomerForLog(customer);
            setIsPaymentsLogOpen(true);
        } else {
            toast({ variant: 'destructive', title: 'Customer not found' });
        }
    };

    const customerFinancials = useMemo(() => {
        if (!selectedCustomerForLog) return { totalBilled: 0, totalPaid: 0, balance: 0, history: [], lastUnpaidInvoice: null };

        const customerInvoices = (invoices || []).filter(inv => inv.customerName === selectedCustomerForLog.companyName);

        const totalBilled = customerInvoices.reduce((sum, inv) => sum + getInvoiceGrandTotal(inv), 0);

        const history = customerInvoices
            .flatMap(inv => (inv.payments || []).map(p => ({ ...p, invoiceId: inv.id })))
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

        const totalPaid = history.reduce((sum, p) => sum + p.amount, 0);

        const lastUnpaidInvoice = customerInvoices
            .filter(inv => inv.status !== 'Paid')
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

        return { totalBilled, totalPaid, balance: totalBilled - totalPaid, history, lastUnpaidInvoice };
    }, [selectedCustomerForLog, invoices]);

    const handlePrint = async () => {
        const node = invoiceRef.current;
        if (!node) {
            toast({ variant: "destructive", title: "Error", description: "Could not find the invoice content to print." });
            return;
        }
        try {
            const dataUrl = await htmlToImage.toJpeg(node, { quality: 1.0, backgroundColor: '#ffffff', pixelRatio: 2 });
            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const img = new window.Image();
            img.src = dataUrl;
            img.onload = () => {
                const ratio = img.width / img.height;
                let finalImgHeight = pdfWidth / ratio;
                pdf.addImage(dataUrl, 'JPEG', 0, 0, pdfWidth, finalImgHeight);
                pdf.save(`Invoice_${selectedInvoice?.id}.pdf`);
            }
        } catch (error) {
            console.error('Print failed:', error);
            toast({ variant: "destructive", title: "Print Failed", description: "Could not generate the PDF file." });
        }
    };

    const handleSendEmail = async () => {
        if (!selectedInvoice) return;
        const customer = allClients?.find(c => c.companyName === selectedInvoice.customerName);
        if (!customer?.email) {
            toast({ variant: 'destructive', title: 'Missing Email', description: "This customer does not have an email address on file." });
            return;
        }

        setIsSendingEmail(true);
        const { id: toastId, update } = toast({
            title: <div className="flex items-center gap-2"><Loader2 className="mr-2 h-4 w-4 animate-spin" /><span>Sending Email...</span></div>,
            description: `Sending invoice ${selectedInvoice.id} to ${customer.email}.`
        });

        try {
            const totalDue = getInvoiceGrandTotal(selectedInvoice);
            const result = await sendEmail({
                to: customer.email,
                subject: `Invoice ${selectedInvoice.id} from ${systemSettings.companyName}`,
                body: `Dear ${selectedInvoice.customerName},\n\nPlease find attached your invoice ${selectedInvoice.id}.\n\nThank you,\n${systemSettings.companyName}`,
                documentId: selectedInvoice.id,
                templateKey: 'invoice',
                templateData: {
                    customerName: selectedInvoice.customerName,
                    invoiceNumber: selectedInvoice.id,
                    amount: totalDue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
                    currency: 'PHP',
                    dueDate: selectedInvoice.dueDate,
                    companyName: systemSettings.companyName,
                    companyEmail: systemSettings.companyEmail,
                },
            });

            if (result.success) {
                update({ id: toastId, title: "Email Sent", description: result.message });
            } else {
                throw new Error(result.message);
            }
        } catch (error) {
            update({ id: toastId, variant: 'destructive', title: 'Email Failed', description: 'Could not send the email.' });
        } finally {
            setIsSendingEmail(false);
        }
    };


    const handleSendPaymentReminder = async (invoice: Invoice) => {
        const customer = allClients?.find(c => c.companyName === invoice.customerName);
        setPaymentEmailAction(`reminder-${invoice.id}`);
        try {
            const result = await sendInvoicePaymentReminder({ invoice, customer, settings: systemSettings });
            toast({ title: 'Payment reminder sent', description: result.message });
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Reminder not sent',
                description: error instanceof Error ? error.message : 'Could not send the payment reminder.',
            });
        } finally {
            setPaymentEmailAction(null);
        }
    };

    const handleSendPaymentReceipt = async (invoice: Invoice) => {
        const customer = allClients?.find(c => c.companyName === invoice.customerName);
        setPaymentEmailAction(`receipt-${invoice.id}`);
        try {
            const result = await sendInvoicePaymentReceipt({ invoice, customer, settings: systemSettings });
            toast({ title: 'Payment receipt sent', description: result.message });
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Receipt not sent',
                description: error instanceof Error ? error.message : 'Could not send the payment receipt.',
            });
        } finally {
            setPaymentEmailAction(null);
        }
    };

    const selectedPaymentSummary = selectedInvoice ? getInvoicePaymentSummary(selectedInvoice) : null;


    return (
        <>
            <CollectionTab
                handleViewInvoice={handleViewInvoice}
                handleOpenPaymentsLog={handleOpenPaymentsLog}
                onSendPaymentReminder={handleSendPaymentReminder}
                onSendPaymentReceipt={handleSendPaymentReceipt}
            />
            <Dialog open={isViewModalOpen} onOpenChange={setIsViewModalOpen}>
                <DialogContent className="sm:max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>Invoice Details</DialogTitle>
                    </DialogHeader>
                    <div className="max-h-[70vh] overflow-y-auto pr-4">
                        <PayslipView
                            ref={invoiceRef}
                            payslip={selectedInvoice}
                            employee={allClients?.find(c => c.companyName === selectedInvoice?.customerName)}
                            leaveTypes={leaveTypes || []}
                            payslipSettings={templateSettings}
                            systemSettings={systemSettings}
                        />
                    </div>
                    <DialogFooter className="mt-4 no-print flex-col sm:flex-row sm:justify-end gap-2">
                        <Button variant="outline" onClick={() => setIsViewModalOpen(false)}>Close</Button>
                        <Button onClick={handleSendEmail} disabled={isSendingEmail}>
                            {isSendingEmail ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                            Send via Email
                        </Button>
                        {selectedInvoice && selectedPaymentSummary && selectedInvoice.status !== 'Draft' && selectedInvoice.status !== 'Cancelled' && selectedPaymentSummary.balanceDue > 0 && (
                            <Button variant="outline" onClick={() => handleSendPaymentReminder(selectedInvoice)} disabled={paymentEmailAction === `reminder-${selectedInvoice.id}`}>
                                {paymentEmailAction === `reminder-${selectedInvoice.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bell className="mr-2 h-4 w-4" />}
                                Send Reminder
                            </Button>
                        )}
                        {selectedInvoice && selectedPaymentSummary?.latestPayment && (
                            <Button variant="outline" onClick={() => handleSendPaymentReceipt(selectedInvoice)} disabled={paymentEmailAction === `receipt-${selectedInvoice.id}`}>
                                {paymentEmailAction === `receipt-${selectedInvoice.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Receipt className="mr-2 h-4 w-4" />}
                                Send Receipt
                            </Button>
                        )}
                        <Button onClick={handlePrint}>
                            <Printer className="mr-2 h-4 w-4" /> Print Invoice
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <Dialog open={isPaymentsLogOpen} onOpenChange={setIsPaymentsLogOpen}>
                <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>Payment Log: {selectedCustomerForLog?.companyName}</DialogTitle>
                        <DialogDescription>A complete history of all payments for this customer.</DialogDescription>
                    </DialogHeader>
                    <div className="py-4 max-h-[60vh] overflow-y-auto">
                        <div className="grid grid-cols-3 gap-4 mb-4 text-lg">
                            <div className="p-4 bg-info/10 text-info rounded-lg">
                                <p className="text-sm font-semibold">Total Billed</p>
                                <p className="font-bold">₱{customerFinancials.totalBilled.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                            </div>
                            <div className="p-4 bg-green-50 text-green-700 rounded-lg">
                                <p className="text-sm font-semibold">Total Paid</p>
                                <p className="font-bold">₱{customerFinancials.totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                            </div>
                            <div className="p-4 bg-red-50 text-red-700 rounded-lg">
                                <p className="text-sm font-semibold">Balance to Pay</p>
                                <p className="font-bold">₱{customerFinancials.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                            </div>
                        </div>
                        <Card>
                            <CardHeader>
                                <CardTitle>Customer Details</CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-2 gap-4 text-sm">
                                <div><span className="font-semibold text-muted-foreground">Company:</span> {selectedCustomerForLog?.companyName}</div>
                                <div><span className="font-semibold text-muted-foreground">Contact:</span> {selectedCustomerForLog?.contactName}</div>
                                <div><span className="font-semibold text-muted-foreground">Email:</span> {selectedCustomerForLog?.email}</div>
                                <div><span className="font-semibold text-muted-foreground">Phone:</span> {selectedCustomerForLog?.phone}</div>
                                <div><span className="font-semibold text-muted-foreground">TIN:</span> {selectedCustomerForLog?.taxNumber}</div>
                                {customerFinancials.lastUnpaidInvoice && salesOrders && (
                                    <>
                                        <div><span className="font-semibold text-muted-foreground">Last S.O. No:</span> {customerFinancials.lastUnpaidInvoice.soId}</div>
                                        <div><span className="font-semibold text-muted-foreground">Last P.O. No:</span> {(salesOrders.find(so => so.orderNumber === customerFinancials.lastUnpaidInvoice?.soId))?.customerPoNumber}</div>
                                    </>
                                )}
                            </CardContent>
                        </Card>
                        <Table className="mt-4">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Invoice ID</TableHead>
                                    <TableHead>Payment Date</TableHead>
                                    <TableHead>Method</TableHead>
                                    <TableHead className="text-right">Amount Paid</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {customerFinancials.history.length > 0 ? (
                                    customerFinancials.history.map(p => (
                                        <TableRow key={`${p.invoiceId}-${p.id}`}>
                                            <TableCell>{p.invoiceId}</TableCell>
                                            <TableCell>{format(parseISO(p.date), 'PPP')}</TableCell>
                                            <TableCell>{p.method}</TableCell>
                                            <TableCell className="text-right font-medium">₱{p.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={4} className="text-center h-24">No payment history found for this customer.</TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                    <DialogFooter className="sm:justify-between">
                        <Button variant="outline" onClick={() => setIsPaymentsLogOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
