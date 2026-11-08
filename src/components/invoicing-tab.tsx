'use client';

import { StatCard } from '@/components/stat-card';

import { useState, useMemo, useRef, useEffect } from 'react';
import * as htmlToImage from 'html-to-image';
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
import { MoreHorizontal, PlusCircle, Trash2, Calendar as CalendarIcon, Search, Download, Eye, Edit, Truck, CheckCircle, Loader2, XCircle, Mail, Printer, FileText, User, Home, Phone, Briefcase, ClipboardList, Upload, Save, DollarSign, AlertTriangle, Send, FileArchive, ChevronsUpDown, History, Receipt, CheckCircle2, Bell } from 'lucide-react';
import jsPDF from 'jspdf';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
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
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Textarea } from './ui/textarea';
import { Popover, PopoverTrigger, PopoverContent } from './ui/popover';
import { Calendar } from './ui/calendar';
import { format, isAfter, isToday, parseISO, addDays, startOfMonth, endOfMonth, isWithinInterval, differenceInDays } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import type { Client } from './customer-tab';
import type { InventoryItem, Invoice, SalesOrder, Payment } from '@/lib/data';
import { addDocument, deleteDocument, updateDocument, useCollection, writeBatchOperation, setDocument } from '@/lib/firestore';
import type { Account } from '@/lib/chartOfAccountsData';
import { getDb } from '@/lib/firebase/config';
import { doc, collection } from 'firebase/firestore';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Separator } from './ui/separator';
import { Switch } from './ui/switch';
import { Avatar, AvatarImage, AvatarFallback } from './ui/avatar';
import { PayslipView } from './payslip-view';
import { getInvoiceGrandTotal } from '@/lib/invoice-totals';
import { getInvoicePaymentSummary, sendInvoicePaymentReminder, sendInvoicePaymentReceipt } from '@/lib/invoice-email-events';
import { sendEmail } from '@/lib/cloudFunctions';
import { Toaster } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command"
import Image from 'next/image';
import { SYSTEM_ACCOUNTS } from '@/lib/constants';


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

type VatType = 'Vatable' | 'VAT-Exempt' | 'Zero-Rated';

interface InvoiceItem {
    id: number;
    description: string;
    quantity: number;
    unitPrice: number;
    vatType: VatType;
}

export interface InvoiceFormData {
    id?: string;
    invoiceId: string;
    customerId: string;
    salesOrderId?: string;
    invoiceDate: Date | undefined;
    dueDate: Date | undefined;
    items: InvoiceItem[];
    notes: string;
    discountType: 'Fixed' | 'Percentage';
    discountValue: number;
    status: 'Draft' | 'Sent' | 'Paid' | 'Overdue';
}

interface InvoiceSettings {
    id: 'main';
    defaultPaymentTerms: string;
    invoicePrefix: string;
    nextInvoiceNumber: number;
    defaultNotes: string;
}

const initialInvoiceSettings: InvoiceSettings = {
    id: 'main',
    defaultPaymentTerms: 'Net 30',
    invoicePrefix: 'INV-',
    nextInvoiceNumber: 1,
    defaultNotes: 'Thank you for your business. Please make payments to our company bank account.'
};

interface InvoiceTemplateSettings {
    id: 'main';
    accentColor: string;
    showDueDate: boolean;
    showNotes: boolean;
    showVatBreakdown: boolean;
    preparedByLabel: string;
    preparedByName: string;
    preparedBySignature: string;
    receivedByLabel: string;
    receivedByName: string;
    verifiedByLabel: string;
    verifiedByName: string;
}

const initialTemplateSettings: InvoiceTemplateSettings = {
    id: 'main',
    accentColor: '#0b3a8c',
    showDueDate: true,
    showNotes: true,
    showVatBreakdown: true,
    preparedByLabel: 'Prepared by:',
    preparedByName: '',
    preparedBySignature: '',
    receivedByLabel: 'Received by:',
    receivedByName: '',
    verifiedByLabel: 'Verified by:',
    verifiedByName: '',
};


interface SystemSettings {
    id: 'main',
    companyName: string;
    companyLogo: string;
    invoiceLogo: string;
    companyAddress: string;
    companyPhone: string;
    companyEmail: string;
    companyWebsite: string;
    companyTin: string;
}

const initialSystemSettings: SystemSettings = {
    id: 'main',
    companyName: 'Yamashita Mold PH | ERP',
    companyLogo: '',
    invoiceLogo: '',
    companyAddress: '123 Industrial Park, Laguna, Philippines',
    companyPhone: '(049) 541-1234',
    companyEmail: 'contact@yamashitamold.ph',
    companyWebsite: 'www.yamashitamold.ph',
    companyTin: '',
}

const RequiredLabel = ({ children, htmlFor }: { children: React.ReactNode, htmlFor?: string }) => (
    <Label htmlFor={htmlFor} className="text-sm font-medium text-foreground/80">
        {children} <span className="text-red-500">*</span>
    </Label>
);

interface InvoicingTabProps {
    invoices: Invoice[];
    salesOrders: SalesOrder[];
    clients: Client[];
    handleOpenInvoiceDialog: (mode: 'add' | 'edit', data?: any) => void;
    dialogMode: 'addInvoice' | 'editInvoice' | null;
    handleCloseDialog: () => void;
    invoiceFormData: InvoiceFormData | null;
    handleInvoiceFormChange: (field: keyof InvoiceFormData, value: any) => void;
    handleInvoiceItemChange: (itemId: number, field: keyof InvoiceItem, value: string | number) => void;
    addInvoiceItem: () => void;
    removeInvoiceItem: (itemId: number) => void;
    handleSaveInvoice: (status: 'Draft' | 'Sent') => void;
    selectedInvoiceCustomerDetails: Client | null;
    totalSales: number;
    discountAmount: number;
    totalVat: number;
    grandTotal: number;
    vatableSales: number;
    vatExemptSales: number;
    zeroRatedSales: number;
}


export function InvoicingTab({
    invoices,
    salesOrders,
    clients,
    handleOpenInvoiceDialog,
    dialogMode,
    handleCloseDialog,
    invoiceFormData,
    handleInvoiceFormChange,
    handleInvoiceItemChange,
    addInvoiceItem,
    removeInvoiceItem,
    handleSaveInvoice,
    selectedInvoiceCustomerDetails,
    totalSales,
    discountAmount,
    totalVat,
    grandTotal,
    vatableSales,
    vatExemptSales,
    zeroRatedSales
}: InvoicingTabProps) {
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('All Status');
    const [itemToDelete, setItemToDelete] = useState<Invoice | null>(null);
    const { toast } = useToast();

    const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
    const [invoiceToPay, setInvoiceToPay] = useState<Invoice | null>(null);
    const transactionProofRef = useRef<HTMLInputElement>(null);

    const [isSelectSoOpen, setIsSelectSoOpen] = useState(false);
    const [selectedSoId, setSelectedSoId] = useState<string | undefined>();

    const { data: settingsData, loading: loadingSettings } = useCollection<InvoiceSettings>('invoiceSettings');
    const [invoiceSettings, setInvoiceSettings] = useState<InvoiceSettings>(initialInvoiceSettings);

    const { data: templateSettingsData, loading: loadingTemplateSettings } = useCollection<InvoiceTemplateSettings>('invoiceTemplateSettings');
    const [templateSettings, setTemplateSettings] = useState<InvoiceTemplateSettings>(initialTemplateSettings);

    const { data: systemSettingsData, loading: loadingSystemSettings } = useCollection<any>('settings');
    const [systemSettings, setSystemSettings] = useState<SystemSettings>(initialSystemSettings);

    const poRef = useRef<HTMLDivElement>(null);
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState<(Invoice & { salesOrder?: SalesOrder }) | null>(null);
    const [isSendingEmail, setIsSendingEmail] = useState(false);
    const [paymentEmailAction, setPaymentEmailAction] = useState<string | null>(null);
    const [paymentFormData, setPaymentFormData] = useState({
        amount: 0,
        date: new Date(),
        method: 'Bank Transfer',
        proofDataUrl: '',
        proofSize: 0,
    });
    const [isUploading, setIsUploading] = useState(false);
    const [isPaymentsLogOpen, setIsPaymentsLogOpen] = useState(false);
    const [selectedCustomerForLog, setSelectedCustomerForLog] = useState<Client | null>(null);
    const { data: accounts, loading: loadingAccounts } = useCollection<Account>('accounts');

    useEffect(() => {
        if (!loadingSettings && settingsData) {
            const mainSettings = settingsData.find(s => s.id === 'main');
            if (mainSettings) {
                setInvoiceSettings(prev => ({ ...initialInvoiceSettings, ...prev, ...mainSettings }));
            } else if (settingsData.length === 0) {
                setDocument('invoiceSettings', 'main', initialInvoiceSettings);
            }
        }
    }, [loadingSettings, settingsData]);

    useEffect(() => {
        if (!loadingTemplateSettings && templateSettingsData) {
            const mainSettings = templateSettingsData.find(s => s.id === 'main');
            if (mainSettings) {
                setTemplateSettings(prev => ({ ...initialTemplateSettings, ...prev, ...mainSettings }));
            } else if (templateSettingsData.length === 0) {
                setDocument('invoiceTemplateSettings', 'main', initialTemplateSettings);
            }
        }
    }, [loadingTemplateSettings, templateSettingsData]);

    useEffect(() => {
        if (!loadingSystemSettings && systemSettingsData) {
            const mainSettings = systemSettingsData.find(s => s.id === 'main');
            if (mainSettings) {
                setSystemSettings(prev => ({ ...initialSystemSettings, ...prev, ...mainSettings }));
            }
        }
    }, [loadingSystemSettings, systemSettingsData]);

    const { data: leaveTypes } = useCollection<any>('leaveTypes');

    const customers = useMemo(() => (clients || []).filter(c => c.role === 'Customer' || c.role === 'Standard' || c.role === 'VIP'), [clients]);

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
        return liveInvoices.filter(inv => {
            const searchMatch = (inv.id || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                (inv.customerName || '').toLowerCase().includes(searchTerm.toLowerCase());
            const statusMatch = statusFilter === 'All Status' || inv.status === statusFilter;
            return searchMatch && statusMatch;
        });
    }, [liveInvoices, searchTerm, statusFilter]);

    const kpiData = useMemo(() => {
        const totalInvoiced = liveInvoices.reduce((sum, inv) => sum + getInvoiceGrandTotal(inv), 0);
        const paidAmount = liveInvoices.filter(inv => inv.status === 'Paid').reduce((sum, inv) => sum + getInvoiceGrandTotal(inv), 0);
        const overdueAmount = liveInvoices.filter(inv => inv.status === 'Overdue').reduce((sum, inv) => sum + getInvoiceGrandTotal(inv), 0);
        const totalInvoicesThisMonth = liveInvoices.filter(inv => isToday(parseISO(inv.date)) || format(parseISO(inv.date), 'yyyy-MM') === format(new Date(), 'yyyy-MM')).length;
        return { totalInvoicesThisMonth, totalInvoiced, paidAmount, overdueAmount };
    }, [liveInvoices]);

    const handleSendInvoice = async (invoiceId: string) => {
        await updateDocument('invoices', invoiceId, { status: 'Sent' });
        toast({ title: 'Invoice Sent', description: `Invoice ${invoiceId} has been marked as sent.` });
    };

    const handleOpenRecordPayment = (invoice: Invoice) => {
        setInvoiceToPay(invoice);
        const totalDue = getInvoiceGrandTotal(invoice);
        const totalPaid = (invoice.payments || []).reduce((sum, p) => sum + p.amount, 0);
        setPaymentFormData({
            amount: totalDue - totalPaid,
            date: new Date(),
            method: 'Bank Transfer',
            proofDataUrl: '',
            proofSize: 0,
        });
        setIsRecordPaymentOpen(true);
    };

    const handleConfirmPayment = async () => {
        if (!invoiceToPay || paymentFormData.amount <= 0 || !accounts) {
            toast({ variant: 'destructive', title: 'Error', description: 'Invalid invoice, payment amount, or accounts not loaded.' });
            return;
        }

        const newPayment: Payment = {
            id: Date.now(),
            date: format(paymentFormData.date, 'yyyy-MM-dd'),
            amount: paymentFormData.amount,
            method: paymentFormData.method as any,
            proofUrl: paymentFormData.proofDataUrl,
        };

        const existingPayments = invoiceToPay.payments || [];
        const updatedPayments = [...existingPayments, newPayment];

        const so = (salesOrders || []).find(s => s.orderNumber === invoiceToPay.soId);

        const totalPaid = updatedPayments.reduce((sum, p) => sum + p.amount, 0);
        const totalDue = getInvoiceGrandTotal(invoiceToPay);

        let newStatus: Invoice['status'] = invoiceToPay.status;
        if (totalPaid >= totalDue) {
            newStatus = 'Paid';
        } else if (updatedPayments.length === 1) {
            newStatus = 'Down Payment';
        } else {
            newStatus = 'Payment Incomplete';
        }

        const cashAccount = accounts.find(acc => acc.code === SYSTEM_ACCOUNTS.CASH);
        const arAccount = accounts.find(acc => acc.code === '1120');

        if (!cashAccount || !arAccount) {
            toast({ variant: 'destructive', title: 'Accounting Error', description: 'System accounts for Cash or A/R not found.' });
            return;
        }

        await writeBatchOperation(async (batch) => {
            // Update Invoice
            updateDocument('invoices', invoiceToPay.id, {
                status: newStatus,
                payments: updatedPayments,
            }, batch);

            // Update Sales Order if fully paid
            if (so && newStatus === 'Paid') {
                updateDocument('salesOrders', so.id, { status: 'Delivered' }, batch);
            }

            // Create Journal Entry for payment
            const journalEntry = {
                journalNumber: `PAY-${invoiceToPay.id}`,
                date: newPayment.date,
                description: `Payment for Invoice ${invoiceToPay.id}`,
                splits: [
                    { id: 1, accountId: cashAccount.id, debit: newPayment.amount, credit: 0, description: 'Cash received' },
                    { id: 2, accountId: arAccount.id, debit: 0, credit: newPayment.amount, description: 'Accounts Receivable' },
                ]
            };
            addDocument('journalEntries', journalEntry, batch);

            // Update Account Balances
            updateDocument('accounts', cashAccount.id, { balance: (cashAccount.balance || 0) + newPayment.amount }, batch);
            updateDocument('accounts', arAccount.id, { balance: (arAccount.balance || 0) - newPayment.amount }, batch);
        });

        toast({ title: 'Success', description: `Payment of ₱${paymentFormData.amount.toLocaleString()} for invoice ${invoiceToPay.id} has been recorded. Accounting journals updated.` });
        setIsRecordPaymentOpen(false);
    };

    const handleDeleteItem = async () => {
        if (!itemToDelete) return;
        await deleteDocument('invoices', itemToDelete.id);
        toast({ variant: 'destructive', title: 'Invoice Deleted', description: `Invoice ${itemToDelete.id} has been removed.` });
        setItemToDelete(null);
    };

    const handleSaveSettings = () => {
        setDocument('invoiceSettings', 'main', invoiceSettings);
        toast({
            title: "Settings Saved",
            description: "Your invoice settings have been updated.",
        });
    };

    const handleSettingsChange = (field: keyof InvoiceSettings, value: string | number) => {
        setInvoiceSettings(prev => ({ ...prev, [field]: value }));
    }

    const handleTemplateSettingChange = (field: keyof InvoiceTemplateSettings, value: string | boolean) => {
        setTemplateSettings(prev => ({ ...prev, [field]: value }));
    };

    const handleCompanyDetailsChange = (field: keyof SystemSettings, value: string) => {
        setSystemSettings(prev => ({ ...prev, [field]: value }));
    }

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, field: 'companyLogo' | 'preparedBySignature') => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            const dataUrl = event.target?.result as string;
            if (field === 'companyLogo') {
                setSystemSettings(prev => ({ ...prev, companyLogo: dataUrl }));
            } else {
                setTemplateSettings(prev => ({ ...prev, preparedBySignature: dataUrl }));
            }
        };
        reader.readAsDataURL(file);
    };

    const handleSaveTemplate = () => {
        updateDocument('invoiceTemplateSettings', 'main', templateSettings);
        updateDocument('settings', 'main', {
            companyName: systemSettings.companyName,
            companyLogo: systemSettings.companyLogo,
            companyAddress: systemSettings.companyAddress,
            companyPhone: systemSettings.companyPhone,
            companyEmail: systemSettings.companyEmail,
            companyWebsite: systemSettings.companyWebsite
        });

        toast({
            title: "Template Saved",
            description: "Your invoice template and company branding have been updated globally.",
        });
    };

    const handleViewInvoice = (invoice: Invoice) => {
        const relatedSO = (salesOrders || []).find(so => so.orderNumber === invoice.soId);
        setSelectedInvoice({ ...invoice, salesOrder: relatedSO });
        setIsViewModalOpen(true);
    };

    const handlePrint = async () => {
        const node = poRef.current;
        if (!node) {
            toast({ variant: "destructive", title: "Error", description: "Could not find the content to print." });
            return;
        }
        try {
            const dataUrl = await htmlToImage.toJpeg(node, { quality: 1.0, backgroundColor: '#ffffff', pixelRatio: 2 });
            const { default: jsPDF } = await import('jspdf');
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
        if (!selectedInvoice || !clients) return;
        const customer = clients.find(c => c.companyName === selectedInvoice.customerName);
        if (!customer?.email) {
            toast({ variant: 'destructive', title: 'Missing Email', description: "This customer does not have an email address on file." });
            return;
        }

        setIsSendingEmail(true);
        const { id: toastId, update } = toast({
            title: <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /><span>Sending Email...</span></div>,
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
            console.error("Email sending failed:", error);
            update({ id: toastId, variant: 'destructive', title: 'Email Failed', description: 'Could not send the email.' });
        } finally {
            setIsSendingEmail(false);
        }
    };

    const handleSendPaymentReminder = async (invoice: Invoice) => {
        const customer = (clients || []).find(c => c.companyName === invoice.customerName);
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
        const customer = (clients || []).find(c => c.companyName === invoice.customerName);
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

    const unInvoicedShippedOrders = useMemo(() => {
        const invoicedSoIds = new Set(invoices.map(inv => inv.soId));
        return (salesOrders || []).filter(so => so.status === 'Shipped' && !invoicedSoIds.has(so.orderNumber));
    }, [salesOrders, invoices]);

    const handleCreateInvoiceFromSO = () => {
        if (selectedSoId) {
            const so = salesOrders.find(s => s.id === selectedSoId);
            if (so) {
                handleOpenInvoiceDialog('add', so);
                setIsSelectSoOpen(false);
            }
        }
    };

    const handleProofUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
        if (!validTypes.includes(file.type)) {
            toast({ variant: 'destructive', title: 'Invalid File Type', description: 'Please upload an image (JPG, PNG, WebP) or PDF file.' });
            return;
        }

        if (file.size > 5 * 1024 * 1024) { // 5MB limit
            toast({ variant: 'destructive', title: 'File Too Large', description: 'Please upload a file smaller than 5MB.' });
            return;
        }

        setIsUploading(true);
        setPaymentFormData(prev => ({ ...prev, proofDataUrl: '', proofSize: 0 }));

        const reader = new FileReader();
        reader.onload = (event) => {
            const dataUrl = event.target?.result as string;

            if (file.type.startsWith('image/')) {
                const img = document.createElement('img');
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const MAX_WIDTH = 1024;
                    const MAX_HEIGHT = 1024;
                    let width = img.width;
                    let height = img.height;

                    if (width > height) {
                        if (width > MAX_WIDTH) {
                            height *= MAX_WIDTH / width;
                            width = MAX_WIDTH;
                        }
                    } else {
                        if (height > MAX_HEIGHT) {
                            height *= MAX_HEIGHT / height;
                            width = MAX_HEIGHT;
                        }
                    }
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx?.drawImage(img, 0, 0, width, height);

                    const webpDataUrl = canvas.toDataURL('image/webp', 0.85);
                    const sizeInBytes = atob(webpDataUrl.split(',')[1]).length;

                    setPaymentFormData(prev => ({ ...prev, proofDataUrl: webpDataUrl, proofSize: sizeInBytes }));
                    setIsUploading(false);
                    toast({ title: 'Upload Successful', description: `Image optimized to WebP (${(sizeInBytes / 1024).toFixed(1)}KB).` });
                };
                img.src = dataUrl;
            } else { // Handle PDF
                setPaymentFormData(prev => ({ ...prev, proofDataUrl: dataUrl, proofSize: file.size }));
                setIsUploading(false);
                toast({ title: 'Upload Successful', description: `PDF uploaded (${(file.size / 1024).toFixed(1)}KB).` });
            }
        };
        reader.readAsDataURL(file);
    };

    const handleOpenPaymentsLog = (invoice: Invoice) => {
        const customer = clients.find(c => c.companyName === invoice.customerName);
        if (customer) {
            setSelectedCustomerForLog(customer);
            setIsPaymentsLogOpen(true);
        } else {
            toast({ variant: 'destructive', title: 'Customer not found' });
        }
    };

    const customerFinancials = useMemo(() => {
        if (!selectedCustomerForLog) return { totalToPay: 0, totalPaid: 0, history: [], lastUnpaidInvoice: null };

        const customerInvoices = invoices.filter(inv => inv.customerName === selectedCustomerForLog.companyName);

        const totalToPay = customerInvoices.reduce((sum, inv) => sum + getInvoiceGrandTotal(inv), 0);

        const history = customerInvoices
            .flatMap(inv => (inv.payments || []).map(p => ({ ...p, invoiceId: inv.id })))
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

        const totalPaid = history.reduce((sum, p) => sum + p.amount, 0);

        const lastUnpaidInvoice = customerInvoices
            .filter(inv => inv.status !== 'Paid')
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];


        return { totalToPay, totalPaid, history, lastUnpaidInvoice };
    }, [selectedCustomerForLog, invoices]);


    return (
        <>
            <Tabs defaultValue="invoicing" className="space-y-4">
                <TabsList>
                    <TabsTrigger value="invoicing">Invoicing</TabsTrigger>
                    <TabsTrigger value="template">Invoice Template</TabsTrigger>
                    <TabsTrigger value="settings">Invoice Settings</TabsTrigger>
                </TabsList>
                <TabsContent value="invoicing" className="space-y-4">
                    <div className="flex justify-end gap-2">
                        <Button onClick={() => setIsSelectSoOpen(true)}>Create Invoice from SO</Button>
                        <Button onClick={() => handleOpenInvoiceDialog('add')}>
                            <PlusCircle className='mr-2 h-4 w-4' />
                            Create Manual Invoice
                        </Button>
                    </div>

                    <div className="grid auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-4">
                        <StatCard title="Total Invoices" value={kpiData.totalInvoicesThisMonth} icon={FileText} description="Invoices created this month." color="text-primary" />
                        <StatCard title="Total Invoiced" value={"₱" + kpiData.totalInvoiced.toLocaleString("en-US", { minimumFractionDigits: 0 })} icon={Receipt} description="Total value of invoices issued." color="text-info" />
                        <StatCard title="Paid Amount" value={"₱" + kpiData.paidAmount.toLocaleString("en-US", { minimumFractionDigits: 0 })} icon={CheckCircle2} description="Payments collected to date." color="text-success" />
                        <StatCard title="Overdue Amount" value={"₱" + kpiData.overdueAmount.toLocaleString("en-US", { minimumFractionDigits: 0 })} icon={AlertTriangle} description="Invoices past their due date." color="text-destructive" />
                    </div>

                    <Card>
                        <CardHeader>
                            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                                <div>
                                    <CardTitle>Invoices</CardTitle>
                                    <CardDescription>Manage your customer invoices and payments</CardDescription>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="relative">
                                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            placeholder="Search by Invoice ID or customer..."
                                            className="pl-8"
                                            value={searchTerm}
                                            onChange={e => setSearchTerm(e.target.value)}
                                        />
                                    </div>
                                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                                        <SelectTrigger className="w-[180px]">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="All Status">All Status</SelectItem>
                                            <SelectItem value="Draft">Draft</SelectItem>
                                            <SelectItem value="Sent">Sent</SelectItem>
                                            <SelectItem value="Paid">Paid</SelectItem>
                                            <SelectItem value="Overdue">Overdue</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Button variant="outline">Export</Button>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Customer</TableHead>
                                        <TableHead>Invoice ID</TableHead>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Due Date</TableHead>
                                        <TableHead>Amount</TableHead>
                                        <TableHead>Payment</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredInvoices.map((invoice) => {
                                        const client = clients.find(c => c.companyName === invoice.customerName);
                                        const so = salesOrders.find(s => s.orderNumber === invoice.soId);
                                        const paymentSummary = getInvoicePaymentSummary(invoice);
                                        return (
                                            <TableRow key={invoice.id}>
                                                <TableCell>
                                                    <div className="flex items-center gap-3">
                                                        <Avatar>
                                                            <AvatarImage src={client?.avatar} />
                                                            <AvatarFallback>{(client?.companyName || '').split(' ').map(n => n[0]).join('')}</AvatarFallback>
                                                        </Avatar>
                                                        <div>
                                                            <div className="font-semibold">{invoice.customerName}</div>
                                                            <div className="text-xs text-muted-foreground">P.O. No: {so?.customerPoNumber || 'N/A'}</div>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <div className="font-medium">{invoice.id}</div>
                                                    <div className="text-xs text-muted-foreground">SO: {invoice.soId}</div>
                                                </TableCell>
                                                <TableCell>{format(parseISO(invoice.date), 'M/dd/yyyy')}</TableCell>
                                                <TableCell>
                                                    {format(parseISO(invoice.dueDate), 'M/dd/yyyy')}
                                                </TableCell>
                                                <TableCell>₱{getInvoiceGrandTotal(invoice).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell>
                                                    <Badge variant="outline" className={getStatusBadgeVariant(invoice.status)}>
                                                        {invoice.status}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuItem onClick={() => handleViewInvoice(invoice)}><Eye className="mr-2 h-4 w-4" /> View/Print Invoice</DropdownMenuItem>
                                                            <DropdownMenuItem onClick={() => handleSendInvoice(invoice.id)} disabled={invoice.status !== 'Draft'}><Send className="mr-2 h-4 w-4" /> Send Invoice</DropdownMenuItem>
                                                            {paymentSummary.balanceDue > 0 && invoice.status !== 'Draft' && invoice.status !== 'Cancelled' && (
                                                                <DropdownMenuItem onClick={() => handleSendPaymentReminder(invoice)} disabled={paymentEmailAction === `reminder-${invoice.id}`}><Bell className="mr-2 h-4 w-4" /> Send Payment Reminder</DropdownMenuItem>
                                                            )}
                                                            {paymentSummary.latestPayment && (
                                                                <DropdownMenuItem onClick={() => handleSendPaymentReceipt(invoice)} disabled={paymentEmailAction === `receipt-${invoice.id}`}><Receipt className="mr-2 h-4 w-4" /> Send Payment Receipt</DropdownMenuItem>
                                                            )}
                                                            <DropdownMenuItem onClick={() => handleOpenRecordPayment(invoice)} disabled={invoice.status === 'Paid'}><DollarSign className="mr-2 h-4 w-4" /> Record Payment</DropdownMenuItem>
                                                            <DropdownMenuSeparator />
                                                            <DropdownMenuItem onClick={() => handleOpenInvoiceDialog('edit', invoice)}><Edit className="mr-2 h-4 w-4" /> Edit</DropdownMenuItem>
                                                            <DropdownMenuItem onClick={() => setItemToDelete(invoice)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete Invoice</DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
                <TabsContent value="template">
                    <Card>
                        <CardHeader>
                            <div className="flex justify-between items-center">
                                <div>
                                    <CardTitle>Invoice Template Customizer</CardTitle>
                                    <CardDescription>Changes made here will be reflected on all generated invoices. Click Save to apply.</CardDescription>
                                </div>
                                <Button onClick={handleSaveTemplate}><Save className="mr-2 h-4 w-4" /> Save Template</Button>
                            </div>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                            <div className="lg:col-span-1 space-y-6">
                                <Card>
                                    <CardHeader><CardTitle className="text-lg">Appearance & Content</CardTitle></CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="accent-color">Accent Color</Label>
                                            <div className="flex items-center gap-2">
                                                <Input id="accent-color" type="color" value={templateSettings.accentColor || ''} onChange={e => handleTemplateSettingChange('accentColor', e.target.value)} className="w-12 h-10 p-1" />
                                                <Input value={templateSettings.accentColor || ''} onChange={e => handleTemplateSettingChange('accentColor', e.target.value)} className="flex-1" />
                                            </div>
                                        </div>
                                        <div className="flex items-center justify-between"><Label htmlFor="show-due-date">Show Due Date</Label><Switch id="show-due-date" checked={templateSettings.showDueDate} onCheckedChange={c => handleTemplateSettingChange('showDueDate', c)} /></div>
                                        <div className="flex items-center justify-between"><Label htmlFor="show-notes">Show Notes Section</Label><Switch id="show-notes" checked={templateSettings.showNotes} onCheckedChange={c => handleTemplateSettingChange('showNotes', c)} /></div>
                                        <div className="flex items-center justify-between"><Label htmlFor="show-vat">Show VAT Breakdown</Label><Switch id="show-vat" checked={templateSettings.showVatBreakdown} onCheckedChange={c => handleTemplateSettingChange('showVatBreakdown', c)} /></div>
                                    </CardContent>
                                </Card>
                                <Card>
                                    <CardHeader><CardTitle className="text-lg">Company Details</CardTitle></CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="space-y-2">
                                            <Label>Invoice & Purchase Order Logo</Label>
                                            <div className="flex items-center gap-4">
                                                <Avatar className="h-16 w-16 rounded-md">
                                                    <AvatarImage src={systemSettings.invoiceLogo} />
                                                    <AvatarFallback className="rounded-md">YMP</AvatarFallback>
                                                </Avatar>
                                                <Button variant="outline" className="w-full" onClick={() => { }}>
                                                    <Upload className="mr-2 h-4 w-4" /> Upload
                                                </Button>
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="company-name">Company Name</Label>
                                            <Input id="company-name" value={systemSettings.companyName || ''} onChange={e => handleCompanyDetailsChange('companyName', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="company-address">Address</Label>
                                            <Textarea id="company-address" value={systemSettings.companyAddress || ''} onChange={e => handleCompanyDetailsChange('companyAddress', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="company-phone">Phone</Label>
                                            <Input id="company-phone" value={systemSettings.companyPhone || ''} onChange={e => handleCompanyDetailsChange('companyPhone', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="company-email">Email</Label>
                                            <Input id="company-email" value={systemSettings.companyEmail || ''} onChange={e => handleCompanyDetailsChange('companyEmail', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="company-website">Website</Label>
                                            <Input id="company-website" value={systemSettings.companyWebsite || ''} onChange={e => handleCompanyDetailsChange('companyWebsite', e.target.value)} />
                                        </div>
                                    </CardContent>
                                </Card>
                                <Card>
                                    <CardHeader><CardTitle className="text-lg">Footer Settings</CardTitle></CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="preparedByLabel">"Prepared by" Label</Label>
                                            <Input id="preparedByLabel" value={templateSettings.preparedByLabel || ''} onChange={e => handleTemplateSettingChange('preparedByLabel', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="preparedByName">Name</Label>
                                            <Input id="preparedByName" value={templateSettings.preparedByName || ''} onChange={e => handleTemplateSettingChange('preparedByName', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="receivedByLabel">"Received by" Label</Label>
                                            <Input id="receivedByLabel" value={templateSettings.receivedByLabel || ''} onChange={e => handleTemplateSettingChange('receivedByLabel', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="receivedByName">Name</Label>
                                            <Input id="receivedByName" value={templateSettings.receivedByName || ''} onChange={e => handleTemplateSettingChange('receivedByName', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="verifiedByLabel">"Verified by" Label</Label>
                                            <Input id="verifiedByLabel" value={templateSettings.verifiedByLabel || ''} onChange={e => handleTemplateSettingChange('verifiedByLabel', e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="verifiedByName">Name</Label>
                                            <Input id="verifiedByName" value={templateSettings.verifiedByName || ''} onChange={e => handleTemplateSettingChange('verifiedByName', e.target.value)} />
                                        </div>
                                    </CardContent>
                                </Card>
                            </div>
                            <div className="lg:col-span-2">
                                {/* Preview component will go here */}
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>
                <TabsContent value="settings">
                    <Card>
                        <CardHeader>
                            <CardTitle>Invoice Settings</CardTitle>
                            <CardDescription>Configure default payment terms, numbering, and other invoice settings.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="max-w-md space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="default-payment-terms">Default Payment Terms</Label>
                                    <Select value={invoiceSettings.defaultPaymentTerms} onValueChange={v => handleSettingsChange('defaultPaymentTerms', v)}>
                                        <SelectTrigger id="default-payment-terms">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="COD">Cash on Delivery (COD)</SelectItem>
                                            <SelectItem value="Net 15">Net 15 Days</SelectItem>
                                            <SelectItem value="Net 30">Net 30 Days</SelectItem>
                                            <SelectItem value="Net 45">Net 45 Days</SelectItem>
                                            <SelectItem value="Net 60">Net 60 Days</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <p className="text-xs text-muted-foreground">This will be the default for all new invoices.</p>
                                </div>
                            </div>
                            <div className="max-w-md space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="invoice-prefix">Invoice Prefix</Label>
                                    <Input id="invoice-prefix" value={invoiceSettings.invoicePrefix} onChange={e => handleSettingsChange('invoicePrefix', e.target.value)} />
                                    <p className="text-xs text-muted-foreground">The prefix for all generated invoice numbers (e.g., INV-).</p>
                                </div>
                            </div>
                            <div className="max-w-md space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="next-invoice-number">Next Invoice Number (Annual)</Label>
                                    <Input id="next-invoice-number" type="number" value={invoiceSettings.nextInvoiceNumber} onChange={e => handleSettingsChange('nextInvoiceNumber', Number(e.target.value))} />
                                    <p className="text-xs text-muted-foreground">The system will auto-increment from this number. Resets annually.</p>
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="default-notes">Default Notes / Footer</Label>
                                <Textarea id="default-notes" value={invoiceSettings.defaultNotes} onChange={e => handleSettingsChange('defaultNotes', e.target.value)} placeholder="e.g., Bank details for payment..." />
                                <p className="text-xs text-muted-foreground">This text will appear on the bottom of every new invoice.</p>
                            </div>
                        </CardContent>
                        <CardFooter>
                            <Button onClick={handleSaveSettings}>Save Settings</Button>
                        </CardFooter>
                    </Card>
                </TabsContent>
            </Tabs>

            <Dialog open={dialogMode === 'addInvoice' || dialogMode === 'editInvoice'} onOpenChange={handleCloseDialog}>
                <DialogContent className="max-w-5xl">
                    <DialogHeader>
                        <DialogTitle>{dialogMode === 'addInvoice' ? 'Create New Invoice' : 'Edit Invoice'}</DialogTitle>
                    </DialogHeader>
                    <div className="max-h-[70vh] overflow-y-auto pr-4">
                        {invoiceFormData && (
                            <div className="space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <Card>
                                        <CardHeader><CardTitle>Customer Details</CardTitle></CardHeader>
                                        <CardContent className="space-y-4 text-sm">
                                            <div className="space-y-2">
                                                <RequiredLabel htmlFor="customer-select">Customer</RequiredLabel>
                                                <Select
                                                    value={invoiceFormData.customerId}
                                                    onValueChange={v => handleInvoiceFormChange('customerId', v)}
                                                    disabled={dialogMode === 'editInvoice'}
                                                >
                                                    <SelectTrigger id="customer-select"><SelectValue placeholder="Select a customer" /></SelectTrigger>
                                                    <SelectContent>
                                                        {customers.map(c => <SelectItem key={c.id} value={c.id}>{c.companyName}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            {selectedInvoiceCustomerDetails && (
                                                <div className="space-y-1 pt-2 border-t">
                                                    <p><span className="font-semibold text-muted-foreground">Contact:</span> {selectedInvoiceCustomerDetails.contactName}</p>
                                                    <p><span className="font-semibold text-muted-foreground">Phone:</span> {selectedInvoiceCustomerDetails.phone}</p>
                                                    <p><span className="font-semibold text-muted-foreground">TIN:</span> {selectedInvoiceCustomerDetails.taxNumber || 'N/A'}</p>
                                                    <p><span className="font-semibold text-muted-foreground">Email:</span> {selectedInvoiceCustomerDetails.email}</p>
                                                    <p><span className="font-semibold text-muted-foreground">Address:</span> {selectedInvoiceCustomerDetails.billingAddress?.address}</p>
                                                </div>
                                            )}
                                        </CardContent>
                                    </Card>
                                    <Card>
                                        <CardHeader><CardTitle>Invoice Details</CardTitle></CardHeader>
                                        <CardContent className="space-y-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="invoiceId">Invoice ID</Label>
                                                <Input id="invoiceId" value={invoiceFormData.invoiceId} onChange={e => handleInvoiceFormChange('invoiceId', e.target.value)} />
                                            </div>
                                            <div className="space-y-2">
                                                <Label>Invoice Date</Label>
                                                <Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start text-left font-normal">{invoiceFormData?.invoiceDate ? format(invoiceFormData.invoiceDate, "PPP") : <span>dd/mm/yyyy</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={invoiceFormData.invoiceDate} onSelect={(d) => handleInvoiceFormChange('invoiceDate', d)} /></PopoverContent></Popover>
                                            </div>
                                            <div className="space-y-2">
                                                <Label>Due Date</Label>
                                                <Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start text-left font-normal">{invoiceFormData?.dueDate ? format(invoiceFormData.dueDate, "PPP") : <span>dd/mm/yyyy</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={invoiceFormData.dueDate} onSelect={(d) => handleInvoiceFormChange('dueDate', d)} /></PopoverContent></Popover>
                                            </div>
                                        </CardContent>
                                    </Card>
                                </div>

                                <Card>
                                    <CardHeader><CardTitle>Invoice Items</CardTitle></CardHeader>
                                    <CardContent>
                                        <div className="border rounded-lg">
                                            <Table>
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead className="w-2/5">Description</TableHead>
                                                        <TableHead>Quantity</TableHead>
                                                        <TableHead>Unit Price</TableHead>
                                                        <TableHead>VAT Type</TableHead>
                                                        <TableHead className="text-right">Total</TableHead>
                                                        <TableHead className="w-[50px]"></TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {invoiceFormData?.items.map(item => (
                                                        <TableRow key={item.id}>
                                                            <TableCell><Input value={item.description || ''} onChange={e => handleInvoiceItemChange(item.id, 'description', e.target.value)} /></TableCell>
                                                            <TableCell><Input type="number" value={item.quantity || 0} onChange={e => handleInvoiceItemChange(item.id, 'quantity', e.target.valueAsNumber)} /></TableCell>
                                                            <TableCell><Input type="number" value={item.unitPrice || 0} onChange={e => handleInvoiceItemChange(item.id, 'unitPrice', e.target.valueAsNumber)} /></TableCell>
                                                            <TableCell>
                                                                <Select value={item.vatType} onValueChange={v => handleInvoiceItemChange(item.id, 'vatType', v)}>
                                                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                                                    <SelectContent>
                                                                        <SelectItem value="Vatable">Vatable</SelectItem>
                                                                        <SelectItem value="VAT-Exempt">VAT-Exempt</SelectItem>
                                                                        <SelectItem value="Zero-Rated">Zero-Rated</SelectItem>
                                                                    </SelectContent>
                                                                </Select>
                                                            </TableCell>
                                                            <TableCell className="text-right">₱{(item.quantity * item.unitPrice).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                            <TableCell><Button variant="ghost" size="icon" onClick={() => removeInvoiceItem(item.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                        </div>
                                        <Button variant="outline" onClick={addInvoiceItem} className="mt-4">Add Item</Button>
                                    </CardContent>
                                </Card>
                                <div className="grid grid-cols-2 gap-6 items-start">
                                    <div className="space-y-2">
                                        <Label htmlFor="notes">Notes</Label>
                                        <Textarea id="notes" value={invoiceFormData.notes} onChange={e => handleInvoiceFormChange('notes', e.target.value)} placeholder="Invoice notes or terms" />
                                    </div>
                                    <div className="space-y-2 border p-4 rounded-lg">
                                        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Vatable Sales:</span> <span>₱{vatableSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                        <div className="flex justify-between text-sm"><span className="text-muted-foreground">VAT-Exempt Sales:</span> <span>₱{vatExemptSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Zero-Rated Sales:</span> <span>₱{zeroRatedSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                        <div className="flex justify-between font-semibold border-t pt-2 mt-2"><span >Total Sales:</span> <span>₱{(totalSales).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                        <div className="flex justify-between items-center">
                                            <div className="flex items-center gap-2">
                                                <Label htmlFor="discount-type" className="text-muted-foreground">Discount:</Label>
                                                <Select value={invoiceFormData.discountType} onValueChange={v => handleInvoiceFormChange('discountType', v as 'Fixed' | 'Percentage')}>
                                                    <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="Fixed">Fixed</SelectItem>
                                                        <SelectItem value="Percentage">Percent</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <Input type="number" value={invoiceFormData.discountValue || 0} onChange={e => handleInvoiceFormChange('discountValue', Number(e.target.value))} className="h-7 w-24 text-right" />
                                        </div>
                                        <div className="flex justify-between"><span className="text-muted-foreground">VAT (12%):</span> <span>₱{totalVat.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                        <div className="flex justify-between font-bold text-lg border-t pt-2 mt-2"><span >Amount Due:</span> <span>₱{grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                    <DialogFooter className="pt-4 border-t">
                        <Button variant="outline" onClick={handleCloseDialog}>Cancel</Button>
                        <Button onClick={() => handleSaveInvoice('Draft')}>Save Draft</Button>
                        <Button onClick={() => handleSaveInvoice('Sent')}>Save and Send Invoice</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>This will permanently delete the invoice: <span className="font-semibold">{itemToDelete?.id}</span>. This action cannot be undone.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => itemToDelete && deleteDocument('invoices', itemToDelete.id).then(() => {
                            toast({ variant: 'destructive', title: 'Invoice Deleted' });
                            setItemToDelete(null);
                        })} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={isRecordPaymentOpen} onOpenChange={setIsRecordPaymentOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Record Payment</DialogTitle>
                        <DialogDescription>
                            Log a payment for invoice <span className="font-semibold">{invoiceToPay?.id}</span>.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Total Amount Due</Label>
                                <Input
                                    readOnly
                                    value={`₱${((invoiceToPay?.totalAmount || 0) + (invoiceToPay?.vat || 0)).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                                    className="font-semibold bg-muted"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="payment-amount">Payment Amount</Label>
                                <Input id="payment-amount" type="number" value={paymentFormData.amount} onChange={e => setPaymentFormData(prev => ({ ...prev, amount: e.target.valueAsNumber }))} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="payment-date">Payment Date</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button
                                            variant={"outline"}
                                            className={cn("w-full justify-start text-left font-normal", !paymentFormData.date && "text-muted-foreground")}
                                        >
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {paymentFormData.date ? format(paymentFormData.date, "PPP") : <span>Pick a date</span>}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={paymentFormData.date} onSelect={(d) => d && setPaymentFormData(prev => ({ ...prev, date: d }))} initialFocus />
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="payment-method">Payment Method</Label>
                                <Select value={paymentFormData.method} onValueChange={(v) => setPaymentFormData(prev => ({ ...prev, method: v }))}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                                        <SelectItem value="Cash">Cash</SelectItem>
                                        <SelectItem value="Check">Check</SelectItem>
                                        <SelectItem value="Other">Other</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="transaction-proof">Proof of Payment (Optional, Max 5MB)</Label>
                            <Input id="transaction-proof" type="file" ref={transactionProofRef} accept="image/*,application/pdf" onChange={handleProofUpload} />
                        </div>
                        {isUploading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /><span>Processing file...</span></div>}
                        {paymentFormData.proofDataUrl && !isUploading && (
                            <div className="space-y-2">
                                <Label>File Preview</Label>
                                {paymentFormData.proofDataUrl.startsWith('data:image/') ? (
                                    <div className="flex items-center gap-4">
                                        <Image src={paymentFormData.proofDataUrl} alt="Proof of payment preview" width={150} height={150} className="rounded-md border object-contain" />
                                        {paymentFormData.proofSize > 0 && (
                                            <div className="text-sm text-muted-foreground">
                                                <p>Optimized to WEBP</p>
                                                <p className="font-semibold text-foreground">{(paymentFormData.proofSize / 1024).toFixed(1)} KB</p>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="text-sm p-3 border rounded-md bg-muted">
                                        <p>PDF uploaded: {(paymentFormData.proofSize / 1024).toFixed(1)} KB</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsRecordPaymentOpen(false)}>Cancel</Button>
                        <Button onClick={handleConfirmPayment} disabled={isUploading}>
                            Confirm Payment
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isSelectSoOpen} onOpenChange={setIsSelectSoOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Create Invoice from Sales Order</DialogTitle>
                        <DialogDescription>
                            Select a shipped sales order to generate an invoice.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="so-select">Shipped Sales Orders</Label>
                            <Select onValueChange={setSelectedSoId} value={selectedSoId}>
                                <SelectTrigger id="so-select">
                                    <SelectValue placeholder="Select an order..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {unInvoicedShippedOrders.length > 0 ? (
                                        unInvoicedShippedOrders.map(so => (
                                            <SelectItem key={so.id} value={so.id}>
                                                {so.orderNumber} - {so.customerName}
                                            </SelectItem>
                                        ))
                                    ) : (
                                        <SelectItem value="none" disabled>No orders ready for invoicing.</SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsSelectSoOpen(false)}>Cancel</Button>
                        <Button onClick={handleCreateInvoiceFromSO} disabled={!selectedSoId}>Create Invoice</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isViewModalOpen} onOpenChange={setIsViewModalOpen}>
                <DialogContent className="sm:max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>Invoice Details</DialogTitle>
                    </DialogHeader>
                    <div className="max-h-[70vh] overflow-y-auto pr-4">
                        <PayslipView
                            ref={poRef}
                            payslip={selectedInvoice}
                            employee={clients?.find(c => c.companyName === selectedInvoice?.customerName)}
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
                        {selectedInvoice && selectedInvoice.status !== 'Draft' && selectedInvoice.status !== 'Cancelled' && getInvoicePaymentSummary(selectedInvoice).balanceDue > 0 && (
                            <Button variant="outline" onClick={() => handleSendPaymentReminder(selectedInvoice)} disabled={paymentEmailAction === `reminder-${selectedInvoice.id}`}>
                                {paymentEmailAction === `reminder-${selectedInvoice.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bell className="mr-2 h-4 w-4" />}
                                Send Reminder
                            </Button>
                        )}
                        {selectedInvoice && getInvoicePaymentSummary(selectedInvoice).latestPayment && (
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
                                <p className="font-bold">₱{customerFinancials.totalToPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                            </div>
                            <div className="p-4 bg-green-50 text-green-700 rounded-lg">
                                <p className="text-sm font-semibold">Total Paid</p>
                                <p className="font-bold">₱{customerFinancials.totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                            </div>
                            <div className="p-4 bg-red-50 text-red-700 rounded-lg">
                                <p className="text-sm font-semibold">Balance to Pay</p>
                                <p className="font-bold">₱{(customerFinancials.totalToPay - customerFinancials.totalPaid).toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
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
                                {customerFinancials.lastUnpaidInvoice && (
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
                        {customerFinancials.lastUnpaidInvoice && (
                            <Button onClick={() => {
                                handleOpenRecordPayment(customerFinancials.lastUnpaidInvoice!);
                                setIsPaymentsLogOpen(false);
                            }}>
                                Record Payment
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
