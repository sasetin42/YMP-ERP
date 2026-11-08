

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
import { MoreHorizontal, PlusCircle, Trash2, Calendar as CalendarIcon, Search, Download, Eye, Edit, Truck, CheckCircle, Loader2, XCircle, Mail, Printer, FileText } from "lucide-react";
import * as htmlToImage from 'html-to-image';
import jsPDF from 'jspdf';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import type { PurchaseOrder } from '@/lib/data';
import type { Client } from '../customer-tab';
import { addDocument, deleteDocument, updateDocument, useCollection } from '@/lib/firestore';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import { PayslipView } from '../payslip-view';
import React from 'react';
import { sendEmail } from '@/lib/cloudFunctions';


const getStatusBadgeVariant = (status: string) => {
    switch (status.toLowerCase()) {
        case "pending": return "bg-yellow-100 text-yellow-800";
        case "received": return "bg-green-100 text-green-800";
        case "cancelled": return "bg-red-100 text-red-800";
        default: return "secondary";
    }
};

type VatType = 'Vatable' | 'VAT-Exempt' | 'Zero-Rated';
type LineItem = { id: number, name: string, quantity: number, unitPrice: number, vatType: VatType };
type POFormData = Partial<Omit<PurchaseOrder, 'totalAmount' | 'id'>> & { id?: string };

interface PurchaseOrderTabProps {
    vendors: Client[];
}

export function PurchaseOrderTab({ vendors }: PurchaseOrderTabProps) {
    const { data: purchaseOrders, loading: loadingPOs } = useCollection<PurchaseOrder>('purchaseOrders');
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null);
    const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
    const [formData, setFormData] = useState<POFormData>({});
    const [searchTerm, setSearchTerm] = useState('');
    const { toast } = useToast();
    const [itemToDelete, setItemToDelete] = useState<PurchaseOrder | null>(null);
    const poRef = React.useRef<HTMLDivElement>(null);
    const { data: settingsData } = useCollection<any>('purchaseSettings');
    const settings = useMemo(() => settingsData?.find(s => s.id === 'main') || { poPrefix: 'P.O-', nextPoNumber: 1 }, [settingsData]);
    const { data: templateSettingsData } = useCollection<any>('purchaseOrderTemplateSettings');
    const templateSettings = useMemo(() => templateSettingsData?.find(s => s.id === 'main') || {}, [templateSettingsData]);
    const { data: systemSettingsData } = useCollection<any>('settings');
    const systemSettings = useMemo(() => systemSettingsData?.find(s => s.id === 'main') || {}, [systemSettingsData]);
    const [isSendingEmail, setIsSendingEmail] = useState(false);


    const filteredPOs = useMemo(() => {
        return (purchaseOrders || []).filter(po =>
            (po.orderNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            po.vendorName.toLowerCase().includes(searchTerm.toLowerCase())
        ).sort((a, b) => (b.orderNumber || '').localeCompare(a.orderNumber || ''));
    }, [purchaseOrders, searchTerm]);

    const handleOpenForm = (mode: 'add' | 'edit', po?: PurchaseOrder) => {
        setFormMode(mode);
        if (mode === 'edit' && po) {
            setFormData(po);
        } else {
            const currentYear = new Date().getFullYear();
            const yearPrefix = `${settings.poPrefix || 'P.O-'}${currentYear}-`;

            const ordersFromThisYear = (purchaseOrders || []).filter(o => o.orderNumber && o.orderNumber.startsWith(yearPrefix));
            let lastIdNumber = settings.nextPoNumber - 1;
            if (ordersFromThisYear.length > 0) {
                lastIdNumber = ordersFromThisYear.reduce((maxId, order) => {
                    if (!order.orderNumber) return maxId;
                    const numPart = parseInt(order.orderNumber.split('-')[2] || '0', 10);
                    return Math.max(maxId, numPart);
                }, 0);
            }

            const nextPoNumber = Math.max(settings.nextPoNumber, lastIdNumber + 1);

            const newOrderNumber = `${yearPrefix}${String(nextPoNumber).padStart(3, '0')}`;
            setFormData({
                orderNumber: newOrderNumber,
                vendorName: '',
                orderDate: format(new Date(), 'yyyy-MM-dd'),
                expectedDelivery: '',
                status: 'Pending',
                items: [{ id: Date.now(), name: '', quantity: 1, unitPrice: 0, vatType: 'Vatable' }],
                notes: '',
                discountType: 'Fixed',
                discountValue: 0,
            });
        }
        setIsFormOpen(true);
    };

    const handleViewPO = (po: PurchaseOrder) => {
        setSelectedPO(po);
        setIsViewModalOpen(true);
    };

    const handleFormChange = (field: keyof Omit<POFormData, 'items'>, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleItemChange = (itemId: number, field: keyof LineItem, value: any) => {
        setFormData(prev => {
            const items = prev.items?.map(item => {
                if (item.id === itemId) {
                    return { ...item, [field]: value };
                }
                return item;
            });
            return { ...prev, items };
        });
    };

    const addItem = () => {
        setFormData(prev => ({ ...prev, items: [...(prev.items || []), { id: Date.now(), name: '', quantity: 1, unitPrice: 0, vatType: 'Vatable' }] }));
    };

    const removeItem = (itemId: number) => {
        setFormData(prev => ({ ...prev, items: prev.items?.filter(item => item.id !== itemId) }));
    };

    const { vatableSales, vatExemptSales, zeroRatedSales, totalSales, totalVat, grandTotal, discountAmount } = useMemo(() => {
        let vatable = 0;
        let exempt = 0;
        let zero = 0;

        (formData.items || []).forEach(item => {
            const itemTotal = item.quantity * item.unitPrice;
            if (item.vatType === 'Vatable') vatable += itemTotal;
            else if (item.vatType === 'VAT-Exempt') exempt += itemTotal;
            else if (item.vatType === 'Zero-Rated') zero += itemTotal;
        });

        const subtotal = vatable + exempt + zero;
        const discountVal = formData.discountValue || 0;
        const discountAmt = formData.discountType === 'Percentage' ? subtotal * (discountVal / 100) : discountVal;
        const discountedSubtotal = subtotal - discountAmt;
        const discountedVatableSales = vatable - (subtotal > 0 ? (vatable / subtotal) * discountAmt : 0);
        const totalVatAmount = discountedVatableSales * 0.12;
        const grand = discountedSubtotal + totalVatAmount;

        return {
            vatableSales: vatable,
            vatExemptSales: exempt,
            zeroRatedSales: zero,
            totalSales: subtotal,
            discountAmount: discountAmt,
            totalVat: totalVatAmount,
            grandTotal: grand,
        };
    }, [formData.items, formData.discountType, formData.discountValue]);

    const handleSave = async () => {
        if (!formData.vendorName || !formData.orderDate || !formData.expectedDelivery || (formData.items || []).length === 0) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill all required fields.' });
            return;
        }

        const { id, ...dataToSave } = formData;

        const orderToSave = {
            ...dataToSave,
            totalAmount: grandTotal,
            grandTotal,
            discountAmount,
            vatableSales,
            vatExemptSales,
            zeroRatedSales,
            vat: totalVat,
        };

        if (formMode === 'add') {
            await addDocument('purchaseOrders', { ...orderToSave });
            const numPart = parseInt(formData.orderNumber!.split('-')[2], 10);
            await updateDocument('purchaseSettings', 'main', { nextPoNumber: numPart + 1 });
        } else if (id) {
            await updateDocument('purchaseOrders', id, orderToSave);
        }

        toast({ title: "Success", description: `Purchase Order has been saved.` });
        setIsFormOpen(false);
    }

    const handleStatusUpdate = async (poId: string, newStatus: PurchaseOrder['status']) => {
        await updateDocument('purchaseOrders', poId, { status: newStatus });
        toast({ title: 'Status Updated', description: `Order ${poId} marked as ${newStatus}.` });
    }

    const handleDelete = async () => {
        if (!itemToDelete || !itemToDelete.id) return;
        await deleteDocument('purchaseOrders', itemToDelete.id);
        toast({ variant: 'destructive', title: "Purchase Order Deleted", description: `PO ${itemToDelete.orderNumber} has been removed.` });
        setItemToDelete(null);
    };

    const handlePrint = async () => {
        const node = poRef.current;
        if (!node) {
            toast({ variant: "destructive", title: "Error", description: "Could not find the content to print." });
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
                pdf.save(`PurchaseOrder_${selectedPO?.orderNumber}.pdf`);
            }
        } catch (error) {
            console.error('Print failed:', error);
            toast({ variant: "destructive", title: "Print Failed", description: "Could not generate the PDF file." });
        }
    };

    const handleSendEmail = async () => {
        if (!selectedPO) return;
        const vendor = vendors.find(v => v.companyName === selectedPO.vendorName);
        if (!vendor?.email) {
            toast({ variant: 'destructive', title: 'Missing Email', description: "This supplier does not have an email address on file." });
            return;
        }

        setIsSendingEmail(true);
        const { id: toastId, update } = toast({
            title: "Sending Email...",
            description: `Sending P.O. ${selectedPO.orderNumber} to ${vendor.email}.`
        });

        try {
            const poNumber = selectedPO.orderNumber || selectedPO.id;
            const result = await sendEmail({
                to: vendor.email,
                subject: `Purchase Order ${poNumber} from ${systemSettings.companyName}`,
                body: `Dear ${selectedPO.vendorName},\n\nPlease find attached our purchase order ${poNumber}.\n\nThank you,\n${systemSettings.companyName}`,
                documentId: poNumber,
                templateKey: 'purchase-order',
                templateData: {
                    supplierName: selectedPO.vendorName,
                    poNumber,
                    amount: selectedPO.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
                    currency: 'PHP',
                    expectedDelivery: selectedPO.expectedDelivery,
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


    return (
        <>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle>Purchase Orders</CardTitle>
                        <CardDescription>Create, track, and manage all your purchase orders to suppliers.</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="relative">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Search PO..." className="pl-8" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                        </div>
                        <Button onClick={() => handleOpenForm('add')}>
                            <PlusCircle className="mr-2 h-4 w-4" /> Create PO
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Purchase ID</TableHead>
                                <TableHead>Supplier</TableHead>
                                <TableHead>Order Date</TableHead>
                                <TableHead>Expected Delivery</TableHead>
                                <TableHead className="text-right">Total Amount</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {(filteredPOs || []).map((po) => (
                                <TableRow key={po.id}>
                                    <TableCell className="font-medium">{po.orderNumber}</TableCell>
                                    <TableCell>{po.vendorName}</TableCell>
                                    <TableCell>{format(new Date(po.orderDate), 'MMM dd, yyyy')}</TableCell>
                                    <TableCell>{format(new Date(po.expectedDelivery), 'MMM dd, yyyy')}</TableCell>
                                    <TableCell className="text-right">₱{po.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                    <TableCell>
                                        <Badge className={getStatusBadgeVariant(po.status)}>
                                            {po.status}
                                        </Badge>
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuItem onClick={() => handleViewPO(po)}><Eye className="mr-2 h-4 w-4" /> View</DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => handleOpenForm('edit', po)}><Edit className="mr-2 h-4 w-4" /> Edit</DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem onClick={() => handleStatusUpdate(po.id, 'Received')} disabled={po.status !== 'Pending'}><CheckCircle className="mr-2 h-4 w-4" /> Mark as Received</DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => handleStatusUpdate(po.id, 'Cancelled')} disabled={po.status !== 'Pending'} className="text-destructive focus:text-destructive"><XCircle className="mr-2 h-4 w-4" /> Cancel Order</DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem onClick={() => setItemToDelete(po)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete</DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>{formMode === 'add' ? 'Create Purchase Order' : `Edit Purchase Order ${formData.orderNumber}`}</DialogTitle>
                        <DialogDescription>
                            Fill in the details for the purchase order.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="p-4 space-y-4 max-h-[65vh] overflow-y-auto">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="po-id">PO Number</Label>
                                <Input id="po-id" value={formData.orderNumber || 'Will be generated upon saving'} readOnly className="bg-muted" />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="supplier">Supplier</Label>
                                <Select value={formData.vendorName} onValueChange={v => handleFormChange('vendorName', v)}>
                                    <SelectTrigger id="supplier"><SelectValue placeholder="Select a supplier" /></SelectTrigger>
                                    <SelectContent>
                                        {(vendors || []).map(v => <SelectItem key={v.id} value={v.companyName}>{v.companyName}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="orderDate">Order Date</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="w-full justify-start text-left font-normal">
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {formData.orderDate ? format(new Date(formData.orderDate), 'PPP') : <span>Pick a date</span>}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={formData.orderDate ? new Date(formData.orderDate) : new Date()} onSelect={(d) => handleFormChange('orderDate', d ? format(d, 'yyyy-MM-dd') : '')} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="expectedDelivery">Expected Delivery Date</Label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="w-full justify-start text-left font-normal">
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {formData.expectedDelivery ? format(new Date(formData.expectedDelivery), 'PPP') : <span>Pick a date</span>}
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0">
                                        <Calendar mode="single" selected={formData.expectedDelivery ? new Date(formData.expectedDelivery) : undefined} onSelect={(d) => handleFormChange('expectedDelivery', d ? format(d, 'yyyy-MM-dd') : '')} />
                                    </PopoverContent>
                                </Popover>
                            </div>
                        </div>

                        <div className="space-y-2 pt-4">
                            <Label className="text-lg font-semibold">Items</Label>
                            <div className="border rounded-lg p-2 space-y-2 bg-muted/30">
                                <div className="hidden grid-cols-[1fr_100px_120px_140px_120px_auto] items-center gap-2 px-2 text-xs font-medium text-muted-foreground sm:grid">
                                    <span>Item Name</span>
                                    <span className="text-right">Quantity</span>
                                    <span className="text-right">Unit Price</span>
                                    <span>VAT Type</span>
                                    <span className="text-right">Total</span>
                                </div>
                                {formData.items?.map(item => (
                                    <div key={item.id} className="grid grid-cols-1 items-center gap-2 rounded-lg border border-border/60 p-2 sm:grid-cols-[1fr_100px_120px_140px_120px_auto] sm:rounded-none sm:border-0 sm:p-0">
                                        <Input aria-label="Item description" placeholder="Item description" value={item.name} onChange={e => handleItemChange(item.id, 'name', e.target.value)} />
                                        <Input aria-label="Quantity" placeholder="Qty" type="number" value={item.quantity} onChange={e => handleItemChange(item.id, 'quantity', e.target.valueAsNumber)} className="text-right" />
                                        <Input aria-label="Unit price" placeholder="Unit price" type="number" value={item.unitPrice} onChange={e => handleItemChange(item.id, 'unitPrice', e.target.valueAsNumber)} className="text-right" />
                                        <Select value={item.vatType} onValueChange={v => handleItemChange(item.id, 'vatType', v)}>
                                            <SelectTrigger aria-label="VAT type"><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Vatable">Vatable</SelectItem>
                                                <SelectItem value="VAT-Exempt">VAT-Exempt</SelectItem>
                                                <SelectItem value="Zero-Rated">Zero-Rated</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <Input aria-label="Line total" value={`₱${(item.quantity * item.unitPrice).toLocaleString('en-US', { minimumFractionDigits: 2 })}`} readOnly className="text-right bg-muted" />
                                        <Button variant="ghost" size="icon" className="justify-self-start sm:justify-self-auto" onClick={() => removeItem(item.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                    </div>
                                ))}
                            </div>
                            <Button variant="outline" size="sm" onClick={addItem} className="mt-2">Add Item</Button>
                        </div>
                        <div className="grid grid-cols-2 gap-8 pt-4">
                            <div className="space-y-2">
                                <Label htmlFor="notes">Notes (Optional)</Label>
                                <Textarea id="notes" value={formData.notes || ''} onChange={e => handleFormChange('notes', e.target.value)} />
                            </div>
                            <div className="space-y-2 text-sm border p-4 rounded-lg">
                                <div className="flex justify-between items-center"><span className="text-muted-foreground">Vatable Sales:</span> <span>₱{vatableSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between items-center"><span className="text-muted-foreground">VAT-Exempt Sales:</span> <span>₱{vatExemptSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between items-center"><span className="text-muted-foreground">Zero-Rated Sales:</span> <span>₱{zeroRatedSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between items-center font-semibold border-t pt-2 mt-2"><span >Total Sales:</span> <span>₱{totalSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between items-center">
                                    <div className="flex items-center gap-2">
                                        <Label htmlFor="discount-type" className="text-muted-foreground">Discount:</Label>
                                        <Select value={formData.discountType} onValueChange={v => handleFormChange('discountType', v as 'Fixed' | 'Percentage')}>
                                            <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Fixed">Fixed</SelectItem>
                                                <SelectItem value="Percentage">Percent</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <Input type="number" value={formData.discountValue || 0} onChange={e => handleFormChange('discountValue', Number(e.target.value))} className="h-7 w-24 text-right" />
                                </div>
                                <div className="flex justify-between items-center"><span className="text-muted-foreground">VAT (12%):</span> <span>₱{totalVat.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between items-center font-bold text-lg border-t pt-2 mt-2"><span >Amount Due:</span> <span>₱{grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsFormOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave}>Save Purchase Order</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the purchase order: <span className="font-semibold">{itemToDelete?.orderNumber}</span>. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
                            Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={isViewModalOpen} onOpenChange={setIsViewModalOpen}>
                <DialogContent className="sm:max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>Purchase Order Details: {selectedPO?.orderNumber}</DialogTitle>
                    </DialogHeader>
                    <div className="max-h-[70vh] overflow-y-auto pr-4">
                        <PayslipView
                            ref={poRef}
                            payslip={selectedPO}
                            employee={vendors.find(v => v.companyName === selectedPO?.vendorName)}
                            leaveTypes={[]}
                            payslipSettings={templateSettings}
                            systemSettings={systemSettings}
                            isPurchaseOrder={true}
                        />
                    </div>
                    <DialogFooter className="mt-4 no-print flex-col sm:flex-row sm:justify-end gap-2">
                        <Button variant="outline" onClick={() => setIsViewModalOpen(false)}>Close</Button>
                        <Button onClick={handleSendEmail} disabled={isSendingEmail}>
                            {isSendingEmail ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                            Send via Email
                        </Button>
                        <Button onClick={handlePrint}>
                            <Printer className="mr-2 h-4 w-4" /> Print Purchase Order
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}




