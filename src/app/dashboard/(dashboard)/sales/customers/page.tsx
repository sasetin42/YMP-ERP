
'use client';

import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { CustomerTab } from "@/components/customer-tab";
import { Toaster } from '@/components/ui/toaster';
import { useCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firestore';
import type { Client } from '@/components/customer-tab';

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
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Upload, Briefcase, User, Mail, Phone, Home, FileText } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

const defaultAddress = {
    name: '', phone: '', address: '', city: '', state: '', country: 'Philippines', zipCode: '',
};

const InfoField = ({ label, value, icon: Icon }: { label: string, value: React.ReactNode, icon?: React.ElementType }) => (
    <div>
        <p className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
            {Icon && <Icon className="h-4 w-4 text-primary" />}
            {label}
        </p>
        <span className="text-base font-semibold text-foreground/80">{value || 'N/A'}</span>
    </div>
);


export default function CustomersPage() {
    const { data: allClients, loading: loadingClients } = useCollection<Client>('clients');
    
    const [dialogMode, setDialogMode] = useState<'addClient' | 'editClient' | 'viewClient' | null>(null);
    const [clientFormData, setClientFormData] = useState<Partial<Client>>({});
    const [itemToDelete, setItemToDelete] = useState<Client | null>(null);
    const logoInputRef = useRef<HTMLInputElement>(null);
    const { toast } = useToast();

    const customers = useMemo(() => (allClients || []).filter(c => c.role === 'Customer' || c.role === 'Standard' || c.role === 'VIP'), [allClients]);

    const handleOpenDialog = useCallback((mode: 'addClient' | 'editClient' | 'viewClient', data?: Client) => {
        setDialogMode(mode);
        if ((mode === 'editClient' || mode === 'viewClient') && data) {
            setClientFormData(data);
        } else if (mode === 'addClient') {
            const prefix = 'CUST-';
            const relevantClients = (allClients || []).filter(c => c && c.code && c.code.startsWith(prefix));
            const lastIdNumber = relevantClients.reduce((maxId, client) => {
                const numPart = parseInt(client.code.split('-')[1] || '0', 10);
                return Math.max(maxId, numPart);
            }, 0);
            const newCode = `${prefix}${String(lastIdNumber + 1).padStart(3, '0')}`;
            
            setClientFormData({ 
                code: newCode, companyName: '', contactName: '', email: '', phone: '', 
                role: 'Customer', status: 'active', paymentTerms: 'COD', avatar: '',
                billingAddress: { ...defaultAddress }, shippingAddress: { ...defaultAddress },
            });
        }
    }, [allClients]);
    
    const handleCloseDialog = useCallback(() => setDialogMode(null), []);

    const handleClientFormChange = useCallback((field: keyof Client | string, value: any) => {
        if (field.includes('.')) {
            const [parent, child] = field.split('.');
            setClientFormData(prev => ({ 
                ...prev, 
                [parent]: { ...((prev as any)[parent] || {}), [child]: value } 
            }));
        } else {
            setClientFormData(prev => ({ ...prev, [field]: value }));
        }
    }, []);

    const handleImageUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
          const img = document.createElement('img');
          img.onload = () => {
              const canvas = document.createElement('canvas');
              let width = img.width; let height = img.height;
              const MAX_WIDTH = 256; const MAX_HEIGHT = 256;
              if (width > height) { if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
              } else { if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; } }
              canvas.width = width; canvas.height = height;
              canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);
              const webpDataUrl = canvas.toDataURL('image/webp', 0.85);
              if (atob(webpDataUrl.split(',')[1]).length > 200 * 1024) {
                  toast({ variant: 'destructive', title: 'Upload Failed', description: 'Image is too large. Please use an image under 200KB.' });
              } else {
                  setClientFormData(prev => ({ ...prev, avatar: webpDataUrl }));
                  toast({ title: 'Upload Successful' });
              }
          };
          img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    }, [toast]);

    const handleSaveClient = useCallback(async () => {
        const { id, ...dataToSave } = clientFormData;
        if (dialogMode === 'addClient') {
            await addDocument('clients', dataToSave);
            toast({ title: `Customer Added`, description: `${clientFormData.companyName} has been added.` });
        } else if (dialogMode === 'editClient' && id) {
            await updateDocument('clients', String(id), dataToSave);
            toast({ title: `Customer Updated`, description: `${clientFormData.companyName} has been updated.` });
        }
        handleCloseDialog();
    }, [clientFormData, dialogMode, toast, handleCloseDialog]);

    const handleDeleteItem = useCallback(async () => {
        if (!itemToDelete || !itemToDelete.id) return;
        await deleteDocument('clients', String(itemToDelete.id));
        toast({ variant: "destructive", title: `Customer Deleted`, description: `${itemToDelete.companyName} has been removed.` });
        setItemToDelete(null);
    }, [itemToDelete, toast]);

    const handleToggleClientStatus = useCallback(async (client: Client) => {
        if (!client.id) return;
        const newStatus = client.status === 'active' ? 'inactive' : 'active';
        await updateDocument('clients', String(client.id), { status: newStatus });
        toast({ title: `Client Status Updated`, description: `${client.companyName} has been set to ${newStatus}.` });
    }, [toast]);

    return (
        <>
            <div className="space-y-6">
                <CustomerTab 
                    clients={customers}
                    handleOpenDialog={handleOpenDialog}
                    setItemToDelete={setItemToDelete}
                    handleToggleClientStatus={handleToggleClientStatus}
                />
            </div>
            <Dialog open={dialogMode === 'addClient' || dialogMode === 'editClient' || dialogMode === 'viewClient'} onOpenChange={(isOpen) => !isOpen && handleCloseDialog()}>
                 <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>{dialogMode === 'addClient' ? 'Add New Customer' : (dialogMode === 'editClient' ? 'Edit Customer' : 'Customer Details')}</DialogTitle>
                        {dialogMode !== 'viewClient' && <DialogDescription>Manage your customer's information here.</DialogDescription>}
                    </DialogHeader>
                    {dialogMode === 'viewClient' ? (
                        <div className="py-4 space-y-4">
                             <div className="flex items-start gap-6">
                                <Avatar className="h-24 w-24 border">
                                    <AvatarImage src={clientFormData.avatar} data-ai-hint="company logo" />
                                    <AvatarFallback className="text-2xl">{clientFormData.companyName?.split(' ').map(n=>n[0]).join('')}</AvatarFallback>
                                </Avatar>
                                 <div className="grid grid-cols-2 gap-x-8 gap-y-2 flex-1 pt-2">
                                    <p><span className="font-semibold text-muted-foreground">Code:</span> {clientFormData.code}</p>
                                    <p><span className="font-semibold text-muted-foreground">Company:</span> {clientFormData.companyName}</p>
                                    <p><span className="font-semibold text-muted-foreground">Contact:</span> {clientFormData.contactName}</p>
                                    <p><span className="font-semibold text-muted-foreground">Phone:</span> {clientFormData.phone}</p>
                                    <p className="col-span-2"><span className="font-semibold text-muted-foreground">Email:</span> {clientFormData.email}</p>
                                    <p className="col-span-2"><span className="font-semibold text-muted-foreground">Address:</span> {clientFormData.billingAddress?.address || 'N/A'}</p>
                                    <p><span className="font-semibold text-muted-foreground">TIN:</span> {clientFormData.taxNumber || 'N/A'}</p>
                                </div>
                            </div>
                        </div>
                    ) : (
                    <div className="space-y-6 py-4 max-h-[70vh] overflow-y-auto pr-4">
                        <div className="space-y-4">
                            <h3 className="text-lg font-semibold">Basic Info</h3>
                            <div className="grid grid-cols-1 md:grid-cols-[160px_1fr] gap-x-8 gap-y-4">
                                <div className="space-y-2 flex flex-col items-center">
                                    <Label>Profile Picture</Label>
                                     <Avatar className="h-32 w-32">
                                        <AvatarImage src={clientFormData.avatar} data-ai-hint="company logo" />
                                        <AvatarFallback>{clientFormData.companyName?.split(' ').map(n=>n[0]).join('')}</AvatarFallback>
                                    </Avatar>
                                    <Button type="button" variant="outline" size="sm" onClick={() => logoInputRef.current?.click()}>
                                        <Upload className="mr-2 h-4 w-4"/>
                                        Upload
                                    </Button>
                                    <Input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                                    <p className="text-xs text-muted-foreground text-center">Max 200KB, WebP format.</p>
                                </div>
                                <div className="space-y-4">
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="code">Customer Code</Label>
                                            <Input id="code" value={clientFormData.code || ''} readOnly className="bg-muted" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="taxNumber">TIN Number</Label>
                                            <Input id="taxNumber" value={clientFormData.taxNumber || ''} onChange={e => handleClientFormChange('taxNumber', e.target.value)} placeholder="e.g., 123-456-789-000" />
                                        </div>
                                         <div className="space-y-2">
                                            <Label htmlFor="contactName">Contact Person</Label>
                                            <Input id="contactName" value={clientFormData.contactName || ''} onChange={e => handleClientFormChange('contactName', e.target.value)} placeholder="e.g., Juan Dela Cruz" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="companyName">Company Name</Label>
                                            <Input id="companyName" value={clientFormData.companyName || ''} onChange={e => handleClientFormChange('companyName', e.target.value)} placeholder="e.g., ABC Corporation" />
                                        </div>
                                    </div>
                                    
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="email">Email Address</Label>
                                            <Input id="email" type="email" value={clientFormData.email || ''} onChange={e => handleClientFormChange('email', e.target.value)} placeholder="e.g., contact@abccorp.com" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="phone">Phone Number</Label>
                                            <Input id="phone" value={clientFormData.phone || ''} onChange={e => handleClientFormChange('phone', e.target.value)} placeholder="e.g., +63 917 123 4567" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="balance">Balance</Label>
                                            <Input id="balance" type="number" placeholder="0.00" value={clientFormData.balance || ''} onChange={e => handleClientFormChange('balance', e.target.valueAsNumber)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="paymentTerms">Payment Terms</Label>
                                            <Select value={clientFormData.paymentTerms} onValueChange={v => handleClientFormChange('paymentTerms', v)}>
                                                <SelectTrigger id="paymentTerms"><SelectValue placeholder="Select terms" /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="COD">Cash on Delivery (COD)</SelectItem>
                                                    <SelectItem value="Net 15">Net 15 Days</SelectItem>
                                                    <SelectItem value="Net 30">Net 30 Days</SelectItem>
                                                    <SelectItem value="Net 45">Net 45 Days</SelectItem>
                                                    <SelectItem value="Net 60">Net 60 Days</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="address">Address</Label>
                                        <Textarea id="address" value={clientFormData.billingAddress?.address || ''} onChange={e => handleClientFormChange('billingAddress.address', e.target.value)} placeholder="e.g., 123 Innovation Drive, Cyberpark, Cebu City" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={handleCloseDialog}>Close</Button>
                        {dialogMode !== 'viewClient' && <Button onClick={handleSaveClient}>Save Client</Button>}
                    </DialogFooter>
                 </DialogContent>
            </Dialog>
             <AlertDialog open={!!itemToDelete} onOpenChange={() => setItemToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete the client: <span className="font-semibold">{itemToDelete?.companyName}</span>. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteItem} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Toaster />
        </>
    );
}
