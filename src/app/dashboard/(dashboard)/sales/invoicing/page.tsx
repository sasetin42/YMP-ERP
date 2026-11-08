
'use client';

import { SalesOrderTab } from "@/components/sales-order-tab";
import React, { useState, useMemo, useRef, useCallback } from 'react';
import { Toaster } from '@/components/ui/toaster';
import { useCollection, addDocument, updateDocument, deleteDocument, writeBatchOperation, setDocument } from '@/lib/firestore';
import type { Invoice, SalesOrder, LineItem } from '@/lib/data';
import type { Client } from '@/components/customer-tab';
import type { InventoryItem } from '@/lib/inventoryData';
import type { Account } from '@/lib/chartOfAccountsData';
import { getDb } from '@/lib/firebase/config';
import { useToast } from '@/hooks/use-toast';
import { format, addDays } from 'date-fns';
import { InvoicingTab } from '@/components/invoicing-tab';
import { accountingService } from '@/lib/services/accounting';
import type { JournalSplit } from '@/lib/journalData';
import { getInvoiceGrandTotal } from '@/lib/invoice-totals';

type VatType = 'Vatable' | 'VAT-Exempt' | 'Zero-Rated';


export interface InvoiceFormData {
  id?: string;
  invoiceId: string;
  customerId: string;
  salesOrderId?: string;
  invoiceDate: Date | undefined;
  dueDate: Date | undefined;
  items: LineItem[];
  notes: string;
  discountType: 'Fixed' | 'Percentage';
  discountValue: number;
  status: 'Draft' | 'Sent' | 'Paid' | 'Overdue';
}


export default function InvoicingPage() {
    const { data: invoices, loading: loadingInvoices } = useCollection<Invoice>('invoices');
    const { data: salesOrders, loading: loadingSalesOrders } = useCollection<SalesOrder>('salesOrders');
    const { data: clients, loading: loadingClients } = useCollection<Client>('clients');
    const { data: inventory, loading: loadingInventory } = useCollection<InventoryItem>('inventory');
    const { data: chartOfAccounts, loading: loadingAccounts } = useCollection<Account>('accounts');
    const { data: settingsData } = useCollection<any>('invoiceSettings');
    
    const [dialogMode, setDialogMode] = useState<'addInvoice' | 'editInvoice' | null>(null);
    const [invoiceFormData, setInvoiceFormData] = useState<InvoiceFormData | null>(null);
    const [isSaving, setIsSaving] = useState(false);

    const { toast } = useToast();
    
    const invoiceSettings = useMemo(() => settingsData?.find(s => s.id === 'main') || {}, [settingsData]);

    const handleOpenInvoiceDialog = useCallback((mode: 'add' | 'edit', data?: any) => {
        setDialogMode(mode === 'add' ? 'addInvoice' : 'editInvoice');
        const nextInvoiceNumber = (invoiceSettings.nextInvoiceNumber || 0) + 1;
        const generatedId = `${invoiceSettings.invoicePrefix || 'INV-'}${new Date().getFullYear()}-${String(nextInvoiceNumber).padStart(3, '0')}`;
        const invoiceDate = new Date();

        if (mode === 'add' && data) { // Coming from Sales Order
             const customer = (clients || []).find(c => c.companyName === data.customerName);
             const paymentTermsDays = parseInt(customer?.paymentTerms.split(' ')[1] || '0', 10);
             
             setInvoiceFormData({
                invoiceId: generatedId,
                customerId: customer?.id || '',
                salesOrderId: data.orderNumber,
                invoiceDate: invoiceDate,
                dueDate: addDays(invoiceDate, isNaN(paymentTermsDays) ? 0 : paymentTermsDays),
                items: data.items.map((item: any) => ({
                    id: Date.now() + Math.random(),
                    description: item.name,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    vatType: 'Vatable',
                })),
                notes: '',
                discountType: 'Fixed',
                discountValue: 0,
                status: 'Draft',
            });
        } else if (mode === 'add' && !data) { // Manual Invoice Creation
            setInvoiceFormData({
                invoiceId: generatedId,
                customerId: '',
                salesOrderId: 'N/A',
                invoiceDate: invoiceDate,
                dueDate: addDays(invoiceDate, 30), // Default due date
                items: [{ id: Date.now(), description: '', quantity: 1, unitPrice: 0, vatType: 'Vatable' }],
                notes: invoiceSettings.defaultNotes || '',
                discountType: 'Fixed',
                discountValue: 0,
                status: 'Draft',
            });
        } else if (mode === 'edit' && data) {
            const customer = (clients || []).find(c => c.companyName === data.customerName);
            setInvoiceFormData({
                ...data,
                customerId: customer?.id || '',
                invoiceDate: new Date(data.date),
                dueDate: new Date(data.dueDate),
            });
        }
    }, [clients, invoiceSettings]);

    const handleCloseDialog = useCallback(() => {
        setDialogMode(null);
        setInvoiceFormData(null);
    }, []);

    const handleInvoiceFormChange = useCallback((field: keyof InvoiceFormData, value: any) => {
        setInvoiceFormData(prev => prev ? { ...prev, [field]: value } : null);
    }, []);

    const handleInvoiceItemChange = useCallback((itemId: number, field: keyof LineItem, value: string | number) => {
        setInvoiceFormData(prev => {
            if (!prev) return null;
            const newItems = prev.items.map(item => item.id === itemId ? { ...item, [field]: value } : item);
            return { ...prev, items: newItems };
        });
    }, []);

    const addInvoiceItem = useCallback(() => {
        setInvoiceFormData(prev => {
            if (!prev) return null;
            const newItem: LineItem = { id: Date.now(), description: '', quantity: 1, unitPrice: 0, vatType: 'Vatable' };
            return { ...prev, items: [...prev.items, newItem] };
        });
    }, []);

    const removeInvoiceItem = useCallback((itemId: number) => {
        setInvoiceFormData(prev => {
            if (!prev) return null;
            const newItems = prev.items.filter(item => item.id !== itemId);
            return { ...prev, items: newItems };
        });
    }, []);
    
    const { totalSales, discountAmount, totalVat, grandTotal, vatableSales, vatExemptSales, zeroRatedSales } = useMemo(() => {
        if (!invoiceFormData) return { totalSales: 0, discountAmount: 0, totalVat: 0, grandTotal: 0, vatableSales: 0, vatExemptSales: 0, zeroRatedSales: 0 };
        
        const vatable = invoiceFormData.items.filter(i => i.vatType === 'Vatable').reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
        const exempt = invoiceFormData.items.filter(i => i.vatType === 'VAT-Exempt').reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
        const zero = invoiceFormData.items.filter(i => i.vatType === 'Zero-Rated').reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);

        const subtotal = vatable + exempt + zero;
        const discountVal = invoiceFormData.discountValue || 0;
        const discountAmt = invoiceFormData.discountType === 'Percentage' ? subtotal * (discountVal / 100) : discountVal;
        const discountedSubtotal = subtotal - discountAmt;
        const discountedVatableSales = vatable - (subtotal > 0 ? (vatable / subtotal) * discountAmt : 0);
        const totalVatAmount = discountedVatableSales * 0.12;
        const grand = discountedSubtotal + totalVatAmount;
        
        return { 
            totalSales: subtotal,
            discountAmount: discountAmt,
            totalVat: totalVatAmount,
            grandTotal: grand,
            vatableSales: vatable,
            vatExemptSales: exempt,
            zeroRatedSales: zero
        };
    }, [invoiceFormData]);
    
    const selectedInvoiceCustomerDetails = useMemo(() => {
        if (!invoiceFormData?.customerId || !clients) return null;
        return clients.find(c => c.id === invoiceFormData.customerId) || null;
    }, [invoiceFormData, clients]);

    const handleSaveInvoice = useCallback(async (status: 'Draft' | 'Sent') => {
        if (!invoiceFormData || !clients) return;
        setIsSaving(true);
        const customer = clients.find(c => c.id === invoiceFormData.customerId);
        if (!customer) {
            toast({ variant: 'destructive', title: 'Error', description: 'Customer not found.'});
            setIsSaving(false);
            return;
        }
        
        const invoiceData = {
            id: invoiceFormData.invoiceId,
            soId: invoiceFormData.salesOrderId || 'N/A',
            customerName: customer.companyName,
            date: format(invoiceFormData.invoiceDate!, 'yyyy-MM-dd'),
            dueDate: format(invoiceFormData.dueDate!, 'yyyy-MM-dd'),
            items: invoiceFormData.items,
            notes: invoiceFormData.notes,
            discountType: invoiceFormData.discountType,
            discountValue: invoiceFormData.discountValue,
            status: status,
            totalAmount: totalSales,
            vat: totalVat,
            discountAmount,
            grandTotal,
            vatableSales,
            vatExemptSales,
            zeroRatedSales,
        };

        const amountDue = getInvoiceGrandTotal(invoiceData);
        const arAccount = chartOfAccounts?.find(a => a.code === '1120' || a.name === 'Accounts Receivable');
        const salesAccount = chartOfAccounts?.find(a => a.code === '6200' || a.name === 'Local Sales');
        const outputVatAccount = chartOfAccounts?.find(a => a.name === 'Output VAT Payable' || a.name.includes('Output VAT'));

        // Do not save an invoice as Sent when its journal entry cannot be
        // balanced. The previous code silently posted an unbalanced entry when
        // the Output VAT account was missing.
        if (status === 'Sent') {
            if (!chartOfAccounts?.length || !arAccount || !salesAccount) {
                toast({ variant: 'destructive', title: 'Accounting Setup Required', description: 'Accounts Receivable and Local Sales accounts are required before an invoice can be sent.' });
                setIsSaving(false);
                return;
            }
            if (totalVat > 0 && !outputVatAccount) {
                toast({ variant: 'destructive', title: 'Accounting Setup Required', description: 'An Output VAT Payable account is required for a VAT invoice.' });
                setIsSaving(false);
                return;
            }
        }

        try {
            await writeBatchOperation(async (batch) => {
                if (dialogMode === 'addInvoice' && invoiceData.id) {
                    setDocument('invoices', invoiceData.id, invoiceData, batch);
                    
                    const nextInvoiceNumber = (invoiceSettings.nextInvoiceNumber || 0) + 1;
                    updateDocument('invoiceSettings', 'main', { nextInvoiceNumber: nextInvoiceNumber }, batch);
                } else if (invoiceFormData.id) {
                    const { id, ...dataToUpdate } = invoiceData;
                    updateDocument('invoices', invoiceFormData.id, { ...dataToUpdate, id: invoiceFormData.invoiceId }, batch);
                }
            });

            if (status === 'Sent' && chartOfAccounts && arAccount && salesAccount) {
                const splits: JournalSplit[] = [
                    { id: 1, accountId: arAccount.id, debit: amountDue, credit: 0, description: `Invoice ${invoiceData.id}` },
                    { id: 2, accountId: salesAccount.id, debit: 0, credit: amountDue - invoiceData.vat, description: `Invoice ${invoiceData.id}` }
                ];

                if (invoiceData.vat > 0 && outputVatAccount) {
                    splits.push({ id: 3, accountId: outputVatAccount.id, debit: 0, credit: invoiceData.vat, description: `VAT for ${invoiceData.id}` });
                }

                // We use a predictable ID for idempotency.
                await accountingService.recordJournalEntry({
                    id: `JE-INV-${invoiceData.id}`,
                    journalNumber: `JE-INV-${invoiceData.id}`,
                    date: invoiceData.date,
                    description: `Sales Invoice ${invoiceData.id}`,
                    splits
                }, chartOfAccounts);
            }

            toast({ title: 'Success', description: `Invoice ${invoiceData.id} saved as ${status}.`});
            handleCloseDialog();
        } catch(e) {
            toast({ variant: 'destructive', title: 'Save Failed', description: 'Could not save invoice.' });
        } finally {
            setIsSaving(false);
        }

    }, [invoiceFormData, clients, toast, handleCloseDialog, totalSales, totalVat, discountAmount, grandTotal, dialogMode, invoiceSettings, vatableSales, vatExemptSales, zeroRatedSales, chartOfAccounts]);
    
    return (
        <div className="space-y-6">
            <InvoicingTab 
                invoices={invoices || []} 
                salesOrders={salesOrders || []} 
                clients={clients || []} 
                handleOpenInvoiceDialog={handleOpenInvoiceDialog}
                dialogMode={dialogMode} 
                handleCloseDialog={handleCloseDialog} 
                invoiceFormData={invoiceFormData} 
                handleInvoiceFormChange={handleInvoiceFormChange}
                handleInvoiceItemChange={handleInvoiceItemChange} 
                addInvoiceItem={addInvoiceItem} 
                removeInvoiceItem={removeInvoiceItem}
                handleSaveInvoice={handleSaveInvoice} 
                selectedInvoiceCustomerDetails={selectedInvoiceCustomerDetails} 
                totalSales={totalSales}
                discountAmount={discountAmount} 
                totalVat={totalVat} 
                grandTotal={grandTotal} 
                vatableSales={vatableSales} 
                vatExemptSales={vatExemptSales} 
                zeroRatedSales={zeroRatedSales}
            />
            <Toaster />
        </div>
    );
}
