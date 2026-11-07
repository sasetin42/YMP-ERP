

'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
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
import { MoreHorizontal, PlusCircle, Trash2, Calendar as CalendarIcon, Search, Download, Eye, Edit, Truck, CheckCircle, Loader2, XCircle, Mail, Printer, FileText, User, Home, Phone, Briefcase, ClipboardList, Upload, Save, DollarSign, AlertTriangle, Send, FileArchive, ChevronsUpDown, History } from "lucide-react";
import Image from 'next/image';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Textarea } from './ui/textarea';
import { Popover, PopoverTrigger, PopoverContent } from './ui/popover';
import { Calendar } from './ui/calendar';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import type { Client } from './customer-tab';
import type { InventoryItem, Invoice, SalesOrder, LineItem } from '@/lib/data';
import { addDocument, deleteDocument, updateDocument, useCollection, writeBatchOperation } from '@/lib/firestore';
import type { Account } from '@/lib/chartOfAccountsData';
import { getDb } from '@/lib/firebase/config';
import { doc, collection } from 'firebase/firestore';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Separator } from './ui/separator';
import { Toaster } from './ui/toaster';


const getStatusBadgeVariant = (status: string) => {
  switch (status.toLowerCase()) {
    case "pending": return "bg-warning/10 text-warning border border-warning/25";
    case "confirmed": return "bg-yellow-100 text-yellow-800 border border-yellow-200";
    case "shipped": return "bg-info/10 text-info border border-info/25";
    case "delivered": return "bg-green-100 text-green-800 border border-green-200";
    case "cancelled": return "bg-red-100 text-red-800 border border-red-200";
    default: return "secondary";
  }
};

// Using LineItem from @/lib/data

type SOFormData = Partial<SalesOrder>;

interface SalesOrderTabProps {
    salesOrders: SalesOrder[];
    invoices: Invoice[];
    clients: Client[];
    inventory: InventoryItem[];
    handleOpenInvoiceDialog: (mode: 'add' | 'edit', data?: any) => void;
}

const RequiredLabel = ({ children, htmlFor }: { children: React.ReactNode, htmlFor?: string }) => (
  <Label htmlFor={htmlFor} className="text-sm font-medium text-foreground/80">
    {children} <span className="text-red-500">*</span>
  </Label>
);


export function SalesOrderTab({ salesOrders, invoices, clients, inventory, handleOpenInvoiceDialog }: SalesOrderTabProps) {
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit' | 'view'>('add');
    const [formData, setFormData] = useState<SOFormData>({ items: [] });
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('All Status');
    const { toast } = useToast();
    const [itemToDelete, setItemToDelete] = useState<SalesOrder | null>(null);
    const { data: chartOfAccounts } = useCollection<Account>('chartOfAccounts');
    const [isSaving, setIsSaving] = useState(false);
    const poDetailsInputRef = useRef<HTMLInputElement>(null);
    const [poImageToView, setPoImageToView] = useState<{ url: string; customer: Client | null; poNumber: string } | null>(null);


    const inventoryMap = useMemo(() => {
        return new Map((inventory || []).map(item => [item.id, item]));
    }, [inventory]);

    const customers = useMemo(() => {
        return (clients || []).filter(c => c.role === 'Customer' || c.role === 'Standard' || c.role === 'VIP');
    }, [clients]);
    
    const selectedCustomerDetails = useMemo(() => {
        if (!formData.customerName) return null;
        return customers.find(c => c.companyName === formData.customerName);
    }, [formData.customerName, customers]);


    const enrichedSalesOrders = useMemo(() => {
        return (salesOrders || []).map(so => ({
            ...so,
            items: so.items.map(item => ({
                ...item,
                name: inventoryMap.get(item.productId || '')?.name || 'Unknown Product'
            }))
        }));
    }, [salesOrders, inventoryMap]);

    const filteredSalesOrders = useMemo(() => {
        return enrichedSalesOrders.filter(so => {
            const searchMatch = (so.orderNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                                so.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                (so.customerPoNumber || '').toLowerCase().includes(searchTerm.toLowerCase());
            const statusMatch = statusFilter === 'All Status' || so.status === statusFilter;
            return searchMatch && statusMatch;
        }).sort((a,b) => (a.orderNumber || '').localeCompare(b.orderNumber || ''));
    }, [enrichedSalesOrders, searchTerm, statusFilter]);

    const handleOpenForm = (mode: 'add' | 'edit' | 'view', so?: SalesOrder) => {
        setFormMode(mode);
        if ((mode === 'edit' || mode === 'view') && so) {
            setFormData(JSON.parse(JSON.stringify(so)));
        } else {
            const currentYear = new Date().getFullYear();
            const yearPrefix = `SO-${currentYear}-`;

            const ordersFromThisYear = (salesOrders || []).filter(o => o.orderNumber && o.orderNumber.startsWith(yearPrefix));
            const lastIdNumber = ordersFromThisYear.reduce((maxId, order) => {
                const numPart = parseInt(order.orderNumber.split('-')[2] || '0', 10);
                return Math.max(maxId, numPart);
            }, 0);

            const nextIdNumber = lastIdNumber + 1;
            const newOrderNumber = `${yearPrefix}${String(nextIdNumber).padStart(3, '0')}`;

            setFormData({
                orderNumber: newOrderNumber,
                customerName: '',
                customerPoNumber: '',
                orderDate: format(new Date(), 'yyyy-MM-dd'),
                deliveryDate: '',
                status: 'Pending',
                items: [{ id: Date.now(), productId: '', quantity: 1, unitPrice: 0, name: '', description: '', vatType: 'Vatable' }],
                notes: '',
                customerPoDetailsUrl: '',
            });
        }
        setIsFormOpen(true);
    };

    const handleFormChange = (field: keyof Omit<SOFormData, 'items'>, value: any) => {
        setFormData(prev => ({...prev, [field]: value}));
    };

    const handlePoDetailsUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = document.createElement('img');
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 1024; // Increased resolution for documents
                const MAX_HEIGHT = 1448;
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
                
                const webpDataUrl = canvas.toDataURL('image/webp', 0.85); // 0.85 quality
                
                const sizeInBytes = atob(webpDataUrl.split(',')[1]).length;
                if (sizeInBytes > 2 * 1024 * 1024) { // 2MB limit
                    toast({
                        variant: 'destructive',
                        title: 'Upload Failed',
                        description: `Image is too large after optimization (${(sizeInBytes / 1024 / 1024).toFixed(2)}MB). Please use a smaller file.`,
                    });
                } else {
                    setFormData(prev => ({ ...prev, customerPoDetailsUrl: webpDataUrl }));
                    toast({
                        title: 'P.O. Image Uploaded',
                        description: `Image optimized to WebP (${(sizeInBytes/1024).toFixed(1)}KB).`,
                    });
                }
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
    };

    const handleItemChange = (itemId: number, field: keyof Omit<LineItem, 'id' | 'name'>, value: any) => {
        setFormData(prev => {
            const items = prev.items?.map(item => {
                if (item.id === itemId) {
                    const updatedItem = { ...item, [field]: value };

                    if (field === 'productId') {
                        const product = inventoryMap.get(value);
                        if (product) {
                            updatedItem.unitPrice = product.sellingPrice || 0;
                            updatedItem.name = product.name;
                        }
                    }
                    return updatedItem;
                }
                return item;
            });
            return { ...prev, items };
        });
    };

    const addItem = () => {
        setFormData(prev => ({ ...prev, items: [...(prev.items || []), { id: Date.now(), productId: '', quantity: 1, unitPrice: 0, name: '', description: '', vatType: 'Vatable' }]}));
    };

    const removeItem = (itemId: number) => {
        setFormData(prev => ({ ...prev, items: prev.items?.filter(item => item.id !== itemId)}));
    };

    const totalAmount = useMemo(() => {
        return (formData.items || []).reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);
    }, [formData.items]);

    const handleSave = async () => {
        if (!formData.customerName || !formData.orderDate || !formData.deliveryDate || !formData.customerPoNumber || (formData.items || []).length === 0 || formData.items?.some(i => !i.productId)) {
            toast({ variant: 'destructive', title: 'Error', description: 'Please fill all required fields, including products for each item.'});
            return;
        }

        setIsSaving(true);
        const { id: toastId, update } = toast({
          title: "Saving Order...",
          description: "Please wait while we process the sales order."
        });

        try {
            const { id, ...dataToSave } = formData;

            const orderToSave: Omit<SalesOrder, 'id'> = {
                orderNumber: dataToSave.orderNumber!,
                customerName: dataToSave.customerName!,
                customerPoNumber: dataToSave.customerPoNumber || '',
                orderDate: dataToSave.orderDate!,
                deliveryDate: dataToSave.deliveryDate!,
                status: dataToSave.status!,
                items: dataToSave.items!,
                notes: dataToSave.notes,
                totalAmount: totalAmount,
                customerPoDetailsUrl: dataToSave.customerPoDetailsUrl,
            };

            await writeBatchOperation(async (batch) => {
                if (formMode === 'add') {
                    for (const item of orderToSave.items) {
                        const product = inventoryMap.get(item.productId || '');
                        if (!product) {
                            throw new Error(`Product data not found for one of the items. Please refresh and try again.`);
                        }
                        if (product.quantity < item.quantity) {
                            throw new Error(`Insufficient stock for ${product.name}. Available: ${product.quantity}, Requested: ${item.quantity}.`);
                        }
                        if (!product.incomeAccountId || !product.expenseAccountId) {
                            throw new Error(`Product "${product.name}" is missing required Revenue or Cost of Sales account links. Please edit the product in the inventory.`);
                        }
                    }
                    
                    const newDocRef = doc(collection(getDb(), 'salesOrders'));
                    batch.set(newDocRef, orderToSave);

                    for (const orderItem of orderToSave.items) {
                        const product = inventoryMap.get(orderItem.productId || '');
                        if (product) {
                            updateDocument('inventory', product.id, { quantity: product.quantity - orderItem.quantity }, batch);
                            
                            const revenueAmount = orderItem.quantity * (product.sellingPrice || 0);
                            const cogsAmount = orderItem.quantity * (product.unitCost || 0);
                            
                            const revenueAccount = chartOfAccounts?.find(acc => acc.id === product.incomeAccountId);
                            if(revenueAccount) {
                                updateDocument('accounts', revenueAccount.id, { balance: (revenueAccount.balance || 0) + revenueAmount }, batch);
                            }

                            const cogsAccount = chartOfAccounts?.find(acc => acc.id === product.expenseAccountId);
                             if(cogsAccount) {
                                updateDocument('accounts', cogsAccount.id, { balance: (cogsAccount.balance || 0) + cogsAmount }, batch);
                            }
                        }
                    }
                } else { // Edit mode - note: complex logic for stock/account reversal not implemented for brevity
                    if (!id) throw new Error('Cannot update order without an ID.');
                    await updateDocument('salesOrders', id, orderToSave);
                }
            });
            
            setTimeout(() => {
                update({
                    id: toastId,
                    title: "Success",
                    description: `Sales Order ${orderToSave.orderNumber} has been saved.`
                });
                setIsFormOpen(false);
            }, 1000);

        } catch(error: any) {
            update({ id: toastId, variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    }

    const handleConfirmOrder = async (orderId: string) => {
        await updateDocument('salesOrders', orderId, { status: 'Confirmed' });
        toast({ title: 'Order Confirmed', description: `Sales Order has been marked as confirmed.`});
    }

    const handleShipOrder = async (orderId: string) => {
        await updateDocument('salesOrders', orderId, { status: 'Shipped' });
        toast({ title: 'Order Shipped', description: `Sales Order has been marked as shipped.`});
    }

    const handleDeleteOrder = async () => {
        if (!itemToDelete) return;

        setIsSaving(true);
        const { id: toastId, update } = toast({
          title: "Deleting Order...",
          description: "Removing order and restoring inventory levels."
        });

        try {
            await writeBatchOperation(async (batch) => {
                // Restore stock to inventory if order was not cancelled
                if (itemToDelete.status !== 'Cancelled') {
                    for (const orderItem of itemToDelete.items) {
                        const product = inventoryMap.get(orderItem.productId || '');
                        if (product) {
                            updateDocument('inventory', product.id, { quantity: product.quantity + orderItem.quantity }, batch);
                            
                            const revenueAmount = orderItem.quantity * (product.sellingPrice || 0);
                            const cogsAmount = orderItem.quantity * (product.unitCost || 0);

                            const revenueAccount = chartOfAccounts?.find(acc => acc.id === product.incomeAccountId);
                            if(revenueAccount) {
                                updateDocument('accounts', revenueAccount.id, { balance: (revenueAccount.balance || 0) - revenueAmount }, batch);
                            }
                            
                            const cogsAccount = chartOfAccounts?.find(acc => acc.id === product.expenseAccountId);
                             if(cogsAccount) {
                                updateDocument('accounts', cogsAccount.id, { balance: (cogsAccount.balance || 0) - cogsAmount }, batch);
                            }
                        }
                    }
                }
                deleteDocument('salesOrders', itemToDelete.id, batch);
            });

            setTimeout(() => {
                update({
                    id: toastId,
                    variant: 'destructive',
                    title: 'Order Deleted',
                    description: `Sales Order ${itemToDelete.orderNumber} has been deleted.`
                });
                setItemToDelete(null);
            }, 1000);

        } catch (error: any) {
             update({ id: toastId, variant: 'destructive', title: 'Error', description: 'Could not delete order.' });
        } finally {
            setIsSaving(false);
        }
    }

  return (
    <TooltipProvider>
      <div>
        <div className="flex justify-between items-center mb-6">
            <div>
                <h1 className="text-2xl font-bold">Sales Orders</h1>
                <p className="text-muted-foreground">Manage customer sales orders and fulfillment</p>
            </div>
            <Button onClick={() => handleOpenForm('add')}>
                <PlusCircle className="mr-2 h-4 w-4" /> Create Order
            </Button>
        </div>
        <Card>
            <CardHeader>
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div className="flex items-center gap-2">
                        <div className="relative w-full md:w-auto">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Search orders or customers..." className="pl-8" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                        </div>
                        <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger className="w-full md:w-[180px]">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="All Status">All Status</SelectItem>
                                <SelectItem value="Pending">Pending</SelectItem>
                                <SelectItem value="Confirmed">Confirmed</SelectItem>
                                <SelectItem value="Shipped">Shipped</SelectItem>
                                <SelectItem value="Delivered">Delivered</SelectItem>
                                <SelectItem value="Cancelled">Cancelled</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <Button variant="outline"><Download className="mr-2 h-4 w-4" /> Export</Button>
                </div>
            </CardHeader>
            <CardContent>
                <div className="border rounded-lg">
                    <Table>
                        <TableHeader>
                        <TableRow>
                            <TableHead className="w-[30%]">Customer</TableHead>
                            <TableHead>Delivery Date</TableHead>
                            <TableHead>Items</TableHead>
                            <TableHead className="text-right">Amount</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-center">Actions</TableHead>
                        </TableRow>
                        </TableHeader>
                        <TableBody>
                        {filteredSalesOrders.map((so) => {
                            const isAlreadyInvoiced = (invoices || []).some(inv => inv.soId === so.orderNumber);
                            const customer = customers.find(c => c.companyName === so.customerName);
                            return (
                            <TableRow key={so.id}>
                            <TableCell>
                                <div className="font-medium">{so.customerName}</div>
                                <div className="text-xs text-muted-foreground">
                                    {customer?.code} | P.O. {so.customerPoNumber} | {format(new Date(so.orderDate), 'M/dd/yyyy')}
                                </div>
                            </TableCell>
                             <TableCell>{so.deliveryDate ? format(new Date(so.deliveryDate), 'M/dd/yyyy') : 'N/A'}</TableCell>
                            <TableCell>{so.items.length} items</TableCell>
                            <TableCell className="text-right">₱{so.totalAmount.toLocaleString('en-US', {minimumFractionDigits: 0})}</TableCell>
                            <TableCell>
                                <Badge variant="outline" className={getStatusBadgeVariant(so.status)}>
                                {so.status}
                                </Badge>
                            </TableCell>
                            <TableCell className="text-center">
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" size="icon" className="h-8 w-8"><MoreHorizontal className="h-4 w-4" /></Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuItem onClick={() => handleOpenForm('view', so)}><Eye className="mr-2 h-4 w-4" /> View Details</DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => handleOpenForm('edit', so)}><Edit className="mr-2 h-4 w-4" /> Edit</DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem onClick={() => handleConfirmOrder(so.id)} disabled={so.status !== 'Pending'}><CheckCircle className="mr-2 h-4 w-4" /> Confirm Order</DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => handleShipOrder(so.id)} disabled={so.status !== 'Confirmed'}><Truck className="mr-2 h-4 w-4" /> Mark as Shipped</DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => updateDocument('salesOrders', so.id, { status: 'Cancelled' })} disabled={so.status === 'Delivered' || so.status === 'Cancelled'} className="text-destructive focus:text-destructive"><XCircle className="mr-2 h-4 w-4" /> Cancel</DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem onClick={() => setItemToDelete(so)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete</DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </TableCell>
                            </TableRow>
                        )})}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
        </Card>
      </div>

      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className={formMode === 'view' ? "max-w-3xl" : "max-w-5xl"}>
          {formMode === 'view' && formData.customerName ? (
            <SalesOrderView
              order={formData as SalesOrder}
              customer={customers.find(c => c.companyName === formData.customerName)}
              invoices={invoices}
              onClose={() => setIsFormOpen(false)}
              onReadyForInvoice={() => {
                  handleOpenInvoiceDialog('add', formData as SalesOrder);
                  setIsFormOpen(false);
              }}
              onEdit={() => handleOpenForm('edit', formData as SalesOrder)}
              onViewInvoice={() => {
                  const invoice = invoices.find(inv => inv.soId === (formData as SalesOrder).orderNumber);
                  if (invoice) {
                    handleOpenInvoiceDialog('edit', invoice);
                    setIsFormOpen(false);
                  }
              }}
            />
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                    {formMode === 'add' ? 'Create Sales Order' : 'Edit Sales Order'}
                    {formMode !== 'add' && <Badge variant="outline" className="text-base">{formData.orderNumber}</Badge>}
                </DialogTitle>
                <DialogDescription>
                    Fill in the details for the customer's sales order.
                </DialogDescription>
              </DialogHeader>
              <div className="p-1 space-y-6 max-h-[65vh] overflow-y-auto bg-muted/40 rounded-2xl shadow-inner">
                  <div className="p-6 bg-card rounded-2xl shadow-sm">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 items-end">
                        <div className="space-y-2">
                            <RequiredLabel>Customer</RequiredLabel>
                            <Select value={formData.customerName} onValueChange={v => handleFormChange('customerName', v)} disabled={formMode !== 'add'}>
                                <SelectTrigger id="customer" className="rounded-xl p-4 h-12 text-base"><SelectValue placeholder="Select a customer" /></SelectTrigger>
                                <SelectContent>
                                    {customers.map(c => <SelectItem key={c.id} value={c.companyName}>{c.companyName}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <RequiredLabel>Customer P.O. Details</RequiredLabel>
                             <Input 
                                id="customerPoDetailsUrl" 
                                type="file" 
                                ref={poDetailsInputRef} 
                                onChange={handlePoDetailsUpload} 
                                className="rounded-xl p-2.5 h-12 text-base file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-primary-foreground file:text-primary hover:file:bg-primary/20"
                            />
                        </div>
                      </div>
                  </div>

                  {selectedCustomerDetails && (
                      <div className="p-6 border rounded-2xl bg-card shadow-sm text-sm">
                          <h4 className="font-semibold mb-2 text-foreground/80">Customer Details</h4>
                           <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4">
                                <p><span className="font-semibold text-muted-foreground">Company:</span> {selectedCustomerDetails.companyName}</p>
                                <p><span className="font-semibold text-muted-foreground">Contact:</span> {selectedCustomerDetails.contactName}</p>
                                <p><span className="font-semibold text-muted-foreground">Phone:</span> {selectedCustomerDetails.phone}</p>
                                <p><span className="font-semibold text-muted-foreground">TIN:</span> {selectedCustomerDetails.taxNumber || 'N/A'}</p>
                                <p className="md:col-span-2"><span className="font-semibold text-muted-foreground">Email:</span> {selectedCustomerDetails.email}</p>
                                <p className="md:col-span-3"><span className="font-semibold text-muted-foreground">Address:</span> {selectedCustomerDetails.billingAddress?.address}</p>
                            </div>
                      </div>
                  )}
                  
                  <div className="p-6 bg-card rounded-2xl shadow-sm">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
                          <div className="space-y-2">
                              <RequiredLabel htmlFor="customerPoNumber">Customer P.O. No.</RequiredLabel>
                              <Input id="customerPoNumber" value={formData.customerPoNumber || ''} onChange={e => handleFormChange('customerPoNumber', e.target.value)} placeholder="Enter P.O. Number" className="rounded-xl p-4 h-12 text-base" />
                          </div>
                          <div className="space-y-2">
                              <RequiredLabel>Order Date</RequiredLabel>
                              <Popover>
                                  <PopoverTrigger asChild disabled={formMode === 'view'}>
                                      <Button variant="outline" className="w-full justify-start text-left font-normal rounded-xl p-4 h-12 text-base">
                                          <CalendarIcon className="mr-2 h-4 w-4" />
                                          {formData.orderDate ? format(new Date(formData.orderDate), 'PPP') : <span>Pick a date</span>}
                                      </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-auto p-0"><Calendar mode="single" selected={formData.orderDate ? new Date(formData.orderDate) : new Date()} onSelect={(d) => handleFormChange('orderDate', d ? format(d, 'yyyy-MM-dd') : '')} /></PopoverContent>
                              </Popover>
                          </div>
                          <div className="space-y-2">
                              <RequiredLabel>Delivery Date</RequiredLabel>
                              <Popover>
                                  <PopoverTrigger asChild disabled={formMode === 'view'}>
                                      <Button variant="outline" className="w-full justify-start text-left font-normal rounded-xl p-4 h-12 text-base">
                                          <CalendarIcon className="mr-2 h-4 w-4" />
                                          {formData.deliveryDate ? format(new Date(formData.deliveryDate), 'PPP') : <span>Pick a date</span>}
                                      </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-auto p-0"><Calendar mode="single" selected={formData.deliveryDate ? new Date(formData.deliveryDate) : undefined} onSelect={(d) => handleFormChange('deliveryDate', d ? format(d, 'yyyy-MM-dd') : '')} /></PopoverContent>
                              </Popover>
                          </div>
                      </div>
                  </div>

                  <div className="space-y-4 p-6 bg-card rounded-2xl shadow-sm">
                      <Label className="text-lg font-semibold text-foreground/80">Items</Label>
                      <div className="border rounded-lg">
                          <Table>
                              <TableHeader>
                                  <TableRow>
                                      <TableHead className="w-2/5">Item Name</TableHead>
                                      <TableHead>Available</TableHead>
                                      <TableHead>Quantity</TableHead>
                                      <TableHead>Unit Price</TableHead>
                                      <TableHead className="text-right">Total</TableHead>
                                      {formMode !== 'view' && <TableHead className="w-[50px]"></TableHead>}
                                  </TableRow>
                              </TableHeader>
                              <TableBody>
                                  {formData.items?.map(item => {
                                      const product = item.productId ? inventoryMap.get(item.productId) : null;
                                      return (
                                      <TableRow key={item.id} className="[&_td]:py-4">
                                          <TableCell>
                                              <Select value={item.productId} onValueChange={v => handleItemChange(item.id, 'productId', v)} disabled={formMode === 'view'}>
                                                  <SelectTrigger className="rounded-xl"><SelectValue placeholder="Select a product" /></SelectTrigger>
                                                  <SelectContent>
                                                      {(inventory || []).map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                                                  </SelectContent>
                                              </Select>
                                          </TableCell>
                                          <TableCell className="text-center">{product?.quantity ?? 'N/A'}</TableCell>
                                          <TableCell><Input type="number" value={item.quantity} onChange={e => handleItemChange(item.id, 'quantity', e.target.valueAsNumber)} readOnly={formMode === 'view'} className="rounded-xl" /></TableCell>
                                          <TableCell><Input type="number" placeholder="0.00" value={item.unitPrice} onChange={e => handleItemChange(item.id, 'unitPrice', e.target.valueAsNumber)} readOnly={formMode === 'view'} className="rounded-xl"/></TableCell>
                                          <TableCell className="text-right">₱{(item.quantity * item.unitPrice).toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                          {formMode !== 'view' &&
                                              <TableCell>
                                                  <Button variant="ghost" size="icon" onClick={() => removeItem(item.id)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                              </TableCell>
                                          }
                                      </TableRow>
                                  )})}
                              </TableBody>
                          </Table>
                      </div>
                      {formMode !== 'view' && <Button variant="outline" onClick={addItem}>Add Item</Button>}
                  </div>
                   <div className="space-y-2 p-6 bg-card rounded-2xl shadow-sm">
                      <Label htmlFor="notes" className="text-sm font-medium text-foreground/80">Notes (Optional)</Label>
                      <Textarea id="notes" value={formData.notes || ''} onChange={e => handleFormChange('notes', e.target.value)} placeholder="Add any special instructions or comments here..." readOnly={formMode === 'view'} className="rounded-2xl shadow-sm min-h-[120px]"/>
                  </div>
                   <div className="flex justify-end pt-4">
                      <div className="w-64 space-y-2 p-4 bg-card rounded-2xl shadow-sm">
                          <div className="flex justify-between font-bold text-lg">
                              <span>Grand Total:</span>
                              <span>₱{totalAmount.toLocaleString('en-US', {minimumFractionDigits: 2})}</span>
                          </div>
                      </div>
                   </div>
              </div>
              <DialogFooter className="pt-6">
                  <Button variant="outline" onClick={() => setIsFormOpen(false)} className="w-full md:w-auto rounded-xl">Cancel</Button>
                  {formMode !== 'view' && <Button onClick={handleSave} disabled={isSaving} className="w-full md:w-auto font-bold rounded-xl hover:bg-primary/90">
                      {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Save Sales Order
                  </Button>}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete Sales Order <span className="font-semibold">{itemToDelete?.orderNumber}</span>.
              This action will also restore the ordered item quantities back to your inventory.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteOrder} className="bg-destructive hover:bg-destructive/90" disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete Order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!poImageToView} onOpenChange={(open) => !open && setPoImageToView(null)}>
        <DialogContent className="max-w-3xl">
            <DialogHeader>
                <DialogTitle>Customer Purchase Order: {poImageToView?.poNumber}</DialogTitle>
            </DialogHeader>
            <div className="space-y-6 py-4 max-h-[70vh] overflow-y-auto pr-4">
                {poImageToView?.customer && (
                    <Card>
                        <CardHeader>
                            <CardTitle>Customer Details</CardTitle>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                            <InfoField label="Company" value={poImageToView.customer.companyName} icon={Briefcase} />
                            <InfoField label="Contact" value={poImageToView.customer.contactName} icon={User} />
                            <InfoField label="Email" value={poImageToView.customer.email} icon={Mail} />
                            <InfoField label="Phone" value={poImageToView.customer.phone} icon={Phone} />
                            <InfoField label="Address" value={poImageToView.customer.billingAddress?.address} icon={Home} className="md:col-span-2"/>
                        </CardContent>
                    </Card>
                )}
                <Card>
                    <CardHeader><CardTitle>P.O. Document</CardTitle></CardHeader>
                    <CardContent>
                        {poImageToView?.url ? (
                            <Image src={poImageToView.url} alt={`P.O. ${poImageToView.poNumber}`} width={1000} height={1000} className="w-full h-auto rounded-md border" unoptimized />
                        ) : (
                            <p className="text-center text-muted-foreground py-10">No P.O. document was uploaded for this order.</p>
                        )}
                    </CardContent>
                </Card>
            </div>
            <DialogFooter>
                <Button variant="outline" onClick={() => setPoImageToView(null)}>Close</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

      <Toaster />
    </TooltipProvider>
  );
}

const InfoField = ({ label, value, icon: Icon, className }: { label: string, value: React.ReactNode, icon?: React.ElementType, className?: string }) => (
    <div className={className}>
        <p className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
            {Icon && <Icon className="h-4 w-4 text-primary" />}
            {label}
        </p>
        <span className="text-base font-semibold text-foreground/80">{value || 'N/A'}</span>
    </div>
);

export function SalesOrderView({ order, customer, invoices, onClose, onReadyForInvoice, onEdit, onViewInvoice }: { order: SalesOrder, customer: Client | undefined, invoices: Invoice[], onClose: () => void, onReadyForInvoice: () => void, onEdit: () => void, onViewInvoice: () => void }) {
    
    const viewGetStatusBadgeVariant = (status: string) => {
        switch (status.toLowerCase()) {
            case "pending": return "bg-warning/10 text-warning";
            case "confirmed": return "bg-yellow-100 text-yellow-800";
            case "shipped": return "bg-info/10 text-info";
            case "delivered": return "bg-green-100 text-green-800";
            case "cancelled": return "bg-red-100 text-red-800";
            default: return "secondary";
        }
    };

    const isAlreadyInvoiced = useMemo(() => {
        return invoices.some(inv => inv.soId === order.orderNumber);
    }, [invoices, order.orderNumber]);

    return (
        <>
            <DialogHeader>
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <DialogTitle className="text-xl font-bold">View Sales Order</DialogTitle>
                        <Badge variant="outline" className="text-base">{order.orderNumber}</Badge>
                    </div>
                     {order.status === 'Shipped' && (
                        <Button
                            size="sm"
                            onClick={onReadyForInvoice}
                            disabled={isAlreadyInvoiced}
                        >
                            <FileText className="mr-2 h-4 w-4" />
                            {isAlreadyInvoiced ? 'Invoiced' : 'Ready for Invoice'}
                        </Button>
                     )}
                </div>
                <DialogDescription>Review the details of this sales order.</DialogDescription>
            </DialogHeader>
            <div className="space-y-6 py-4 max-h-[60vh] overflow-y-auto pr-4">
                <Card className="shadow-none border">
                    <CardHeader><CardTitle className="text-lg font-semibold">Order Info</CardTitle></CardHeader>
                    <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <InfoField label="Order Date" value={format(new Date(order.orderDate), 'PPP')} icon={CalendarIcon} />
                        <InfoField label="Delivery Date" value={format(new Date(order.deliveryDate), 'PPP')} icon={CalendarIcon} />
                        <InfoField label="Status" value={<Badge className={viewGetStatusBadgeVariant(order.status)}>{order.status}</Badge>} icon={ClipboardList} />
                        <InfoField label="Customer P.O. No." value={order.customerPoNumber} icon={FileText} />
                    </CardContent>
                </Card>
                 <Card className="shadow-none border">
                    <CardHeader><CardTitle className="text-lg font-semibold">Customer Details</CardTitle></CardHeader>
                    <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <InfoField label="Company Name" value={customer?.companyName} icon={Briefcase} />
                        <InfoField label="Contact Person" value={customer?.contactName} icon={User} />
                        <InfoField label="Phone" value={customer?.phone} icon={Phone} />
                        <InfoField label="TIN" value={customer?.taxNumber} icon={FileText} />
                        <InfoField label="Address" value={customer?.billingAddress.address} icon={Home} className="sm:col-span-2" />
                    </CardContent>
                </Card>
                 <Card className="shadow-none border">
                    <CardHeader><CardTitle className="text-lg font-semibold">Customer P.O. Attachment</CardTitle></CardHeader>
                    <CardContent>
                        {order.customerPoDetailsUrl ? (
                            <Image src={order.customerPoDetailsUrl} alt={`P.O. ${order.customerPoNumber}`} width={1000} height={1000} className="w-full h-auto rounded-md border" unoptimized />
                        ) : (
                            <p className="text-center text-muted-foreground py-10">No P.O. document was uploaded for this order.</p>
                        )}
                    </CardContent>
                </Card>
                <Card className="shadow-none border">
                    <CardHeader><CardTitle className="text-lg font-semibold">Items</CardTitle></CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Item Name</TableHead>
                                    <TableHead>Quantity</TableHead>
                                    <TableHead>Unit Price</TableHead>
                                    <TableHead className="text-right">Total</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {order.items.map(item => (
                                    <TableRow key={item.id}>
                                        <TableCell>{item.name}</TableCell>
                                        <TableCell>{item.quantity}</TableCell>
                                        <TableCell>₱{item.unitPrice.toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                        <TableCell className="text-right">₱{(item.quantity * item.unitPrice).toLocaleString('en-US', {minimumFractionDigits: 2})}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                        <div className="flex justify-end mt-4">
                            <div className="w-64 space-y-2">
                                <div className="flex justify-between font-bold text-lg">
                                    <span>Grand Total:</span>
                                    <span>₱{order.totalAmount.toLocaleString('en-US', {minimumFractionDigits: 2})}</span>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>
                 {order.notes && (
                    <Card className="shadow-none border">
                        <CardHeader><CardTitle className="text-lg font-semibold">Notes</CardTitle></CardHeader>
                        <CardContent><p className="text-sm text-foreground/80 whitespace-pre-wrap">{order.notes}</p></CardContent>
                    </Card>
                 )}
            </div>
            <DialogFooter className="pt-4 border-t sm:justify-between">
                <Button variant="outline" onClick={onClose} className="rounded-xl">Close</Button>
                <div className="flex gap-2">
                    {isAlreadyInvoiced && (
                        <Button onClick={onViewInvoice} variant="secondary" className="rounded-xl">
                            <FileText className="mr-2 h-4 w-4" /> View Invoice
                        </Button>
                    )}
                    <Button onClick={onEdit} className="rounded-xl bg-primary text-white hover:bg-primary/90">
                        <Edit className="mr-2 h-4 w-4" /> Sales Order
                    </Button>
                </div>
            </DialogFooter>
        </>
    );
}
    

    

















