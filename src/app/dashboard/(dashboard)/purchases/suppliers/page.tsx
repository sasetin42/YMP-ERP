
'use client';

import React, { useState, useMemo, useRef, useCallback } from 'react';
import { SupplierTab } from "@/components/procurement/supplier-tab";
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
import { Upload, Briefcase, User, Mail, Phone, Home, FileText } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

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


export default function SuppliersPage() {
    const { data: allClients, loading: loadingClients } = useCollection<Client>('clients');
    
    const [dialogMode, setDialogMode] = useState<'addSupplier' | 'editSupplier' | 'viewSupplier' | null>(null);
    const [supplierFormData, setSupplierFormData] = useState<Partial<Client>>({});
    const [itemToDelete, setItemToDelete] = useState<Client | null>(null);

    const { toast } = useToast();
    
    const handleOpenDialog = useCallback((mode: 'addSupplier' | 'editSupplier' | 'viewSupplier', data?: Client) => {
        setDialogMode(mode);
        if ((mode === 'editSupplier' || mode === 'viewSupplier') && data) {
            setSupplierFormData(data);
        } else if (mode === 'addSupplier') {
            const prefix = 'SUPP-';
            const relevantClients = (allClients || []).filter(c => c && c.code && c.code.startsWith(prefix));
            const lastIdNumber = relevantClients.reduce((maxId, client) => {
                const numPart = parseInt(client.code.split('-')[1] || '0', 10);
                return Math.max(maxId, numPart);
            }, 0);
            const newCode = `${prefix}${String(lastIdNumber + 1).padStart(3, '0')}`;
            
            setSupplierFormData({ 
                code: newCode, companyName: '', contactName: '', email: '', phone: '', 
                role: 'Partner', status: 'active', paymentTerms: 'COD', avatar: '',
                billingAddress: { ...defaultAddress }, shippingAddress: { ...defaultAddress },
            });
        }
    }, [allClients]);

    const handleCloseDialog = useCallback(() => setDialogMode(null), []);

    const handleSupplierFormChange = useCallback((field: keyof Client | string, value: any) => {
        if (field.includes('.')) {
            const [parent, child] = field.split('.');
            setSupplierFormData(prev => ({ 
                ...prev, 
                [parent]: { ...((prev as any)[parent] || {}), [child]: value } 
            }));
        } else {
            setSupplierFormData(prev => ({ ...prev, [field]: value }));
        }
    }, []);

    const handleSaveSupplier = useCallback(async () => {
        const { id, ...dataToSave } = supplierFormData;
        if (dialogMode === 'addSupplier') {
            await addDocument('clients', dataToSave);
            toast({ title: `Supplier Added`, description: `${supplierFormData.companyName} has been added.` });
        } else if (dialogMode === 'editSupplier' && id) {
            await updateDocument('clients', String(id), dataToSave);
            toast({ title: `Supplier Updated`, description: `${supplierFormData.companyName} has been updated.` });
        }
        handleCloseDialog();
    }, [supplierFormData, dialogMode, toast, handleCloseDialog]);

    const handleDeleteItem = useCallback(async () => {
        if (!itemToDelete || !itemToDelete.id) return;
        await deleteDocument('clients', String(itemToDelete.id));
        toast({ variant: "destructive", title: `Supplier Deleted`, description: `${itemToDelete.companyName} has been removed.` });
        setItemToDelete(null);
    }, [itemToDelete, toast]);
    
    return (
        <>
            <div className="space-y-6">
                <SupplierTab 
                    handleOpenDialog={handleOpenDialog}
                    setItemToDelete={setItemToDelete}
                />
            </div>
            
            <Dialog open={dialogMode === 'addSupplier' || dialogMode === 'editSupplier' || dialogMode === 'viewSupplier'} onOpenChange={(isOpen) => !isOpen && handleCloseDialog()}>
                 <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>{dialogMode === 'addSupplier' ? 'Add New Supplier' : (dialogMode === 'editSupplier' ? 'Edit Supplier' : 'Supplier Details')}</DialogTitle>
                    </DialogHeader>
                    {dialogMode === 'viewSupplier' ? (
                        <div className="py-4 space-y-6">
                           <div className="flex items-start gap-6">
                               <Avatar className="h-24 w-24 border">
                                   <AvatarImage src={supplierFormData.avatar} data-ai-hint="company logo" />
                                   <AvatarFallback className="text-2xl">{supplierFormData.companyName?.split(' ').map(n=>n[0]).join('')}</AvatarFallback>
                               </Avatar>
                                <div className="flex-1 pt-2">
                                   <p className="text-2xl font-bold text-primary">{supplierFormData.companyName}</p>
                                   <p className="text-muted-foreground">{supplierFormData.code}</p>
                               </div>
                           </div>
                           <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                               <InfoField label="Contact Person" value={supplierFormData.contactName} icon={User} />
                               <InfoField label="Email Address" value={supplierFormData.email} icon={Mail} />
                               <InfoField label="Phone Number" value={supplierFormData.phone} icon={Phone} />
                               <InfoField label="TIN Number" value={supplierFormData.taxNumber} icon={FileText} />
                               <InfoField label="Address" value={supplierFormData.billingAddress?.address} icon={Home} />
                               <InfoField label="Payment Terms" value={supplierFormData.paymentTerms} icon={Briefcase} />
                           </div>
                        </div>
                    ) : (
                        <div className="space-y-4 py-4 max-h-[70vh] overflow-y-auto pr-4">
                           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="supplier-code">Supplier Code</Label>
                                    <Input id="supplier-code" value={supplierFormData.code || ''} readOnly className="bg-muted" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="supplier-companyName">Company Name</Label>
                                    <Input id="supplier-companyName" value={supplierFormData.companyName || ''} onChange={e => handleSupplierFormChange('companyName', e.target.value)} placeholder="e.g., ABC Corporation" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="supplier-contactName">Contact Person</Label>
                                    <Input id="supplier-contactName" value={supplierFormData.contactName || ''} onChange={e => handleSupplierFormChange('contactName', e.target.value)} placeholder="e.g., Juan Dela Cruz" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="supplier-phone">Phone Number</Label>
                                    <Input id="supplier-phone" value={supplierFormData.phone || ''} onChange={e => handleSupplierFormChange('phone', e.target.value)} placeholder="e.g., +63 917 123 4567" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="supplier-address">Address</Label>
                                <Textarea id="supplier-address" value={supplierFormData.billingAddress?.address || ''} onChange={e => handleSupplierFormChange('billingAddress.address', e.target.value)} placeholder="e.g., 123 Innovation Drive, Cyberpark, Cebu City" />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="supplier-email">Email Address</Label>
                                    <Input id="supplier-email" type="email" value={supplierFormData.email || ''} onChange={e => handleSupplierFormChange('email', e.target.value)} placeholder="e.g., contact@abccorp.com" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="supplier-tin">TIN Number</Label>
                                    <Input id="supplier-tin" value={supplierFormData.taxNumber || ''} onChange={e => handleSupplierFormChange('taxNumber', e.target.value)} placeholder="e.g., 123-456-789-000" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="supplier-paymentTerms">Payment Terms</Label>
                                <Select value={supplierFormData.paymentTerms} onValueChange={v => handleSupplierFormChange('paymentTerms', v)}>
                                    <SelectTrigger id="supplier-paymentTerms"><SelectValue placeholder="Select terms" /></SelectTrigger>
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
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={handleCloseDialog}>Close</Button>
                        {dialogMode !== 'viewSupplier' && <Button onClick={handleSaveSupplier}>Save Supplier</Button>}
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
